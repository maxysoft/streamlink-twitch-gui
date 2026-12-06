import { listing, topStreams, whenLoggedIn } from "../../../lib/content/data";
import { languageFilter } from "../../../lib/content/format";
import { settings } from "../../../lib/settings/index.svelte";
import { getGames } from "../../../lib/twitch/client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params }) => ({
	list: await whenLoggedIn(async () => {
		const [list, [game]] = await Promise.all([
			listing(topStreams(languageFilter(settings.streams), params.game_id)),
			getGames([params.game_id]),
		]);
		return { ...list, game };
	}),
});
