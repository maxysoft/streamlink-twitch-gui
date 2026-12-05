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


const getter = ( proto, name ) => Object.getOwnPropertyDescriptor( proto, name ).get;
const getBody = getter( Document.prototype, "body" );
const getChildNodes = getter( Node.prototype, "childNodes" );
const getNodeType = getter( Node.prototype, "nodeType" );
const getData = getter( CharacterData.prototype, "data" );
const getLocalName = getter( Element.prototype, "localName" );
const getNamespaceURI = getter( Element.prototype, "namespaceURI" );
const { getAttribute } = Element.prototype;


function getHref( element ) {
	try {
		const url = new URL( getAttribute.call( element, "href" ) );
		if ( url.protocol === "http:" || url.protocol === "https:" ) {
			return url.href;
		}
	} catch ( e ) {}
}

function sanitizeChildren( parent ) {
	let html = "";
	for ( const node of getChildNodes.call( parent ) ) {
		const type = getNodeType.call( node );
		if ( type === Node.TEXT_NODE ) {
			html += escape( getData.call( node ) );
			continue;
		}
		const name = type === Node.ELEMENT_NODE ? getLocalName.call( node ) : null;
		if ( !name || DROPPED.has( name ) ) {
			continue;
		}

		const children = sanitizeChildren( node );
		if ( getNamespaceURI.call( node ) !== NS_HTML || !ALLOWED.has( name ) ) {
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

	return sanitizeChildren( getBody.call( doc ) );
}
