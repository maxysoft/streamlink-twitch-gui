import { describe, expect, it } from "vitest";
import { filterChannels, isChannelId, resolveChannel, setChannelValue, type ChannelValues } from "./channel";
import type { ChannelSettings } from "./schema";

const globals: ChannelValues = {
	streaming_quality: "source",
	streaming_low_latency: false,
	streams_chat_open: true,
	notification_enabled: true,
};

describe("channel settings", () => {
	it("uses the global values without overrides", () => {
		expect(resolveChannel(undefined, globals)).toEqual(globals);
		expect(
			resolveChannel(
				{ streaming_quality: null, streaming_low_latency: null, streams_chat_open: null, notification_enabled: null },
				globals,
			),
		).toEqual(globals);
	});

	it("lets an override win, also when it is false", () => {
		expect(resolveChannel({ streaming_quality: "low", streams_chat_open: false }, globals)).toEqual({
			...globals,
			streaming_quality: "low",
			streams_chat_open: false,
		});
	});

	it("ignores unknown keys", () => {
		expect(resolveChannel({ other: 1 } as Partial<ChannelSettings>, globals)).toEqual(globals);
	});

	it("creates the entry on the first override", () => {
		const channels: Record<string, ChannelSettings> = {};
		setChannelValue(channels, "123", "streaming_quality", "audio");
		expect(channels).toEqual({
			"123": {
				streaming_quality: "audio",
				streaming_low_latency: null,
				streams_chat_open: null,
				notification_enabled: null,
			},
		});
	});

	it("removes the entry with its last override", () => {
		const channels: Record<string, ChannelSettings> = {};
		setChannelValue(channels, "123", "streaming_quality", "audio");
		setChannelValue(channels, "123", "notification_enabled", false);
		setChannelValue(channels, "123", "streaming_quality", null);
		expect(Object.keys(channels)).toEqual(["123"]);
		setChannelValue(channels, "123", "notification_enabled", null);
		expect(channels).toEqual({});
	});

	it("refuses ids that are not Twitch user ids", () => {
		const channels: Record<string, ChannelSettings> = {};
		for (const id of ["", "abc", "__proto__", "1".repeat(21), "12 "]) {
			setChannelValue(channels, id, "streams_chat_open", true);
			expect(isChannelId(id)).toBe(false);
		}
		expect(channels).toEqual({});
		expect(isChannelId("123456")).toBe(true);
	});

	it("filters by id, login and display name", () => {
		const ids = ["1", "22", "333"];
		const names = { "1": { login: "foo", display_name: "Foo" }, "22": { login: "bar", display_name: "BarBaz" } };
		expect(filterChannels(ids, names, "")).toEqual(ids);
		expect(filterChannels(ids, names, "?!")).toEqual(ids);
		expect(filterChannels(ids, names, "FO")).toEqual(["1"]);
		expect(filterChannels(ids, names, "baz")).toEqual(["22"]);
		expect(filterChannels(ids, names, "33")).toEqual(["333"]);
		expect(filterChannels(ids, names, "nothing")).toEqual([]);
	});
});
