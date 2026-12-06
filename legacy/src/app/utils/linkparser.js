import { isTld } from "global-tld-list";
import { domainToUnicode } from "url";


const reHostname = "[a-z0-9\u00C0-\uFFFF-]";
const rePunycodeLabel = /^xn--/i;
const reHost = `${reHostname}+(?:\\.${reHostname}+)*`;

const reURL = new RegExp([
	// boundary (no look-behind)
	"(^|(?:^|\\s)[^a-z]?)",
	// scheme
	"(https?:\\/\\/)?",
	// netloc
	`(${reHost}\\.(${reHostname}{2,})\\.?(?::\\d{2,5})?)`,
	// path
	"(\\/\\S*)?",
	// boundary
	"(\\W|\\s|$)"
].join( "" ), "igm" );

function labelToUnicode( label ) {
	if ( !rePunycodeLabel.test( label ) ) { return label; }
	const decoded = domainToUnicode( label );
	// domainToUnicode returns invalid labels unchanged
	if ( !decoded || rePunycodeLabel.test( decoded ) ) {
		throw new Error( "Invalid punycode label" );
	}

	return decoded;
}

function fnURL( _, __, scheme, netloc, tld, path ) {
	if ( !isTld( tld ) ) { return; }

	let textNetloc;
	try {
		textNetloc = netloc.split( "." ).map( labelToUnicode ).join( "." );
	} catch ( e ) {
		return;
	}

	scheme = scheme || "";
	path = path || "";

	// assume implicit https protocol
	const urlScheme = scheme ? scheme : "https://";
	// hide https protocol in link text
	const textScheme = scheme === "https://" ? "" : scheme;

	return {
		url : `${urlScheme}${netloc}${path}`,
		text: `${textScheme}${textNetloc}${path}`
	};
}


const reX = new RegExp([
	// boundary (no look-behind)
	"(^|\\W)",
	// username
	"@(\\w{1,15})",
	// boundary
	"(\\W|$)"
].join( "" ), "igm" );

function fnX( _, __, user ) {
	return {
		url : `https://x.com/${user}`,
		text: `@${user}`
	};
}


const reSubreddit = new RegExp([
	// boundary (no look-behind)
	"(^|\\W)",
	// optional reddit URL
	`(?:https?://(?:${reHostname}+\\.)*reddit\\.com)?`,
	// subreddit
	"/r/([\\w-]+)/?",
	// boundary
	"([^\\w/-]|$)"
].join( "" ), "igm" );

function fnSubreddit( _, __, subreddit ) {
	return {
		url : `https://www.reddit.com/r/${subreddit}`,
		text: `/r/${subreddit}`
	};
}


const reRedditUser = new RegExp([
	// boundary (no look-behind)
	"(^|\\W)",
	// optional reddit URL
	`(?:https?://(?:${reHostname}+\\.)*reddit\\.com)?`,
	// user
	"/u(?:ser)?/([\\w-]+)/?",
	// boundary
	"([^\\w/-]|$)"
].join( "" ), "igm" );

function fnRedditUser( _, __, user ) {
	return {
		url : `https://www.reddit.com/u/${user}`,
		text: `/u/${user}`
	};
}


export const parsers = {
	subreddit: {
		re: reSubreddit,
		fn: fnSubreddit
	},
	reddituser: {
		re: reRedditUser,
		fn: fnRedditUser
	},
	url: {
		re: reURL,
		fn: fnURL
	},
	x: {
		re: reX,
		fn: fnX
	}
};


const kParsers = Object.keys( parsers );


export function parseString( string ) {
	if ( typeof string !== "string" ) {
		string = string instanceof Object
			? string.toString()
			: "";
	}

	let texts = [ string ];
	let links = [];

	// do this for each existing expression
	kParsers.forEach(function( key ) {
		let item = parsers[ key ];
		let re = item.re;
		let fn = item.fn;
		let match, linkObj, length;

		// iterate through all text elements
		// length will increase on each match by one
		for ( let current, i = 0; i < texts.length; i++ ) {
			current = texts[ i ];
			// reset the lastIndex of the regexp, so it can match multiple times on new strings
			re.lastIndex = 0;

			// find the first match which the parser function accepts
			while ( ( match = re.exec( current ) ) && !( linkObj = fn( ...match ) ) ) {
				// the next match may need the trailing boundary of the rejected one
				re.lastIndex -= match[ match.length - 1 ].length;
			}
			if ( !match ) {
				continue;
			}

			// update the current text item:
			// everything from the beginning to the match index (including the "lookbehind")
			length = match.index + match[ 1 ].length;
			texts[ i ] = current.slice( 0, length );

			// create a new text item after the current position:
			// everything from the match ending (including the "lookahead") to the string end
			length = match[ match.length - 1 ].length;
			texts.splice( i + 1, 0, current.slice( re.lastIndex - length ) );

			// insert the linkObj after the current position
			links.splice( i, 0, linkObj );
		}
	});

	return {
		texts,
		links
	};
}
