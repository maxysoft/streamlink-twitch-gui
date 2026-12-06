export const SHOW_DEBUG_MESSAGE = 86_400_000;

export type VersionRecord = { version: string; showdebugmessage: number };
export type StartupModal = "debug" | "firstrun" | "changelog";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/;

function comparePrerelease(a: string | undefined, b: string | undefined): number {
	if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1;
	const left = a.split(".");
	const right = b.split(".");
	for (let i = 0; i < Math.max(left.length, right.length); i++) {
		const [x, y] = [left[i], right[i]];
		if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
		const [nx, ny] = [/^\d+$/.test(x), /^\d+$/.test(y)];
		const diff = nx && ny ? Number(x) - Number(y) : nx !== ny ? (nx ? -1 : 1) : x < y ? -1 : x > y ? 1 : 0;
		if (diff) return diff;
	}
	return 0;
}

/** An unreadable `a` counts as older. */
export function versionLt(a: string, b: string): boolean {
	const [left, right] = [a.match(SEMVER), b.match(SEMVER)];
	if (!left || !right) return !left && !!right;
	for (const i of [1, 2, 3]) {
		const diff = Number(left[i]) - Number(right[i]);
		if (diff) return diff < 0;
	}
	return comparePrerelease(left[4], right[4]) < 0;
}

export const isPrerelease = (version: string): boolean => !!version.match(SEMVER)?.[4];

export function parseRecord(value: string | null): VersionRecord | null {
	try {
		const { version, showdebugmessage } = JSON.parse(value ?? "null") as Partial<VersionRecord>;
		return typeof version === "string" ? { version, showdebugmessage: Number(showdebugmessage) || 0 } : null;
	} catch {
		return null;
	}
}

export function checkVersion(
	record: VersionRecord | null,
	options: { firstStart: boolean; version: string; debug: boolean; now: number },
): { modals: StartupModal[]; record: VersionRecord } {
	const { firstStart, version, debug, now } = options;
	const modals: StartupModal[] = [];
	const next = { version, showdebugmessage: record?.showdebugmessage ?? 0 };
	if (debug && now >= next.showdebugmessage) {
		modals.push("debug");
		next.showdebugmessage = now + SHOW_DEBUG_MESSAGE;
	}
	if (!record && firstStart) modals.push("firstrun");
	else if (versionLt(record?.version ?? "", version)) modals.push("changelog");
	else next.version = record?.version ?? version;
	return { modals, record: next };
}
