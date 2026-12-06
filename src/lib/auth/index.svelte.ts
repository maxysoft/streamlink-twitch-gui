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
let restoring: string | null = null;
let epoch = 0;
let credentials: Promise<unknown> = Promise.resolve();

function serial<T>(operation: () => Promise<T>): Promise<T> {
	const run = credentials.then(operation);
	credentials = run.catch(() => {});
	return run;
}

export const tokenStorage = (): TokenStorage => stored.auth.storage;

const NOT_DELETED = "the stored login could not be deleted";
const drop = (value: string) => void revokeToken(value).catch(() => {});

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

const writeToken = (value: string) =>
	serial(async () => {
		if (stored.auth.storage === "keyring") {
			await tokenKeyringSet(value);
		} else {
			stored.auth.token = value;
			await saveSettings();
		}
	});

const forget = () =>
	serial(async () => {
		stored.auth.token = null;
		const keyring = stored.auth.storage === "keyring";
		const results = await Promise.allSettled([saveSettings(), tokenKeyringDelete()]);
		for (const result of results) {
			if (result.status === "rejected") console.warn(`Cannot delete the stored login: ${errorText(result.reason)}`);
		}
		return results[keyring ? 1 : 0].status === "fulfilled";
	});

async function open(value: string, started: number): Promise<boolean> {
	const validation = await validateToken(value);
	if (epoch !== started) return false;
	if (validation.client_id !== oauth["client-id"] || !oauth.scope.every((scope) => validation.scopes?.includes(scope))) {
		throw new TwitchError(401, "the login belongs to another application or lacks permissions");
	}
	token = value;
	setToken(value);
	const [user] = await getUsersById([validation.user_id]);
	if (epoch !== started) return false;
	if (!user) throw new TwitchError(404, "the Twitch user was not found");
	Object.assign(auth, {
		status: "loggedIn",
		user: { id: user.id, login: user.login, displayName: user.display_name },
		error: null,
	});
	return true;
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
	const started = epoch;
	try {
		if (await open(received, started)) await writeToken(received);
		else drop(received);
	} catch (e) {
		if (epoch !== started) return drop(received);
		loggedOut(errorText(e));
		await forget();
	}
}

export async function login(): Promise<void> {
	if (auth.status === "pending") return;
	const started = ++epoch;
	loggedOut(null);
	const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
	expected = state;
	auth.status = "pending";
	try {
		await startLogin(state);
		if (expected !== state) {
			if (expected === null) await cancelLoginServer().catch(() => {});
			return;
		}
		await openUrl(authorizeUrl(state));
	} catch (e) {
		if (expected !== state) return;
		expected = null;
		await cancelLoginServer().catch(() => {});
		if (epoch !== started) return;
		loggedOut(errorText(e));
	}
}

export async function cancelLogin(): Promise<void> {
	if (auth.status !== "pending") return;
	epoch++;
	expected = null;
	loggedOut(null);
	await cancelLoginServer().catch(() => {});
}

export async function logout(): Promise<void> {
	const old = token ?? restoring;
	epoch++;
	await cancelLogin();
	loggedOut(null);
	const started = epoch;
	const deleted = await forget();
	let revoked = true;
	if (old !== null) {
		await revokeToken(old).catch((e) => {
			revoked = false;
			console.warn(`Cannot revoke the login: ${errorText(e)}`);
		});
	}
	if (!deleted && epoch === started) auth.error = revoked ? NOT_DELETED : `${NOT_DELETED} and the login could not be revoked`;
}

export function setTokenStorage(storage: TokenStorage): Promise<void> {
	return serial(async () => {
		const old = stored.auth.storage;
		if (storage === old) return;
		const current = old === "keyring" ? await tokenKeyringGet().catch(() => null) : stored.auth.token;
		if (storage === "keyring") await (current === null ? tokenKeyringDelete().catch(() => {}) : tokenKeyringSet(current));
		stored.auth = { storage, token: storage === "file" ? current : null };
		try {
			await saveSettings();
		} catch (e) {
			stored.auth = { storage: old, token: old === "file" ? current : null };
			if (storage === "keyring") await tokenKeyringDelete().catch(() => {});
			throw e;
		}
		if (storage === "file") {
			await tokenKeyringDelete().catch((e) => {
				console.warn(`Cannot delete the stored login: ${errorText(e)}`);
				auth.error = NOT_DELETED;
			});
		}
	});
}

export async function initAuth(): Promise<void> {
	setUnauthorizedHandler(() => {
		epoch++;
		loggedOut("the login has expired");
		void forget();
	});
	await onLoginRedirect((payload) => void onRedirect(payload)).catch((e) =>
		console.warn(`Cannot listen for the login: ${errorText(e)}`),
	);
}

export async function restoreSession(strict = false): Promise<void> {
	if (auth.status === "pending") return;
	const started = epoch;
	auth.status = "pending";
	try {
		const saved = stored.auth.storage === "keyring" ? await tokenKeyringGet() : stored.auth.token;
		if (epoch !== started) return;
		if (!isToken(saved)) return loggedOut(null);
		restoring = saved;
		try {
			await open(saved, started);
		} catch (e) {
			if (epoch !== started) return;
			loggedOut(errorText(e));
			if (strict || (e instanceof TwitchError && e.status === 401)) await forget();
		} finally {
			restoring = null;
		}
	} catch (e) {
		if (epoch !== started) return;
		loggedOut(errorText(e));
	}
}
