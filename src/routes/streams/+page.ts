import { listing, topStreams, whenLoggedIn } from "../../lib/content/data";
import { languageFilter } from "../../lib/content/format";
import { settings } from "../../lib/settings/index.svelte";

export const load = async () => ({
	list: await whenLoggedIn(() => listing(topStreams(languageFilter(settings.streams)))),
});
