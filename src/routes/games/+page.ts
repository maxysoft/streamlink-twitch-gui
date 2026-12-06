import { listing, topGames, whenLoggedIn } from "../../lib/content/data";

export const load = async () => ({ list: await whenLoggedIn(() => listing(topGames())) });
