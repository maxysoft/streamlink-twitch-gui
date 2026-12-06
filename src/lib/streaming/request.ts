import type { Quality, StreamErrorKind, StreamRequest } from "../commands";
import { detailedName } from "../content/format";
import type { ChannelSettings, StreamsSettings } from "../settings/schema";
import type { TwitchStream } from "../twitch/client";

export function buildRequest(
	stream: TwitchStream,
	channel: ChannelSettings | undefined,
	nameMode: number,
	quality?: Quality,
	delay?: number,
): StreamRequest {
	return {
		channel: stream.user_login,
		quality: quality ?? channel?.streaming_quality ?? undefined,
		lowLatency: channel?.streaming_low_latency ?? undefined,
		name: detailedName(stream.user_login, stream.user_name, nameMode),
		title: stream.title,
		game: stream.game_name,
		delay: delay === undefined ? undefined : String(delay),
		startedAt: stream.started_at,
		viewers: String(stream.viewer_count),
	};
}

/** `strict` means the quality was picked from the context menu. */
export const opensChat = (streams: StreamsSettings, channel: ChannelSettings | undefined, strict: boolean): boolean =>
	(channel?.streams_chat_open ?? streams.chat_open) && (!strict || !streams.chat_open_context);

const ERRORS: Record<StreamErrorKind | "launch", { name: string; body: boolean; message: boolean }> = {
	output: { name: "log", body: false, message: true },
	launch: { name: "provider", body: true, message: true },
	player: { name: "player", body: true, message: false },
	unableToOpen: { name: "unable-to-open", body: true, message: false },
	noStreamsFound: { name: "no-streams-found", body: true, message: false },
	timeout: { name: "timeout", body: true, message: false },
	exitCode: { name: "internal", body: false, message: true },
	exitSignal: { name: "internal", body: false, message: true },
};

export function errorStrings(error: { kind: StreamErrorKind | "launch"; message: string }): {
	header: string;
	body: string | null;
	message: string | null;
} {
	const { name, body, message } = ERRORS[error.kind] ?? ERRORS.exitCode;
	const text = message && error.message ? error.message : null;
	return {
		header: `modal.streaming.header.error.${name}`,
		body: body || (!text && name === "internal") ? `modal.streaming.body.error.${name}` : null,
		message: text,
	};
}
