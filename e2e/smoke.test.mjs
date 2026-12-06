import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { startMockTwitch, stream, TOKEN } from "./mock-twitch.mjs";
import { driverReady, newSession, waitFor } from "./webdriver.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const windows = process.platform === "win32";
const application = join(root, "src-tauri", "target", "debug", `streamlink-twitch-gui${windows ? ".exe" : ""}`);
const { identifier } = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));
const DRIVER_PORTS = [4444, 4445];
const DRIVER = `http://127.0.0.1:${DRIVER_PORTS[0]}`;
const e2eConfig = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.e2e.conf.json"), "utf8"));
const DEBUG_PORT = Number(/--remote-debugging-port=(\d+)/.exec(e2eConfig.app.windows[0].additionalBrowserArgs)[1]);
const MARKER = ".stgui-e2e";

const remove = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });

function claim(dir, cleanup) {
	if (existsSync(dir)) {
		assert.ok(existsSync(join(dir, MARKER)), `${dir} exists and is not from this suite: it will not be overwritten`);
		remove(dir);
	}
	mkdirSync(dir, { recursive: true });
	cleanup.push(() => remove(dir));
	writeFileSync(join(dir, MARKER), "");
}

function prepareConfig(temp, cleanup) {
	const env = { ...process.env };
	let dirs;
	if (windows) {
		// Tauri asks Windows for the known folders, so no environment variable can move these directories.
		dirs = [process.env.APPDATA, process.env.LOCALAPPDATA].map((base) => join(base, identifier));
	} else {
		const config = join(temp, "config");
		dirs = [join(config, identifier)];
		Object.assign(env, {
			HOME: temp,
			XDG_CONFIG_HOME: config,
			XDG_DATA_HOME: join(temp, "data"),
			XDG_CACHE_HOME: join(temp, "cache"),
		});
	}
	for (const dir of dirs) claim(dir, cleanup);
	writeFileSync(
		join(dirs[0], "settings.json"),
		JSON.stringify({ version: 1, settings: { gui: { homepage: "/streams" } }, auth: { storage: "file", token: TOKEN } }),
	);
	const provider = { exec: process.execPath, pythonscript: join(root, "e2e", "fake-streamlink.mjs") };
	writeFileSync(
		join(dirs[0], "launch.json"),
		JSON.stringify({ streaming: { provider: "streamlink-python", providers: { "streamlink-python": provider } } }),
	);
	return env;
}

const portFree = (port) =>
	new Promise((resolve, reject) => {
		const server = createServer();
		server.once("error", () => reject(new Error(`Port ${port} is taken, and the suite needs it: free the port`)));
		server.listen(port, "127.0.0.1", () => server.close(resolve));
	});

function start(command, args, env, cleanup) {
	const child = spawn(command, args, { env, stdio: ["ignore", "inherit", "inherit"] });
	const exited = new Promise((resolve) => {
		child.once("exit", (code) => resolve(`exit code ${code}`));
		child.once("error", (e) => resolve(e.message));
	});
	cleanup.push(() => (child.kill(), exited));
	return (what, check) =>
		Promise.race([
			waitFor(what, check),
			exited.then((reason) => {
				throw new Error(`${command} did not start: ${reason}`);
			}),
		]);
}

async function run(cleanup) {
	const temp = mkdtempSync(join(tmpdir(), "stgui-e2e-"));
	cleanup.push(() => remove(temp));
	const mock = await startMockTwitch();
	cleanup.push(mock.close);
	const env = prepareConfig(temp, cleanup);

	for (const port of windows ? [DRIVER_PORTS[0], DEBUG_PORT] : DRIVER_PORTS) await portFree(port);
	const native = process.env.E2E_NATIVE_DRIVER;
	let capabilities;
	if (windows) {
		// WebView2 150+ ignores the WEBVIEW2_* variables in elevated processes, so msedgedriver cannot launch the app: it attaches to the port from tauri.e2e.conf.json.
		await start(application, [], env, cleanup)("the WebView2 debugging port", () =>
			fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`, { signal: AbortSignal.timeout(2_000) }).then((r) => r.ok),
		);
		await start(native ?? "msedgedriver", [`--port=${DRIVER_PORTS[0]}`], env, cleanup)("msedgedriver", () =>
			driverReady(DRIVER),
		);
		capabilities = { browserName: "webview2", "ms:edgeOptions": { debuggerAddress: `127.0.0.1:${DEBUG_PORT}` } };
	} else {
		await start("tauri-driver", native ? ["--native-driver", native] : [], env, cleanup)("tauri-driver", () =>
			driverReady(DRIVER),
		);
		capabilities = { "tauri:options": { application } };
	}

	const app = await newSession(DRIVER, capabilities);
	cleanup.push(app.close);

	await waitFor("the startup dialogs", () => app.execute('return localStorage.getItem("versioncheck") !== null'));
	await waitFor("the startup dialogs to close", () =>
		app.execute(`
			const dialog = document.querySelector("dialog[open]");
			dialog?.dispatchEvent(new Event("cancel", { cancelable: true }));
			return !dialog;
		`),
	);

	await waitFor("the streams list", () =>
		app.execute('return location.pathname === "/streams" && document.querySelector("article header a")?.textContent'),
	);
	assert.ok(mock.requests.includes("GET /helix/streams"), "the streams list did not come from the mock");
	await app.click("article .image > button:not(.expand)");

	const expected = `fake-streamlink output for https://twitch.tv/${stream.user_login}`;
	const log = await waitFor("the Streamlink output in the streaming dialog", () =>
		app.execute('return document.querySelector("dialog[open] .log")?.textContent'),
	);
	assert.ok(log.includes(expected), `the dialog shows ${JSON.stringify(log)}, expected ${JSON.stringify(expected)}`);
}

test("a stream launched from the streams list shows the Streamlink output", { timeout: 300_000 }, async () => {
	assert.ok(existsSync(application), `${application} is missing: run "npm run e2e:build" first`);
	const cleanup = [];
	let failure;
	try {
		await run(cleanup);
	} catch (e) {
		failure = e;
	}
	for (const step of cleanup.reverse()) {
		try {
			await step();
		} catch (e) {
			console.warn(`Cleanup failed: ${e.message}`);
			failure ??= e;
		}
	}
	if (failure) throw failure;
});
