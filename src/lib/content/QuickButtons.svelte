<script lang="ts">
	import { faTwitch } from "@fortawesome/free-brands-svg-icons";
	import { faCheck, faComments, faGear, faShareNodes, faUser } from "@fortawesome/free-solid-svg-icons";
	import { onMount } from "svelte";
	import { errorText } from "../commands";
	import { hotkeyTitle, hotkeys } from "../hotkeys/index";
	import { t } from "../i18n/index.svelte";
	import { openExternal } from "../links";
	import Icon from "../ui/Icon.svelte";
	import { copyChannelUrl, openChat } from "./channel";
	import { channelPath, channelSettingsPath, channelUrl } from "./format";

	let {
		login,
		id,
		name = login,
		chat = true,
		share = true,
		twitch = true,
		page = false,
		config = false,
		keys = false,
	}: {
		login: string;
		id: string;
		name?: string;
		chat?: boolean;
		share?: boolean;
		twitch?: boolean;
		page?: boolean;
		config?: boolean;
		keys?: boolean;
	} = $props();

	let copied = $state(false);

	const warn = (e: unknown) => console.warn(`Channel button: ${errorText(e)}`);
	const label = (namespace: string, title: string) => (keys ? hotkeyTitle(namespace, "default", title) : title);
	const chatNow = () => void openChat(login);
	const openTwitch = () => void openExternal(channelUrl(login)).catch(warn);

	function copy() {
		copyChannelUrl(login).then(() => {
			copied = true;
			setTimeout(() => (copied = false), 1500);
		}, warn);
	}

	onMount(() => {
		if (!keys) return;
		const registered = [
			chat && hotkeys.register(["openchatbutton"], { default: chatNow }),
			share && hotkeys.register(["sharechannelbutton"], { default: copy }),
			twitch && hotkeys.register(["followbutton"], { default: openTwitch }),
		];
		return () => registered.forEach((unregister) => unregister && unregister());
	});
</script>

{#snippet button(title: string, icon: typeof faCheck, onclick: () => void, text: string = title)}
	<button type="button" aria-label={text} {title} {onclick}><Icon {icon} /></button>
{/snippet}
{#snippet link(title: string, icon: typeof faCheck, href: string)}
	<a {href} aria-label={title} {title}><Icon {icon} /></a>
{/snippet}

<div>
	{#if chat}{@render button(label("openchatbutton", t("components.open-chat.title")), faComments, chatNow, t("components.open-chat.title"))}{/if}
	{#if share}
		{@render button(
			label("sharechannelbutton", t("components.share-channel.title")),
			copied ? faCheck : faShareNodes,
			copy,
			t("components.share-channel.title"),
		)}
	{/if}
	{#if twitch}
		{@render button(
			label("followbutton", t("components.channel-button.title", { name })),
			faTwitch,
			openTwitch,
			t("components.channel-button.title", { name }),
		)}
	{/if}
	{#if page}{@render link(t("contextmenu.channel-page"), faUser, channelPath(id))}{/if}
	{#if config}{@render link(t("contextmenu.channel-settings"), faGear, channelSettingsPath(id))}{/if}
</div>

<style>
	div {
		display: flex;
		gap: 6px;
	}
	button,
	a {
		display: grid;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text-muted);
	}
	button:hover,
	a:hover {
		background: var(--surface-2);
		color: var(--accent);
	}
</style>
