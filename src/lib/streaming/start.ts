import type { Quality } from "../commands";
import type { TwitchStream } from "../twitch/client";

export function startStream(_stream: TwitchStream, _quality?: Quality): Promise<void> {
	throw new Error("startStream is not merged yet");
}
