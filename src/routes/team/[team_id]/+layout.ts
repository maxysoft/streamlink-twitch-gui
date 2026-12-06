import { error } from "@sveltejs/kit";
import { whenLoggedIn } from "../../../lib/content/data";
import { getTeam } from "../../../lib/twitch/client";
import type { LayoutLoad } from "./$types";

export const load: LayoutLoad = async ({ params }) => ({
	team: await whenLoggedIn(async () => (await getTeam(params.team_id)) ?? error(404, "Team not found")),
});
