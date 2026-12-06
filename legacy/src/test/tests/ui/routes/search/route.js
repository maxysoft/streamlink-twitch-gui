import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import { A } from "@ember/array";
import { set } from "@ember/object";

import SearchRoute from "ui/routes/search/route";


module( "ui/routes/search/route", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver()
	});

	hooks.beforeEach(function() {
		const queries = this.queries = [];
		this.queryStub = sinon.stub().callsFake( () => new Promise( resolve =>
			queries.push( resolve )
		) );
		this.response = cursor => {
			const records = A();
			set( records, "meta", { pagination: { cursor } } );
			return records;
		};
		this.route = SearchRoute.extend({
			store: { query: this.queryStub },
			calcFetchSize: () => 2
		}).create({
			limit: 2
		});
	});


	const methods = { games: "fetchGames", channels: "fetchChannels" };
	for ( const [ filter, method ] of Object.entries( methods ) ) {
		test( `Stale ${filter} responses after a new search`, async function( assert ) {
			const { route, queries, response } = this;

			route.fetchGeneration++;
			const stale = route[ method ]({ filter, query: "foo" });

			// new search
			route.fetchGeneration++;
			route.paginationCursor = null;
			const current = route[ method ]({ filter, query: "bar" });

			queries[1]( response( "new" ) );
			await current;
			assert.strictEqual( route.paginationCursor, "new", "Sets the cursor" );

			queries[0]( response( "stale" ) );
			await stale;
			assert.strictEqual( route.paginationCursor, "new", "Keeps the new cursor" );
		});
	}
});
