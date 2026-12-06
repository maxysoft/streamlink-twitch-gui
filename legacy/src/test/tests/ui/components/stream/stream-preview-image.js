import { module, test } from "qunit";
import { setupRenderingTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import { render, triggerEvent } from "@ember/test-helpers";
import hbs from "htmlbars-inline-precompile";
import sinon from "sinon";

import Component from "@ember/component";
import Service from "@ember/service";

import {
	ATTR_STREAMS_CLICK_NOOP,
	ATTR_STREAMS_CLICK_CHAT,
	ATTR_STREAMS_CLICK_CHANNEL,
	ATTR_STREAMS_CLICK_SETTINGS
} from "data/models/settings/streams/fragment";
import StreamPreviewImageComponent from "ui/components/stream/stream-preview-image/component";


module( "ui/components/stream/stream-preview-image", function( hooks ) {
	setupRenderingTest( hooks, {
		resolver: buildResolver({
			StreamPreviewImageComponent,
			PreviewImageComponent: Component.extend()
		})
	});

	hooks.beforeEach(function() {
		this.startStreamStub = sinon.stub();
		this.openChatStub = sinon.stub();
		this.transitionToStub = sinon.stub();
		this.actionStub = sinon.stub();

		this.streamsSettings = {
			click_middle: ATTR_STREAMS_CLICK_CHAT,
			click_modify: ATTR_STREAMS_CLICK_SETTINGS
		};

		this.owner.register( "service:chat", Service.extend({
			openChat: this.openChatStub
		}) );
		this.owner.register( "service:nwjs", Service.extend() );
		this.owner.register( "service:router", Service.extend({
			transitionTo: this.transitionToStub
		}) );
		this.owner.register( "service:settings", Service.extend({
			content: {
				streams: this.streamsSettings
			}
		}) );
		this.owner.register( "service:streaming", Service.extend({
			model: [],
			startStream: this.startStreamStub
		}) );

		this.setProperties({
			stream: { id: "1", user_login: "foo" },
			clickable: true,
			onAction: this.actionStub
		});

		this.subject = async () => {
			await render( hbs`
				{{stream-preview-image stream=stream clickable=clickable action=(action onAction)}}
			` );

			return this.element.querySelector( ".preview" );
		};
	});


	test( "Left click", async function( assert ) {
		const element = await this.subject();

		await triggerEvent( element, "click", { button: 0 } );
		assert.ok(
			this.startStreamStub.calledOnceWithExactly( this.stream, undefined ),
			"Launches the stream"
		);
		assert.notOk( this.actionStub.called, "Doesn't call the action after dispatching" );

		this.streamsSettings.click_modify = ATTR_STREAMS_CLICK_CHAT;
		await triggerEvent( element, "click", { button: 0, ctrlKey: true } );
		assert.ok( this.openChatStub.calledOnceWithExactly( "foo" ), "Ctrl+click opens the chat" );

		this.streamsSettings.click_modify = ATTR_STREAMS_CLICK_SETTINGS;
		await triggerEvent( element, "click", { button: 0, metaKey: true } );
		assert.ok(
			this.transitionToStub.calledOnceWithExactly( "channel.settings", "1" ),
			"Meta+click opens the channel settings"
		);
		assert.ok( this.startStreamStub.calledOnce, "Modified clicks don't launch the stream" );
		assert.notOk( this.actionStub.called, "Never calls the action after dispatching" );
	});

	test( "Middle click", async function( assert ) {
		this.streamsSettings.click_middle = ATTR_STREAMS_CLICK_CHANNEL;
		const element = await this.subject();
		assert.ok(
			element.hasAttribute( "data-no-middleclick-scroll" ),
			"Disables middle click scrolling"
		);

		await triggerEvent( element, "mouseup", { button: 1 } );
		assert.ok(
			this.transitionToStub.calledOnceWithExactly( "channel", "1" ),
			"Opens the channel page"
		);
		assert.notOk( this.startStreamStub.called, "Doesn't launch the stream" );
	});

	test( "No action", async function( assert ) {
		this.streamsSettings.click_middle = ATTR_STREAMS_CLICK_NOOP;
		const element = await this.subject();
		assert.notOk(
			element.hasAttribute( "data-no-middleclick-scroll" ),
			"Allows middle click scrolling"
		);

		await triggerEvent( element, "mouseup", { button: 1 } );
		await triggerEvent( element, "click", { button: 2 } );
		this.set( "clickable", false );
		await triggerEvent( element, "click", { button: 0 } );

		assert.notOk( this.startStreamStub.called, "Doesn't launch the stream" );
		assert.notOk( this.openChatStub.called, "Doesn't open the chat" );
		assert.notOk( this.transitionToStub.called, "Doesn't transition" );
		assert.strictEqual( this.actionStub.callCount, 3, "Still calls the action" );
	});
});
