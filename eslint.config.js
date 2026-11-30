const js = require( "@eslint/js" );
const babelParser = require( "@babel/eslint-parser" );
const globals = require( "globals" );


module.exports = [
	js.configs.recommended,
	{
		linterOptions: {
			reportUnusedDisableDirectives: "off"
		},

		languageOptions: {
			parser: babelParser,
			parserOptions: {
				requireConfigFile: false,
				ecmaFeatures: {
					legacyDecorators: true
				}
			},
			ecmaVersion: 2017,
			sourceType: "module",
			globals: {
				...globals.browser,
				...globals.node,
				...globals.commonjs
			}
		},

		rules: {
			"no-extra-semi": "error",
			"no-inner-declarations": [ "error", "functions", {
				"blockScopedFunctions": "disallow"
			}],
			"no-unused-vars": [ "error", {
				"caughtErrors": "none"
			}],

			"no-empty": "off",
			"no-mixed-spaces-and-tabs": "off",

			"indent": "off",
			"indent-legacy": [ "error", "tab", {
				"SwitchCase": 1
			}],
			"linebreak-style": [ "error", "unix" ],
			"max-len": [ "error", 100, {
				"tabWidth": 4,
				"ignoreUrls": true
			}],
			"no-trailing-spaces": "error",
			"eol-last": "error",

			"block-spacing": [ "error", "always" ],
			"keyword-spacing": [ "error", {
				"before": true,
				"after": true
			}],
			"space-before-blocks": [ "error", "always" ],
			"brace-style": [ "error", "1tbs", {
				"allowSingleLine": true
			}],
			"curly": [ "error", "all" ],
			"guard-for-in": "warn",

			"semi": "error",
			"no-sequences": "error",
			"no-var": "error",
			"no-redeclare": [ "error", { "builtinGlobals": true } ],
			"no-useless-escape": "off",
			"quotes": [ "error", "double" ],
			"prefer-template": "error",
			"comma-style": [ "error", "last" ],
			"comma-dangle": [ "error", "never" ],

			"dot-location": [ "error", "property" ],
			"operator-linebreak": [ "error", "before" ],

			"eqeqeq": "error",
			"max-depth": [ "error", { "max": 4 } ],

			"new-cap": [ "error", {
				"capIsNew": false,
				"properties": false
			}],
			"new-parens": "error",

			"no-console": "error"
		}
	}
];
