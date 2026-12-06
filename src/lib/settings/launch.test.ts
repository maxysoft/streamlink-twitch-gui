import { describe, expect, it, vi } from "vitest";
import type { LaunchSettings, RiskyField } from "../commands";
import en from "../i18n/locales/en.json";
import {
	CHAT_SUBSTITUTIONS,
	chatAttributes,
	chatFilePlaceholder,
	chatProviders,
	chatRiskyField,
	clampInt,
	createSaver,
	detectPlatform,
	docsUrl,
	isValidQuality,
	normalizeLaunch,
	NUMBER_RANGES,
	PLAYER_SUBSTITUTIONS,
	playerExecPlaceholder,
	playerParams,
	playerPresets,
	riskyValue,
	streamingProviders,
	submitRisky,
} from "./launch";

const text = (key: string): unknown =>
	key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);

const empty = (): LaunchSettings =>
	normalizeLaunch({
		streaming: {
			provider: "streamlink",
			providers: {},
			quality: "source",
			qualities: {},
			player: "default",
			players: {},
			webbrowser: true,
			webbrowser_executable: null,
			webbrowser_headless: true,
			low_latency: false,
			player_input: "stdin",
			player_no_close: false,
			hls_live_edge: 3,
			stream_segment_threads: 1,
			retry_open: 1,
			retry_streams: 1,
			advanced: false,
		},
		chat: { provider: "browser", providers: {} },
	});

describe("platform lists", () => {
	it("detects the platform from the user agent", () => {
		expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")).toBe("win32");
		expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15")).toBe("darwin");
		expect(detectPlatform("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15")).toBe("linux");
	});

	it("lists the streaming providers with their default executables", () => {
		expect(streamingProviders("win32")).toEqual([
			{ id: "streamlink", name: "Streamlink", label: "Streamlink", python: null, exec: "streamlinkw.exe", pythonscript: null },
			{
				id: "streamlink-python",
				name: "Streamlink",
				label: "Streamlink (Python)",
				python: ">=3.6",
				exec: "pythonw.exe",
				pythonscript: "streamlink-script.py",
			},
		]);
	});

	it("offers only the players of the platform", () => {
		expect(playerPresets("linux")).toEqual(["default", "vlc", "mpv"]);
		expect(playerPresets("win32")).toEqual(["default", "vlc", "mpv", "mpc", "potplayer"]);
	});

	it("drops the player parameters without arguments on the platform", () => {
		expect(playerParams("vlc", "darwin").map(({ name }) => name)).toEqual(["close", "title"]);
		expect(playerParams("vlc", "linux")[0]).toEqual({ name: "instance", args: "--no-one-instance" });
		expect(playerParams("default", "linux")).toEqual([]);
		expect(playerParams("constructor", "linux")).toEqual([]);
	});

	it("builds the player executable placeholder", () => {
		expect(playerExecPlaceholder("mpc", "win32")).toBe("mpc-hc64.exe; mpc-hc.exe");
		expect(playerExecPlaceholder("vlc", "linux")).toBe("vlc");
		expect(playerExecPlaceholder("mpc", "linux")).toBeNull();
		expect(playerExecPlaceholder("default", "linux")).toBeNull();
	});

	it("offers only the chat applications of the platform", () => {
		expect(chatProviders("linux")).toEqual(["browser", "chromium", "chrome", "chatterino", "chatty", "custom"]);
		expect(chatProviders("win32")).toContain("chatty-standalone");
		expect(chatFilePlaceholder("chatty", "jar", "linux")).toBe("Chatty.jar, chatty.jar");
		expect(chatFilePlaceholder("custom", "exec", "linux")).toBeNull();
	});

	it("has a translation for every config-driven row", () => {
		const keys = [...PLAYER_SUBSTITUTIONS, ...CHAT_SUBSTITUTIONS].map(({ description }) => description);
		for (const player of playerPresets("win32")) {
			keys.push(`settings.player.players.${player}.label`);
			for (const { name } of playerParams(player, "win32")) {
				const key = `settings.player.players.${player}.attributes.${name}`;
				keys.push(`${key}.title`, `${key}.description`, `${key}.checkbox`);
			}
		}
		for (const provider of chatProviders("win32")) {
			keys.push(`settings.chat.provider.providers.${provider}.label`);
			for (const { name, type } of chatAttributes(provider)) {
				const key = `settings.chat.provider.providers.${provider}.attributes.${name}`;
				keys.push(`${key}.title`, `${key}.description`, ...(type === "boolean" ? [`${key}.checkbox`] : []));
			}
		}
		for (const name of Object.keys(NUMBER_RANGES)) keys.push(`settings.streaming.${name.replaceAll("_", "-")}.title`);
		expect(keys.filter((key) => typeof text(key) !== "string")).toEqual([]);
	});
});

