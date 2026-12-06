import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import { run } from "@ember/runloop";

import QuickBarComponent from "ui/components/quick/quick-bar/component";


module( "ui/components/quick/quick-bar", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver({
			QuickBarComponent
		})
	});

	hooks.beforeEach(function() {
		this.fakeTimer = sinon.useFakeTimers({
			toFake: [ "Date", "setTimeout", "clearTimeout" ],
			global: window
		});
	});

	hooks.afterEach(function() {
		this.fakeTimer.restore();
	});


	test( "Close delay", function( assert ) {
		const component = this.owner.factoryFor( "component:quick-bar" ).create();

		run( () => component.trigger( "mouseEnter" ) );
		assert.ok( component.isOpened, "Opens on mouseenter" );

		run( () => component.trigger( "mouseLeave" ) );
		this.fakeTimer.tick( 999 );
		assert.ok( component.isOpened, "Stays opened before the delay has passed" );
		this.fakeTimer.tick( 1 );
		assert.notOk( component.isOpened, "Closes after the delay" );

		run( () => component.trigger( "mouseEnter" ) );
		run( () => component.trigger( "mouseLeave" ) );
		this.fakeTimer.tick( 500 );
		run( () => component.trigger( "mouseEnter" ) );
		this.fakeTimer.tick( 1000 );
		assert.ok( component.isOpened, "Re-entering cancels closing" );

		run( () => component.destroy() );
	});
});
