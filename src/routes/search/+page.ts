import { GAMES_PAGE, listing, searchChannelItems, searchGames, whenLoggedIn } from "../../lib/content/data";
import { searchParams } from "../../lib/content/search";
import type { PageLoad } from "./$types";

const GAMES_PREVIEW = 12;

export const load: PageLoad = async ({ url }) => {
	const { query, filter } = searchParams(url);
	const result = await whenLoggedIn(async () => {
		const [games, channels] = await Promise.all([
			query && filter !== "channels" ? listing(searchGames(query, filter === "all" ? GAMES_PREVIEW : GAMES_PAGE)) : null,
			query && filter !== "games" ? listing(searchChannelItems(query)) : null,
		]);
		return { games, channels };
	});
	return { query, filter, result };
};
