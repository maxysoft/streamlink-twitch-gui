import { module, test } from "qunit";
import sinon from "sinon";

import Stream from "data/models/stream/model";


module( "data/models/stream" );


test( "Quality observer", assert => {

	const { qualityObserver, kill } = Stream.proto();
	const spawn = { kill: sinon.spy() };
	const stream = { spawn, kill };

	qualityObserver.call( stream );
	assert.strictEqual( spawn.relaunch, true, "Marks the running child process for a relaunch" );
	assert.propEqual( spawn.kill.args, [[ "SIGTERM" ]], "Kills the running child process" );

	stream.spawn = null;
	qualityObserver.call( stream );
	assert.strictEqual( stream.spawn, null, "Doesn't fail without a child process" );

});


test( "Kill", assert => {

	const { kill } = Stream.proto();
	const spawn = { kill: sinon.spy(), relaunch: true };
	const stream = { spawn };

	kill.call( stream );
	assert.strictEqual( spawn.relaunch, false, "Cancels a pending relaunch" );
	assert.propEqual( spawn.kill.args, [[ "SIGTERM" ]], "Kills the running child process" );

	stream.spawn = null;
	kill.call( stream );
	assert.strictEqual( stream.spawn, null, "Doesn't fail without a child process" );

});
