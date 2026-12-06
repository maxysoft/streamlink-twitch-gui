import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ORIGIN } from "./mock-twitch.mjs";

const app = (file) => JSON.parse(readFileSync(new URL(`../src-tauri/${file}`, import.meta.url), "utf8")).app;
const e2e = app("tauri.e2e.conf.json");
const production = app("tauri.conf.json");
assert.equal(
	e2e.security.csp,
	production.security.csp.replace("connect-src 'self'", `connect-src 'self' ${ORIGIN}`),
	"src-tauri/tauri.e2e.conf.json must be the production CSP plus the mock Twitch origin",
);
assert.deepEqual(
	e2e.windows.map(({ additionalBrowserArgs, ...window }) => window),
	production.windows,
	"src-tauri/tauri.e2e.conf.json windows must be the production windows plus additionalBrowserArgs",
);

const { status } = spawnSync(
	process.execPath,
	["node_modules/@tauri-apps/cli/tauri.js", "build", "--debug", "--no-bundle", "--config", "src-tauri/tauri.e2e.conf.json"],
	{ cwd: new URL("..", import.meta.url), stdio: "inherit", env: { ...process.env, VITE_TWITCH_ORIGIN: ORIGIN } },
);
process.exit(status ?? 1);
