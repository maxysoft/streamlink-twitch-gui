import { describe, expect, it } from "vitest";
import { isAllowedUrl } from "./links";

describe("isAllowedUrl", () => {
	it("accepts https links to Twitch, the Streamlink docs and the project on GitHub", () => {
		for (const url of [
			"https://www.twitch.tv/somechannel",
			"https://id.twitch.tv/oauth2/authorize?client_id=x",
			"https://streamlink.github.io/cli.html#cmdoption-player",
			"https://github.com/maxysoft/streamlink-twitch-gui",
			"https://github.com/maxysoft/streamlink-twitch-gui/releases/tag/v3.0.0",
			"https://github.com/streamlink/streamlink-twitch-gui/wiki",
		])
			expect(isAllowedUrl(url), url).toBe(true);
	});

	it("rejects other hosts, schemes, ports, credentials and look-alike paths", () => {
		for (const url of [
			"https://example.com/",
			"http://www.twitch.tv/somechannel",
			"https://twitch.tv.example.com/",
			"https://www.twitch.tv:8443/",
			"https://user:pass@www.twitch.tv/",
			"https://github.com/maxysoft/streamlink-twitch-gui-fake",
			"https://github.com/maxysoft/other",
			"file:///etc/passwd",
			"javascript:alert(1)",
			"not a url",
		])
			expect(isAllowedUrl(url), url).toBe(false);
	});
});
