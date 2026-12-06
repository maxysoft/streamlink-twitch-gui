import { listing } from "../../../../lib/content/data";
import { getChannelTeams } from "../../../../lib/twitch/client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
	const { channel } = await parent();
	return {
		list: channel ? await listing(async () => ({ items: await getChannelTeams(channel.user.id), cursor: null })) : null,
	};
};
