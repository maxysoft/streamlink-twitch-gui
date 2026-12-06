import { logDebug } from "./logger";
import spawn from "utils/node/child_process/spawn";


const { assign } = Object;

const secretWords = "header|token|auth|cookie|password|secret|query-param|api-?key";
const reSecretParam = new RegExp( `^--?[\\w-]*(?:${secretWords})[\\w-]*$`, "i" );
const reSecretValue = new RegExp( `(?<=^|=)([^=]*(?:${secretWords})[^=]*=)[\\s\\S]*`, "i" );
const reUserInfo    = /\/\/[^/@\s]*@/g;
const reUrlQuery    = /(\bhttps?:\/\/[^?\s]*)\?\S*/gi;


export function redact( params ) {
	return params.map( ( param, index ) => reSecretParam.test( params[ index - 1 ] )
		? "<redacted>"
		: String( param )
			.replace( reSecretValue, "$1<redacted>" )
			.replace( reUserInfo, "//***@" )
			.replace( reUrlQuery, "$1?<redacted>" )
	);
}


/**
 * @param {ExecObj} execObj
 * @param {String[]} additonalParams
 * @param {Object} options
 * @returns {ChildProcess}
 */
export default function( execObj, additonalParams = [], options = {} ) {
	let { exec, params, env } = execObj;

	params = [
		...( params || [] ),
		...( additonalParams || [] )
	];

	if ( env ) {
		options.env = assign( {}, options.env, env );
	}

	logDebug( "Spawning process", {
		exec,
		params: redact( params ),
		env: env && Object.keys( env )
	});

	return spawn( exec, params, options );
}
