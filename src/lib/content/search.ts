import type { SearchEntry, SearchFilter } from "../settings/schema";

export const HISTORY_SIZE = 50;
export const MAX_QUERY = 200;
export const FILTERS: readonly SearchFilter[] = ["all", "games", "channels"];

const STREAM_URL = /^(?:https?:\/\/)?(?:(?:www|secure|go)\.)?twitch\.tv\/(\w+)(?:\/profile)?\/?(?:[?#]|$)/;
const NOT_CHANNELS = ["directory", "login", "signup", "logout", "settings"];

export function streamFromUrl(url: string): string | null {
	const name = url.match(STREAM_URL)?.[1];
	return name && !NOT_CHANNELS.includes(name) ? name : null;
}

export function parseSearch(input: string, filter: SearchFilter): { query: string; filter: SearchFilter } | null {
	const query = input.trim();
	const stream = streamFromUrl(query);
	if (stream) return { query: stream, filter: "channels" };
	return query.length > 0 && query.length <= MAX_QUERY ? { query, filter } : null;
}

export function addSearch(history: SearchEntry[], query: string, filter: SearchFilter, date: string, max = HISTORY_SIZE): void {
	const match = history.find((entry) => entry.query === query && entry.filter === filter);
	if (match) match.date = date;
	else history.push({ query, filter, date });
	history.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
	history.splice(max);
}

export const searchPath = (query: string, filter: SearchFilter): string =>
	`/search?filter=${encodeURIComponent(filter)}&query=${encodeURIComponent(query)}`;

export const searchParams = (url: URL): { query: string; filter: SearchFilter } => {
	const filter = url.searchParams.get("filter") as SearchFilter;
	return {
		query: (url.searchParams.get("query") ?? "").trim().slice(0, MAX_QUERY),
		filter: FILTERS.includes(filter) ? filter : "all",
	};
};
