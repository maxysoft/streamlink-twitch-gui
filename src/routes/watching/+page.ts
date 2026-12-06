import { whenLoggedIn } from "../../lib/content/data";
import { streams } from "../../lib/streaming/index.svelte";
import { getStreamsByLogin, type TwitchStream } from "../../lib/twitch/client";

export const load = async () => {
	const logins = streams.map((session) => session.request.channel);
	return {
		live: logins.length ? await whenLoggedIn(() => getStreamsByLogin(logins).catch((): TwitchStream[] => [])) : null,
	};
};
