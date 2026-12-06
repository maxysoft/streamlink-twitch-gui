const SETTINGS = ["main", "streams", "streaming", "player", "chat", "gui", "lists", "languages", "hotkeys", "notifications", "channels"];

export const ROUTES: readonly string[] = [
	"/",
	"/watching",
	"/search",
	"/games",
	"/games/[game_id]",
	"/streams",
	"/channel/[user_id]",
	"/channel/[user_id]/teams",
	"/channel/[user_id]/settings",
	"/user",
	"/user/auth",
	"/user/followedStreams",
	"/user/followedChannels",
	"/team/[team_id]",
	"/team/[team_id]/members",
	"/team/[team_id]/info",
	"/settings",
	...SETTINGS.map((name) => `/settings/${name}`),
	"/about",
];

const PATTERNS = ROUTES.map((route) => route.split("/"));
const NAMES = new Map(
	ROUTES.filter((route) => !route.includes("[")).map((route) => [route.slice(1).replaceAll("/", ".") || "index", route]),
);
const SEGMENT = /^[\w-]{1,64}$/;
const QUERY = /^[\w\-.~%+=&]{0,300}$/;

export function resolveRoute(target: string): string | null {
	if (typeof target !== "string") return null;
	if (!target.startsWith("/")) return NAMES.get(target.replace(/\.index$/, "")) ?? null;
	const [path, query, ...rest] = target.split("?");
	if (rest.length || (query !== undefined && !QUERY.test(query))) return null;
	const segments = path.split("/");
	const matches = PATTERNS.some(
		(pattern) =>
			pattern.length === segments.length &&
			pattern.every((part, i) => (part.startsWith("[") ? SEGMENT.test(segments[i]) : part === segments[i])),
	);
	if (!matches) return null;
	return query ? `${path}?${query}` : path;
}
