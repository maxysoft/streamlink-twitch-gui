import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const DRIVER = "http://127.0.0.1:4444";

function prepareConfig(temp) {
	const env = { ...process.env };
	let base;
	if (windows) {
		// Tauri asks Windows for the known folders, so no environment variable can move the config directory.
		base = process.env.APPDATA;
	} else {
		base = join(temp, "config");
		Object.assign(env, {
			HOME: temp,
			XDG_CONFIG_HOME: base,
			XDG_DATA_HOME: join(temp, "data"),
			XDG_CACHE_HOME: join(temp, "cache"),
		});
	}
	const dir = join(base, identifier);
	assert.ok(!existsSync(dir), `${dir} exists: the suite will not overwrite real settings`);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "settings.json"),
		JSON.stringify({ version: 1, settings: { gui: { homepage: "/streams" } }, auth: { storage: "file", token: TOKEN } }),
	);
	const provider = { exec: process.execPath, pythonscript: join(root, "e2e", "fake-streamlink.mjs") };
	writeFileSync(
		join(dir, "launch.json"),
		JSON.stringify({ streaming: { provider: "streamlink-python", providers: { "streamlink-python": provider } } }),
	);
	return { env, dir };
}

test("a stream launched from the streams list shows the Streamlink output", { timeout: 180_000 }, async () => {
	assert.ok(existsSync(application), `${application} is missing: run "npm run e2e:build" first`);
	const cleanup = [];
	try {
		const temp = mkdtempSync(join(tmpdir(), "stgui-e2e-"));
		cleanup.push(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5 }));
		const mock = await startMockTwitch();
		cleanup.push(mock.close);
		const { env, dir } = prepareConfig(temp);
		cleanup.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

		const native = process.env.E2E_NATIVE_DRIVER;
		const driver = spawn("tauri-driver", native ? ["--native-driver", native] : [], {
			env,
			stdio: ["ignore", "inherit", "inherit"],
		});
		let failed;
		const exited = new Promise((resolve) => {
			driver.once("exit", (code) => resolve((failed = `exit code ${code}`)));
			driver.once("error", (e) => resolve((failed = e.message)));
		});
		cleanup.push(() => (driver.kill(), exited));
		await waitFor("tauri-driver", () => {
			if (failed !== undefined) throw new Error(`tauri-driver did not start: ${failed}`);
			return driverReady(DRIVER);
		});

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
	} finally {
		for (const step of cleanup.reverse()) {
			await Promise.resolve()
				.then(step)
				.catch((e) => console.warn(`Cleanup failed: ${e.message}`));
		}
	}
});
