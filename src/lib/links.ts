import { openUrl } from "@tauri-apps/plugin-opener";

// Keep in sync with the opener:allow-open-url scope in src-tauri/capabilities/default.json.
const ALLOWED: readonly (readonly [host: string, path: string])[] = [
	["id.twitch.tv", "/"],
	["www.twitch.tv", "/"],
	["streamlink.github.io", "/"],
	["github.com", "/maxysoft/streamlink-twitch-gui"],
	["github.com", "/streamlink/streamlink-twitch-gui"],
];

export function isAllowedUrl(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
	return ALLOWED.some(
		([host, path]) =>
			url.hostname === host && (path === "/" || url.pathname === path || url.pathname.startsWith(`${path}/`)),
	);
}

export const openExternal = (url: string): Promise<void> =>
	isAllowedUrl(url) ? openUrl(url) : Promise.reject(new Error(`Link not allowed: ${url}`));
