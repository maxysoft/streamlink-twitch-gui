/* eslint-disable quotes */
import { module, test } from "qunit";
import { players as playersConfig } from "config";

import Substitution from "utils/parameters/Substitution";
import substitutionInjector from "inject-loader?utils/node/platform!utils/parameters/Substitution";


const { substitute } = Substitution;
const getSubstituteOn = isWin => substitutionInjector({
	"utils/node/platform": { isWin }
}).default.substitute;
const getSubstituteWin = () => getSubstituteOn( true );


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
		"'\";rm -rf / --no-preserve-root'",
		"Quote double-quoted arguments with single quotes"
	);

	assert.equal(
		substitute( { foo: "';rm -rf / --no-preserve-root"  }, foo, "'{foo}'", true ),
		"''\\'';rm -rf / --no-preserve-root'",
		"Close, escape and reopen single-quotes inside a single-quotes string"
	);

	assert.equal(
		substitute( { foo: ";rm -rf / --no-preserve-root"  }, foo, '{foo}', true ),
		"';rm -rf / --no-preserve-root'",
		"Quote unquoted arguments with single quotes"
	);

	assert.equal(
		substitute( { foo: "\\" }, foo, '"{foo}"', true ),
		"'\\'",
		"Don't break strings with tailing escape characters"
	);

	assert.equal(
		substitute( { foo: "a 😀 b" }, foo, "{foo}", true ),
		"'a 😀 b'",
		"Doesn't split surrogate pairs"
	);

	assert.equal(
		substitute( { foo: "foo" }, foo, "--a=b \"\" {bar} '' c", true ),
		"--a=b '' '{bar}' '' c",
		"Keeps safe and empty arguments"
	);

	assert.equal(
		substitute( { foo: "" }, foo, "a {foo} b", true ),
		"a b",
		"Drops unquoted arguments without content"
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
		"\"' {} {{}} \\'\"",
		"\\ --input-commands=run",
		"\\\\ --input-commands=run",
		"x\n--input-commands=run\t\"y'\\",
		"\\"
	];
	/* eslint-disable max-len */
	const templates = [
		[ "--title=\"{title}\" --foo", v => [ `--title=${v}`, "--foo" ], "Double quotes" ],
		[ "--title='{title}' --foo", v => [ `--title=${v}`, "--foo" ], "Single quotes" ],
		[ "--title={title} --foo", v => [ `--title=${v}`, "--foo" ], "No quotes" ],
		[ "--title='a\\'{title} --foo", v => [ `--title=a\\${v}`, "--foo" ], "Backslash before a closing single quote" ],
		[ "C:\\\\Videos\\{title} --foo", v => [ `C:\\Videos${v}`, "--foo" ], "No quotes, one backslash before a placeholder" ],
		[ "C:\\\\Videos\\\\{title} --foo", v => [ `C:\\Videos\\${v}`, "--foo" ], "No quotes, two backslashes before a placeholder" ],
		[ "C:\\\\Videos\\\\\\{title} --foo", v => [ `C:\\Videos\\${v}`, "--foo" ], "No quotes, three backslashes before a placeholder" ],
		[ "\"C:\\Videos\\{title}\" --foo", v => [ `C:\\Videos\\${v}`, "--foo" ], "Double quotes, one backslash before a placeholder" ],
		[ "\"C:\\\\Videos\\\\{title}\" --foo", v => [ `C:\\Videos\\${v}`, "--foo" ], "Double quotes, two backslashes before a placeholder" ],
		[ "\"C:\\\\\\{title}\" --foo", v => [ `C:\\\\${v}`, "--foo" ], "Double quotes, three backslashes before a placeholder" ],
		[ "'C:\\Videos\\{title}' --foo", v => [ `C:\\Videos\\${v}`, "--foo" ], "Single quotes, one backslash before a placeholder" ],
		[ "'C:\\\\{title}' --foo", v => [ `C:\\\\${v}`, "--foo" ], "Single quotes, two backslashes before a placeholder" ],
		[ "\"--title=$>{title}\" --foo", v => [ `--title=$>${v}`, "--foo" ], "Default mpv title" ],
		[ "--input-title-format \"{{x}} - {title}\" --foo", v => [ "--input-title-format", `{x} - ${v}`, "--foo" ], "Default VLC title and literal braces" ],
		[ "--a \"C:\\Program Files\\b\" --title={title} --foo", v => [ "--a", "C:\\Program Files\\b", `--title=${v}`, "--foo" ], "Windows path" ]
	];
	/* eslint-enable max-len */

	for ( const [ template, expected, message ] of templates ) {
		for ( const value of titles ) {
			const args = substitute( { title: value }, title, template, true );
			assert.deepEqual(
				shlexSplit( args.replace( /([{}])\1/g, "$1" ) ),
				expected( value.trim().replace( /\s+/g, " " ) ),
				`${message}: ${value}`
			);
		}
	}

});


