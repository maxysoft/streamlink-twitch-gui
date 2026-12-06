import { module, test } from "qunit";
import { setupRenderingTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import { render, triggerEvent } from "@ember/test-helpers";
import hbs from "htmlbars-inline-precompile";
import sinon from "sinon";

import Service from "@ember/service";

import SelectableTextComponent from "ui/components/selectable-text/component";


module( "ui/components/selectable-text", function( hooks ) {
	setupRenderingTest( hooks, {
		resolver: buildResolver({
			SelectableTextComponent
		})
	});

	hooks.beforeEach(function() {
		this.contextMenuStub = sinon.stub();
		this.clipboardSetStub = sinon.stub();
		this.owner.register( "service:nwjs", Service.extend({
			contextMenu: this.contextMenuStub,
			clipboard: {
				set: this.clipboardSetStub
			}
		}) );
	});

	hooks.afterEach(function() {
		window.getSelection().removeAllRanges();
	});


	test( "Copy selection", async function( assert ) {
		await render( hbs`{{#selectable-text class="foo"}}bar{{/selectable-text}}` );
		const element = this.element.querySelector( ".foo" );

		const range = document.createRange();
		range.selectNodeContents( element );
		window.getSelection().removeAllRanges();
		window.getSelection().addRange( range );

		await triggerEvent( element, "contextmenu" );
		assert.ok( this.contextMenuStub.calledOnce, "Opens the context menu" );

		const [ [ , [ item ] ] ] = this.contextMenuStub.args;
		assert.propEqual( item.label, [ "contextmenu.copy-selection" ], "Has a copy item" );
		assert.ok( item.enabled, "Copy item is enabled" );

		item.click();
		assert.ok( this.clipboardSetStub.calledOnceWithExactly( "bar" ), "Copies the selection" );
	});
});
