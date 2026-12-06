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
export type TokenValidation = { client_id: string; login: string; scopes: string[]; user_id: string; expires_in: number };
export type Page<T> = { data: T[]; pagination?: { cursor?: string } };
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

export async function* paginate<T>(path: string, params: Params = {}): AsyncGenerator<T[], void, void> {
	let after: string | undefined;
	for (;;) {
		const page = await helix<T>(path, { ...params, after });
		yield page.data;
		after = page.pagination?.cursor || undefined;
		if (!after || page.data.length === 0) return;
	}
}

export const getUsersById = (ids: readonly string[]) => helixBatched<TwitchUser>("users", "id", ids);
export const getUsersByLogin = (logins: readonly string[]) => helixBatched<TwitchUser>("users", "login", logins);
export const getStreamsByLogin = (logins: readonly string[]) =>
	helixBatched<TwitchStream>("streams", "user_login", logins, { first: MAX_IDS });

export const validateToken = (value: string) =>
	request<TokenValidation>(VALIDATE, { headers: { Authorization: `OAuth ${value}` } });

export const revokeToken = (value: string) =>
	request<unknown>(REVOKE, { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, token: value }) }, () => true);
