import Controller from "@ember/controller";
import { computed } from "@ember/object";
import { htmlSafe } from "@ember/string";
import sanitizeHtml from "utils/sanitizeHtml";


export default Controller.extend({
	info: computed( "model.info", function() {
		return htmlSafe( sanitizeHtml( this.model.info ) );
	})
});
