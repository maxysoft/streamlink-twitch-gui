import { describe, expect, it } from "vitest";
import { splitLinks } from "./links";

describe("splitLinks", () => {
	it("keeps text without links as one piece", () => {
		expect(splitLinks("Hello world,\nno links here.")).toEqual([{ text: "Hello world,\nno links here." }]);
		expect(splitLinks("")).toEqual([]);
	});

	it("links allowlisted hosts and hides the https scheme in the text", () => {
		expect(splitLinks("Docs: https://streamlink.github.io/cli.html, enjoy")).toEqual([
			{ text: "Docs: " },
			{ text: "streamlink.github.io/cli.html", url: "https://streamlink.github.io/cli.html" },
			{ text: ", enjoy" },
		]);
		expect(splitLinks("(www.twitch.tv/directory)")).toEqual([
			{ text: "(" },
			{ text: "www.twitch.tv/directory", url: "https://www.twitch.tv/directory" },
			{ text: ")" },
		]);
	});

	it("turns Twitch channel links into in-app channel links", () => {
		expect(splitLinks("Watch twitch.tv/Some_Channel and http://go.twitch.tv/other/profile!")).toEqual([
			{ text: "Watch " },
			{ text: "twitch.tv/Some_Channel", channel: "Some_Channel" },
			{ text: " and " },
			{ text: "http://go.twitch.tv/other/profile", channel: "other" },
			{ text: "!" },
		]);
		expect(splitLinks("www.twitch.tv/some/videos")[0]).toEqual({
			text: "www.twitch.tv/some/videos",
			url: "https://www.twitch.tv/some/videos",
		});
	});

	it("keeps an all-digit login an external link: the channel route would read it as a user id", () => {
		expect(splitLinks("twitch.tv/12345")).toEqual([{ text: "twitch.tv/12345", url: "https://www.twitch.tv/12345" }]);
		expect(splitLinks("https://www.twitch.tv/12345/profile")).toEqual([
			{ text: "www.twitch.tv/12345/profile", url: "https://www.twitch.tv/12345" },
		]);
		expect(splitLinks("twitch.tv/12345a")).toEqual([{ text: "twitch.tv/12345a", channel: "12345a" }]);
	});

	it("does not take Twitch site pages for channels", () => {
		expect(splitLinks("www.twitch.tv/Drops")).toEqual([{ text: "www.twitch.tv/Drops", url: "https://www.twitch.tv/Drops" }]);
	});

	it("leaves every other link as plain text", () => {
		for (const text of [
			"https://example.com/path",
			"discord.gg/abc",
			"http://www.twitch.tv/some/videos",
			"https://www.twitch.tv.evil.com/channel",
			"https://twitch.tv.evil.com/channel",
			"https://www.twitch.tv@evil.com/",
			"https://evil.com\\@www.twitch.tv/x",
			"https://www.twitch.tv:8443/some/videos",
			"javascript:alert(1)",
			"mail@www.twitch.tv",
			"@someone /r/sub",
		]) {
			expect(splitLinks(`see ${text} now`), text).toEqual([{ text: `see ${text} now` }]);
		}
	});
});