describe("form mapping", () => {
	it("links a Streamlink parameter to its documentation", () => {
		expect(docsUrl("--player-args")).toBe("https://streamlink.github.io/cli.html#cmdoption-player-args");
	});

	it("keeps number fields in their range", () => {
		const range = NUMBER_RANGES.hls_live_edge;
		expect(clampInt("5", range)).toBe(5);
		expect(clampInt("0", range)).toBe(1);
		expect(clampInt("99", range)).toBe(10);
		expect(clampInt("2.6", range)).toBe(3);
		expect(clampInt("", range)).toBe(3);
		expect(clampInt("abc", range)).toBe(3);
		expect(clampInt("0", NUMBER_RANGES.retry_streams)).toBe(0);
	});

	it("fills the entries the forms bind to", () => {
		const settings = empty();
		expect(settings.streaming.providers["streamlink-python"]).toEqual({ exec: null, params: null, pythonscript: null });
		expect(Object.keys(settings.streaming.qualities)).toEqual(["source", "high", "medium", "low", "audio"]);
		expect(Object.keys(settings.streaming.players)).toEqual(["default", "vlc", "mpv", "mpc", "potplayer"]);
		expect(settings.chat.providers.chatty).toEqual({
			exec: null,
			args: null,
			jar: null,
			url: "default",
			instance: true,
			auth: true,
		});
	});

	it("keeps existing entries", () => {
		const settings = empty();
		settings.streaming.players.vlc = { exec: "/usr/bin/vlc", args: null, close: false };
		expect(normalizeLaunch(settings).streaming.players.vlc).toEqual({ exec: "/usr/bin/vlc", args: null, close: false });
	});

	it("reads every risky field from its slot", () => {
		const settings = empty();
		settings.streaming.providers.streamlink = { exec: "a", params: "b", pythonscript: "c" };
		settings.streaming.players.mpv = { exec: "d", args: "e" };
		settings.streaming.webbrowser_executable = "f";
		settings.chat.providers.chatty = { ...settings.chat.providers.chatty!, exec: "g", args: "h", jar: "i" };
		const fields: RiskyField[] = [
			{ field: "streamlink_exec", provider: "streamlink" },
			{ field: "streamlink_params", provider: "streamlink" },
			{ field: "streamlink_pythonscript", provider: "streamlink" },
			{ field: "player_exec", player: "mpv" },
			{ field: "player_args", player: "mpv" },
			{ field: "webbrowser_executable" },
			chatRiskyField("chatty", "exec"),
			chatRiskyField("chatty", "args"),
			chatRiskyField("chatty", "jar"),
		];
		expect(fields.map((field) => riskyValue(settings, field)).join("")).toBe("abcdefghi");
		expect(riskyValue(settings, { field: "player_exec", player: "vlc" })).toBeNull();
		expect(riskyValue(settings, { field: "player_exec", player: "unknown" })).toBeNull();
	});
});

describe("quality values", () => {
	it("accepts what the launcher accepts", () => {
		for (const value of ["", "best", "high,best,best-unfiltered", ">720p30", "<=1080p60", "720p+a128k", "audio_only", "a b.c"]) {
			expect(isValidQuality(value)).toBe(true);
		}
		for (const value of ["-best", "--player=sh", "best;rm", "bést", "a|b", "$(x)", "a/b", "x".repeat(201)]) {
			expect(isValidQuality(value)).toBe(false);
		}
	});
});

describe("risky field flow", () => {
	const field: RiskyField = { field: "player_exec", player: "default" };

	it("does not ask for an unchanged value", async () => {
		const call = vi.fn();
		const settings = empty();
		expect(await submitRisky(settings, field, "", call)).toEqual({ status: "unchanged" });
		settings.streaming.players.default = { exec: "/usr/bin/mpv", args: null };
		expect(await submitRisky(settings, field, "/usr/bin/mpv", call)).toEqual({ status: "unchanged" });
		expect(call).not.toHaveBeenCalled();
	});

	it("returns the settings Rust saved", async () => {
		const saved = empty();
		saved.streaming.players.default = { exec: "/usr/bin/mpv", args: null };
		const call = vi.fn().mockResolvedValue({ status: "saved", settings: saved });
		expect(await submitRisky(empty(), field, "/usr/bin/mpv", call)).toEqual({ status: "saved", settings: saved });
		expect(call).toHaveBeenCalledWith(field, "/usr/bin/mpv");
	});

	it("sends null to reset a value", async () => {
		const settings = empty();
		settings.streaming.players.default = { exec: "/usr/bin/mpv", args: null };
		const call = vi.fn().mockResolvedValue({ status: "saved", settings: empty() });
		await submitRisky(settings, field, "", call);
		expect(call).toHaveBeenCalledWith(field, null);
	});

	it("reports a cancelled dialog", async () => {
		const call = vi.fn().mockResolvedValue({ status: "cancelled" });
		expect(await submitRisky(empty(), field, "x", call)).toEqual({ status: "cancelled" });
	});

	it("reports a refused call", async () => {
		const call = vi.fn().mockRejectedValue("A launch setting change was just cancelled, try again in a few seconds");
		expect(await submitRisky(empty(), field, "x", call)).toEqual({
			status: "error",
			message: "A launch setting change was just cancelled, try again in a few seconds",
		});
	});
});

describe("safe settings saver", () => {
	it("applies only the answer to the newest value", async () => {
		const applied: number[] = [];
		const sent: number[] = [];
		const saver = createSaver<number>(
			async (value) => {
				sent.push(value);
				return value * 10;
			},
			(value) => applied.push(value),
			() => {},
		);
		void saver.save(1);
		void saver.save(2);
		void saver.save(3);
		await saver.idle();
		expect(sent).toEqual([1, 2, 3]);
		expect(applied).toEqual([30]);
	});

	it("drops an answer that was superseded", async () => {
		const applied: number[] = [];
		const saver = createSaver<number>(
			async (value) => value,
			(value) => applied.push(value),
			() => {},
		);
		const pending = saver.save(1);
		saver.supersede();
		await pending;
		expect(applied).toEqual([]);
	});

	it("reports a failed save and keeps saving", async () => {
		const failed: unknown[] = [];
		const applied: number[] = [];
		const saver = createSaver<number>(
			async (value) => {
				if (value === 1) throw new Error("disk full");
				return value;
			},
			(value) => applied.push(value),
			(error) => failed.push(error),
		);
		await saver.save(1);
		await saver.save(2);
		expect(failed).toEqual([new Error("disk full")]);
		expect(applied).toEqual([2]);
	});
});
