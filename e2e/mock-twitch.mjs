import { createServer } from "node:http";
import config from "../src/config/twitch.json" with { type: "json" };

// The e2e build bakes this origin into the page; src-tauri/tauri.e2e.conf.json repeats it in the CSP.
export const PORT = 47811;
export const ORIGIN = `http://127.0.0.1:${PORT}`;
export const TOKEN = "e2etoken";

const user = {
	id: "1001",
	login: "e2e_user",
	display_name: "E2E_User",
	type: "",
	broadcaster_type: "",
	description: "",
	profile_image_url: "",
	offline_image_url: "",
	created_at: "2020-01-01T00:00:00Z",
};
export const stream = {
	id: "9001",
	user_id: "2002",
	user_login: "e2e_streamer",
	user_name: "E2E_Streamer",
	game_id: "3003",
	game_name: "E2E Game",
	type: "live",
	title: "E2E stream title",
	viewer_count: 123,
	started_at: "2026-01-01T00:00:00Z",
	language: "en",
	thumbnail_url: "",
	is_mature: false,
};
const channel = {
	broadcaster_id: stream.user_id,
	broadcaster_login: stream.user_login,
	broadcaster_name: stream.user_name,
	broadcaster_language: "en",
	game_id: stream.game_id,
	game_name: stream.game_name,
	title: stream.title,
	delay: 0,
};

const routes = {
	"/oauth2/validate": {
		client_id: config.oauth["client-id"],
		login: user.login,
		scopes: config.oauth.scope,
		user_id: user.id,
		expires_in: 5_000_000,
	},
	"/oauth2/revoke": {},
	"/helix/users": { data: [user] },
	"/helix/streams": { data: [stream] },
	"/helix/channels": { data: [channel] },
};

export async function startMockTwitch() {
	const requests = [];
	const server = createServer((request, response) => {
		const { pathname } = new URL(request.url, ORIGIN);
		requests.push(`${request.method} ${pathname}`);
		response.setHeader("Access-Control-Allow-Origin", "*");
		response.setHeader("Access-Control-Allow-Headers", "*");
		if (request.method === "OPTIONS") return void response.writeHead(204).end();
		const body = routes[pathname] ?? (pathname.startsWith("/helix/") ? { data: [] } : null);
		response
			.writeHead(body ? 200 : 404, { "Content-Type": "application/json" })
			.end(JSON.stringify(body ?? { message: "not mocked" }));
	});
	await new Promise((resolve, reject) => {
		server.once("error", (e) =>
			reject(
				e.code === "EADDRINUSE"
					? new Error(`Port ${PORT} is taken, and the e2e build only talks to ${ORIGIN}: free the port`)
					: e,
			),
		);
		server.listen(PORT, "127.0.0.1", resolve);
	});
	return {
		requests,
		close: () => {
			server.closeAllConnections();
			return new Promise((resolve) => server.close(resolve));
		},
	};
}
