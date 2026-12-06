import { makeArray } from "@ember/array";
import { get } from "@ember/object";
import { isWin } from "utils/node/platform";


const reSubstitution = /(\{)?\{([a-z]+)}(})?/ig;
const reCurly        = /[{}]/g;
const reWhitespace   = /\s+/g;
const reShlexSpace   = /[ \t\r\n]/;
const reShlexSafe    = /^[\w@%+=:,./-]+$/;
const reShlexEscaped = /^["\\]$/;
const reSingleQuote  = /'/g;
// Windows players (MPC-HC, PotPlayer) also take /switch options
const reOptionStart  = isWin ? /^[-/]/ : /^-/;


// streamlink splits --player-args with POSIX shlex
function shlexQuote( str ) {
	return reShlexSafe.test( str )
		? str
		: `'${str.replace( reSingleQuote, "'\\''" )}'`;
}


/**
 * @class Substitution
 */
export default class Substitution {
	/**
	 * @param {(String|String[])} vars
	 * @param {String} path
	 * @param {String?} description
	 */
	constructor( vars, path, description ) {
		this.vars = makeArray( vars );
		this.path = path;
		this.description = description;
	}

	/**
	 * @param {String} name
	 * @returns {Boolean}
	 */
	hasVar( name ) {
		return this.vars.indexOf( name ) !== -1;
	}

	/**
	 * @param {Object} context
	 * @returns {(String|Boolean)}
	 */
	getValue( context ) {
		let val = get( context, this.path );
		if ( val === undefined ) {
			return false;
		}

		// remove whitespace
		return String( val ).trim().replace( reWhitespace, " " );
	}


	/**
	 * Apply multiple substituions at once.
	 * With escape set, str gets split like POSIX shlex and each argument gets quoted again,
	 * so that substituted values can't add arguments.
	 * @param {Object} context
	 * @param {(Substitution|Substitution[])} substitutions
	 * @param {String} str
	 * @param {Boolean?} escape
	 * @return {String}
	 */
	static substitute( context, substitutions, str, escape ) {
		substitutions = makeArray( substitutions );

		const getValue = ( left, name ) => {
			// ignore double curly bracket vars
			if ( left ) { return false; }

			// var names are case independent
			name = name.toLowerCase();
			const substitution = substitutions.find( substitution => substitution.hasVar( name ) );

			return substitution ? substitution.getValue( context ) : false;
		};

		if ( !escape ) {
			return String( str ).replace( reSubstitution, ( all, left, name, right ) => {
				const value = getValue( left, name );

				return value === false ? all : `${value}${right || ""}`;
			});
		}

		return Substitution.tokenize( String( str ) )
			.map( ({ text, quoted }) => {
				let arg = "";
				let last = 0;
				let valueStart = -1;
				for ( const match of text.matchAll( reSubstitution ) ) {
					const [ all, left, name, right ] = match;
					const { index } = match;
					arg += text.slice( last, index );
					last = index + all.length;

					let value = getValue( left, name );
					if ( value === false ) {
						arg += all;
						continue;
					}
					value = value.replace( reCurly, "$&$&" );
					// a value at the start of an argument must not turn it into an option
					if ( !arg && reOptionStart.test( value ) ) {
						value = ` ${value}`;
					}
					// empty values count too: they can join literal text into an option name
					if ( valueStart === -1 ) { valueStart = arg.length; }
					arg += `${value}${right || ""}`;
				}
				arg += text.slice( last );
				// a value inside an option name must not create an option
				const eq = arg.indexOf( "=" );
				const inName = arg.startsWith( "-" ) && !arg.startsWith( "--" )
					? valueStart <= 1
					: eq === -1 || valueStart <= eq;
				if ( reOptionStart.test( arg ) && valueStart !== -1 && inName ) {
					arg = ` ${arg}`;
				}

				return arg || quoted ? shlexQuote( arg ) : null;
			})
			.filter( arg => arg !== null )
			.join( " " );
	}

	/**
	 * Split a string like POSIX shlex
	 * @param {String} str
	 * @returns {{text: String, quoted: Boolean}[]}
	 */
	static tokenize( str ) {
		const tokens = [];
		let token = null;
		let quote = "";

		for ( let i = 0; i < str.length; i++ ) {
			let char = str[ i ];

			if ( !quote && reShlexSpace.test( char ) ) {
				token = null;
				continue;
			}
			if ( !token ) {
				tokens.push( token = { text: "", quoted: false } );
			}

			if ( quote ) {
				if ( char === quote ) {
					quote = "";
					continue;
				}
				if ( quote === "\"" && char === "\\" && reShlexEscaped.test( str[ i + 1 ] ) ) {
					char = str[ ++i ];
				}
			} else if ( char === "'" || char === "\"" ) {
				quote = char;
				token.quoted = true;
				continue;
			} else if ( char === "\\" && i + 1 < str.length ) {
				char = str[ ++i ];
			}

			token.text += char;
		}

		return tokens;
	}
}
