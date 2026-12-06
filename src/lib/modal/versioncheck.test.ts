import { describe, expect, it } from "vitest";
import { checkVersion, isPrerelease, parseRecord, SHOW_DEBUG_MESSAGE, versionLt } from "./versioncheck";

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

	it("knows pre-releases", () => {
		expect(isPrerelease("3.0.0-alpha.3")).toBe(true);
		expect(isPrerelease("3.0.0")).toBe(false);
	});
});

describe("parseRecord", () => {
	it("reads a stored record and rejects anything else", () => {
		expect(parseRecord('{"version":"3.0.0","showdebugmessage":5}')).toEqual({ version: "3.0.0", showdebugmessage: 5 });
		expect(parseRecord('{"version":"3.0.0","showdebugmessage":"x"}')).toEqual({ version: "3.0.0", showdebugmessage: 0 });
		for (const bad of [null, "", "null", "{", '{"version":3}', "[]"]) expect(parseRecord(bad)).toBeNull();
	});
});

describe("checkVersion", () => {
	const options = { firstStart: false, version: "3.0.0", debug: false, now: 1000 };

	it("greets a new user once", () => {
		const first = checkVersion(null, { ...options, firstStart: true });
		expect(first).toEqual({ modals: ["firstrun"], record: { version: "3.0.0", showdebugmessage: 0 } });
		expect(checkVersion(first.record, { ...options, firstStart: true }).modals).toEqual([]);
	});

	it("shows the changelog after an upgrade, also to a 2.x user without a record", () => {
		expect(checkVersion(null, options)).toEqual({ modals: ["changelog"], record: { version: "3.0.0", showdebugmessage: 0 } });
		const upgraded = checkVersion({ version: "3.0.0-alpha.3", showdebugmessage: 7 }, options);
		expect(upgraded).toEqual({ modals: ["changelog"], record: { version: "3.0.0", showdebugmessage: 7 } });
		expect(checkVersion(upgraded.record, options).modals).toEqual([]);
	});

	it("keeps the stored version after a downgrade", () => {
		expect(checkVersion({ version: "3.1.0", showdebugmessage: 0 }, options)).toEqual({
			modals: [],
			record: { version: "3.1.0", showdebugmessage: 0 },
		});
	});

	it("shows the debug message at most once a day", () => {
		const record = { version: "3.0.0", showdebugmessage: 0 };
		const shown = checkVersion(record, { ...options, debug: true });
		expect(shown).toEqual({ modals: ["debug"], record: { version: "3.0.0", showdebugmessage: 1000 + SHOW_DEBUG_MESSAGE } });
		expect(checkVersion(shown.record, { ...options, debug: true, now: SHOW_DEBUG_MESSAGE + 999 }).modals).toEqual([]);
		expect(checkVersion(shown.record, { ...options, debug: true, now: SHOW_DEBUG_MESSAGE + 1000 }).modals).toEqual(["debug"]);
		expect(checkVersion(null, { ...options, firstStart: true, debug: true }).modals).toEqual(["debug", "firstrun"]);
	});
});
