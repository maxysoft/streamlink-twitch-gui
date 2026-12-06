import { describe, expect, it } from "vitest";
import { CHECK_AGAIN, checkRelease, checkVersion, parseRecord, SHOW_DEBUG_MESSAGE, snooze, versionLt } from "./versioncheck";

describe("versionLt", () => {
	it("orders versions as semver does", () => {
		const ordered = ["2.7.3", "2.10.0", "3.0.0-alpha.3", "3.0.0-alpha.10", "3.0.0-alpha.beta", "3.0.0-beta", "3.0.0-beta.1", "3.0.0", "3.0.1"];
		for (let i = 0; i < ordered.length; i++) {
			for (let j = 0; j < ordered.length; j++) {
				expect(versionLt(ordered[i], ordered[j]), `${ordered[i]} < ${ordered[j]}`).toBe(i < j);
			}
		}
		expect(versionLt("3.0.0+build", "3.0.0")).toBe(false);
	});

	it("treats an unreadable stored version as older", () => {
		expect(versionLt("", "3.0.0")).toBe(true);
		expect(versionLt("garbage", "3.0.0")).toBe(true);
		expect(versionLt("3.0.0", "garbage")).toBe(false);
	});
});

describe("parseRecord", () => {
	it("reads a stored record and rejects anything else", () => {
		expect(parseRecord('{"version":"3.0.0","showdebugmessage":5}')).toEqual({ version: "3.0.0", showdebugmessage: 5, checkagain: 0 });
		expect(parseRecord('{"version":"3.0.0","showdebugmessage":"x","checkagain":9}')).toEqual({ version: "3.0.0", showdebugmessage: 0, checkagain: 9 });
		for (const bad of [null, "", "null", "{", '{"version":3}', "[]"]) expect(parseRecord(bad)).toBeNull();
	});
});

describe("checkVersion", () => {
	const options = { firstStart: false, version: "3.0.0", debug: false, now: 1000 };

	it("greets a new user once", () => {
		const first = checkVersion(null, { ...options, firstStart: true });
		expect(first).toEqual({ modals: ["firstrun"], record: { version: "3.0.0", showdebugmessage: 0, checkagain: 0 } });
		expect(checkVersion(first.record, { ...options, firstStart: true }).modals).toEqual([]);
	});

	it("shows the changelog after an upgrade, also to a 2.x user without a record", () => {
		expect(checkVersion(null, options)).toEqual({ modals: ["changelog"], record: { version: "3.0.0", showdebugmessage: 0, checkagain: 0 } });
		const upgraded = checkVersion({ version: "3.0.0-alpha.3", showdebugmessage: 7, checkagain: 9 }, options);
		expect(upgraded).toEqual({ modals: ["changelog"], record: { version: "3.0.0", showdebugmessage: 7, checkagain: 9 } });
		expect(checkVersion(upgraded.record, options).modals).toEqual([]);
	});

	it("keeps the stored version after a downgrade", () => {
		expect(checkVersion({ version: "3.1.0", showdebugmessage: 0, checkagain: 0 }, options)).toEqual({
			modals: [],
			record: { version: "3.1.0", showdebugmessage: 0, checkagain: 0 },
		});
	});

	it("shows the debug message at most once a day", () => {
		const record = { version: "3.0.0", showdebugmessage: 0, checkagain: 0 };
		const shown = checkVersion(record, { ...options, debug: true });
		expect(shown).toEqual({ modals: ["debug"], record: { version: "3.0.0", showdebugmessage: 1000 + SHOW_DEBUG_MESSAGE, checkagain: 0 } });
		expect(checkVersion(shown.record, { ...options, debug: true, now: SHOW_DEBUG_MESSAGE + 999 }).modals).toEqual([]);
		expect(checkVersion(shown.record, { ...options, debug: true, now: SHOW_DEBUG_MESSAGE + 1000 }).modals).toEqual(["debug"]);
		expect(checkVersion(null, { ...options, firstStart: true, debug: true }).modals).toEqual(["debug", "firstrun"]);
	});
});

describe("checkRelease", () => {
	const record = { version: "3.0.0", showdebugmessage: 0, checkagain: 5000 };
	const found = { version: "3.1.0" };

	it("offers a found release and leaves the snooze to the user", async () => {
		expect(await checkRelease(record, 5000, async () => found)).toEqual({ update: found, record });
		expect(snooze(record, 5000)).toEqual({ ...record, checkagain: 5000 + CHECK_AGAIN });
	});

	it("does not ask again before the snooze ends", async () => {
		const check = async () => {
			throw new Error("asked");
		};
		expect(await checkRelease(record, 4999, check)).toEqual({ update: null, record });
	});

	it("waits a week after finding nothing new", async () => {
		expect(await checkRelease(record, 6000, async () => null)).toEqual({
			update: null,
			record: { ...record, checkagain: 6000 + CHECK_AGAIN },
		});
	});

	it("tries again on the next start after a failed check", async () => {
		await expect(checkRelease(record, 6000, () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
	});
});
