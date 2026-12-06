const defDelimiter = /\r\n|\r|\n/g;
const defMaxBuffSize = 4096;


/**
 * @param {Object?}       options
 * @param {string|RegExp} options.delimiter
 * @param {number?}       options.maxBuffSize
 * @param {Function}      callback
 * @param {Object?}       thisArg
 * @returns {StreamOutputBuffer}
 */
function StreamOutputBuffer( options, callback, thisArg ) {
	if ( !options || options instanceof Function ) {
		callback = options;
		options  = {};
	}

	let buffer = "";
	const delimiter = options.delimiter || defDelimiter;
	const maxBuffSize = options.maxBuffSize || defMaxBuffSize;

	function StreamOutputBuffer( data ) {
		// make sure output is a string
		data = String( data );
		// append output to buffer and split it
		const lines = `${buffer}${data}`.split( delimiter );
		const rest = lines.pop();

		// don't exceed the buffer size limit
		if ( rest.length > maxBuffSize ) {
			throw new Error( "Buffer size limit exceeded" );
		}

		// set the buffer to the remaining/incomplete line (or to an empty string)
		buffer = rest;

		lines.forEach( callback, thisArg || null );
	}

	StreamOutputBuffer.getBuffer = function() {
		return buffer;
	};

	return StreamOutputBuffer;
}


// don't export as an es6 module (metadata-loader)
module.exports = StreamOutputBuffer;
