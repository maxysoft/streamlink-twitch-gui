import { beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../config/twitch.json";
import type { LoginRedirect } from "../commands";

const mocks = vi.hoisted(() => ({
	openUrl: vi.fn(async (_url: string) => {}),
	validateToken: vi.fn(),
	getUsersById: vi.fn(),
	revokeToken: vi.fn(async (_token: string) => {}),
	commands: {
		startLogin: vi.fn(async (_state: string) => {}),
		cancelLogin: vi.fn(async () => {}),
		onLoginRedirect: vi.fn(),
		tokenKeyringGet: vi.fn(async (): Promise<string | null> => null),
		tokenKeyringSet: vi.fn(async (_token: string) => {}),
		tokenKeyringDelete: vi.fn(async () => {}),
		settingsLoad: vi.fn(),
		settingsSave: vi.fn(async (_value: { auth: unknown }) => {}),
		importLegacyData: vi.fn(async () => null),
		setGuiIntegration: vi.fn(async () => {}),
		errorText: (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)),
	},
}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: mocks.openUrl }));
vi.mock("../commands", () => mocks.commands);
vi.mock("../twitch/client", async (original) => ({
	...(await original<typeof import("../twitch/client")>()),
	validateToken: mocks.validateToken,
	getUsersById: mocks.getUsersById,
	revokeToken: mocks.revokeToken,
}));

const { commands } = mocks;
const validation = { client_id: config.oauth["client-id"], login: "user", scopes: config.oauth.scope, user_id: "7", expires_in: 1 };
const user = { id: "7", login: "user", display_name: "User" };
const savedAuth = () => commands.settingsSave.mock.lastCall?.[0].auth;

let auth: typeof import("./index.svelte");
let state: typeof import("../settings/index.svelte");
let client: typeof import("../twitch/client");
let redirect: (payload: LoginRedirect) => void;

async function setup(file: unknown = null) {
	commands.settingsLoad.mockResolvedValue(file);
	await state.loadSettings();
	await auth.initAuth();
}

async function startLogin() {
	await auth.login();
	return commands.startLogin.mock.lastCall![0];
}

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
};
const settled = () => vi.waitFor(() => expect(auth.auth.status).not.toBe("pending"));

beforeEach(async () => {
	vi.resetModules();
	vi.resetAllMocks();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	commands.onLoginRedirect.mockImplementation(async (cb) => void (redirect = cb));
	mocks.validateToken.mockResolvedValue(validation);
	mocks.getUsersById.mockResolvedValue([user]);
	auth = await import("./index.svelte");
	state = await import("../settings/index.svelte");
	client = await import("../twitch/client");
});

