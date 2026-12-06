import { set, setProperties } from "@ember/object";
import Evented from "@ember/object/evented";
import { default as Service, inject as service } from "@ember/service";
import { twitch as twitchConfig } from "config";
import { randomBytes } from "crypto";
import { setTimeout, clearTimeout } from "timers";
import NotificationData from "services/notification/data";
import { iconGroup } from "services/notification/icons";
import { showNotification } from "services/notification/provider";
import HttpServer from "utils/node/http/HttpServer";
import OAuthResponseRedirect from "./oauth-redirect.html";


const {
	oauth: {
		/** @type {String} */
		"base-uri": baseuri,
		/** @type {String} */
		"client-id": clientid,
		/** @type {Number} */
		"server-port": serverport,
		/** @type {String} */
		"redirect-uri": redirecturi,
		/** @type {String} */
		"validate-uri": validateuri,
		/** @type {Number} */
		"validate-interval": validateinterval,
		/** @type {String} */
		"revoke-uri": revokeuri,
		/** @type {String[]} */
		"scope": expectedScopes
	}
} = twitchConfig;

const reToken = /^[a-z\d]{30}$/i;

// Twitch splits up scope names like this
const SEP_SCOPES_OAUTH = " ";
// This separator is used for backwards compatibility
const SEP_SCOPES_STORAGE = "+";


