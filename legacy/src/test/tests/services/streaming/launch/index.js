import { module, test } from "qunit";
import sinon from "sinon";
import { default as EmberObject, get, getProperties, setProperties } from "@ember/object";
import { EventEmitter } from "events";

import launchProviderInjector
// eslint-disable-next-line max-len
	from "inject-loader?../is-aborted&../logger&../spawn&../provider/parameters&./parse-error&utils/parameters/Parameter!services/streaming/launch";
import { redact } from "services/streaming/spawn";
import {
	ExitCodeError,
	ExitSignalError
} from "services/streaming/errors";


module( "services/streaming/launch/index", {
	beforeEach() {
		class ChildProcess extends EventEmitter {
			constructor() {
				super();
				this.stdout = new EventEmitter();
				this.stderr = new EventEmitter();
			}
		}

		this.child = null;
		this.parameters = [];

		this.isAbortedSpy = sinon.spy();
		this.logDebugSpy = sinon.spy();
		this.pushLogSpy = sinon.spy();
		this.killChildSpy = sinon.spy();

		this.getParametersStub = sinon.stub();
		this.parseErrorStub = sinon.stub();
		this.spawnStub = sinon.stub().callsFake( ( ...args ) => {
			this.child = new ChildProcess( ...args );
			this.child.kill = this.killChildSpy;
			return this.child;
		});

		this.Stream = EmberObject.extend({
			pushLog: this.pushLogSpy
		});

		const { default: launchProvider } = launchProviderInjector({
			"./parse-error": this.parseErrorStub,
			"../errors": {
				ExitCodeError,
				ExitSignalError
			},
			"../provider/parameters": {
				parameters: this.parameters
			},
			"../is-aborted": this.isAbortedSpy,
			"../logger": {
				logDebug: this.logDebugSpy
			},
			"../spawn": Object.assign( this.spawnStub, { redact } ),
			"utils/parameters/Parameter": {
				getParameters: this.getParametersStub
			}
		});
		this.launchProvider = launchProvider;
	}
});


test( "Reset stream record", async function( assert ) {

	const stream = this.Stream.create({
		isLaunching: false,
		error: true,
		log: [ 123 ]
	});
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.ok( this.isAbortedSpy.calledOnce, "Checks if user aborted launch earlier" );
	assert.propEqual(
		getProperties( stream, "isLaunching", "error", "log" ),
		{
			isLaunching: true,
			error: null,
			log: []
		},
		"Resets state of the stream record"
	);

	this.child.emit( "close", 0 );
	await promise;

});


test( "Spawn error", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "error", new Error( "failed" ) );
	await assert.rejects( promise, new Error( "failed" ), "Rejects if child emits an error" );

	assert.ok( this.killChildSpy.calledOnce, "Calls child.kill" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once rejected" );

});


test( "Exit codes", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "close", 1 );
	this.child.killed = true;
	await assert.rejects(
		promise,
		new ExitCodeError( "Process exited with code 1" ),
		"Rejects with an ExitCodeError on codes greater than 0"
	);

	assert.notOk( this.killChildSpy.called, "Child process has already terminated" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once rejected" );

});


test( "Exit code 130 (SIGINT)", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "close", 130 );
	this.child.killed = true;
	await promise;

	assert.notOk( this.killChildSpy.called, "Child process has already terminated" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once resolved" );

});


test( "SIGTERM", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "close", null, "SIGTERM" );
	this.child.killed = true;
	await promise;

	assert.notOk( this.killChildSpy.called, "Child process has already terminated" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once resolved" );

});


test( "SIGINT", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "close", null, "SIGINT" );
	this.child.killed = true;
	await promise;

	assert.notOk( this.killChildSpy.called, "Child process has already terminated" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once resolved" );

});


test( "Signals", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.emit( "close", null, "SIGKILL" );
	this.child.killed = true;

	await assert.rejects(
		promise,
		new ExitSignalError( "Process exited with signal SIGKILL" ),
		"Rejects with an ExitSignalError if a signal name was set"
	);

	assert.notOk( this.killChildSpy.called, "Child process has already terminated" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once rejected" );

});


test( "Stdout message", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.stdout.emit( "data", "[cli][info] foo\n" );
	this.child.stdout.emit( "data", "[plugin.foo][bar] baz\n" );

	this.child.emit( "close", 0 );
	await promise;

	assert.propEqual(
		this.pushLogSpy.args,
		[
			[
				"stdOut",
				"foo"
			],
			[
				"stdOut",
				"baz"
			]
		],
		"Adds stdOut messages to the log"
	);

});


