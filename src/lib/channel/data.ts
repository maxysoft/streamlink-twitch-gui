import type { StreamRequest } from "../commands";
import { channelPath } from "../content/format";
import { isChannelId } from "../settings/channel";
import type { StreamSession } from "../streaming/index.svelte";
import type { TwitchStream } from "../twitch/client";

export type Watching = { session: StreamSession; stream: TwitchStream; live: boolean };

const LOGIN = /^\w{1,25}$/;

/** The 2.x channel route takes a user id or a login name; anything else never reaches Helix. */
export function channelParam(param: string): { id: string } | { login: string } | null {
	if (isChannelId(param)) return { id: param };
	return LOGIN.test(param) ? { login: param } : null;
}

export const canonicalPath = (pathname: string, id: string): string =>
	[channelPath(id), ...pathname.split("/").slice(3).filter(Boolean)].join("/");

/** Stands in for the Helix stream while logged out or once the channel went offline: it has no user id and no thumbnail. */
export const requestStream = (request: StreamRequest): TwitchStream => ({
	id: "",
	user_id: "",
	user_login: request.channel,
	user_name: request.name ?? request.channel,
	game_id: "",
	game_name: request.game ?? "",
	type: "live",
	title: request.title ?? "",
	viewer_count: Number(request.viewers) || 0,
	started_at: request.startedAt ?? "",
	language: "",
	thumbnail_url: "",
	is_mature: false,
});

/** No path for an all-digit login without a user id: the channel route would read it as the id of another channel. */
export const watchingPath = (stream: TwitchStream): string | null =>
	stream.user_id ? channelPath(stream.user_id) : isChannelId(stream.user_login) ? null : channelPath(stream.user_login);

/** Newest launch first: session ids grow with every launch. */
export function watchingList(sessions: readonly StreamSession[], live: readonly TwitchStream[]): Watching[] {
	const streams = new Map(live.map((stream) => [stream.user_login.toLowerCase(), stream]));
	return [...sessions]
		.sort((a, b) => b.id - a.id)
		.map((session) => {
			const stream = streams.get(session.request.channel.toLowerCase());
			return { session, stream: stream ?? requestStream(session.request), live: !!stream };
		});
}
