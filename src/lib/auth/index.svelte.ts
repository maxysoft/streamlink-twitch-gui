import { openUrl } from "@tauri-apps/plugin-opener";
import config from "../../config/twitch.json";
import {
	cancelLogin as cancelLoginServer,
	errorText,
	onLoginRedirect,
	startLogin,
	tokenKeyringDelete,
	tokenKeyringGet,
	tokenKeyringSet,
	type LoginRedirect,
} from "../commands";
import { saveSettings, stored, type TokenStorage } from "../settings/index.svelte";
import { isToken } from "../settings/schema";
import { getUsersById, revokeToken, setToken, setUnauthorizedHandler, TwitchError, validateToken } from "../twitch/client";

const oauth = config.oauth;

export const auth: {
	status: "loggedOut" | "pending" | "loggedIn";
	user: { id: string; login: string; displayName: string } | null;
	error: string | null;
} = $state({ status: "loggedOut", user: null, error: null });

let expected: string | null = null;
let token: string | null = null;

export const tokenStorage = (): TokenStorage => stored.auth.storage;

function authorizeUrl(state: string): string {
	const values: Record<string, string> = {
		"client-id": oauth["client-id"],
		"redirect-uri": encodeURIComponent(oauth["redirect-uri"].replace("{server-port}", String(oauth["server-port"]))),
		scope: encodeURIComponent(oauth.scope.join(" ")),
		state,
	};
	return oauth["base-uri"].replace(/\{([a-z-]+)\}/g, (_, key: string) => values[key]);
}

function loggedOut(error: string | null) {
	token = null;
	setToken(null);
	Object.assign(auth, { status: "loggedOut", user: null, error });
}

async function writeToken(value: string | null) {
	if (stored.auth.storage === "keyring") {
		await (value === null ? tokenKeyringDelete() : tokenKeyringSet(value));
	} else {
		stored.auth.token = value;
		await saveSettings();
	}
}

async function forget() {
	stored.auth.token = null;
	const results = await Promise.allSettled([saveSettings(), tokenKeyringDelete()]);
	for (const result of results) {
		if (result.status === "rejected") console.warn(`Cannot delete the stored login: ${errorText(result.reason)}`);
	}
}

async function open(value: string): Promise<void> {
	const validation = await validateToken(value);
	if (validation.client_id !== oauth["client-id"] || !oauth.scope.every((scope) => validation.scopes?.includes(scope))) {
		throw new TwitchError(401, "the login belongs to another application or lacks permissions");
	}
	token = value;
	setToken(value);
	const [user] = await getUsersById([validation.user_id]);
	if (token !== value) return;
	if (!user) throw new TwitchError(404, "the Twitch user was not found");
	Object.assign(auth, {
		status: "loggedIn",
		user: { id: user.id, login: user.login, displayName: user.display_name },
		error: null,
	});
}

async function onRedirect({ url }: LoginRedirect) {
	const state = expected;
	if (state === null) return;
	expected = null;
	if (url === null) return loggedOut("timeout");
	let params: URLSearchParams;
	try {
		params = new URL(url).searchParams;
	} catch {
		return loggedOut("invalid response");
	}
	if (params.get("state") !== state) return loggedOut("state mismatch");
	const received = params.get("access_token");
	if (!isToken(received)) {
		const reason = params.get("error_description") ?? params.get("error") ?? "no access token";
		return loggedOut(reason.slice(0, 200));
	}
	try {
		await open(received);
		if (token === received) await writeToken(received);
	} catch (e) {
		loggedOut(errorText(e));
		await forget();
	}
}

export async function login(): Promise<void> {
	if (auth.status === "pending") return;
	loggedOut(null);
	const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
	expected = state;
	auth.status = "pending";
	try {
		await startLogin(state);
		await openUrl(authorizeUrl(state));
	} catch (e) {
		if (expected !== state) return;
		expected = null;
		await cancelLoginServer().catch(() => {});
		loggedOut(errorText(e));
	}
}

export async function cancelLogin(): Promise<void> {
	if (expected === null) return;
	expected = null;
	loggedOut(null);
	await cancelLoginServer().catch(() => {});
}

export async function logout(): Promise<void> {
	const old = token;
	await cancelLogin();
	loggedOut(null);
	await forget();
	if (old !== null) await revokeToken(old).catch((e) => console.warn(`Cannot revoke the login: ${errorText(e)}`));
}

export async function setTokenStorage(storage: TokenStorage): Promise<void> {
	const old = stored.auth.storage;
	if (storage === old) return;
	if (storage === "keyring" && token !== null) await tokenKeyringSet(token);
	stored.auth = { storage, token: storage === "file" ? token : null };
	try {
		await saveSettings();
	} catch (e) {
		stored.auth = { storage: old, token: old === "file" ? token : null };
		if (storage === "keyring") await tokenKeyringDelete().catch(() => {});
		throw e;
	}
	if (storage === "file") await tokenKeyringDelete();
}

export async function initAuth(): Promise<void> {
	setUnauthorizedHandler(() => {
		loggedOut("the login has expired");
		void forget();
	});
	await onLoginRedirect((payload) => void onRedirect(payload)).catch((e) =>
		console.warn(`Cannot listen for the login: ${errorText(e)}`),
	);
}

export async function restoreSession(strict = false): Promise<void> {
	try {
		const saved = stored.auth.storage === "keyring" ? await tokenKeyringGet() : stored.auth.token;
		if (!isToken(saved)) return;
		try {
			await open(saved);
		} catch (e) {
			loggedOut(errorText(e));
			if (strict || (e instanceof TwitchError && e.status === 401)) await forget();
		}
	} catch (e) {
		loggedOut(errorText(e));
	}
}