describe("login", () => {
	it("opens the Twitch authorize page with a random state and logs in on the redirect", async () => {
		await setup();
		const loginState = await startLogin();
		expect(loginState).toMatch(/^[0-9a-f]{32}$/);
		expect(auth.auth.status).toBe("pending");
		const url = new URL(mocks.openUrl.mock.lastCall![0]);
		expect(url.origin + url.pathname).toBe("https://id.twitch.tv/oauth2/authorize");
		expect(Object.fromEntries(url.searchParams)).toEqual({
			response_type: "token",
			client_id: config.oauth["client-id"],
			redirect_uri: "http://localhost:65432/redirect",
			scope: config.oauth.scope.join(" "),
			force_verify: "true",
			state: loginState,
		});

		redirect({ url: `http://localhost:65432/token?access_token=newtoken&scope=chat%3Aread&state=${loginState}` });
		await settled();
		expect(mocks.validateToken).toHaveBeenCalledWith("newtoken");
		expect(mocks.getUsersById).toHaveBeenCalledWith(["7"]);
		expect(auth.auth).toEqual({ status: "loggedIn", user: { id: "7", login: "user", displayName: "User" }, error: null });
		await vi.waitFor(() => expect(savedAuth()).toEqual({ storage: "file", token: "newtoken" }));
		expect(await startLogin()).not.toBe(loginState);
	});

	it("rejects a redirect with another state, a timeout, an error and a malformed token", async () => {
		await setup();
		const cases: [(state: string) => string | null, string][] = [
			[() => "http://localhost:65432/token?access_token=newtoken&state=other", "state mismatch"],
			[() => "http://localhost:65432/token?access_token=newtoken", "state mismatch"],
			[() => null, "timeout"],
			[() => "not a url with newtoken", "invalid response"],
			[(state) => `http://localhost:65432/token?error=access_denied&error_description=Denied&state=${state}`, "Denied"],
			[(state) => `http://localhost:65432/token?access_token=new%20token&state=${state}`, "no access token"],
		];
		for (const [url, error] of cases) {
			redirect({ url: url(await startLogin()) });
			await settled();
			expect(auth.auth).toEqual({ status: "loggedOut", user: null, error });
		}
		expect(mocks.validateToken).not.toHaveBeenCalled();
		expect(commands.settingsSave).not.toHaveBeenCalled();
	});

	it("ignores a redirect when no login is pending, and one after a cancel", async () => {
		await setup();
		redirect({ url: "http://localhost:65432/token?access_token=newtoken&state=x" });
		const loginState = await startLogin();
		await auth.cancelLogin();
		expect(commands.cancelLogin).toHaveBeenCalledTimes(1);
		expect(auth.auth.status).toBe("loggedOut");
		redirect({ url: `http://localhost:65432/token?access_token=newtoken&state=${loginState}` });
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(mocks.validateToken).not.toHaveBeenCalled();
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
	});

	it("does not open the browser when the login is cancelled while the login server starts", async () => {
		await setup();
		const starting = deferred<void>();
		commands.startLogin.mockReturnValueOnce(starting.promise);
		const pending = auth.login();
		await auth.cancelLogin();
		starting.resolve();
		await pending;
		expect(mocks.openUrl).not.toHaveBeenCalled();
		expect(commands.cancelLogin).toHaveBeenCalledTimes(2);
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
	});

	it("keeps a newer login attempt when an older one fails late", async () => {
		await setup();
		const stopping = deferred<void>();
		mocks.openUrl.mockRejectedValueOnce("no browser");
		commands.cancelLogin.mockReturnValueOnce(stopping.promise);
		const failing = auth.login();
		await vi.waitFor(() => expect(commands.cancelLogin).toHaveBeenCalledTimes(1));
		await auth.cancelLogin();
		await auth.login();
		stopping.resolve();
		await failing;
		expect(auth.auth).toEqual({ status: "pending", user: null, error: null });
	});

	it("revokes a token that a cancel overtook during the validation, and stores nothing", async () => {
		await setup();
		const fetching = deferred<(typeof user)[]>();
		mocks.getUsersById.mockReturnValueOnce(fetching.promise);
		redirect({ url: `http://localhost:65432/token?access_token=newtoken&state=${await startLogin()}` });
		await vi.waitFor(() => expect(mocks.getUsersById).toHaveBeenCalled());
		await auth.cancelLogin();
		expect(mocks.revokeToken).not.toHaveBeenCalled();
		fetching.resolve([user]);
		await vi.waitFor(() => expect(mocks.revokeToken.mock.calls).toEqual([["newtoken"]]));
		expect(commands.settingsSave).not.toHaveBeenCalled();
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
	});

	it("rejects a token of another application or with missing scopes, and stores nothing", async () => {
		await setup();
		for (const invalid of [
			{ ...validation, client_id: "other" },
			{ ...validation, scopes: ["chat:read"] },
		]) {
			mocks.validateToken.mockResolvedValue(invalid);
			redirect({ url: `http://localhost:65432/token?access_token=newtoken&state=${await startLogin()}` });
			await settled();
			expect(auth.auth.status).toBe("loggedOut");
			expect(auth.auth.error).toContain("another application");
			expect(auth.auth.error).not.toContain("newtoken");
		}
		expect(mocks.getUsersById).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(savedAuth()).toEqual({ storage: "file", token: null }));
	});

	it("stops the login server and reports when the login cannot start", async () => {
		await setup();
		mocks.openUrl.mockRejectedValueOnce("no browser");
		await auth.login();
		expect(commands.cancelLogin).toHaveBeenCalledTimes(1);
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: "no browser" });
		commands.startLogin.mockRejectedValueOnce("login port 65432 is in use");
		await auth.login();
		expect(auth.auth.error).toBe("login port 65432 is in use");
		expect(mocks.openUrl).toHaveBeenCalledTimes(1);
	});
});

