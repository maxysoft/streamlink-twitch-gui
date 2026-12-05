/* eslint-disable quotes */
import { module, test } from "qunit";

import Substitution from "utils/parameters/Substitution";


const { substitute } = Substitution;


module( "utils/parameters/Substitution" );


test( "Substitutions", assert => {

	const foo = new Substitution( "foo", "foo" );
	const bar = new Substitution( "bar", "bar" );
	const baz = new Substitution( "baz", "baz" );
	const foobar = new Substitution( [ "foo", "bar" ], "foobar" );


	assert.equal(
		substitute( { foo: "foo" }, foo, "{bar}" ),
		"{bar}",
		"Invalid variable"
	);

	assert.equal(
		substitute( {}, foo, "{foo}" ),
		"{foo}",
		"Unknown property"
	);

	assert.deepEqual(
		[
			substitute( { foo: "foo" }, foo, "{foo}" ),
			substitute( { bar: "bar" }, bar, "{bar}" ),
			substitute( { baz: "baz" }, baz, "{baz}" )
		],
		[
			"foo",
			"bar",
			"baz"
		],
		"Simple variables"
	);

	assert.equal(
		substitute( { foobar: "foobar" }, foobar, "{foo}{bar}" ),
		"foobarfoobar",
		"Multiple variables"
	);

	assert.equal(
		substitute( { foo: "foo" }, foo, "{FOO}" ),
		"foo",
		"Case insensitive variables"
	);

	assert.equal(
		substitute(
			{ foo: "foo", bar: "bar", baz: "baz" },
			[ foo, bar, baz ],
			"{foo}{bar}{baz}"
		),
		"foobarbaz",
		"Substitution list"
	);

	assert.equal(
		substitute( { foo: "bar" }, foo, "{{foo}}" ),
		"{{foo}}",
		"Ignore escaped variables"
	);

	assert.equal(
		substitute(
			{ foo: "{bar}", bar: "{baz}", baz: "{foo}" },
			[ foo, bar, baz ],
			"{foo}{bar}{baz}"
		),
		"{bar}{baz}{foo}",
		"Don't parse substituted variables again"
	);

	assert.equal(
		substitute( { foo: '";rm -rf / --no-preserve-root'  }, foo, '"{foo}"', true ),
		'"\\";rm -rf / --no-preserve-root"',
		"Escape double-quotes inside a double-quotes string"
	);

	assert.equal(
		substitute( { foo: "';rm -rf / --no-preserve-root"  }, foo, "'{foo}'", true ),
		"''\\'';rm -rf / --no-preserve-root'",
		"Close, escape and reopen single-quotes inside a single-quotes string"
	);

	assert.equal(
		substitute( { foo: ";rm -rf / --no-preserve-root"  }, foo, '{foo}', true ),
		';rm\\ -rf\\ /\\ --no-preserve-root',
		"Escape whitespace, quotes and backslashes everywhere else"
	);

	assert.equal(
		substitute( { foo: "\\" }, foo, '"{foo}"', true ),
		'"\\\\"',
		"Don't break strings with tailing escape characters"
	);

	assert.equal(
		substitute( { foo: "a 😀 b" }, foo, "{foo}", true ),
		"a\\ 😀\\ b",
		"Doesn't split surrogate pairs"
	);

});


function shlexSplit( str ) {
	const tokens = [];
	let token = null;
	let quote = null;
	for ( let i = 0; i < str.length; i++ ) {
		let char = str[ i ];
		if ( quote === "'" ) {
			if ( char === "'" ) {
				quote = null;
			} else {
				token += char;
			}
		} else if ( quote === '"' ) {
			if ( char === '"' ) {
				quote = null;
			} else {
				if ( char === "\\" && ( str[ i + 1 ] === '"' || str[ i + 1 ] === "\\" ) ) {
					char = str[ ++i ];
				}
				token += char;
			}
		} else if ( " \t\r\n".includes( char ) ) {
			if ( token !== null ) {
				tokens.push( token );
			}
			token = null;
		} else {
			token = token || "";
			if ( char === "'" || char === '"' ) {
				quote = char;
			} else if ( char === "\\" ) {
				if ( i + 1 === str.length ) {
					throw new Error( "No escaped character" );
				}
				token += str[ ++i ];
			} else {
				token += char;
			}
		}
	}
	if ( quote ) {
		throw new Error( "No closing quotation" );
	}
	if ( token !== null ) {
		tokens.push( token );
	}

	return tokens;
}


test( "Escaped values can't inject player arguments", assert => {

	const title = new Substitution( "title", "title" );
	const titles = [
		'x\\" --input-commands=\'run touch /tmp/pwned\' --title=\\"',
		"x' --input-commands='run touch /tmp/pwned' --title='",
		"x --input-commands=run\\ touch\\ /tmp/pwned --title=",
		"\\' \\\" \\\\ \\",
		"\"' {} {{}} \\'\""
	];
	const templates = [
		[ "--title=\"{title}\" --foo", "--title=", "Double quotes" ],
		[ "--title='{title}' --foo", "--title=", "Single quotes" ],
		[ "--title={title} --foo", "--title=", "No quotes" ],
		[ "--title='a\\'{title} --foo", "--title=a\\", "Backslash before a closing single quote" ]
	];

	for ( const [ template, prefix, message ] of templates ) {
		for ( const value of titles ) {
			const args = substitute( { title: value }, title, template, true );
			assert.deepEqual(
				shlexSplit( args.replace( /([{}])\1/g, "$1" ) ),
				[ `${prefix}${value}`, "--foo" ],
				`${message}: ${value}`
			);
		}
	}

});
