import Controller from "@ember/controller";
import { computed } from "@ember/object";
import { run } from "@ember/runloop";
import Logger from "utils/Logger";


const { logError } = new Logger( "SettingsChannels" );


const reFilter = /^\w+$/;


export default Controller.extend({
	filter: "",

	modelFiltered: computed( "model.[]", "all.[]", "filter", function() {
		const filter = this.filter.toLowerCase();
		if ( !reFilter.test( filter ) ) {
			return this.model;
		}

		return this.all.filter( item => item.settings.id
			.toLowerCase()
			.indexOf( filter ) !== -1
		);
	}),


	actions: {
		erase( modelItem ) {
			const { settings: settingsRecord } = modelItem;
			if ( settingsRecord.isDeleted ) { return; }

			const { model, all } = this;
			run( () => settingsRecord.destroyRecord() )
				.then( () => {
					model.removeObject( modelItem );
					all.removeObject( modelItem );
				}, error => {
					settingsRecord.rollbackAttributes();
					return logError( error );
				});
		}
	}
});
