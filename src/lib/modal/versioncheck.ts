export const SHOW_DEBUG_MESSAGE = 86_400_000;
export const CHECK_AGAIN = 604_800_000;

export type VersionRecord = { version: string; showdebugmessage: number; checkagain: number };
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

export function parseRecord(value: string | null): VersionRecord | null {
	try {
		const { version, showdebugmessage, checkagain } = JSON.parse(value ?? "null") as Partial<VersionRecord>;
		if (typeof version !== "string") return null;
		return { version, showdebugmessage: Number(showdebugmessage) || 0, checkagain: Number(checkagain) || 0 };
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
	const next = { version, showdebugmessage: record?.showdebugmessage ?? 0, checkagain: record?.checkagain ?? 0 };
	if (debug && now >= next.showdebugmessage) {
		modals.push("debug");
		next.showdebugmessage = now + SHOW_DEBUG_MESSAGE;
	}
	if (!record && firstStart) modals.push("firstrun");
	else if (versionLt(record?.version ?? "", version)) modals.push("changelog");
	else next.version = record?.version ?? version;
	return { modals, record: next };
}

export const snooze = (record: VersionRecord, now: number): VersionRecord => ({ ...record, checkagain: now + CHECK_AGAIN });

/** A failed `check` throws and leaves the record alone, so the next start tries again. */
export async function checkRelease<T>(
	record: VersionRecord,
	now: number,
	check: () => Promise<T | null>,
): Promise<{ update: T | null; record: VersionRecord }> {
	if (now < record.checkagain) return { update: null, record };
	const update = await check();
	return { update, record: update ? record : snooze(record, now) };
}
