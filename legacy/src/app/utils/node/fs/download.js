import mkdirp from "utils/node/fs/mkdirp";
import getRedirected from "utils/node/http/getRedirected";
import { basename, resolve as pathResolve } from "path";
import { WriteStream, promises as fsPromises } from "fs";
import { setTimeout, clearTimeout } from "timers";


/**
 * @param {string} url
 * @param {string} path
 * @param {number?} time
 * @returns {Promise}
 */
async function downloadPromise( url, path, time ) {
	let writeStream;
	let incomingMessage;
	let timeout = null;

	try {
		writeStream = new WriteStream( path );
		incomingMessage = await getRedirected( url );

		await new Promise( ( resolve, reject ) => {
			writeStream.once( "error", reject );
			writeStream.once( "finish", resolve );

			incomingMessage.once( "error", reject );

			// link readStream and writeStream
			incomingMessage.pipe( writeStream, { end: true } );

			if ( time ) {
				timeout = setTimeout( () => reject( new Error( "Timeout" ) ), time );
			}
		});
	} catch ( error ) {
		if ( writeStream ) {
			// a pending open would recreate the file after the unlink
			if ( !writeStream.closed ) {
				await new Promise( resolve => writeStream.once( "close", resolve ).destroy() );
			}
			await fsPromises.unlink( path ).catch( () => {} );
		}
		throw error;
	} finally {
		if ( timeout ) {
			clearTimeout( timeout );
		}
		/* istanbul ignore else */
		if ( incomingMessage && !incomingMessage.destroyed ) {
			incomingMessage.destroy();
		}
	}
}


/**
 * Download a file over http(s) and write it to the filesystem
 * @param {(string|URL)} url
 * @param {(string|Object)} dest
 * @param {string?} dest.dir
 * @param {string?} dest.name
 * @param {number?} time
 * @returns {Promise}
 */
async function download( url, dest, time ) {
	if ( typeof url === "string" ) {
		url = URL.parse( url );
	}
	if ( !url || !url.protocol || !url.host || !url.pathname ) {
		throw new Error( "Invalid download URL" );
	}

	if ( typeof dest === "string" ) {
		dest = {
			dir: dest,
			name: null
		};
	}
	if ( !dest || !dest.dir ) {
		throw new Error( "Invalid directory" );
	}

	// download file path
	const name = dest.name
		|| basename( url.pathname )
		|| `${String( Math.random() ).slice( 2 )}.download`;
	const path = pathResolve( dest.dir, name );

	// try to create download directory
	await mkdirp( dest.dir );

	// download and save
	await downloadPromise( url.href, path, time );

	return path;
}


export default download;
