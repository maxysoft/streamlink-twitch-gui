import { set, setProperties } from "@ember/object";
import { ExitCodeError, ExitSignalError } from "../errors";
import isAborted from "../is-aborted";
import { logDebug } from "../logger";
import spawn, { redact } from "../spawn";
import { parameters } from "../provider/parameters";
import parseError from "./parse-error";
import StreamOutputBuffer from "utils/StreamOutputBuffer";
import Parameter from "utils/parameters/Parameter";


const { getParameters } = Parameter;

const reReplace = /^\[[^\]]+]\[[^\]]+]\s+/;
const rePlayerStarted = /^Starting player: \S+/;


/**
 * @param {Stream} stream
 * @param {ExecObj} provider
 * @param {ExecObj} player
 * @param {Function} onSuccess
 * @returns {Promise}
 */
export default async function( stream, provider, player, onSuccess ) {
	isAborted( stream );

	let child;

	try {
		// the "watching" promise
		// resolve once the user finishes watching and reject on any kind of error
		await new Promise( ( resolve, reject ) => {
			let playerStarted;

			function launch() {
				// reset stream record
				setProperties( stream, {
					isLaunching: true,
					error: null,
					log: []
				});

				const context = { stream, player };
				const params = getParameters( context, parameters );

				// spawn the process
				child = spawn( provider, params, { detached: true } );
				playerStarted = false;
				const proc = child;
				const onEnd = ( code, signal ) => onExit( proc, code, signal );

				proc.once( "error", reject );
				proc.once( "close", onEnd );
				// a player launched with --verbose-player inherits the pipes and keeps them open
				proc.once( "exit", ( code, signal ) => {
					setTimeout( () => onEnd( code, signal ), 1000 );
				});

				const ifCurrent = onLine => line => proc === child && onLine( line );
				proc.stdout.on( "data", new StreamOutputBuffer( ifCurrent( onStdOut ) ) );
				proc.stderr.on( "data", new StreamOutputBuffer( ifCurrent( onStdErr ) ) );

				stream.spawn = proc;
			}

			function onExit( proc, code, signal ) {
				// the child process has already been handled or replaced
				if ( proc !== child ) { return; }

				// clear up some memory
				stream.spawn = child = null;

				// quality has been changed
				if ( proc.relaunch ) {
					// launch again with new parameters
					return launch();
				}

				if ( code === 0 || code === 130 || signal === "SIGTERM" || signal === "SIGINT" ) {
					set( stream, "isCompleted", true );
					resolve();
				} else if ( signal ) {
					reject( new ExitSignalError( `Process exited with signal ${signal}` ) );
				} else {
					reject( new ExitCodeError( `Process exited with code ${code}` ) );
				}
			}

			function logAndReject( line, error ) {
				stream.pushLog( "stdErr", line );
				reject( error || new Error( line ) );
			}

			// reject promise on any error output
			function onStdErr( line ) {
				line = line.replace( reReplace, "" );

				const error = parseError( line );
				// a player launched with --verbose-player writes its own output to stderr
				if ( !error && playerStarted ) {
					logDebug( "Player output", redact([ line ])[0] );
					return;
				}
				logAndReject( line, error );
			}

			// fulfill promise as soon as the player has been launched
			function onStdOut( line ) {
				line = line.replace( reReplace, "" );

				const error = parseError( line );
				if ( error ) {
					return logAndReject( line, error );
				}

				stream.pushLog( "stdOut", line );

				// succeed once player has been launched
				if ( rePlayerStarted.test( line ) ) {
					playerStarted = true;
					onSuccess();
				}
			}

			// spawn a new child process of the streaming provider and attach event listeners
			launch();
		});

	} finally {
		stream.spawn = null;

		// make sure to always kill the child process
		try {
			if ( child && !child.killed ) {
				child.kill();
			}
		} catch ( e ) {}
		child = null;
	}
}
