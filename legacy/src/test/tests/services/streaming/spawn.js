import { module, test } from "qunit";

import spawnInjector from "inject-loader!services/streaming/spawn";
import ExecObj from "services/streaming/exec-obj";


module( "services/streaming/spawn" );


test( "Merge parameters and options", assert => {

	assert.expect( 3 );

	let callback;
	let execObj;

	const spawn = spawnInjector({
		"./logger": {
			logDebug() {}
		},
		"utils/node/child_process/spawn": function() {
			return callback( ...arguments );
		}
	})[ "default" ];

	callback = ( command, params, options ) => {
		assert.strictEqual( command, "foo", "Uses the correct command" );
		assert.deepEqual( params, [ "baz", "foo", "bar" ], "Appends the params" );
		assert.propEqual(
			options,
			{ detached: true, env: { foo: "bar", qux: "quux" } },
			"Merges the env options property"
		);
	};
	execObj = new ExecObj(
		"foo",
		[ "baz" ],
		{ qux: "quux" }
	);
	spawn( execObj, [ "foo", "bar" ], { detached: true, env: { foo: "bar" } } );

});


test( "Redact secrets in the debug log", assert => {

	const logDebugArgs = [];
	const spawnArgs = [];
	const params = [
		"--twitch-api-header",
		"Authorization=OAuth secret1",
		"--twitch-api-header=Authorization=OAuth secret2",
		"--http-cookie",
		"secret3",
		"--twitch-low-latency",
		"--webbrowser-headless",
		"true",
		"--http-query-param",
		"oauth_token=secret4",
		"--http-query-param=client_token=secret5",
		"--http-proxy",
		"http://user:secret6@host:8080",
		"--http-proxy=socks5h://secret7@host",
		"--twitch-proxy-playlist=https://host/live?key=secret8",
		"https://www.twitch.tv/foo?secret9",
		"twitch.tv/foo",
		"--http-query-param",
		"sig=secret11",
		"--http-query-param=sig=secret12",
		"--api-key=secret13",
		"--player-passthrough=hls"
	];

	const spawn = spawnInjector({
		"./logger": {
			logDebug: ( ...args ) => logDebugArgs.push( args )
		},
		"utils/node/child_process/spawn": ( ...args ) => spawnArgs.push( args )
	})[ "default" ];

	spawn( new ExecObj( "foo", null, { PYTHONPATH: "/secret10" } ), params );

	assert.deepEqual(
		logDebugArgs[0][1].params,
		[
			"--twitch-api-header",
			"<redacted>",
			"--twitch-api-header=<redacted>",
			"--http-cookie",
			"<redacted>",
			"--twitch-low-latency",
			"--webbrowser-headless",
			"true",
			"--http-query-param",
			"<redacted>",
			"--http-query-param=<redacted>",
			"--http-proxy",
			"http://***@host:8080",
			"--http-proxy=socks5h://***@host",
			"--twitch-proxy-playlist=https://host/live?<redacted>",
			"https://www.twitch.tv/foo?<redacted>",
			"twitch.tv/foo",
			"--http-query-param",
			"<redacted>",
			"--http-query-param=<redacted>",
			"--api-key=<redacted>",
			"--player-passthrough=hls"
		],
		"Logs redacted parameters"
	);
	assert.deepEqual( logDebugArgs[0][1].env, [ "PYTHONPATH" ], "Logs env keys only" );
	assert.deepEqual( spawnArgs[0][1], params, "Spawns with the original parameters" );

});

test( "Redact long lines without backtracking", assert => {

	const { redact } = spawnInjector({
		"./logger": {
			logDebug() {}
		},
		"utils/node/child_process/spawn": () => {}
	});

	const line = "token ".repeat( 1000 );
	const start = Date.now();
	assert.deepEqual(
		redact([ line, "a=b token=secret" ]),
		[ line, "a=b token=<redacted>" ],
		"Keeps lines without a value and redacts values after any equals sign"
	);
	assert.ok( Date.now() - start < 1000, "Finishes quickly on a long line" );
});
