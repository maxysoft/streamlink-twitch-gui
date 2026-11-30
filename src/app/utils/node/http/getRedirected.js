import { get as httpGet } from "http";
import { get as httpsGet } from "https";


const MAX_REDIRECTS = 3;


class Redirection {
	constructor( dest ) {
		if ( !dest ) {
			throw new Error( "Missing location header" );
		}

		this.dest = dest;
	}
}


function promiseRequest( url ) {
	return new Promise( ( resolve, reject ) => {
		// detect protocol
		const get = new URL( url ).protocol === "https:"
			? httpsGet
			: httpGet;

		// send a GET request
		get( url, res => {
			let status = res.statusCode;

			if ( status >= 300 && status < 400 ) {
				// redirection
				reject( new Redirection( res.headers.location ) );

			} else if ( status !== 200 ) {
				// error
				reject( new Error( `HTTP Error: ${status}` ) );

			} else {
				// success
				resolve( res );
			}
		})
			.on( "error", reject );
	});
}

async function doRequest( url, num, max ) {
	try {
		return await promiseRequest( url );

	} catch ( err ) {
		if ( !( err instanceof Redirection ) ) {
			// error
			return Promise.reject( err );

		} else if ( num > max ) {
			// too many redirects
			return Promise.reject( new Error( "Maximum number of redirects reached" ) );

		} else {
			// add current host to url if it's a relative one
			const dest = new URL( err.dest, url );
			if ( new URL( url ).protocol === "https:" && dest.protocol !== "https:" ) {
				return Promise.reject( new Error( "Insecure redirect" ) );
			}
			url = dest.href;
			// try again with new url
			return doRequest( url, ++num, max );
		}
	}
}


/**
 * @param {string} url
 * @param {number?} max
 * @returns {Promise<ReadableStream>}
 */
function getRedirected( url, max = MAX_REDIRECTS ) {
	return doRequest( url, 1, max );
}


export default getRedirected;
