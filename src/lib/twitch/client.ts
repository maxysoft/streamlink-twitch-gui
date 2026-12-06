import config from "../../config/twitch.json";

const { "base-uri": BASE, timeout: TIMEOUT, "max-ids": MAX_IDS } = config.api;
const { "client-id": CLIENT_ID, "validate-uri": VALIDATE, "revoke-uri": REVOKE } = config.oauth;

export type TwitchUser = {
	id: string;
	login: string;
	display_name: string;
	type: string;
	broadcaster_type: string;
	description: string;
	profile_image_url: string;
	offline_image_url: string;
	created_at: string;
};
export type TwitchStream = {
	id: string;
	user_id: string;
	user_login: string;
	user_name: string;
	game_id: string;
	game_name: string;
	type: string;
	title: string;
	viewer_count: number;
	started_at: string;
	language: string;
	thumbnail_url: string;
	is_mature: boolean;
};
export type TwitchChannel = {
	broadcaster_id: string;
	broadcaster_login: string;
	broadcaster_name: string;
	broadcaster_language: string;
	game_id: string;
	game_name: string;
	title: string;
	delay: number;
};
export type TwitchGame = { id: string; name: string; box_art_url: string };
export type TwitchTeam = {
	id: string;
	team_name: string;
	team_display_name: string;
	info: string;
	thumbnail_url: string | null;
	banner: string | null;
	background_image_url: string | null;
	created_at: string;
	updated_at: string;
	users?: { user_id: string; user_login: string; user_name: string }[];
};
export type TwitchFollowedChannel = {
	broadcaster_id: string;
	broadcaster_login: string;
	broadcaster_name: string;
	followed_at: string;
};
export type TwitchSearchChannel = {
	id: string;
	broadcaster_login: string;
	display_name: string;
	broadcaster_language: string;
	game_id: string;
	game_name: string;
	is_live: boolean;
	thumbnail_url: string;
	title: string;
	started_at: string;
};
export type TokenValidation = { client_id: string; login: string; scopes: string[]; user_id: string; expires_in: number };
export type Page<T> = { data: T[]; pagination?: { cursor?: string }; total?: number };
export type PageParams = { first?: number; after?: string };
export type Params = Record<string, string | number | readonly string[] | undefined>;

export class TwitchError extends Error {
	override name = "TwitchError";
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export const setToken = (value: string | null) => void (token = value);
export const setUnauthorizedHandler = (handler: () => void) => void (onUnauthorized = handler);

async function request<T>(url: string, init: RequestInit, valid: (body: unknown) => boolean = (body) => body != null): Promise<T> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT);
	try {
		const response = await fetch(url, { ...init, cache: "no-cache", signal: controller.signal });
		const body: unknown = await response.json().catch(() => undefined);
		if (!response.ok) {
			const message = (body as { message?: unknown } | null)?.message;
			throw new TwitchError(response.status, typeof message === "string" ? message : `HTTP ${response.status}`);
		}
		if (!valid(body)) throw new TwitchError(response.status, "invalid response");
		return body as T;
	} catch (e) {
		if (e instanceof TwitchError) throw e;
		throw new TwitchError(0, controller.signal.aborted ? "request timed out" : "network error");
	} finally {
		clearTimeout(timer);
	}
}

export async function helix<T>(path: string, params: Params = {}): Promise<Page<T>> {
	if (token === null) throw new TwitchError(401, "not logged in");
	const used = token;
	const url = new URL(path, BASE);
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined) continue;
		for (const item of typeof value === "object" ? value : [value]) url.searchParams.append(key, String(item));
	}
	try {
		return await request<Page<T>>(
			url.href,
			{ headers: { "Client-ID": CLIENT_ID, Authorization: `Bearer ${used}` } },
			(body) => Array.isArray((body as { data?: unknown } | null)?.data),
		);
	} catch (e) {
		if (e instanceof TwitchError && e.status === 401 && token === used) onUnauthorized();
		throw e;
	}
}

export async function helixBatched<T>(path: string, key: string, values: readonly string[], params: Params = {}): Promise<T[]> {
	const unique = [...new Set(values)];
	const pages: Promise<Page<T>>[] = [];
	for (let i = 0; i < unique.length; i += MAX_IDS) {
		pages.push(helix<T>(path, { ...params, [key]: unique.slice(i, i + MAX_IDS) }));
	}
	return (await Promise.all(pages)).flatMap((page) => page.data);
}

export const MAX_PAGES = 10;

export async function* paginate<T>(path: string, params: Params = {}, maxPages = MAX_PAGES): AsyncGenerator<T[], void, void> {
	let after: string | undefined;
	for (let pages = 0; pages < maxPages; pages++) {
		const page = await helix<T>(path, { ...params, after });
		yield page.data;
		after = page.pagination?.cursor || undefined;
		if (!after || page.data.length === 0) return;
	}
}

export async function fetchAll<T>(path: string, params: Params, key: (item: T) => string, maxPages = MAX_PAGES): Promise<T[]> {
	const items = new Map<string, T>();
	for await (const page of paginate<T>(path, params, maxPages)) {
		for (const item of page) if (!items.has(key(item))) items.set(key(item), item);
	}
	return [...items.values()];
}

export const getUsersById = (ids: readonly string[]) => helixBatched<TwitchUser>("users", "id", ids);
export const getUsersByLogin = (logins: readonly string[]) => helixBatched<TwitchUser>("users", "login", logins);
export const getStreamsByLogin = (logins: readonly string[]) =>
	helixBatched<TwitchStream>("streams", "user_login", logins, { first: MAX_IDS });
export const getStreamsByUserId = (ids: readonly string[]) =>
	helixBatched<TwitchStream>("streams", "user_id", ids, { first: MAX_IDS });
export const getChannels = (ids: readonly string[]) => helixBatched<TwitchChannel>("channels", "broadcaster_id", ids);
export const getGames = (ids: readonly string[]) => helixBatched<TwitchGame>("games", "id", ids);
export const getTeam = async (id: string): Promise<TwitchTeam | undefined> => (await helix<TwitchTeam>("teams", { id })).data[0];
export const getChannelTeams = (broadcaster_id: string): Promise<TwitchTeam[]> =>
	helix<TwitchTeam>("teams/channel", { broadcaster_id }).then(
		(page) => page.data,
		(e) => {
			// Helix answers `data: null` for a channel without teams.
			if (e instanceof TwitchError && e.status === 200) return [];
			throw e;
		},
	);
export const getTopGames = (page: PageParams = {}) => helix<TwitchGame>("games/top", page);
export const getStreams = (params: PageParams & { game_id?: string; language?: readonly string[] } = {}) =>
	helix<TwitchStream>("streams", params);
export const getFollowedStreams = (user_id: string, page: PageParams = {}) =>
	helix<TwitchStream>("streams/followed", { user_id, ...page });
export const getFollowedChannels = (user_id: string, page: PageParams = {}) =>
	helix<TwitchFollowedChannel>("channels/followed", { user_id, ...page });
export const searchChannels = (query: string, page: PageParams = {}) =>
	helix<TwitchSearchChannel>("search/channels", { query, ...page });
export const searchCategories = (query: string, page: PageParams = {}) =>
	helix<TwitchGame>("search/categories", { query, ...page });

export const validateToken = (value: string) =>
	request<TokenValidation>(VALIDATE, { headers: { Authorization: `OAuth ${value}` } });

export const revokeToken = (value: string) =>
	request<unknown>(REVOKE, { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, token: value }) }, () => true);
