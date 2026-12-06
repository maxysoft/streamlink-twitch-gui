import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
	buildManifest,
	changelogNotes,
	channelsToReplace,
	compareVersions,
} from "./updater-manifest.mjs";

const script = fileURLToPath(new URL("./updater-manifest.mjs", import.meta.url));
const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: "utf8" });

function withTempDir(callback) {
	const dir = mkdtempSync(join(tmpdir(), "updater-manifest-"));
	try {
		callback(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("compareVersions follows SemVer precedence", () => {
	const ordered = [
		"1.0.0-alpha",
		"1.0.0-alpha.1",
		"1.0.0-alpha.beta",
		"1.0.0-beta",
		"1.0.0-beta.2",
		"1.0.0-beta.11",
		"1.0.0-rc.1",
		"1.0.0",
		"1.0.1",
		"1.2.0",
		"1.10.0",
		"2.0.0-alpha.1",
		"2.0.0",
	];
	for (let i = 0; i < ordered.length; i++) {
		for (let j = 0; j < ordered.length; j++) {
			assert.equal(
				compareVersions(ordered[i], ordered[j]),
				Math.sign(i - j),
				`${ordered[i]} <=> ${ordered[j]}`,
			);
		}
	}
	assert.equal(compareVersions("1.0.0+build.1", "1.0.0+build.2"), 0);
	for (const invalid of ["v1.0.0", "1.0", "1.0.0-", "01.0.0", "", "1.0.0 "]) {
		assert.throws(() => compareVersions(invalid, "1.0.0"), /Not a SemVer version/);
	}
});

test("changelogNotes returns the section of one version", () => {
	const changelog = [
		"Changelog",
		"===",
		"",
		"## [v3.0.0](https://example.invalid) (2026-12-06)",
		"",
		"- Stable",
		"",
		"## [3.0.0-beta.1] - 2026-12-01",
		"",
		"- Beta",
		"- More",
		"",
		"## [v2.7.3]",
		"- Old",
	].join("\r\n");
	assert.equal(changelogNotes(changelog, "3.0.0"), "- Stable");
	assert.equal(changelogNotes(changelog, "3.0.0-beta.1"), "- Beta\n- More");
	assert.equal(changelogNotes(changelog, "2.7.3"), "- Old");
	assert.equal(changelogNotes(changelog, "3.0"), "");
	assert.equal(changelogNotes(changelog, "9.9.9"), "");
});

test("buildManifest maps the four updater platforms to their assets", () => {
	const base = "https://github.com/maxysoft/streamlink-twitch-gui/releases/download/v3.0.0-beta.1";
	const name = "streamlink-twitch-gui-3.0.0-beta.1";
	const signatures = {
		[`${name}-windows-x64-setup.exe`]: "sig-windows",
		[`${name}-linux-x86_64.AppImage`]: "sig-linux",
		[`${name}-macos-universal.app.tar.gz`]: "sig-macos",
	};
	const manifest = buildManifest({
		version: "3.0.0-beta.1",
		tag: "v3.0.0-beta.1",
		notes: "- Beta",
		pubDate: "2026-12-06T00:00:00.000Z",
		signatures,
	});
	assert.deepEqual(manifest, {
		version: "3.0.0-beta.1",
		notes: "- Beta",
		pub_date: "2026-12-06T00:00:00.000Z",
		platforms: {
			"windows-x86_64": {
				signature: "sig-windows",
				url: `${base}/${name}-windows-x64-setup.exe`,
			},
			"linux-x86_64": {
				signature: "sig-linux",
				url: `${base}/${name}-linux-x86_64.AppImage`,
			},
			"darwin-x86_64": {
				signature: "sig-macos",
				url: `${base}/${name}-macos-universal.app.tar.gz`,
			},
			"darwin-aarch64": {
				signature: "sig-macos",
				url: `${base}/${name}-macos-universal.app.tar.gz`,
			},
		},
	});
	for (const missing of Object.keys(signatures)) {
		assert.throws(
			() =>
				buildManifest({
					version: "3.0.0-beta.1",
					tag: "v3.0.0-beta.1",
					notes: "",
					pubDate: "",
					signatures: { ...signatures, [missing]: "" },
				}),
			/Missing signature/,
		);
	}
});

test("channelsToReplace never downgrades a channel", () => {
	const replace = (version, prerelease, current) =>
		channelsToReplace({ version, prerelease, current });
	assert.deepEqual(replace("3.0.0", false, {}), ["latest", "beta"]);
	assert.deepEqual(replace("3.0.0-beta.1", true, {}), ["beta"]);
	assert.deepEqual(replace("3.0.0-beta.1", false, {}), ["beta"]);
	assert.deepEqual(replace("3.0.0", true, {}), ["beta"]);
	assert.deepEqual(replace("3.0.0", false, { latest: "2.9.0", beta: "3.0.0-rc.1" }), [
		"latest",
		"beta",
	]);
	assert.deepEqual(replace("3.0.1", false, { latest: "3.0.0", beta: "3.1.0-beta.1" }), ["latest"]);
	assert.deepEqual(replace("3.0.0", false, { latest: "3.0.1", beta: "3.0.1" }), []);
	assert.deepEqual(replace("3.0.0", false, { latest: "3.0.0", beta: "3.0.0" }), ["latest", "beta"]);
	assert.deepEqual(replace("3.1.0-beta.1", true, { latest: "3.0.0", beta: "3.1.0-beta.2" }), []);
	assert.throws(() => replace("3.0.0", false, { latest: "broken" }), /Not a SemVer version/);
});

test("build writes latest.json from the signature files", () => {
	withTempDir((dir) => {
		const name = "streamlink-twitch-gui-3.0.0";
		const assets = [
			`${name}-windows-x64-setup.exe`,
			`${name}-linux-x86_64.AppImage`,
			`${name}-macos-universal.app.tar.gz`,
		];
		for (const asset of assets) {
			writeFileSync(join(dir, asset), "");
			writeFileSync(join(dir, `${asset}.sig`), `sig of ${asset}\n`);
		}
		const changelog = join(dir, "CHANGELOG.md");
		writeFileSync(changelog, "## [v3.0.0](https://example.invalid) (2026-12-06)\n\n- Stable\n");
		run("build", dir, "3.0.0", "v3.0.0", changelog);
		const manifest = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8"));
		assert.equal(manifest.version, "3.0.0");
		assert.equal(manifest.notes, "- Stable");
		assert.ok(!Number.isNaN(Date.parse(manifest.pub_date)));
		assert.equal(manifest.platforms["linux-x86_64"].signature, `sig of ${assets[1]}`);
		assert.equal(
			manifest.platforms["darwin-aarch64"].url,
			`https://github.com/maxysoft/streamlink-twitch-gui/releases/download/v3.0.0/${assets[2]}`,
		);

		rmSync(join(dir, assets[0]));
		assert.throws(
			() =>
				execFileSync(process.execPath, [script, "build", dir, "3.0.0", "v3.0.0", changelog], {
					stdio: "pipe",
				}),
			/Missing asset/,
		);
	});
});

test("channels writes only the manifests to replace", () => {
	withTempDir((dir) => {
		const manifest = join(dir, "new.json");
		const current = join(dir, "current");
		const out = join(dir, "out");
		mkdirSync(current);
		writeFileSync(manifest, JSON.stringify({ version: "3.0.1", platforms: {} }));
		writeFileSync(join(current, "latest.json"), JSON.stringify({ version: "3.0.0" }));
		writeFileSync(join(current, "beta.json"), JSON.stringify({ version: "3.1.0-beta.1" }));
		assert.match(run("channels", manifest, "false", current, out), /^3\.0\.1 replaces latest\n$/);
		assert.deepEqual(readdirSync(out), ["latest.json"]);
		assert.equal(readFileSync(join(out, "latest.json"), "utf8"), readFileSync(manifest, "utf8"));
	});
});
