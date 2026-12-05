import { logDebug } from "./logger";
import spawn from "utils/node/child_process/spawn";


const { assign } = Object;

const reSecretParam = /^--?[\w-]*(?:header|token|auth|cookie|password)[\w-]*$/i;
const reSecretValue = /([^=]*(?:header|token|auth|cookie|password)[^=]*=)[\s\S]*/i;
const reUserInfo    = /\/\/[^/@\s]*@/g;


function redact( params ) {
	return params.map( ( param, index ) => reSecretParam.test( params[ index - 1 ] )
		? "<redacted>"
		: String( param )
			.replace( reSecretValue, "$1<redacted>" )
			.replace( reUserInfo, "//***@" )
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
		env
	});

	return spawn( exec, params, options );
}