export default Service.extend( Evented, /** @class AuthService */ {
	/** @type {IntlService} */
	intl: service(),
	/** @type {NwjsService} */
	nwjs: service(),
	/** @type {RouterService} */
	router: service(),
	/** @type {SettingsService} */
	settings: service(),
	/** @type {DS.Store} */
	store: service(),

	/** @type {Auth} */
	session: null,
	/** @type {HttpServer} */
	server: null,
	_validateTimer: null,

	willDestroy() {
		this._super( ...arguments );
		clearTimeout( this._validateTimer );
	},

	buildOAuthUrl( state ) {
		const redirect = redirecturi.replace( "{server-port}", String( serverport ) );

		return baseuri
			.replace( "{client-id}", clientid )
			.replace( "{redirect-uri}", encodeURIComponent( redirect ) )
			.replace( "{scope}", expectedScopes.join( SEP_SCOPES_OAUTH ) )
			.replace( "{state}", state );
	},


	async autoLogin() {
		await this._loadSession();
		const { access_token } = this.session;

		// not a returning user? just trigger the "initialized" event
		if ( !reToken.test( access_token ) ) {
			this.trigger( "initialized" );
			return;
		}

		// set session.isPending before triggering "initialized"
		set( this.session, "isPending", true );
		this.trigger( "initialized" );

		// then perform auto-login afterwards
		await this.login( access_token, true )
			.catch( () => {} );
	},

	async _loadSession() {
		/** @type {Auth} */
		const session = await this.store.findOrCreateRecord( "auth" );
		set( this, "session", session );
	},


	/**
	 * Signout, reset session and revoke the access token
	 * @returns {Promise}
	 */
	async signout() {
		const { access_token } = this.session;
		this._updateAdapter( null );
		await this._sessionReset();

		if ( access_token ) {
			fetch( revokeuri, {
				method: "POST",
				body: new URLSearchParams({ client_id: clientid, token: access_token })
			})
				.catch( () => {} );
		}
	},

	/**
	 * Signout after Twitch has rejected the access token, without revoking it
	 * @returns {Promise}
	 */
	async _signoutExpired() {
		this._updateAdapter( null );
		await this._sessionReset();

		const data = new NotificationData({
			title: this.intl.t( "services.auth.expired.title" ).toString(),
			message: this.intl.t( "services.auth.expired.message" ).toString(),
			icon: iconGroup,
			click: () => this.router.transitionTo( "user.auth" )
		});
		showNotification( this.settings.content.notification.provider, data, false )
			.catch( () => {} );
	},

	/**
	 * Open OAuth url in browser
	 * @returns {Promise}
	 */
	async signin() {
		if ( this.server ) {
			throw new Error( "An OAuth response server is already running" );
		}
		const state = randomBytes( 16 ).toString( "hex" );

		return new Promise( ( resolve, reject ) => {
			const server = new HttpServer( serverport, reject );
			set( this, "server", server );
			let accepted = false;

			server.onRequest( "GET", "/redirect", ( req, res ) => {
				res.end( OAuthResponseRedirect );
				return true;
			});

			server.onRequest( "GET", "/token", async ( req, res ) => {
				const query = Object.fromEntries( req.url.searchParams );
				// any web page can send requests here: only the right state may end the sign-in
				if ( accepted || query.state !== state ) {
					res.statusCode = 400;
					res.end( "400" );
					return true;
				}
				accepted = true;

				// validate token and scope and keep the request open
				await this._validateOAuthResponse( query )
					.then( () => {
						res.end( "OK" );
						process.nextTick( resolve );
					}, err => {
						res.statusCode = 500;
						res.end( "500" );
						process.nextTick( () => reject( err ) );
					});

				return true;
			});

			// open auth url in web browser once nothing else can hold the redirect port
			server.listening
				.then( () => this.nwjs.openBrowser( this.buildOAuthUrl( state ) ) )
				.catch( reject );
		})
			// shut down server and focus the application window when done
			.finally( () => {
				this.abortSignin();
				this.nwjs.focus( true );
			});
	},

	abortSignin() {
		const { server } = this;
		if ( !server ) { return; }
		server.close();
		set( this, "server", null );
	},

	/**
	 * Validate the OAuth response after a login attempt
	 * @param {Object} query
	 * @param {string} query.token_type
	 * @param {string} query.access_token
	 * @param {string} query.scope
	 * @returns {Promise}
	 */
	async _validateOAuthResponse( query ) {
		const { token_type, access_token, scope } = query;
		if (
			   token_type !== "bearer"
			|| !reToken.test( access_token )
			|| !this._validateScope( String( scope ).split( SEP_SCOPES_OAUTH ) )
		) {
			throw new Error( "OAuth token validation error" );
		}

		return await this.login( access_token, false );
	},

	/**
	 * Update the adapter and try to authenticate with the given access token
	 * @param {string} token
	 * @param {boolean} isAutoLogin
	 * @returns {Promise}
	 */
	async login( token, isAutoLogin ) {
		const { session } = this;
		let success = false;
		set( session, "isPending", true );

		try {
			if ( isAutoLogin ) {
				this._validateSessionScope();
			}

			// tell the twitch adapter to use the token from now on
			this._updateAdapter( token );

			let scopes;
			try {
				scopes = await this._validateToken( token );
			} catch ( e ) {
				// keep restored sessions on network errors and validate again later
				if ( !isAutoLogin ) { throw e; }
			}
			if ( scopes === null ) {
				if ( isAutoLogin ) {
					await this._signoutExpired();
				}
				throw new Error( "Invalid access token" );
			}
			if ( scopes && !this._validateScope( scopes ) ) {
				throw new Error( "Invalid access token scopes" );
			}

			// validate session
			const record = await this._validateSession();

			if ( !isAutoLogin ) {
				// save auth record if this was no auto login
				await this._sessionSave( token, scopes );
			}

			// also don't forget to set the user_name on the auth record (regular properties)
			const { id: user_id, login: user_name } = record;
			setProperties( session, { user_id, user_name } );
			this._validateSchedule();
			success = true;

		} catch ( err ) {
			// FAILURE: reset the adapter
			this._updateAdapter( null );

			throw err;

		} finally {
			set( session, "isPending", false );
			this.trigger( "login", success );
		}
	},

	/**
	 * @param {string} token
	 * @returns {Promise<string[]|null>} null if Twitch has rejected the token
	 */
	async _validateToken( token ) {
		const response = await fetch( validateuri, {
			headers: { Authorization: `OAuth ${token}` }
		});
		if ( response.status === 401 ) {
			return null;
		}
		if ( !response.ok ) {
			throw new Error( `Token validation failed: HTTP ${response.status}` );
		}
		const { scopes } = await response.json();

		return scopes || [];
	},

	_validateSchedule() {
		clearTimeout( this._validateTimer );
		this._validateTimer = setTimeout( () => this._validateCheck(), validateinterval );
	},

	async _validateCheck() {
		const { access_token } = this.session;
		let scopes;
		try {
			scopes = await this._validateToken( access_token );
		} catch ( e ) {}

		// ignore results of tokens which have been replaced in the meantime
		if ( access_token !== this.session.access_token ) { return; }

		if ( scopes === null ) {
			await this._signoutExpired();
		} else {
			this._validateSchedule();
		}
	},

	/**
	 * Adapter was updated. Now check if the access token is valid.
	 * @returns {Promise<TwitchUser>}
	 */
	async _validateSession() {
		try {
			// noinspection JSValidateTypes
			return await this.store.queryRecord( "twitch-user", {} );
		} catch ( e ) {
			throw new Error( "Invalid session" );
		}
	},

	/**
	 * Check the scopes on the stored Auth record before attempting a login.
	 * Scopes can always be updated/extended in the future, requiring a new authentication.
	 */
	_validateSessionScope() {
		const { scope } = this.session;
		if ( !scope || !this._validateScope( scope.split( SEP_SCOPES_STORAGE ) ) ) {
			throw new Error( "Invalid access token scopes" );
		}
	},

	/**
	 * Received and expected scopes need to be identical
	 * @param {string[]} scopes
	 * @returns {boolean}
	 */
	_validateScope( scopes ) {
		return Array.isArray( scopes ) && expectedScopes.every( item => scopes.includes( item ) );
	},


	/**
	 * Update the auth record and save it
	 * @param {string} access_token
	 * @param {string[]} scopes
	 * @returns {Promise}
	 */
	async _sessionSave( access_token, scopes ) {
		const { session } = this;
		const scope = scopes.join( SEP_SCOPES_STORAGE );
		const date = new Date();
		setProperties( session, { access_token, scope, date } );

		await session.save();
	},

	/**
	 * Clear auth record and save it
	 * @returns {Promise}
	 */
	async _sessionReset() {
		const { session } = this;
		clearTimeout( this._validateTimer );
		setProperties( session, {
			access_token: null,
			scope: null,
			date: null,
			user_id: null,
			user_name: null
		});

		await session.save();
	},

	/**
	 * @param {string} token
	 */
	_updateAdapter( token ) {
		const adapter = this.store.adapterFor( "twitch" );
		set( adapter, "access_token", token );
	}
});
