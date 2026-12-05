import { createServer } from "http";


// browsers may resolve the "localhost" host name of the OAuth redirect URI to either address
const LOOPBACK_HOSTS = [ "127.0.0.1", "::1" ];
const IPV6_UNAVAILABLE = [ "EADDRNOTAVAIL", "EAFNOSUPPORT" ];
const reLoopbackAddress = /^(?:(?:::ffff:)?127\.\d+\.\d+\.\d+|::1)$/;


/**
 * @class HttpServerRoute
 */
class HttpServerRoute {
	/**
	 * @param {String} method
	 * @param {(String|RegExp)} url
	 * @param {Function} callback
	 */
	constructor( method, url, callback ) {
		this.method = method;
		this.url = url;
		this.isRegExp = url instanceof RegExp;
		this.callback = callback;
	}

	matches( request ) {
		return this.method === request.method
			&& ( this.isRegExp
				? this.url.test( request.url.pathname )
				: this.url === request.url.pathname
			);
	}
}


/**
 * @class HttpServer
 * @property {HttpServerRoute[]} routes
 * @property {http.Server[]} servers
 */
export default class HttpServer {
	/**
	 * @param {Number} port
	 * @param {Function} onError
	 */
	constructor( port, onError ) {
		this.routes = [];

		const ready = [];
		this.servers = LOOPBACK_HOSTS.map( host => {
			const server = createServer( ( ...args ) => this.handleRequest( ...args ) );
			server.setTimeout( 120000 );
			ready.push( new Promise( ( resolve, reject ) => {
				server.once( "listening", resolve );
				server.on( "error", error => {
					// systems without IPv6 can't listen on ::1, which is fine if the port is free
					if ( host !== LOOPBACK_HOSTS[0] && IPV6_UNAVAILABLE.includes( error.code ) ) {
						resolve();
						return;
					}
					reject( error );
					if ( onError ) { onError( error ); }
				});
			}) );
			server.listen( port, host );

			return server;
		});
		this.listening = Promise.all( ready ).then( () => {} );
		this.listening.catch( () => {} );
	}

	async handleRequest( request, response ) {
		let matched = false;

		if ( !reLoopbackAddress.test( request.socket.remoteAddress ) ) {
			response.statusCode = 403;
			response.end( "403" );
			return response;
		}

		// parse url
		try {
			request.url = new URL( request.url, "http://localhost" );
		} catch ( e ) {
			response.statusCode = 404;
			response.end( "404" );
			return response;
		}

		for ( const route of this.routes ) {
			// next route
			if ( !route.matches( request ) ) {
				continue;
			}
			matched = true;

			// last route
			const result = await route.callback( request, response );
			if ( result === true ) {
				break;
			}
		}

		// no route matched
		if ( !matched ) {
			response.statusCode = 404;
			response.end( "404" );
		} else if ( response.writable ) {
			response.end();
		}

		return response;
	}

	/**
	 * @param {String} method
	 * @param {(String|RegExp)} url
	 * @param {Function} callback
	 */
	onRequest( method, url, callback ) {
		this.routes.push( new HttpServerRoute( method, url, callback ) );
	}

	close() {
		for ( const server of this.servers ) {
			server.close();
		}
	}
}
