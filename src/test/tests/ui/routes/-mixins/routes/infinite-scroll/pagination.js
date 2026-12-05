import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import { A } from "@ember/array";
import { default as EmberObject, set } from "@ember/object";
import Route from "@ember/routing/route";

import PaginationMixin from "ui/routes/-mixins/routes/infinite-scroll/pagination";


module( "ui/routes/-mixins/routes/infinite-scroll/pagination", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver()
	});

	test( "Stale responses after refresh", async function( assert ) {
		const queries = [];
		const queryStub = sinon.stub().callsFake( () => new Promise( resolve =>
			queries.push( resolve )
		) );
		const response = ( cursor, ...values ) => {
			const records = A( values.map( value => ({ value }) ) );
			set( records, "meta", { pagination: { cursor } } );
			return records;
		};

		const controller = EmberObject.create();
		const route = Route.extend({
			setupController( controller, model ) {
				set( this, "controller", controller );
				set( controller, "model", model );
			}
		}).extend( PaginationMixin, {
			modelName: "foo",
			store: { query: queryStub },
			calcFetchSize: () => 2
		}).create();

		let model;
		await route.beforeModel();
		model = route.model();
		queries[0]( response( "c1", 1, 2 ) );
		route.setupController( controller, await model );
		assert.strictEqual( route.paginationCursor, "c1", "Sets the cursor" );

		const stale = route.send( "willFetchContent", true );
		assert.ok( queryStub.calledWith( "foo", { first: 2, after: "c1" } ), "Queries next page" );

		// refresh
		await route.beforeModel();
		model = route.model();
		queries[2]( response( "c2", 3, 4 ) );
		route.setupController( controller, await model );

		queries[1]( response( undefined, 5 ) );
		await stale;
		assert.strictEqual( route.paginationCursor, "c2", "Keeps the cursor of the new model" );
		assert.strictEqual( controller.hasFetchedAll, false, "Keeps hasFetchedAll" );
	});
});
