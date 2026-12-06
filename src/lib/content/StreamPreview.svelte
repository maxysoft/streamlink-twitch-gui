<script lang="ts">
	import { goto } from "$app/navigation";
	import { errorText } from "../commands";
	import { settings } from "../settings/index.svelte";
	import { sessionOf, startStream } from "../streaming/start";
	import type { TwitchStream } from "../twitch/client";
	import { openChat } from "./channel";
	import { channelPath, channelSettingsPath, CLICK, clickAction, imageUrl } from "./format";
	import { streamMenu } from "./menu";
	import PreviewImage from "./PreviewImage.svelte";

	let {
		stream,
		title,
		clickable = true,
		menu = true,
		gotos = true,
		onaction,
	}: {
		stream: TwitchStream;
		title?: string;
		clickable?: boolean;
		menu?: boolean;
		gotos?: boolean;
		onaction?: () => void;
	} = $props();

	// The minute stamp makes a refresh load a current thumbnail instead of the cached one.
	const src = $derived(`${imageUrl(stream.thumbnail_url, 640, 360)}?_=${Math.floor(Date.now() / 60_000)}`);

	function run(event: MouseEvent) {
		if (!clickable) return onaction?.();
		switch (clickAction(event, settings.streams)) {
			case CLICK.launch:
				return void startStream(stream).catch((e) => console.warn(`Cannot start the stream: ${errorText(e)}`));
			case CLICK.chat:
				return void openChat(stream.user_login);
			case CLICK.channel:
				return void goto(channelPath(stream.user_id));
			case CLICK.settings:
				return void goto(channelSettingsPath(stream.user_id));
		}
	}

	function down(event: MouseEvent) {
		if (event.button === 1 && settings.streams.click_middle !== CLICK.noop) event.preventDefault();
	}
</script>

<button
	type="button"
	class:opened={!!sessionOf(stream.user_login)}
	{title}
	aria-label={title ?? stream.user_name}
	onclick={run}
	onauxclick={run}
	onmousedown={down}
	oncontextmenu={menu ? (event) => void streamMenu(event, stream, gotos) : undefined}
>
	<PreviewImage {src} />
</button>

<style>
	button {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		overflow: hidden;
		border: 2px solid transparent;
		border-radius: var(--radius);
		background: var(--surface-2);
		cursor: pointer;
	}
	button.opened {
		border-color: var(--accent);
	}
</style>
