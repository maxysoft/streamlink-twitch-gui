import { module, test } from "qunit";
import sinon from "sinon";
import { EventEmitter } from "events";

import httpServerInjector from "inject-loader?http!utils/node/http/HttpServer";
import { Stream, Writable } from "stream";


module( "utils/node/http/HttpServer", function() {
	class FakeHttpServer extends EventEmitter {
		constructor( listener ) {
			super();
			this.on( "request", listener );
			this.closed = false;
		}

		setTimeout( timeout ) {
			this.timeout = timeout;
		}

		listen( port, host ) {
			this.port = port;
			this.host = host;
		}

		close() {
			this.closed = true;
		}
	}

	class FakeIncomingMessage extends Stream {
		constructor( method, url, remoteAddress = "127.0.0.1" ) {
			super();
			this.method = method;
			this.url = url;
			this.socket = { remoteAddress };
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

	const { default: HttpServer } = httpServerInjector({
		http: {
			createServer: listener => new FakeHttpServer( listener )
		}
	});


	test( "Setup and shutdown", function( assert ) {
		const server = new HttpServer( 8000 );

		assert.ok(
			server.servers.every( server => server instanceof FakeHttpServer ),
			"Sets up the node http servers"
		);
		assert.propEqual(
			server.servers.map( ({ port, host }) => ({ port, host }) ),
			[ { port: 8000, host: "127.0.0.1" }, { port: 8000, host: "::1" } ],
			"Only listens on the loopback interfaces"
		);
		assert.strictEqual( server.routes.length, 0, "Doesn't have any routes initially" );

		server.close();
		assert.ok( server.servers.every( server => server.closed ), "Servers have been shut down" );
	});

	test( "Server errors", function( assert ) {
		const onErrorSpy = sinon.spy();
		const server = new HttpServer( 8000, onErrorSpy );
		const [ ipv4, ipv6 ] = server.servers;
		const error = code => Object.assign( new Error( code ), { code } );

		ipv6.emit( "error", error( "EADDRNOTAVAIL" ) );
		assert.notOk( onErrorSpy.called, "Ignores unavailable IPv6" );

		ipv6.emit( "error", error( "EADDRINUSE" ) );
		assert.propEqual( onErrorSpy.args, [[ error( "EADDRINUSE" ) ]], "Port in use on IPv6" );
		onErrorSpy.resetHistory();

		ipv6.emit( "error", error( "EACCES" ) );
		assert.propEqual( onErrorSpy.args, [[ error( "EACCES" ) ]], "Other IPv6 errors" );
		onErrorSpy.resetHistory();

		ipv4.emit( "error", error( "EADDRNOTAVAIL" ) );
		assert.propEqual( onErrorSpy.args, [[ error( "EADDRNOTAVAIL" ) ]], "IPv4 errors" );
	});

	test( "Listening", async function( assert ) {
		const error = code => Object.assign( new Error( code ), { code } );
		const settled = promise => promise.then( () => "resolved", () => "rejected" );

		let server = new HttpServer( 8000 );
		server.servers.forEach( s => s.emit( "listening" ) );
		assert.strictEqual( await settled( server.listening ), "resolved", "Both listening" );

		server = new HttpServer( 8000 );
		server.servers[0].emit( "listening" );
		server.servers[1].emit( "error", error( "EADDRNOTAVAIL" ) );
		assert.strictEqual( await settled( server.listening ), "resolved", "No IPv6" );

		server = new HttpServer( 8000 );
		server.servers[0].emit( "listening" );
		server.servers[1].emit( "error", error( "EACCES" ) );
		assert.strictEqual( await settled( server.listening ), "rejected", "IPv6 EACCES" );

		server = new HttpServer( 8000 );
		server.servers[0].emit( "listening" );
		server.servers[1].emit( "error", error( "EADDRINUSE" ) );
		assert.strictEqual( await settled( server.listening ), "rejected", "IPv6 port in use" );

		server = new HttpServer( 8000 );
		server.servers[0].emit( "error", error( "EADDRINUSE" ) );
		server.servers[1].emit( "listening" );
		assert.strictEqual( await settled( server.listening ), "rejected", "IPv4 port in use" );
	});

	test( "Request event", async function( assert ) {
		const server = new HttpServer( 8000 );
		const handleRequestSpy = sinon.spy( server, "handleRequest" );

		for ( const fakeServer of server.servers ) {
			const request = new FakeIncomingMessage( "GET", "/foo" );
			const response = new FakeServerResponse();
			fakeServer.emit( "request", request, response );

			assert.strictEqual(
				await handleRequestSpy.lastCall.returnValue,
				response,
				"Properly handles requests"
			);
		}
	});

	test( "Remote address", async function( assert ) {
		const server = new HttpServer( 8000 );
		const routeSpy = sinon.spy();
		server.onRequest( "GET", "/foo", routeSpy );

		for ( const address of [ "127.0.0.1", "127.1.2.3", "::1", "::ffff:127.0.0.1" ] ) {
			const request = new FakeIncomingMessage( "GET", "/foo", address );
			const response = new FakeServerResponse();
			await server.handleRequest( request, response );
			assert.strictEqual( response.statusCode, 200, `Accepts ${address}` );
		}
		assert.strictEqual( routeSpy.callCount, 4, "Calls the route callback" );
		routeSpy.resetHistory();

		for ( const address of [ "192.168.0.2", "::ffff:192.168.0.2", "fe80::1", "::", null ] ) {
			const request = new FakeIncomingMessage( "GET", "/foo", address );
			const response = new FakeServerResponse();
			await server.handleRequest( request, response );
			await new Promise( resolve => process.nextTick( resolve ) );
			assert.strictEqual( response.statusCode, 403, `Rejects ${address}` );
			assert.notOk( response.writable, "Response stream has ended" );
		}
		assert.notOk( routeSpy.called, "Doesn't call the route callback" );
	});

	test( "Route matching", async function( assert ) {
		const server = new HttpServer( 8000 );
		const requestFoo = new FakeIncomingMessage( "GET", "/foo" );
		const responseFoo = new FakeServerResponse();
		const requestBaz = new FakeIncomingMessage( "GET", "/baz/baz/baz" );
		const responseBaz = new FakeServerResponse();
		const requestQux = new FakeIncomingMessage( "GET", "/qux" );
		const responseQux = new FakeServerResponse();

		const requestGetBarSpy = sinon.spy();
		const requestPostFooSpy = sinon.spy();
		const requestGetFooOneStub = sinon.stub().resolves( undefined );
		const requestGetFooTwoStub = sinon.stub().resolves( true );
		const requestGetFooThreeSpy = sinon.spy();
		const requestGetBazStub = sinon.stub().callsFake( ( req, res ) => res.end( "baz" ) );

		server.onRequest( "GET", "/bar", requestGetBarSpy );
		server.onRequest( "POST", "/foo", requestPostFooSpy );
		server.onRequest( "GET", "/foo", requestGetFooOneStub );
		server.onRequest( "GET", "/foo", requestGetFooTwoStub );
		server.onRequest( "GET", "/foo", requestGetFooThreeSpy );
		server.onRequest( "GET", /\/baz.+/, requestGetBazStub );

		await server.handleRequest( requestFoo, responseFoo );
		await server.handleRequest( requestQux, responseQux );
		await server.handleRequest( requestBaz, responseBaz );
		await new Promise( resolve => process.nextTick( resolve ) );

		assert.notOk( requestGetBarSpy.called, "Will never call the GET /bar route callback" );
		assert.notOk( requestPostFooSpy.called, "Will never call the POST /foo route callback" );
		assert.ok(
			requestGetFooOneStub.calledWithExactly( requestFoo, responseFoo ),
			"Has called the first GET /foo route callback"
		);
		assert.ok(
			requestGetFooTwoStub.calledWithExactly( requestFoo, responseFoo ),
			"Has called the second GET /foo route callback"
		);
		assert.notOk(
			requestGetFooThreeSpy.called,
			"Never calls the third GET /foo route callback"
		);
		assert.ok(
			requestGetBazStub.calledWithExactly( requestBaz, responseBaz ),
			"Matches regexp routes"
		);
		assert.notOk( responseFoo.writable, "/foo response stream has ended" );
		assert.notOk( responseQux.writable, "/qux response stream has ended" );
		assert.notOk( responseBaz.writable, "/baz response stream has ended" );

		assert.strictEqual( responseQux.statusCode, 404, "Returns 404 code on unmatched routes" );
		assert.strictEqual( responseQux.content, "404", "Writes 404 message on unmatched routes" );
		assert.strictEqual( responseBaz.content, "baz", "Baz response has correct content" );
	});

	test( "Malformed request URL", async function( assert ) {
		const server = new HttpServer( 8000 );
		const request = new FakeIncomingMessage( "GET", "//[/foo" );
		const response = new FakeServerResponse();
		const routeSpy = sinon.spy();
		server.onRequest( "GET", /.*/, routeSpy );

		assert.strictEqual(
			await server.handleRequest( request, response ),
			response,
			"Doesn't throw"
		);
		await new Promise( resolve => process.nextTick( resolve ) );

		assert.notOk( routeSpy.called, "Doesn't call any route callback" );
		assert.notOk( response.writable, "Response stream has ended" );
		assert.strictEqual( response.statusCode, 404, "Returns 404 code" );
		assert.strictEqual( response.content, "404", "Writes 404 message" );
	});
});
