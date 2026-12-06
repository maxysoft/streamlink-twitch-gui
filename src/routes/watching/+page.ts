import { whenLoggedIn } from "../../lib/content/data";
import { streams } from "../../lib/streaming/index.svelte";
import { getStreamsByLogin, type TwitchStream } from "../../lib/twitch/client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ depends }) => {
	depends("app:watching");
	const logins = streams.map((session) => session.request.channel).sort();
	return {
		logins: logins.join(),
		live: logins.length ? await whenLoggedIn(() => getStreamsByLogin(logins).catch((): TwitchStream[] => [])) : null,
	};
};
