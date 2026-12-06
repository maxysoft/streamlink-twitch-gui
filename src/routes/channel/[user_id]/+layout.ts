import { error, redirect } from "@sveltejs/kit";
import { canonicalPath, channelParam } from "../../../lib/channel/data";
import { whenLoggedIn } from "../../../lib/content/data";
import { getChannels, getStreamsByUserId, getUsersById, getUsersByLogin, type TwitchStream } from "../../../lib/twitch/client";
import type { LayoutLoad } from "./$types";

const MISSING = "Channel not found";

export const load: LayoutLoad = async ({ params, url, untrack }) => ({
	channel: await whenLoggedIn(async () => {
		const param = channelParam(params.user_id) ?? error(404, MISSING);
		if ("login" in param) {
			const [found] = await getUsersByLogin([param.login]);
			// Untracked: a tracked pathname would reload the channel on every switch between its sub pages.
			redirect(307, canonicalPath(untrack(() => url.pathname), (found ?? error(404, MISSING)).id));
		}
		const [streams, users, channels] = await Promise.all([
			getStreamsByUserId([param.id]).catch((): TwitchStream[] => []),
			getUsersById([param.id]),
			getChannels([param.id]).catch(() => []),
		]);
		return { user: users[0] ?? error(404, MISSING), channel: channels[0], stream: streams[0] };
	}),
});