test( "Stdout error message", async function( assert ) {

	this.parseErrorStub.callsFake( data => new Error( data ) );

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.stdout.emit( "data", "error: No streams found on this URL: foo\n" );

	await assert.rejects(
		promise,
		new Error( "error: No streams found on this URL: foo" ),
		"Rejects on stdout error"
	);
	assert.propEqual(
		this.pushLogSpy.args,
		[[
			"stdErr",
			"error: No streams found on this URL: foo"
		]],
		"Adds stdOut error messages to the error log"
	);

	assert.ok( this.killChildSpy.calledOnce, "Calls child.kill" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once rejected" );

});


test( "Stderr message", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	this.child.stderr.emit( "data", "foo\n" );

	await assert.rejects(
		promise,
		new Error( "foo" ),
		"Rejects on stderr messages"
	);
	assert.propEqual(
		this.pushLogSpy.args,
		[[
			"stdErr",
			"foo"
		]],
		"Adds stdErr messages to the error log"
	);

	assert.ok( this.killChildSpy.calledOnce, "Calls child.kill" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once rejected" );

});


test( "Stderr output after the player start", async function( assert ) {

	this.parseErrorStub.callsFake( line => /^error: /.test( line ) ? new Error( line ) : null );

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	this.child.stdout.emit( "data", "[cli][info] Starting player: /foo\n" );
	this.child.stderr.emit( "data", "foo\n" );
	assert.propEqual(
		this.logDebugSpy.args,
		[[ "Player output", "foo" ]],
		"Only logs unknown stderr lines once the player has started"
	);

	this.logDebugSpy.resetHistory();
	this.child.stderr.emit( "data", "GET https://host/playlist.m3u8?sig=secret&token=secret\n" );
	assert.propEqual(
		this.logDebugSpy.args,
		[[ "Player output", "GET https://host/playlist.m3u8?<redacted>" ]],
		"Redacts URL queries in player output"
	);

	this.child.stderr.emit( "data", "error: bar\n" );
	await assert.rejects(
		promise,
		new Error( "error: bar" ),
		"Still rejects on known errors once the player has started"
	);

});


test( "Stop during a pending relaunch", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	this.child.relaunch = true;
	this.child.relaunch = false;
	this.child.emit( "close", null, "SIGTERM" );
	await promise;
	assert.strictEqual( this.spawnStub.callCount, 1, "Doesn't relaunch after a user stop" );

});


test( "Stderr output of a relaunched child before the player start", async function( assert ) {

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	this.child.stdout.emit( "data", "[cli][info] Starting player: /foo\n" );
	this.child.stderr.emit( "data", "foo\n" );
	assert.ok( this.logDebugSpy.calledOnce, "Logs stderr lines once the player has started" );

	this.child.relaunch = true;
	this.child.emit( "close", null, "SIGTERM" );
	this.child.stderr.emit( "data", "bar\n" );
	await assert.rejects( promise, new Error( "bar" ), "Rejects before the new player start" );

});


test( "Parameters", async function( assert ) {

	const provider = {};
	const player = {};

	this.getParametersStub.returns([ "foo" ]);

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, provider, player, () => {} );

	const [ context, parameters ] = this.getParametersStub.args[0];
	assert.strictEqual( context.stream, stream, "Has the stream context" );
	assert.strictEqual( context.player, player, "Has the player context" );
	assert.strictEqual( parameters, this.parameters, "Uses the correct parameters definition" );

	const [ providerObject, providerParams, providerOptions ] = this.spawnStub.args[0];
	assert.strictEqual( providerObject, provider, "Uses correct provider object" );
	assert.propEqual( providerParams, [ "foo" ], "Uses correct provider params" );
	assert.propEqual( providerOptions, { detached: true }, "Uses correct spawn options" );

	this.child.emit( "close", 0 );
	await promise;

});


test( "Success callback", async function( assert ) {

	const onSuccessSpy = sinon.spy();

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, onSuccessSpy );

	this.child.stdout.emit( "data", "foo\n" );
	assert.notOk( onSuccessSpy.called, "Hasn't executed onSuccess callback yet" );

	this.child.stdout.emit( "data", "[cli][info] Starting player: /foo/bar\n" );
	assert.ok( onSuccessSpy.calledOnce, "Has executed onSuccess callback" );

	this.child.emit( "close", 0 );
	await promise;

});


