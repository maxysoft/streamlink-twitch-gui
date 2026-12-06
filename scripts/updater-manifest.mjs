#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const REPOSITORY = "https://github.com/maxysoft/streamlink-twitch-gui";
const SEMVER =
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

export const PLATFORMS = {
	"windows-x86_64": "windows-x64-setup.exe",
	"linux-x86_64": "linux-x86_64.AppImage",
	"darwin-x86_64": "macos-universal.app.tar.gz",
	"darwin-aarch64": "macos-universal.app.tar.gz",
};

function parseVersion(version) {
	const match = String(version).match(SEMVER);
	if (!match) {
		throw new Error(`Not a SemVer version: ${JSON.stringify(version)}`);
	}
	return {
		core: match.slice(1, 4).map(Number),
		pre: match[4] === undefined ? [] : match[4].split("."),
	};
}

export function compareVersions(a, b) {
	const left = parseVersion(a);
	const right = parseVersion(b);
	for (let i = 0; i < 3; i++) {
		if (left.core[i] !== right.core[i]) {
			return left.core[i] < right.core[i] ? -1 : 1;
		}
	}
	if (!left.pre.length || !right.pre.length) {
		return (left.pre.length ? 0 : 1) - (right.pre.length ? 0 : 1);
	}
	for (let i = 0; i < Math.min(left.pre.length, right.pre.length); i++) {
		const [x, y] = [left.pre[i], right.pre[i]];
		if (x === y) {
			continue;
		}
		const [xNumeric, yNumeric] = [/^\d+$/.test(x), /^\d+$/.test(y)];
		if (xNumeric && yNumeric) {
			return BigInt(x) < BigInt(y) ? -1 : 1;
		}
		if (xNumeric !== yNumeric) {
			return xNumeric ? -1 : 1;
		}
		return x < y ? -1 : 1;
	}
	return Math.sign(left.pre.length - right.pre.length);
}

export function changelogNotes(changelog, version) {
	const lines = changelog.split(/\r?\n/);
	const start = lines.findIndex(
		(line) => line.startsWith(`## [${version}]`) || line.startsWith(`## [v${version}]`),
	);
	if (start < 0) {
		return "";
	}
	const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
	return lines
		.slice(start + 1, end < 0 ? undefined : end)
		.join("\n")
		.trim();
}

export function buildManifest({ version, tag, notes, pubDate, signatures }) {
	parseVersion(version);
	const platforms = {};
	for (const [platform, suffix] of Object.entries(PLATFORMS)) {
		const asset = `streamlink-twitch-gui-${version}-${suffix}`;
		const signature = signatures[asset];
		if (!signature) {
			throw new Error(`Missing signature for ${asset}`);
		}
		platforms[platform] = {
			signature,
			url: `${REPOSITORY}/releases/download/${encodeURIComponent(tag)}/${asset}`,
		};
	}
	return { version, notes, pub_date: pubDate, platforms };
}

export function channelsToReplace({ version, prerelease, current }) {
	const channels =
		prerelease || parseVersion(version).pre.length ? ["beta"] : ["latest", "beta"];
	return channels.filter(
		(channel) =>
			current[channel] === undefined || compareVersions(version, current[channel]) >= 0,
	);
}

function build([dir, version, tag, changelogPath]) {
	const signatures = {};
	for (const suffix of new Set(Object.values(PLATFORMS))) {
		const asset = `streamlink-twitch-gui-${version}-${suffix}`;
		if (!existsSync(join(dir, asset))) {
			throw new Error(`Missing asset ${asset}`);
		}
		signatures[asset] = readFileSync(join(dir, `${asset}.sig`), "utf8").trim();
	}
	const notes = existsSync(changelogPath)
		? changelogNotes(readFileSync(changelogPath, "utf8"), version)
		: "";
	const manifest = buildManifest({
		version,
		tag,
		notes,
		pubDate: new Date().toISOString(),
		signatures,
	});
	writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
}

function channels([manifestPath, prerelease, currentDir, outDir]) {
	const content = readFileSync(manifestPath, "utf8");
	const { version } = JSON.parse(content);
	const current = {};
	for (const channel of ["latest", "beta"]) {
		const path = join(currentDir, `${channel}.json`);
		if (existsSync(path)) {
			current[channel] = JSON.parse(readFileSync(path, "utf8")).version;
		}
	}
	const replace = channelsToReplace({ version, prerelease: prerelease === "true", current });
	mkdirSync(outDir, { recursive: true });
	for (const channel of replace) {
		writeFileSync(join(outDir, `${channel}.json`), content);
	}
	console.log(
		replace.length
			? `${version} replaces ${replace.join(", ")}`
			: `${version} is older than the published manifests, nothing replaced`,
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const [command, ...args] = process.argv.slice(2);
	const commands = { build, channels };
	if (!commands[command] || args.length !== 4) {
		console.error(
			"Usage: updater-manifest.mjs build <assets-dir> <version> <tag> <changelog>\n" +
				"       updater-manifest.mjs channels <manifest> <prerelease: true|false> <current-dir> <out-dir>",
		);
		process.exit(2);
	}
	commands[command](args);
}
