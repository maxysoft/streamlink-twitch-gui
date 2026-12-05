import { module, test } from "qunit";

import sanitizeHtml from "utils/sanitizeHtml";


module( "utils/sanitizeHtml", function() {
	test( "Invalid input", function( assert ) {
		assert.strictEqual( sanitizeHtml( undefined ), "", "Undefined" );
		assert.strictEqual( sanitizeHtml( null ), "", "Null" );
		assert.strictEqual( sanitizeHtml( "" ), "", "Empty string" );
		assert.strictEqual( sanitizeHtml( {} ), "", "Object" );
	});

	test( "Allowed markup", function( assert ) {
		assert.strictEqual(
			sanitizeHtml(
				"<p>a<br>b <b>c</b> <i>d</i> <strong>e</strong> <em>f</em> <u>g</u></p>"
				+ "<ul><li>h</li></ul><ol><li>i</li></ol>"
			),
			"<p>a<br>b <b>c</b> <i>d</i> <strong>e</strong> <em>f</em> <u>g</u></p>"
			+ "<ul><li>h</li></ul><ol><li>i</li></ol>",
			"Keeps allowed elements"
		);
		assert.strictEqual(
			sanitizeHtml( "<p class=\"x\" style=\"color:red\" onclick=\"alert(1)\">a</p>" ),
			"<p>a</p>",
			"Drops all attributes"
		);
		assert.strictEqual(
			sanitizeHtml( "<div><span>a</span> <h1>b</h1></div>" ),
			"a b",
			"Unwraps other elements"
		);
		assert.strictEqual(
			sanitizeHtml( "1 < 2 & 3 > 2 \"'" ),
			"1 &#60; 2 &#38; 3 &#62; 2 &#34;&#39;",
			"Escapes text"
		);
		assert.strictEqual( sanitizeHtml( "a<!-- b -->c" ), "ac", "Drops comments" );
	});

	test( "Links", function( assert ) {
		assert.strictEqual(
			sanitizeHtml( "<a href=\"https://foo.bar/baz?a=1&amp;b=2\" target=\"_blank\">a</a>" ),
			"<a href=\"https://foo.bar/baz?a=1&#38;b=2\">a</a>",
			"Keeps https links and only their href attribute"
		);
		assert.strictEqual(
			sanitizeHtml( "<a href=\"http://foo.bar/\" rel=\"opener\" onclick=\"alert(1)\">a</a>" ),
			"<a href=\"http://foo.bar/\">a</a>",
			"Keeps http links"
		);
		for ( const href of [
			"javascript:alert(1)",
			"JaVaScRiPt:alert(1)",
			"&#106;avascript:alert(1)",
			"&#x6A;avascript&colon;alert(1)",
			" \n\tjavascript:alert(1)",
			"java\tscript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			"vbscript:alert(1)",
			"file:///etc/passwd",
			"/relative",
			"//foo.bar/",
			""
		] ) {
			assert.strictEqual(
				sanitizeHtml( `<a href="${href}">a</a>` ),
				"a",
				`Unwraps links with invalid href: ${href}`
			);
		}
		assert.strictEqual( sanitizeHtml( "<a>a</a>" ), "a", "Unwraps links without href" );
		assert.strictEqual(
			sanitizeHtml( "<a href=\"https://foo.bar/\"\" onmouseover=\"alert(1)\">a</a>" ),
			"<a href=\"https://foo.bar/\">a</a>",
			"Attribute quote breaking"
		);
		assert.strictEqual(
			sanitizeHtml( "<a href='https://foo.bar/\"><img src=x onerror=alert(1)>'>a</a>" ),
			"<a href=\"https://foo.bar/%22%3E%3Cimg%20src=x%20onerror=alert(1)%3E\">a</a>",
			"Encodes quotes in href"
		);
	});

	test( "XSS vectors", function( assert ) {
		assert.strictEqual( sanitizeHtml( "<img src=x onerror=alert(1)>a" ), "a", "img onerror" );
		assert.strictEqual( sanitizeHtml( "<svg onload=alert(1)><a>b</a></svg>a" ), "a", "svg" );
		assert.strictEqual( sanitizeHtml( "<math><mi>b</mi></math>a" ), "a", "math" );
		assert.strictEqual( sanitizeHtml( "<script>alert(1)</script>a" ), "a", "script" );
		assert.strictEqual(
			sanitizeHtml( "<p><b><script>alert(1)</script></b></p>" ),
			"<p><b></b></p>",
			"Nested script"
		);
		assert.strictEqual(
			sanitizeHtml( "<scr<script>ipt>alert(1)</script>" ),
			"ipt&#62;alert(1)",
			"Split script tag"
		);
		assert.strictEqual(
			sanitizeHtml( "<style>*{}</style><iframe src=\"https://foo\"></iframe>a" ),
			"a",
			"style and iframe"
		);
		assert.strictEqual(
			sanitizeHtml( "<object data=x></object><embed src=x><template><b>b</b></template>a" ),
			"a",
			"object, embed and template"
		);
		assert.strictEqual(
			sanitizeHtml(
				"<form action=\"https://foo\"><input name=x><button>b</button></form>"
				+ "<meta http-equiv=\"refresh\" content=\"0;url=https://foo\">"
				+ "<base href=\"https://foo/\">a"
			),
			"ba",
			"form, meta and base"
		);
		assert.strictEqual(
			sanitizeHtml( "<textarea><img src=x onerror=alert(1)></textarea>" ),
			"&#60;img src=x onerror=alert(1)&#62;",
			"Raw text content stays text"
		);
		assert.strictEqual(
			sanitizeHtml(
				"<noscript><p title=\"</noscript><img src=x onerror=alert(1)>\"></p></noscript>"
			),
			"<p></p>",
			"noscript mutation"
		);
	});

	test( "DOM clobbering", function( assert ) {
		assert.strictEqual(
			sanitizeHtml( "<img name=\"body\"><img name=\"body\"><p>a</p>" ),
			"<p>a</p>",
			"Clobbered body collection"
		);
		assert.strictEqual(
			sanitizeHtml( "<img name=\"body\"><p>a</p>" ),
			"<p>a</p>",
			"Clobbered body element"
		);
		assert.strictEqual(
			sanitizeHtml(
				"<form><input name=\"childNodes\">a<input name=\"localName\"></form><b>b</b>"
			),
			"a<b>b</b>",
			"Clobbered form properties"
		);
	});
});
