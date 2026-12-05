import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import { adapterRequestFactory, setupStore } from "store-utils";
import { FakeIntlService } from "intl-utils";
import sinon from "sinon";

import { observer, set } from "@ember/object";
import { on } from "@ember/object/evented";
import Service from "@ember/service";
import Adapter from "ember-data/adapter";
import Model from "ember-data/model";
import { EventEmitter } from "events";
import { Stream, Writable } from "stream";

// eslint-disable-next-line max-len
import authServiceInjector from "inject-loader?crypto&timers&services/notification/provider&utils/node/http/HttpServer!services/auth/service";
import httpServerInjector from "inject-loader?http!utils/node/http/HttpServer";
import Auth from "data/models/auth/model";
import TwitchAdapter from "data/models/twitch/adapter";
import TwitchUser from "data/models/twitch/user/model";
import TwitchUserAdapter from "data/models/twitch/user/adapter";
import TwitchUserSerializer from "data/models/twitch/user/serializer";
import { twitch as twitchConfig } from "config";

import fixturesTwitchUser from "fixtures/services/auth/validate-session.yml";


module( "services/auth", function( hooks ) {
	const fakeToken = "abcdefghijklmnopqrst0123456789";
	const {
		oauth: {
			"client-id": expectedClientId,
			"scope": expectedScopes
		}
	} = twitchConfig;
	const validateUrl = "https://id.twitch.tv/oauth2/validate";
	const revokeUrl = "https://id.twitch.tv/oauth2/revoke";
	const validateResponse = ( status, scopes = expectedScopes ) =>
		new Response( status === 200 ? JSON.stringify({ scopes }) : "", { status } );
	const storedSession = {
		id: "1",
		access_token: fakeToken,
		scope: expectedScopes.join( "+" ),
		date: "2000-01-01T00:00:00Z"
	};

	const tick = () => new Promise( resolve => setTimeout( resolve, 0 ) );

	class FakeInternalHttpServer extends EventEmitter {
		setTimeout() {}

		listen() {
			process.nextTick( () => FakeInternalHttpServer.listenError
				? this.emit( "error", FakeInternalHttpServer.listenError )
				: this.emit( "listening" )
			);
		}
	}

	class FakeIncomingMessage extends Stream {
		constructor( method, url ) {
			super();
			this.method = method;
			this.url = url;
			this.socket = { remoteAddress: "127.0.0.1" };
		}
	}

	class FakeServerResponse extends Writable {
		content = "";
		statusCode = 200;

		_write( chunk, encoding, callback ) {
			this.content += chunk.toString();
			callback();
		}

		_final( callback ) {
			callback();
		}
	}


	setupTest( hooks, {
		resolver: buildResolver({
			IntlService: FakeIntlService,
			SettingsService: Service.extend({
				content: {
					notification: {
						provider: "auto"
					}
				}
			}),
			Auth,
			TwitchUser,
			TwitchUserSerializer,
			TwitchChannel: Model.extend(),
			TwitchStream: Model.extend()
		})
	});

	/** @typedef {Object} TestContextServiceAuth */
	/** @this {TestContextServiceAuth} */
	hooks.beforeEach(function( assert ) {
		const context = this;

		setupStore( this.owner );

		// NwjsService
		this.openBrowserStub = sinon.stub();
		this.focusSpy = sinon.spy();
		this.owner.register( "service:nwjs", class extends Service {
			openBrowser = context.openBrowserStub;
			focus = context.focusSpy;
		});

		// Models, Adapters, etc
		this.setAccessTokenSpy = sinon.spy();
		this.sessionFindAllStub = sinon.stub().resolves( [] );
		this.sessionCreateStub = sinon.stub().resolves();
		this.sessionSaveStub = sinon.stub().resolves();
		this.twitchUserResponseStub = adapterRequestFactory( assert, fixturesTwitchUser );
		this.owner.register( "adapter:auth", Adapter.extend({
			findAll: context.sessionFindAllStub,
			createRecord: context.sessionCreateStub,
			updateRecord: context.sessionSaveStub
		}) );
		this.owner.register( "adapter:twitch", TwitchAdapter.extend({
			tokenObserver: observer( "access_token", function() {
				context.setAccessTokenSpy.call( this, this.access_token );
			})
		}) );
		this.owner.register( "adapter:twitch-user", TwitchUserAdapter.extend({
			ajax: context.twitchUserResponseStub
		}) );

		// HttpServer
		this.fakeHttpServer = null;
		const { default: InjectedHttpServer } = httpServerInjector({
			"http": {
				createServer: () => new FakeInternalHttpServer()
			}
		});
		this.httpServerCloseSpy = sinon.spy();
		class FakeHttpServer extends InjectedHttpServer {
			close = context.httpServerCloseSpy;
		}
		this.httpServerStub = sinon.stub()
			.callsFake( ( ...args ) => ( this.fakeHttpServer = new FakeHttpServer( ...args ) ) );
		this.httpServerEmitRequest = async ( method, url ) => {
			const req = new FakeIncomingMessage( method, url );
			const res = new FakeServerResponse();
			await context.fakeHttpServer.handleRequest( req, res );
			await new Promise( resolve => process.nextTick( resolve ) );

			return res;
		};

		// Twitch OAuth API
		this.fetchStub = sinon.stub( window, "fetch" )
			.callsFake( async () => validateResponse( 200 ) );
		this.showNotificationStub = sinon.stub().resolves();
		this.setTimeoutStub = sinon.stub().returns( 123 );
		this.clearTimeoutSpy = sinon.spy();

		// AuthService
		this.randomBytesStub = sinon.stub().returns({ toString: () => "deadbeef" });
		this.onLoginSpy = sinon.spy();
		this.onInitializedSpy = sinon.spy();
		const { default: AuthService } = authServiceInjector({
			"crypto": {
				randomBytes: context.randomBytesStub
			},
			"timers": {
				setTimeout: context.setTimeoutStub,
				clearTimeout: context.clearTimeoutSpy
			},
			"services/notification/provider": {
				showNotification: context.showNotificationStub
			},
			"utils/node/http/HttpServer": context.httpServerStub
		});
		this.owner.register( "service:auth", AuthService.extend({
			_onLogin: on( "login", function( ...args ) {
				context.onLoginSpy.call( this, ...args );
			}),
			_onInitialized: on( "initialized", function( ...args ) {
				context.onInitializedSpy.call( this, ...args );
			})
		}) );
	});

	hooks.afterEach(function() {
		this.fetchStub.restore();
	});


	/** @this {TestContextServiceAuth} */
	test( "Log in - invalid", async function( assert ) {
		this.twitchUserResponseStub.rejects();

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService._loadSession();

		assert.notOk( AuthService.session.isPending, "Session is not pending initially" );
		assert.notOk( this.onLoginSpy.called, "Login event hasn't triggered yet" );

		const promise = AuthService.login( fakeToken );

		assert.ok( AuthService.session.isPending, "Login is pending" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( fakeToken ), "Updates adapter" );
		this.setAccessTokenSpy.resetHistory();

		await assert.rejects(
			promise,
			new Error( "Invalid session" ),
			"Rejects on invalid session"
		);

		assert.notOk( this.sessionSaveStub.called, "Does not save invalid session" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( null ), "Resets adapter" );
		assert.ok( this.onLoginSpy.calledOnceWithExactly( false ), "Triggers failed login event" );
		assert.notOk( AuthService.session.isPending, "Login is not pending anymore" );
		assert.notOk( AuthService.session.isLoggedIn, "User is not logged in" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - success", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService._loadSession();

		assert.notOk( AuthService.session.isPending, "Session is not pending initially" );
		assert.notOk( this.onLoginSpy.called, "Login event hasn't triggered yet" );

		const promise = AuthService.login( fakeToken );

		assert.ok( AuthService.session.isPending, "Login is pending" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( fakeToken ), "Updates adapter" );

		await promise;

		assert.propEqual(
			this.fetchStub.args,
			[[ validateUrl, { headers: { Authorization: `OAuth ${fakeToken}` } } ]],
			"Validates the token"
		);
		assert.strictEqual( AuthService.session.access_token, fakeToken, "Updates session token" );
		assert.strictEqual( AuthService.session.scope, expectedScopes.join( "+" ), "Saves scope" );
		assert.strictEqual( AuthService.session.user_id, "1337", "Updates user id" );
		assert.strictEqual( AuthService.session.user_name, "user", "Updates user name" );
		assert.ok( this.sessionSaveStub.calledOnce, "Saves session on success" );
		assert.ok( this.setAccessTokenSpy.calledOnce, "Doesn't reset adapter" );
		assert.ok( this.onLoginSpy.calledOnceWithExactly( true ), "Triggers login event" );
		assert.notOk( AuthService.session.isPending, "Login is not pending anymore" );
		assert.ok( AuthService.session.isLoggedIn, "User is now logged in" );
		assert.strictEqual( this.setTimeoutStub.lastCall.args[1], 3600000, "Validates hourly" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - token scopes", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService._loadSession();

		this.fetchStub.resolves( validateResponse( 200, expectedScopes.slice( 1 ) ) );
		await assert.rejects(
			AuthService.login( fakeToken, false ),
			new Error( "Invalid access token scopes" ),
			"Rejects tokens with missing scopes"
		);
		assert.notOk( this.sessionSaveStub.called, "Doesn't save tokens with missing scopes" );
		assert.notOk( AuthService.session.isLoggedIn, "User is not logged in" );

		this.fetchStub.resolves( validateResponse( 401 ) );
		await assert.rejects(
			AuthService.login( fakeToken, false ),
			new Error( "Invalid access token" ),
			"Rejects tokens refused by Twitch"
		);
		assert.notOk( this.sessionSaveStub.called, "Doesn't save tokens refused by Twitch" );
		assert.notOk( this.showNotificationStub.called, "Doesn't show a notice on new tokens" );

		this.fetchStub.rejects( new Error( "offline" ) );
		await assert.rejects(
			AuthService.login( fakeToken, false ),
			new Error( "offline" ),
			"Rejects new tokens which can't be validated"
		);
		assert.notOk( this.sessionSaveStub.called, "Doesn't save tokens which can't be validated" );

		const scopes = [ ...expectedScopes, "foo:bar" ];
		this.fetchStub.resolves( validateResponse( 200, scopes ) );
		await AuthService.login( fakeToken, false );
		assert.strictEqual( AuthService.session.scope, scopes.join( "+" ), "Saves token scopes" );
		assert.ok( AuthService.session.isLoggedIn, "User is now logged in" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - auto - non-existing user", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		await AuthService.autoLogin();

		assert.ok( this.onInitializedSpy.calledOnce, "Initialized event has been triggered" );
		assert.notOk( this.onLoginSpy.called, "Login event hasn't been triggered" );
		assert.notOk( AuthService.session.isPending, "Login is not pending" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - auto - invalid scopes", async function( assert ) {
		this.sessionFindAllStub.resolves([
			{
				id: "1",
				access_token: fakeToken,
				scope: "foo+bar+baz+qux",
				date: "2000-01-01T00:00:00Z"
			}
		]);

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		await AuthService.autoLogin();

		assert.ok( this.onInitializedSpy.calledOnce, "Initialized event has been triggered" );
		assert.notOk( this.setAccessTokenSpy.called, "Doesn't set access token" );
		assert.ok( this.onLoginSpy.calledWithExactly( false ), "Fires login event with false" );
		assert.notOk( AuthService.session.isPending, "Login is not pending" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - auto - existing user", async function( assert ) {
		this.sessionFindAllStub.resolves([
			{
				id: "1",
				access_token: fakeToken,
				scope: expectedScopes.join( "+" ),
				date: "2000-01-01T00:00:00Z"
			}
		]);

		const _loadSessionSpy = sinon.spy(
			this.owner.factoryFor( "service:auth" ).class.prototype,
			"_loadSession"
		);

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		const promise = AuthService.autoLogin();
		// wait for _loadSession to resolve
		await _loadSessionSpy.returnValues[0];

		assert.ok( this.onInitializedSpy.calledOnce, "Initialized event has been triggered" );
		assert.notOk( this.onLoginSpy.called, "Login event hasn't been triggered yet" );
		assert.ok( AuthService.session.isPending, "Login is pending" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( fakeToken ), "Updates adapter" );

		await promise;

		assert.strictEqual( AuthService.session.user_id, "1337", "Updates user id" );
		assert.strictEqual( AuthService.session.user_name, "user", "Updates user name" );
		assert.notOk( this.sessionSaveStub.called, "Doesn't save session on auto login success" );
		assert.ok( this.setAccessTokenSpy.calledOnce, "Doesn't reset adapter" );
		assert.ok( this.onLoginSpy.calledOnceWithExactly( true ), "Triggers login event" );
		assert.notOk( AuthService.session.isPending, "Login is not pending anymore" );
		assert.ok( AuthService.session.isLoggedIn, "User is now logged in" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - auto - validation failures", async function( assert ) {
		this.sessionFindAllStub.resolves([ storedSession ]);
		this.fetchStub.rejects( new Error( "offline" ) );

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService.autoLogin();

		assert.ok( AuthService.session.isLoggedIn, "Stays logged in on validation network errors" );
		assert.ok( this.setTimeoutStub.calledOnce, "Validates again later" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Log in - auto - expired token", async function( assert ) {
		this.sessionFindAllStub.resolves([ storedSession ]);
		this.fetchStub.resolves( validateResponse( 401 ) );

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService.autoLogin();

		assert.ok( this.onLoginSpy.calledOnceWithExactly( false ), "Triggers failed login event" );
		assert.notOk( AuthService.session.access_token, "Removes the token" );
		assert.notOk( AuthService.session.isLoggedIn, "User is not logged in" );
		assert.ok( this.sessionSaveStub.calledOnce, "Saves empty session data" );
		assert.ok( this.showNotificationStub.calledOnce, "Shows a notice" );
		assert.strictEqual( this.showNotificationStub.lastCall.args[0], "auto", "Uses provider" );
		assert.strictEqual(
			this.showNotificationStub.lastCall.args[1].title,
			"services.auth.expired.title",
			"Shows the expired session notice"
		);
		assert.ok( this.fetchStub.calledOnceWith( validateUrl ), "Doesn't revoke the token" );
		assert.notOk( this.setTimeoutStub.called, "Doesn't validate again" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Validate token periodically", async function( assert ) {
		this.sessionFindAllStub.resolves([ storedSession ]);

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService.autoLogin();
		assert.ok( AuthService.session.isLoggedIn, "User is logged in" );
		const [ check ] = this.setTimeoutStub.lastCall.args;

		this.setTimeoutStub.resetHistory();
		this.fetchStub.rejects( new Error( "offline" ) );
		await check();
		assert.ok( AuthService.session.isLoggedIn, "Stays logged in on network errors" );
		assert.ok( this.setTimeoutStub.calledOnce, "Validates again later on network errors" );

		this.setTimeoutStub.resetHistory();
		this.fetchStub.resolves( validateResponse( 500 ) );
		await check();
		assert.ok( AuthService.session.isLoggedIn, "Stays logged in on server errors" );
		assert.ok( this.setTimeoutStub.calledOnce, "Validates again later on server errors" );

		this.setTimeoutStub.resetHistory();
		this.fetchStub.resolves( validateResponse( 200 ) );
		await check();
		assert.ok( this.setTimeoutStub.calledOnce, "Validates again later on success" );

		this.setTimeoutStub.resetHistory();
		const otherToken = "0123456789abcdefghijklmnopqrst";
		this.fetchStub.callsFake( async () => {
			set( AuthService.session, "access_token", otherToken );
			return validateResponse( 401 );
		});
		await check();
		assert.strictEqual( AuthService.session.access_token, otherToken, "Ignores old tokens" );
		assert.notOk( this.showNotificationStub.called, "Doesn't show a notice for old tokens" );
		set( AuthService.session, "access_token", fakeToken );

		this.setTimeoutStub.resetHistory();
		this.fetchStub.resetHistory();
		this.fetchStub.resolves( validateResponse( 401 ) );
		await check();
		assert.notOk( AuthService.session.access_token, "Removes the token on HTTP 401" );
		assert.notOk( AuthService.session.isLoggedIn, "Signs out on HTTP 401" );
		assert.ok( this.showNotificationStub.calledOnce, "Shows a notice on HTTP 401" );
		assert.ok( this.fetchStub.calledOnceWith( validateUrl ), "Doesn't revoke the token" );
		assert.ok( this.clearTimeoutSpy.calledWith( 123 ), "Stops validating" );
		assert.notOk( this.setTimeoutStub.called, "Doesn't validate again" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - already running", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		AuthService.server = {};

		await assert.rejects(
			AuthService.signin(),
			new Error( "An OAuth response server is already running" ),
			"Rejects if auth server is already running"
		);
		assert.ok( AuthService.server, "HttpServer is still referenced" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - openBrowser fail", async function( assert ) {
		this.openBrowserStub.throws( new Error( "fail" ) );

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference" );

		const promise = AuthService.signin();

		await assert.rejects(
			promise,
			new Error( "fail" ),
			"Rejects if openBrowser fails"
		);
		assert.ok(
			this.httpServerStub.calledBefore( this.openBrowserStub ),
			"Creates server before opening browser"
		);
		assert.ok( this.httpServerCloseSpy.called, "Shuts down HttpServer when done" );
		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference anymore" );
		assert.ok( this.focusSpy.calledOnceWithExactly( true ), "Focuses app window when done" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - invalid query params", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference" );

		const promise = AuthService.signin();

		assert.ok(
			this.httpServerStub.calledWithNew(),
			"Creates a new HttpServer instance when signing in"
		);
		assert.ok( this.httpServerStub.calledOnceWith( 65432 ), "Sets server port" );
		assert.ok( AuthService.server, "Has an HttpServer reference" );
		assert.notOk( this.openBrowserStub.called, "Doesn't open browser before listening" );
		await tick();
		assert.ok( this.openBrowserStub.calledOnce, "Opens browser when signing in" );

		const res = await this.httpServerEmitRequest(
			"GET",
			"http://localhost:65432/token?state=deadbeef"
		);
		assert.strictEqual( res.content, "500", "Doesn't write the error message" );
		assert.strictEqual( res.statusCode, 500, "Sends a 500 HTTP status code on error" );
		assert.notOk( res.writable, "Writable stream has finished" );

		await assert.rejects(
			promise,
			new Error( "OAuth token validation error" ),
			"Rejects with error"
		);

		assert.ok( this.httpServerCloseSpy.called, "Shuts down HttpServer when done" );
		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference anymore" );
		assert.ok( this.focusSpy.calledOnceWithExactly( true ), "Focuses app window when done" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - success", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService._loadSession();

		assert.ok( AuthService.session, "Has a session record" );
		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference" );

		const promise = AuthService.signin();

		assert.ok(
			this.httpServerStub.calledWithNew(),
			"Creates a new HttpServer instance when signing in"
		);
		assert.ok( this.httpServerStub.calledOnceWith( 65432 ), "Sets server port" );
		assert.ok( AuthService.server, "Has an HttpServer reference" );
		await tick();
		assert.propEqual(
			this.openBrowserStub.args,
			[[
				"https://id.twitch.tv/oauth2/authorize"
				+ "?response_type=token"
				+ `&client_id=${expectedClientId}`
				+ "&redirect_uri=http%3A%2F%2Flocalhost%3A65432%2Fredirect"
				+ `&scope=${expectedScopes.join( " " )}`
				+ "&force_verify=true"
				+ "&state=deadbeef"
			]],
			"Opens browser with correct OAuth URL when signing in"
		);

		const resRedirect = await this.httpServerEmitRequest(
			"GET",
			"http://localhost:65432/redirect"
		);
		assert.ok(
			resRedirect.content.includes( "<title>Authentication</title>" ),
			"Writes redirect page content"
		);
		assert.notOk( resRedirect.writable, "Writable stream has finished" );

		const scope = expectedScopes.join( " " );
		const resToken = await this.httpServerEmitRequest(
			"GET",
			"http://localhost:65432/token"
			+ "?token_type=bearer"
			+ `&access_token=${fakeToken}`
			+ `&scope=${scope}`
			+ "&state=deadbeef"
		);
		assert.ok( resToken.content.includes( "OK" ), "Writes success message" );
		assert.notOk( resToken.writable, "Writable stream has finished" );

		await promise;

		assert.ok( this.httpServerCloseSpy.called, "Shuts down HttpServer when done" );
		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference anymore" );
		assert.ok( this.focusSpy.calledOnceWithExactly( true ), "Focuses app window when done" );

		assert.strictEqual( AuthService.session.access_token, fakeToken, "Updates session token" );
		assert.strictEqual( AuthService.session.scope, expectedScopes.join( "+" ), "Saves scope" );
		assert.strictEqual( AuthService.session.user_id, "1337", "Updates user id" );
		assert.strictEqual( AuthService.session.user_name, "user", "Updates user name" );
		assert.ok( this.sessionSaveStub.calledOnce, "Saves session on success" );
		assert.ok( this.setAccessTokenSpy.calledOnce, "Updates adapter" );
		assert.ok( this.onLoginSpy.calledOnceWithExactly( true ), "Triggers login event" );
		assert.notOk( AuthService.session.isPending, "Login is not pending anymore" );
		assert.ok( AuthService.session.isLoggedIn, "User is now logged in" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - wrong state", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );
		await AuthService._loadSession();

		const promise = AuthService.signin();
		const query = "?token_type=bearer"
			+ `&access_token=${fakeToken}`
			+ `&scope=${expectedScopes.join( " " )}`;

		for ( const state of [ "", "&state=", "&state=foo" ] ) {
			const res = await this.httpServerEmitRequest(
				"GET",
				`http://localhost:65432/token${query}${state}`
			);
			assert.strictEqual( res.statusCode, 400, `Rejects wrong state: ${state}` );
			assert.notOk( res.writable, "Writable stream has finished" );
		}
		assert.notOk( this.httpServerCloseSpy.called, "Keeps the HttpServer running" );
		assert.ok( AuthService.server, "Keeps the HttpServer reference" );
		assert.notOk( this.onLoginSpy.called, "Doesn't log in" );

		const resToken = await this.httpServerEmitRequest(
			"GET",
			`http://localhost:65432/token${query}&state=deadbeef`
		);
		assert.strictEqual( resToken.statusCode, 200, "Accepts the right state" );
		await promise;
		assert.ok( AuthService.session.isLoggedIn, "User is now logged in" );

		const resReplay = await this.httpServerEmitRequest(
			"GET",
			`http://localhost:65432/token${query}&state=deadbeef`
		);
		assert.strictEqual( resReplay.statusCode, 400, "Only accepts the right state once" );
		assert.ok( this.onLoginSpy.calledOnce, "Only logs in once" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - server error", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		const promise = AuthService.signin();
		const error = Object.assign( new Error( "EADDRINUSE" ), { code: "EADDRINUSE" } );
		this.fakeHttpServer.servers[0].emit( "error", error );

		await assert.rejects( promise, error, "Rejects on server errors" );
		assert.ok( this.httpServerCloseSpy.called, "Shuts down HttpServer" );
		assert.notOk( AuthService.server, "Doesn't have an HttpServer reference anymore" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - listen fail", async function( assert ) {
		const error = Object.assign( new Error( "EADDRINUSE" ), { code: "EADDRINUSE" } );
		FakeInternalHttpServer.listenError = error;

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		try {
			await assert.rejects( AuthService.signin(), error, "Rejects if listen fails" );
		} finally {
			FakeInternalHttpServer.listenError = null;
		}
		assert.notOk( this.openBrowserStub.called, "Doesn't open browser if listen fails" );
		assert.ok( this.httpServerCloseSpy.called, "Shuts down HttpServer" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign in - abort without server", async function( assert ) {
		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		assert.notOk( AuthService.server, "Doesn't reference an HttpServer instance" );
		AuthService.abortSignin();
		assert.notOk( this.httpServerCloseSpy.called, "Doesn't try to close non-existing server" );
	});

	/** @this {TestContextServiceAuth} */
	test( "Sign out", async function( assert ) {
		this.sessionFindAllStub.resolves([
			{
				id: "1",
				access_token: fakeToken,
				scope: expectedScopes.join( "+" ),
				date: "2000-01-01T00:00:00Z"
			}
		]);

		/** @type {AuthService} */
		const AuthService = this.owner.lookup( "service:auth" );

		await AuthService.autoLogin();

		assert.strictEqual( AuthService.session.access_token, fakeToken, "Has session token" );
		assert.ok( AuthService.session.scope, "Has session scope" );
		assert.ok( AuthService.session.date, "Has session date" );
		assert.strictEqual( AuthService.session.user_id, "1337", "Has user id" );
		assert.strictEqual( AuthService.session.user_name, "user", "Has user name" );
		assert.ok( AuthService.session.isLoggedIn, "Is logged in" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( fakeToken ), "Sets token" );

		this.setAccessTokenSpy.resetHistory();
		this.fetchStub.resetHistory();
		this.fetchStub.rejects( new Error( "offline" ) );

		await AuthService.signout();
		assert.ok( this.fetchStub.calledOnce, "Revokes the token" );
		const [ url, { method, body } ] = this.fetchStub.lastCall.args;
		assert.strictEqual( url, revokeUrl, "Revokes the token" );
		assert.strictEqual( method, "POST", "Revokes the token" );
		assert.strictEqual(
			String( body ),
			`client_id=${expectedClientId}&token=${fakeToken}`,
			"Revokes the token"
		);
		assert.ok( this.clearTimeoutSpy.calledWith( 123 ), "Stops validating" );
		assert.ok( this.setAccessTokenSpy.calledOnceWithExactly( null ), "Clears token" );
		assert.notOk( AuthService.session.access_token, "Doesn't have token anymore" );
		assert.notOk( AuthService.session.scope, "Doesn't have session scope anymore" );
		assert.notOk( AuthService.session.date, "Doesn't have session date anymore" );
		assert.notOk( AuthService.session.user_id, "Doesn't have user id anymore" );
		assert.notOk( AuthService.session.user_name, "Doesn't have user name anymore" );
		assert.notOk( AuthService.session.isLoggedIn, "Is not logged in anymore" );
		assert.ok( this.sessionSaveStub.calledOnce, "Saves empty session data" );
	});
});
