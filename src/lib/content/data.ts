import { auth } from "../auth/index.svelte";
import {
	getChannels,
	getFollowedChannels,
	getFollowedStreams,
	getStreams,
	getStreamsByUserId,
	getTopGames,
	getUsersById,
	searchCategories,
	searchChannels,
	type Page,
	type TwitchChannel,
	type TwitchGame,
	type TwitchStream,
	type TwitchTeam,
	type TwitchUser,
} from "../twitch/client";
import type { Fetched, Loader } from "./pager";

export type StreamItem = { stream: TwitchStream; channel?: TwitchChannel };
export type ChannelItem = { user: TwitchUser; channel?: TwitchChannel; stream?: TwitchStream; followed_at?: string };
export type Listing<T> = { first: Fetched<T>; more: Loader<T> };

export const STREAMS_PAGE = 36;
export const GAMES_PAGE = 60;
export const CHANNELS_PAGE = 24;
const CHUNK = 100;

/** Null while logged out or while the startup login runs: the page then shows the sign-in hint and makes no Helix call. */
export const whenLoggedIn = <T>(load: (userId: string) => Promise<T>): Promise<T | null> =>
	auth.status === "loggedIn" && auth.user ? load(auth.user.id) : Promise.resolve(null);

export const listing = async <T>(more: Loader<T>): Promise<Listing<T>> => ({ first: await more(), more });

export const streamKey = (item: StreamItem): string => item.stream.user_id;
export const channelKey = (item: ChannelItem): string => item.user.id;
export const gameKey = (game: TwitchGame): string => game.id;
export const memberIds = (team: TwitchTeam): string[] =>
	(team.users ?? []).flatMap((user) => (typeof user?.user_id === "string" ? [user.user_id] : []));

const optional =<T>(request: Promise<T[]>): Promise<T[]> => request.catch(() => []);
const index = <T>(list: readonly T[], key: (item: T) => string) => new Map(list.map((item) => [key(item), item]));
const fetched = <T>(page: Page<unknown>, items: T[]): Fetched<T> => ({
	items,
	cursor: page.pagination?.cursor || null,
	total: page.total,
});

export async function streamItems(streams: readonly TwitchStream[]): Promise<StreamItem[]> {
	if (!streams.length) return [];
	const channels = index(await optional(getChannels(streams.map((stream) => stream.user_id))), (c) => c.broadcaster_id);
	return streams.map((stream) => ({ stream, channel: channels.get(stream.user_id) }));
}

export async function channelItems(ids: readonly string[], followed?: ReadonlyMap<string, string>): Promise<ChannelItem[]> {
	if (!ids.length) return [];
	const [userList, channelList, streamList] = await Promise.all([
		getUsersById(ids),
		optional(getChannels(ids)),
		optional(getStreamsByUserId(ids)),
	]);
	const users = index(userList, (user) => user.id);
	const channels = index(channelList, (channel) => channel.broadcaster_id);
	const streams = index(streamList, (stream) => stream.user_id);
	return ids.flatMap((id) => {
		const user = users.get(id);
		return user ? [{ user, channel: channels.get(id), stream: streams.get(id), followed_at: followed?.get(id) }] : [];
	});
}

export const topStreams =
	(language: readonly string[], game_id?: string, first = STREAMS_PAGE): Loader<StreamItem> =>
	async (after) => {
		const page = await getStreams({ game_id, language: language.length ? language : undefined, first, after });
		return fetched(page, await streamItems(page.data));
	};

export const followedStreams =
	(userId: string, first = STREAMS_PAGE): Loader<StreamItem> =>
	async (after) => {
		const page = await getFollowedStreams(userId, { first, after });
		return fetched(page, await streamItems(page.data));
	};

export const topGames =
	(first = GAMES_PAGE): Loader<TwitchGame> =>
	async (after) => {
		const page = await getTopGames({ first, after });
		return fetched(page, page.data);
	};

export const followedChannels =
	(userId: string, first = CHANNELS_PAGE): Loader<ChannelItem> =>
	async (after) => {
		const page = await getFollowedChannels(userId, { first, after });
		const followed = new Map(page.data.map((follow) => [follow.broadcaster_id, follow.followed_at]));
		return fetched(page, await channelItems([...followed.keys()], followed));
	};

export const searchGames =
	(query: string, first = GAMES_PAGE): Loader<TwitchGame> =>
	async (after) => {
		const page = await searchCategories(query, { first, after });
		return fetched(page, page.data);
	};

export const searchChannelItems =
	(query: string, first = CHANNELS_PAGE): Loader<ChannelItem> =>
	async (after) => {
		const page = await searchChannels(query, { first, after });
		return fetched(page, await channelItems(page.data.map((channel) => channel.id)));
	};

/** The cursor is the offset into the member list; offline members are skipped until a page is filled. */
export const teamLive =
	(ids: readonly string[], size = STREAMS_PAGE): Loader<StreamItem> =>
	async (cursor) => {
		let offset = Number(cursor ?? 0);
		const streams: TwitchStream[] = [];
		while (streams.length < size && offset < ids.length) {
			streams.push(...(await getStreamsByUserId(ids.slice(offset, offset + CHUNK))));
			offset += CHUNK;
		}
		return { items: await streamItems(streams), cursor: offset < ids.length ? String(offset) : null };
	};

export const teamMembers =
	(ids: readonly string[], size = CHANNELS_PAGE): Loader<ChannelItem> =>
	async (cursor) => {
		const offset = Number(cursor ?? 0);
		const end = offset + size;
		return { items: await channelItems(ids.slice(offset, end)), cursor: end < ids.length ? String(end) : null };
	};
