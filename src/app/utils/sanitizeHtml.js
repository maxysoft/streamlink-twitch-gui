const NS_HTML = "http://www.w3.org/1999/xhtml";

const ALLOWED = new Set([ "p", "br", "b", "i", "strong", "em", "u", "ul", "ol", "li", "a" ]);
const DROPPED = new Set([
	"script",
	"style",
	"iframe",
	"object",
	"embed",
	"svg",
	"math",
	"template"
]);

const reEscape = /[&<>"']/g;
const escape = str => str.replace( reEscape, c => `&#${c.charCodeAt( 0 )};` );


function getHref( element ) {
	try {
		const url = new URL( element.getAttribute( "href" ) );
		if ( url.protocol === "http:" || url.protocol === "https:" ) {
			return url.href;
		}
	} catch ( e ) {}
}

function sanitizeChildren( parent ) {
	let html = "";
	for ( const node of parent.childNodes ) {
		if ( node.nodeType === Node.TEXT_NODE ) {
			html += escape( node.data );
			continue;
		}
		if ( node.nodeType !== Node.ELEMENT_NODE || DROPPED.has( node.localName ) ) {
			continue;
		}

		const children = sanitizeChildren( node );
		const name = node.localName;
		if ( node.namespaceURI !== NS_HTML || !ALLOWED.has( name ) ) {
			html += children;
		} else if ( name === "br" ) {
			html += "<br>";
		} else if ( name !== "a" ) {
			html += `<${name}>${children}</${name}>`;
		} else {
			const href = getHref( node );
			html += href ? `<a href="${escape( href )}">${children}</a>` : children;
		}
	}

	return html;
}


/**
 * Parse untrusted HTML in an inert document and rebuild it from an allowlist
 * @param {string} html
 * @returns {string}
 */
export default function sanitizeHtml( html ) {
	if ( typeof html !== "string" || !html ) { return ""; }

	const doc = new DOMParser().parseFromString( html, "text/html" );

	return sanitizeChildren( doc.body );
}
