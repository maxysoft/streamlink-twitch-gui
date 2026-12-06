import { module, test } from "qunit";
import { setupTest } from "ember-qunit";
import { buildResolver } from "test-utils";
import sinon from "sinon";

import Service from "@ember/service";

import teamMembersRouteInjector from "inject-loader?utils/preload!ui/routes/team/members/route";


module( "ui/routes/team/members/route", function( hooks ) {
	setupTest( hooks, {
		resolver: buildResolver({
			AuthService: Service.extend()
		})
	});

	test( "Skips team members which fail to load", async function( assert ) {
		const { default: TeamMembersRoute } = teamMembersRouteInjector({
			"utils/preload": async data => data
		});
		const userA = { id: "1", stream: { promise: Promise.resolve() } };
		const userC = { id: "3", stream: { promise: Promise.resolve() } };
		const users = { 1: userA, 3: userC };
		const findRecordStub = sinon.stub().callsFake( async ( type, id ) => {
			if ( id === "2" ) {
				throw new Error( "fail" );
			}
			return type === "twitch-user" ? users[ id ] : {};
		});

		this.owner.register( "route:team/members", TeamMembersRoute );
		const route = this.owner.lookup( "route:team/members" );
		route.setProperties({
			store: { findRecord: findRecordStub },
			limit: 10,
			modelFor: () => ({ users: [ "1", "2", "3" ] })
		});

		assert.deepEqual( await route.model(), [ userA, userC ], "Only returns loaded users" );
	});
});
