import { describe, expect, it } from "vitest";
import { resolveRoute, ROUTES } from "./routes";

describe("resolveRoute", () => {
	it("accepts the static paths and paths with a value for dynamic segments", () => {
		expect(ROUTES).toHaveLength(29);
		for (const route of ROUTES.filter((route) => !route.includes("["))) expect(resolveRoute(route)).toBe(route);
		expect(resolveRoute("/channel/12345/settings")).toBe("/channel/12345/settings");
		expect(resolveRoute("/games/509658")).toBe("/games/509658");
		expect(resolveRoute("/team/some-team_1/members")).toBe("/team/some-team_1/members");
		expect(resolveRoute("/search?filter=channels&query=foo%20bar")).toBe("/search?filter=channels&query=foo%20bar");
	});

	it("accepts the 2.x route names without dynamic segments", () => {
		expect(resolveRoute("index")).toBe("/");
		expect(resolveRoute("settings.gui")).toBe("/settings/gui");
		expect(resolveRoute("user.followedStreams")).toBe("/user/followedStreams");
		expect(resolveRoute("games.index")).toBe("/games");
		expect(resolveRoute("about")).toBe("/about");
	});

	it("rejects everything else", () => {
		for (const target of [
			"",
			"unknown",
			"games.game",
			"channel.settings",
			"user.followedstreams",
			"/unknown",
			"/settings/unknown",
			"/settings/gui/",
			"//evil.example/streams",
			"/channel//settings",
			"/channel/[user_id]",
			"/channel/../about",
			"/channel/a%2Fb",
			"/games/1/2",
			"/about#x",
			"/search?a=1?b=2",
			"/search?q=<script>",
			"https://evil.example/",
			"javascript:alert(1)",
			"constructor",
			"__proto__",
		]) {
			expect(resolveRoute(target), target).toBeNull();
		}
		expect(resolveRoute(null as unknown as string)).toBeNull();
	});
});