test( "Quality change", async function( assert ) {

	let oldChild;

	const stream = this.Stream.create({
		quality: "foo",
		isLaunching: false,
		isCompleted: false
	});
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );
	oldChild = this.child;

	setProperties( stream, {
		quality: "bar",
		isLaunching: false
	});
	this.child.relaunch = true;
	this.child.emit( "close", 0 );
	assert.notOk( get( stream, "isCompleted" ), "stream is not completed on first change" );
	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	assert.notStrictEqual( stream.spawn, oldChild, "stream.spawn is a new child process" );
	oldChild = this.child;

	setProperties( stream, {
		quality: "foo",
		isLaunching: false
	});
	this.child.relaunch = true;
	this.child.emit( "close", 0 );
	assert.notOk( get( stream, "isCompleted" ), "stream is not completed on second change" );
	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the child object" );

	assert.notStrictEqual( stream.spawn, oldChild, "stream.spawn is a new child process" );

	this.child.emit( "close", 0 );
	await promise;

	assert.strictEqual( get( stream, "isCompleted" ), true, "stream is completed once resolved" );
	assert.strictEqual( stream.spawn, null, "stream.spawn is null once resolved" );

	assert.ok( this.isAbortedSpy.calledOnce, "Only checks once if user aborted launch earlier" );
	assert.strictEqual( this.spawnStub.callCount, 3, "Has launched stream 3 times" );

});


test( "Quality toggled back before the exit", async function( assert ) {

	const stream = this.Stream.create({ quality: "foo" });
	const promise = this.launchProvider( stream, {}, {}, () => {} );
	const oldChild = this.child;

	setProperties( stream, { quality: "bar" } );
	setProperties( stream, { quality: "foo" } );
	oldChild.relaunch = true;
	oldChild.emit( "close", null, "SIGTERM" );

	assert.notOk( get( stream, "isCompleted" ), "stream is not completed" );
	assert.notStrictEqual( this.child, oldChild, "Relaunches the marked child process" );
	assert.strictEqual( stream.spawn, this.child, "stream.spawn is the new child process" );

	this.child.emit( "close", 0 );
	await promise;

	assert.strictEqual( this.spawnStub.callCount, 2, "Has launched stream 2 times" );

});


test( "Output after exit", async function( assert ) {

	this.parseErrorStub.callsFake( line => /^error: /.test( line ) ? new Error( line ) : null );

	const stream = this.Stream.create();
	const promise = this.launchProvider( stream, {}, {}, () => {} );

	this.child.emit( "exit", 1 );
	this.child.stdout.emit( "data", "error: foo\n" );
	this.child.emit( "close", 1 );

	await assert.rejects(
		promise,
		new Error( "error: foo" ),
		"Reads the remaining output before handling the exit code"
	);

});


test( "Pipes kept open after exit", async function( assert ) {

	const clock = sinon.useFakeTimers({
		toNotFake: [ "nextTick", "queueMicrotask" ],
		global: window
	});

	try {
		const stream = this.Stream.create();
		let resolved = false;
		this.launchProvider( stream, {}, {}, () => {} ).then( () => { resolved = true; } );

		this.child.emit( "exit", 0 );
		clock.tick( 1000 );
		await new Promise( resolve => process.nextTick( resolve ) );

		assert.ok( resolved, "Resolves without a close event" );
	} finally {
		clock.restore();
	}

});


test( "Events of a stale child process", async function( assert ) {

	const stream = this.Stream.create({ quality: "foo" });
	const promise = this.launchProvider( stream, {}, {}, () => {} );
	const oldChild = this.child;

	this.child.stderr.emit( "data", "foo\n" );
	await assert.rejects( promise, new Error( "foo" ), "Rejects on stderr messages" );

	oldChild.relaunch = true;
	oldChild.emit( "close", null, "SIGTERM" );

	assert.strictEqual( this.spawnStub.callCount, 1, "Doesn't relaunch after the end" );

});


test( "Output of a stale child process", async function( assert ) {

	const onSuccessSpy = sinon.spy();
	const stream = this.Stream.create({ quality: "foo" });
	const promise = this.launchProvider( stream, {}, {}, onSuccessSpy );
	const oldChild = this.child;

	oldChild.relaunch = true;
	oldChild.emit( "close", 0 );
	oldChild.stdout.emit( "data", "[cli][info] Starting player: /foo\n" );
	oldChild.stderr.emit( "data", "error: foo\n" );
	assert.notOk( onSuccessSpy.called, "Ignores the player start of a replaced child" );

	this.child.emit( "close", 0 );
	await promise;
	this.child.stdout.emit( "data", "[cli][info] Starting player: /foo\n" );

	assert.notOk( onSuccessSpy.called, "Ignores the player start after the end" );
	assert.notOk( this.pushLogSpy.called, "Ignores the output of stale child processes" );

});