describe("session", () => {
	const file = (storage: string, token: string | null) => ({ auth: { storage, token } });

	it("restores a stored login from the file or the keyring", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		expect(mocks.validateToken).toHaveBeenCalledWith("filetoken");
		expect(auth.auth.status).toBe("loggedIn");
		expect(commands.tokenKeyringGet).not.toHaveBeenCalled();

		vi.resetModules();
		auth = await import("./index.svelte");
		state = await import("../settings/index.svelte");
		commands.tokenKeyringGet.mockResolvedValue("keyringtoken");
		await setup(file("keyring", null));
		await auth.restoreSession();
		expect(mocks.validateToken).toHaveBeenLastCalledWith("keyringtoken");
		expect(auth.auth.status).toBe("loggedIn");
	});

	it("stays logged out with nothing stored after a logout or a cancel during the validation", async () => {
		await setup(file("file", "filetoken"));
		const validating = deferred<typeof validation>();
		mocks.validateToken.mockReturnValueOnce(validating.promise);
		const restoring = auth.restoreSession();
		expect(auth.auth.status).toBe("pending");
		await auth.logout();
		validating.resolve(validation);
		await restoring;
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
		expect(state.stored.auth.token).toBeNull();
		expect(savedAuth()).toEqual({ storage: "file", token: null });
		expect(mocks.getUsersById).not.toHaveBeenCalled();
		await expect(client.helix("users")).rejects.toMatchObject({ message: "not logged in" });

		commands.settingsSave.mockClear();
		const fetching = deferred<(typeof user)[]>();
		mocks.getUsersById.mockReturnValueOnce(fetching.promise);
		redirect({ url: `http://localhost:65432/token?access_token=newtoken&state=${await startLogin()}` });
		await vi.waitFor(() => expect(mocks.getUsersById).toHaveBeenCalled());
		await auth.cancelLogin();
		fetching.resolve([user]);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
		expect(commands.settingsSave).not.toHaveBeenCalled();
		await expect(client.helix("users")).rejects.toMatchObject({ message: "not logged in" });
	});

	it("deletes a rejected token, keeps it on a network error, unless it was just imported", async () => {
		await setup(file("file", "filetoken"));
		mocks.validateToken.mockRejectedValue(new client.TwitchError(0, "network error"));
		await auth.restoreSession();
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: "TwitchError: network error" });
		expect(state.stored.auth.token).toBe("filetoken");
		expect(commands.settingsSave).not.toHaveBeenCalled();

		await auth.restoreSession(true);
		expect(savedAuth()).toEqual({ storage: "file", token: null });

		state.stored.auth.token = "filetoken";
		mocks.validateToken.mockRejectedValue(new client.TwitchError(401, "invalid access token"));
		await auth.restoreSession();
		expect(state.stored.auth.token).toBeNull();
		expect(commands.tokenKeyringDelete).toHaveBeenCalledTimes(2);
	});

	it("logs out when Helix answers 401", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
		await expect(client.helix("streams")).rejects.toMatchObject({ status: 401 });
		vi.unstubAllGlobals();
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: "the login has expired" });
		await vi.waitFor(() => expect(savedAuth()).toEqual({ storage: "file", token: null }));
	});

	it("logs out of both stores even when the revoke fails", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		mocks.revokeToken.mockRejectedValue(new client.TwitchError(0, "network error"));
		await auth.logout();
		expect(mocks.revokeToken).toHaveBeenCalledWith("filetoken");
		expect(savedAuth()).toEqual({ storage: "file", token: null });
		expect(commands.tokenKeyringDelete).toHaveBeenCalledTimes(1);
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: null });
		await expect(client.helix("users")).rejects.toMatchObject({ message: "not logged in" });
	});

	it("moves the token between the stores, new store first", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		expect(auth.tokenStorage()).toBe("file");

		commands.tokenKeyringSet.mockRejectedValueOnce("system keyring error");
		await expect(auth.setTokenStorage("keyring")).rejects.toBe("system keyring error");
		expect(state.stored.auth).toEqual({ storage: "file", token: "filetoken" });
		expect(commands.settingsSave).not.toHaveBeenCalled();

		commands.settingsSave.mockImplementationOnce(async () => {
			expect(commands.tokenKeyringSet).toHaveBeenLastCalledWith("filetoken");
		});
		await auth.setTokenStorage("keyring");
		expect(savedAuth()).toEqual({ storage: "keyring", token: null });
		expect(auth.tokenStorage()).toBe("keyring");

		commands.settingsSave.mockRejectedValueOnce("disk full");
		await expect(auth.setTokenStorage("file")).rejects.toBe("disk full");
		expect(state.stored.auth).toEqual({ storage: "keyring", token: null });
		expect(commands.tokenKeyringDelete).not.toHaveBeenCalled();

		commands.tokenKeyringGet.mockResolvedValue("filetoken");
		await auth.setTokenStorage("file");
		expect(savedAuth()).toEqual({ storage: "file", token: "filetoken" });
		expect(commands.tokenKeyringDelete).toHaveBeenCalledTimes(1);
	});

	it("reports a stored login that a logout could not delete, and a failed revoke with it", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		commands.settingsSave.mockRejectedValue("disk full with filetoken");
		await auth.logout();
		expect(auth.auth).toEqual({ status: "loggedOut", user: null, error: "the stored login could not be deleted" });

		state.stored.auth.token = "filetoken";
		await auth.restoreSession();
		mocks.revokeToken.mockRejectedValueOnce(new client.TwitchError(0, "network error"));
		await auth.logout();
		expect(auth.auth.status).toBe("loggedOut");
		expect(auth.auth.error).toBe("the stored login could not be deleted and the login could not be revoked");
	});

	it("switches from the keyring to the file without a keyring service", async () => {
		await setup(file("keyring", null));
		commands.tokenKeyringGet.mockRejectedValue("no secret service");
		commands.tokenKeyringDelete.mockRejectedValue("no secret service");
		await auth.setTokenStorage("file");
		expect(savedAuth()).toEqual({ storage: "file", token: null });
		expect(auth.tokenStorage()).toBe("file");
		expect(auth.auth.error).toBe("the stored login could not be deleted");
	});

	it("clears the keyring when it becomes the store of no token", async () => {
		await setup(file("file", null));
		commands.tokenKeyringDelete.mockRejectedValueOnce("no secret service");
		await auth.setTokenStorage("keyring");
		expect(commands.tokenKeyringDelete).toHaveBeenCalledTimes(1);
		expect(commands.tokenKeyringSet).not.toHaveBeenCalled();
		expect(savedAuth()).toEqual({ storage: "keyring", token: null });
	});

	it("moves the stored token while logged out", async () => {
		await setup(file("file", "filetoken"));
		await auth.setTokenStorage("keyring");
		expect(commands.tokenKeyringSet).toHaveBeenCalledWith("filetoken");
		expect(savedAuth()).toEqual({ storage: "keyring", token: null });
	});

	it("runs overlapping token storage changes in order", async () => {
		await setup(file("file", "filetoken"));
		await auth.restoreSession();
		commands.tokenKeyringGet.mockResolvedValue("filetoken");
		await Promise.all([auth.setTokenStorage("keyring"), auth.setTokenStorage("file")]);
		expect(commands.settingsSave).toHaveBeenCalledTimes(2);
		expect(savedAuth()).toEqual({ storage: "file", token: "filetoken" });
		expect(commands.tokenKeyringDelete).toHaveBeenCalledTimes(1);
	});
});
