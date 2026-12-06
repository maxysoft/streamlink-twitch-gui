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
		server.once("error", () => reject(new Error(`Port ${port} is taken, and tauri-driver needs it: free the port`)));
		server.listen(port, "127.0.0.1", () => server.close(resolve));
	});

async function run(cleanup) {
	const temp = mkdtempSync(join(tmpdir(), "stgui-e2e-"));
	cleanup.push(() => remove(temp));
	const mock = await startMockTwitch();
	cleanup.push(mock.close);
	const env = prepareConfig(temp, cleanup);

	for (const port of DRIVER_PORTS) await portFree(port);
	const native = process.env.E2E_NATIVE_DRIVER;
	const driver = spawn("tauri-driver", native ? ["--native-driver", native] : [], {
		env,
		stdio: ["ignore", "inherit", "inherit"],
	});
	const exited = new Promise((resolve) => {
		driver.once("exit", (code) => resolve(`exit code ${code}`));
		driver.once("error", (e) => resolve(e.message));
	});
	cleanup.push(() => (driver.kill(), exited));
	await Promise.race([
		waitFor("tauri-driver", () => driverReady(DRIVER)),
		exited.then((reason) => {
			throw new Error(`tauri-driver did not start: ${reason}`);
		}),
	]);

	const app = await newSession(DRIVER, application);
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

test("a stream launched from the streams list shows the Streamlink output", { timeout: 180_000 }, async () => {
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
