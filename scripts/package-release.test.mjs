import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("./package-release.sh", import.meta.url));
const name = "streamlink-twitch-gui-1.2.3";
const bundles = [
	"release/bundle/nsis/Streamlink Twitch GUI_1.2.3_x64-setup.exe",
	"release/bundle/appimage/Streamlink Twitch GUI_1.2.3_amd64.AppImage",
	"universal-apple-darwin/release/bundle/macos/Streamlink Twitch GUI.app.tar.gz",
];
const others = [
	"release/streamlink-twitch-gui.exe",
	"release/streamlink-twitch-gui",
	"universal-apple-darwin/release/bundle/dmg/Streamlink Twitch GUI_1.2.3_universal.dmg",
];

function packaged(os, signed, { signatures = signed } = {}) {
	const root = mkdtempSync(join(tmpdir(), "package-release-"));
	try {
		const script = join(root, "scripts/package-release.sh");
		const files = [...bundles, ...others, ...(signatures ? bundles.map((file) => `${file}.sig`) : [])];
		for (const file of files) {
			const path = join(root, "src-tauri/target", file);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, "");
		}
		mkdirSync(join(root, "scripts"));
		mkdirSync(join(root, "bin"));
		copyFileSync(source, script);
		writeFileSync(join(root, "LICENSE"), "");
		writeFileSync(join(root, "bin/7z"), '#!/bin/sh\nls -A "$4" > "$3"\n');
		chmodSync(join(root, "bin/7z"), 0o755);
		execFileSync("bash", [script, os, "1.2.3", String(signed)], {
			env: { ...process.env, PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}` },
			stdio: "pipe",
		});
		return readdirSync(join(root, "dist")).sort();
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("signed packaging keeps the updater bundles and their signatures", () => {
	assert.deepEqual(packaged("Windows", true), [
		`${name}-windows-x64-portable.zip`,
		`${name}-windows-x64-setup.exe`,
		`${name}-windows-x64-setup.exe.sig`,
	]);
	assert.deepEqual(packaged("Linux", true), [
		`${name}-linux-x86_64.AppImage`,
		`${name}-linux-x86_64.AppImage.sig`,
		`${name}-linux-x86_64.tar.gz`,
	]);
	assert.deepEqual(packaged("macOS", true), [
		`${name}-macos-universal.app.tar.gz`,
		`${name}-macos-universal.app.tar.gz.sig`,
		`${name}-macos-universal.dmg`,
	]);
});

test("signed packaging fails without a signature", () => {
	for (const os of ["Windows", "Linux", "macOS"]) {
		assert.throws(() => packaged(os, true, { signatures: false }), /\.sig/);
	}
});

test("unsigned packaging has no signatures and no updater-only bundle", () => {
	for (const signatures of [false, true]) {
		assert.deepEqual(packaged("Windows", false, { signatures }), [
			`${name}-windows-x64-portable.zip`,
			`${name}-windows-x64-setup.exe`,
		]);
		assert.deepEqual(packaged("Linux", false, { signatures }), [
			`${name}-linux-x86_64.AppImage`,
			`${name}-linux-x86_64.tar.gz`,
		]);
		assert.deepEqual(packaged("macOS", false, { signatures }), [`${name}-macos-universal.dmg`]);
	}
});
