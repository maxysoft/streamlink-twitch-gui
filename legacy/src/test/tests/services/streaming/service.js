import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import { default as EmberObject, set } from "@ember/object";
import Evented from "@ember/object/evented";
import Service from "@ember/service";

import streamingServiceInjector
// eslint-disable-next-line max-len
	from "inject-loader?./logger&./cache&./player/resolve&./provider/resolve&./launch&nwjs/Window!services/streaming/service";


const flush = () => new Promise( resolve => process.nextTick( resolve ) );


module( "services/streaming/service", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver()
	});

	hooks.beforeEach(function() {
		this.clock = sinon.useFakeTimers({
			toNotFake: [ "nextTick", "queueMicrotask" ],
			global: window
		});

		this.launchStub = sinon.stub();
		this.nextLaunch = () => new Promise( resolve => {
			this.launchStub.callsFake( ( stream, provider, player, onSuccess ) =>
				new Promise( end => resolve({ onSuccess, end }) )
			);
		});
		this.openChatStub = sinon.stub().resolves();
		this.closeModalStub = sinon.stub();
		this.reloadStub = sinon.stub().resolves();

		this.owner.register( "service:store", Service.extend() );
		this.owner.register( "service:chat", Service.extend({
			openChat: this.openChatStub
		}) );
		this.owner.register( "service:modal", Service.extend({
			closeModal: this.closeModalStub,
			hasModal() {
				return true;
			}
		}) );
		this.owner.register( "service:settings", Service.extend( Evented, {
			content: {
				streaming: {
					toJSON() {
						return {};
					}
				},
				streams: {
					modal_close_launch: false,
					modal_close_end: false,
					chat_open_context: false
				},
				gui: {
					minimize: 0,
					restore: 0
				}
			}
		}) );

		const { default: StreamingService } = streamingServiceInjector({
			"./logger": {
				logDebug: sinon.stub().resolves(),
				logError: sinon.stub().resolves()
			},
			"./cache": {
				clearCache() {}
			},
			"./player/resolve": sinon.stub().resolves( {} ),
			"./provider/resolve": sinon.stub().resolves( {} ),
			"./launch": this.launchStub,
			"nwjs/Window": {
				setShowInTaskbar() {},
				setMinimized() {},
				setVisibility() {}
			}
		});
		this.owner.register( "service:streaming", StreamingService );
		this.service = this.owner.lookup( "service:streaming" );

		this.stream = EmberObject.create({
			isWatching: false,
			chat_open: true,
			strictQuality: false,
			error: null,
			stream: {
				user_login: "foo",
				reload: this.reloadStub
			},
			toJSON() {
				return {};
			}
		});
	});

	hooks.afterEach(function() {
		this.clock.restore();
	});


	test( "Quality changes", async function( assert ) {
		this.service.settings.content.streams.modal_close_launch = true;
		const guiHideSpy = sinon.spy( this.service, "guiHide" );
		const launched = this.nextLaunch();
		const promise = this.service.launchStream( this.stream, true );
		const { onSuccess, end } = await launched;

		onSuccess();
		await flush();
		assert.ok( this.stream.isWatching, "Is watching" );
		assert.strictEqual( this.reloadStub.callCount, 1, "Refreshes the stream" );
		assert.strictEqual( this.openChatStub.callCount, 1, "Opens the chat" );
		assert.strictEqual( this.closeModalStub.callCount, 1, "Closes the modal" );
		assert.strictEqual( guiHideSpy.callCount, 1, "Hides the GUI" );

		set( this.stream, "isWatching", false );
		onSuccess();
		await flush();
		assert.ok( this.stream.isWatching, "Is watching again after a quality change" );
		assert.strictEqual( this.reloadStub.callCount, 1, "Doesn't start another refresh chain" );
		assert.strictEqual( this.openChatStub.callCount, 1, "Doesn't open the chat again" );
		assert.strictEqual( this.closeModalStub.callCount, 2, "Closes the modal again" );
		assert.strictEqual( guiHideSpy.callCount, 2, "Hides the GUI again" );

		end();
		await promise;
	});


	test( "Player start after the end", async function( assert ) {
		const launched = this.nextLaunch();
		const promise = this.service.launchStream( this.stream, true );
		const { onSuccess, end } = await launched;
		end();
		await promise;

		onSuccess();
		await flush();
		assert.notOk( this.stream.isWatching, "Doesn't set the watching state" );
		assert.notOk( this.reloadStub.called, "Doesn't refresh the stream" );
		assert.notOk( this.openChatStub.called, "Doesn't open the chat" );
	});


	test( "Refresh interval", async function( assert ) {
		const launched = this.nextLaunch();
		const promise = this.service.launchStream( this.stream );
		const { onSuccess, end } = await launched;
		onSuccess();
		await flush();
		end();
		await promise;
		assert.strictEqual( this.reloadStub.callCount, 1, "Refreshes the stream" );

		set( this.stream, "isWatching", false );
		const relaunched = this.nextLaunch();
		const promiseTwo = this.service.launchStream( this.stream );
		const { onSuccess: onSuccessTwo, end: endTwo } = await relaunched;
		onSuccessTwo();
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 2, "Refreshes the restarted stream" );

		this.clock.tick( 60000 );
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 3, "Refreshes once per interval" );

		endTwo();
		await promiseTwo;
		this.clock.tick( 180000 );
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 3, "Stops refreshing after the end" );
	});


	test( "Refresh failures", async function( assert ) {
		this.reloadStub.rejects( new Error( "fail" ) );

		const launched = this.nextLaunch();
		const promise = this.service.launchStream( this.stream, false );
		const { onSuccess, end } = await launched;

		onSuccess();
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 3, "Tries to refresh 3 times" );
		assert.notOk( this.openChatStub.called, "Doesn't open the chat" );

		this.clock.tick( 60000 );
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 6, "Queues a refresh after failures" );

		end();
		await promise;
	});


	test( "Concurrent launches", async function( assert ) {
		const launched = this.nextLaunch();
		const promiseOne = this.service.launchStream( this.stream );
		let secondDone = false;
		this.service.launchStream( this.stream ).then( () => { secondDone = true; } );
		const { end } = await launched;
		await flush();
		assert.strictEqual( this.launchStub.callCount, 1, "Launches only once" );
		assert.ok( secondDone, "Ignores the second launch" );

		end();
		await promiseOne;

		const relaunched = this.nextLaunch();
		const promiseThree = this.service.launchStream( this.stream );
		const { onSuccess, end: endThree } = await relaunched;
		assert.strictEqual( this.launchStub.callCount, 2, "Launches again after the end" );

		onSuccess();
		await flush();
		assert.strictEqual( this.reloadStub.callCount, 1, "Refreshes the relaunched stream" );

		endThree();
		await promiseThree;
	});
});