test( "Values can't add player options", assert => {

	const title = new Substitution( "title", "title" );
	const game = new Substitution( "game", "game" );
	const context = { title: "--input-commands=run", game: "" };

	for ( const template of [ "{title} --foo", "\"{title}\" --foo", "{game}'{title}' --foo" ] ) {
		assert.deepEqual(
			shlexSplit( substitute( context, [ title, game ], template, true ) ),
			[ " --input-commands=run", "--foo" ],
			template
		);
	}

	assert.deepEqual(
		shlexSplit( substitute( context, [ title, game ], "--title={title} -x{game}", true ) ),
		[ "--title=--input-commands=run", "-x" ],
		"Keeps values after other text and options of the template"
	);

	for ( const template of [ "--{title} --foo", "--x{title}=1 --foo", "--{title}=1 --foo" ] ) {
		for ( const value of [ "version", "version=1", "=x" ] ) {
			const [ arg ] = shlexSplit( substitute( { title: value }, title, template, true ) );
			assert.ok( !arg.startsWith( "-" ), `Placeholder in option name: ${template} ${value}` );
		}
	}

	const emptyTemplates = [
		"--{title}",
		"-{title}-version",
		"{title}--version",
		"-{title}x",
		"{title}-x"
	];
	for ( const template of emptyTemplates ) {
		const [ arg ] = shlexSplit( substitute( { title: "" }, title, template, true ) );
		assert.ok( !arg.startsWith( "-" ), `Empty value in option name: ${template}` );
	}

	for ( const value of [ "x", "-version", "x=1", "-x=1" ] ) {
		const [ arg ] = shlexSplit( substitute( { title: value }, title, "-{title} --foo", true ) );
		assert.ok( !arg.startsWith( "-" ), `Value after a single dash: ${value}` );
	}

	for ( const value of [ "x", "" ] ) {
		assert.deepEqual(
			shlexSplit(
				substitute( { title: value }, title, "-T{title} --meta-title={title}", true )
			),
			[ `-T${value}`, `--meta-title=${value}` ],
			`Keeps values after a short option and after the equals sign: "${value}"`
		);
	}

});


test( "Placeholders in option values keep options intact", assert => {

	const name = new Substitution( "name", "name" );
	const title = new Substitution( "title", "title" );
	const context = { name: "a", title: "version=1" };

	assert.deepEqual(
		shlexSplit( substitute( context, [ name, title ], "--title={title} --foo", true ) ),
		[ "--title=version=1", "--foo" ],
		"Unquoted"
	);
	assert.deepEqual(
		shlexSplit( substitute(
			context,
			[ name, title ],
			"\"--force-media-title={name} - {title}\" \"--title=$>{name} - {title}\"",
			true
		) ),
		[ "--force-media-title=a - version=1", "--title=$>a - version=1" ],
		"Quoted"
	);
	assert.deepEqual(
		shlexSplit( substitute(
			context,
			[ name, title ],
			"--input-title-format \"{name} - {title}\"",
			true
		) ),
		[ "--input-title-format", "a - version=1" ],
		"Separate value"
	);

});


test( "Values can't add /switch options on Windows", assert => {

	const substituteWin = getSubstituteWin();
	const substituteOther = getSubstituteOn( false );
	const title = new Substitution( "title", "title" );

	for ( const [ template, value ] of [
		[ "{title} --foo", "/shutdown" ],
		[ "\"{title}\" --foo", "/shutdown" ],
		[ "/{title} --foo", "shutdown" ],
		[ "/x{title} --foo", "y" ],
		[ "/{title}=1 --foo", "shutdown" ],
		[ "{title}/close --foo", "" ]
	] ) {
		const [ arg ] = shlexSplit( substituteWin( { title: value }, title, template, true ) );
		assert.ok( !arg.startsWith( "/" ), `Placeholder in switch name: ${template} ${value}` );
	}

	assert.deepEqual(
		shlexSplit( substituteWin( { title: "x" }, title, "/title={title} /play", true ) ),
		[ "/title=x", "/play" ],
		"Keeps values after the equals sign and switches of the template"
	);
	assert.deepEqual(
		shlexSplit( substituteOther( { title: "x" }, title, "/tmp/{title}.log {title}", true ) ),
		[ "/tmp/x.log", "x" ],
		"Keeps paths on other platforms"
	);

});


test( "Default player templates pass the option name guard", assert => {

	const substituteWin = getSubstituteWin();
	const substitutions = [ "name", "game", "status" ]
		.map( name => new Substitution( name, name ) );
	const templates = [];
	for ( const { params } of Object.values( playersConfig ) ) {
		for ( const { args } of params ) {
			const platformArgs = typeof args === "string" ? [ args ] : Object.values( args || {} );
			for ( const template of platformArgs ) {
				if ( typeof template === "string" && template.includes( "{" ) ) {
					templates.push( template );
				}
			}
		}
	}
	assert.ok( templates.length >= 3, "Finds the default templates with placeholders" );

	for ( const template of templates ) {
		for ( const value of [ "a", "" ] ) {
			const context = { name: value, game: value, status: value };
			for ( const fn of [ substitute, substituteWin ] ) {
				assert.deepEqual(
					shlexSplit( fn( context, substitutions, template, true ) ),
					shlexSplit( fn( context, substitutions, template ) ),
					`${template}: "${value}"`
				);
			}
		}
	}

});
