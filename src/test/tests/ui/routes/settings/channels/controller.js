import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import { A } from "@ember/array";
import { default as EmberObject, set } from "@ember/object";

import settingsChannelsControllerInjector
	from "inject-loader?utils/Logger!ui/routes/settings/channels/controller";


module( "ui/routes/settings/channels/controller", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver()
	});

	hooks.beforeEach(function() {
		const logErrorStub = this.logErrorStub = sinon.stub();
		const { default: SettingsChannelsController } = settingsChannelsControllerInjector({
			"utils/Logger": class {
				constructor() {
					this.logError = logErrorStub;
				}
			}
		});

		const [ foo, bar, baz ] = [ "foo", "bar", "baz" ].map( id => ({
			settings: EmberObject.create({
				id,
				isDeleted: false,
				destroyRecord: sinon.stub(),
				rollbackAttributes: sinon.stub()
			})
		}) );
		this.items = { foo, bar, baz };
		this.controller = SettingsChannelsController.create({
			model: A([ foo, bar ]),
			all: A([ foo, bar, baz ])
		});
		this.ids = list => list.map( item => item.settings.id );
	});


	test( "Erase", async function( assert ) {
		const { controller, items: { bar } } = this;
		set( controller, "filter", "ba" );
		assert.propEqual( this.ids( controller.modelFiltered ), [ "bar", "baz" ], "Filters all" );

		const promise = Promise.resolve();
		bar.settings.destroyRecord.returns( promise );
		controller.send( "erase", bar );
		await promise;

		assert.ok( bar.settings.destroyRecord.calledOnce, "Destroys the record" );
		assert.propEqual( this.ids( controller.model ), [ "foo" ], "Removes item from model" );
		assert.propEqual( this.ids( controller.all ), [ "foo", "baz" ], "Removes item from all" );
		assert.propEqual( this.ids( controller.modelFiltered ), [ "baz" ], "Updates filter" );
	});

	test( "Erase failure", async function( assert ) {
		const { controller, items: { bar } } = this;
		const error = new Error( "fail" );
		const promise = Promise.reject( error );
		bar.settings.destroyRecord.returns( promise );
		controller.send( "erase", bar );
		await promise.catch( () => {} );

		assert.ok( bar.settings.rollbackAttributes.calledOnce, "Rolls back the record" );
		assert.ok( this.logErrorStub.calledOnceWithExactly( error ), "Logs the error" );
		assert.propEqual( this.ids( controller.model ), [ "foo", "bar" ], "Keeps item in model" );
		assert.propEqual( this.ids( controller.all ), [ "foo", "bar", "baz" ], "Keeps all" );
	});
});
