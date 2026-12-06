<script lang="ts">
	import { faChevronUp, faGamepad, faLock, faLockOpen, faRecycle } from "@fortawesome/free-solid-svg-icons";
	import { onDestroy } from "svelte";
	import { t } from "../i18n/index.svelte";
	import { settings } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import type { StreamItem } from "./data";
	import { channelPath, detailedName, gamePath, hasLanguage, isFaded, isVodcast, showBroadcasterLanguage } from "./format";
	import LanguageBadge from "./LanguageBadge.svelte";
	import StatsRow from "./StatsRow.svelte";
	import StreamPreview from "./StreamPreview.svelte";

	let { item, showGame = true, fadeable = true }: { item: StreamItem; showGame?: boolean; fadeable?: boolean } = $props();

	const stream = $derived(item.stream);
	const broadcaster = $derived(item.channel?.broadcaster_language);
	const vodcast = $derived(isVodcast(stream.title, settings.streams.vodcast_regexp));
	const faded = $derived(
		(fadeable && isFaded(settings.streams, stream.language, broadcaster)) || (vodcast && settings.streams.filter_vodcast),
	);
	const infoTitle = $derived(settings.streams.info === 1);

	let expanded = $state(false);
	let locked = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const details = $derived(`components.stream-item.details.${!expanded ? "show" : locked ? "unlock" : "lock"}`);

	function expand() {
		if (expanded) locked = !locked;
		else expanded = true;
	}

	function collapse() {
		if (!expanded || locked) return;
		clearTimeout(timer);
		expanded = false;
	}

	function leave() {
		if (!expanded || locked) return;
		clearTimeout(timer);
		timer = setTimeout(collapse, 1000);
	}

	onDestroy(() => clearTimeout(timer));
</script>

<article
	class:faded
	class:flags={settings.streams.show_flag}
	class:pinned={settings.streams.show_info}
	onmouseenter={() => clearTimeout(timer)}
	onmouseleave={leave}
>
	<header>
		{#if hasLanguage(stream.language)}<span class="flag"><LanguageBadge lang={stream.language} /></span>{/if}
		<a href={channelPath(stream.user_id)}>{detailedName(stream.user_login, stream.user_name, settings.streams.name)}</a>
		{#if broadcaster && showBroadcasterLanguage(stream.language, broadcaster)}
			<span class="flag"><LanguageBadge lang={broadcaster} /></span>
		{/if}
	</header>
	<div class="image">
		<StreamPreview
			{stream}
			clickable={!expanded}
			title={expanded ? undefined : infoTitle ? stream.game_name : stream.title}
			onaction={collapse}
		/>
		{#if expanded}
			<p class="details">{stream.title}</p>
		{:else if infoTitle}
			<div class="info"><span>{stream.title}</span></div>
		{:else if showGame && stream.game_id}
			<div class="info">
				<Icon icon={faGamepad} />
				<a href={gamePath(stream.game_id)} title={stream.game_name}>{stream.game_name}</a>
			</div>
		{/if}
		<button type="button" class="expand" title={t(details)} aria-label={t(details)} aria-expanded={expanded} onclick={expand}>
			<Icon icon={!expanded ? faChevronUp : locked ? faLock : faLockOpen} />
		</button>
	</div>
	<footer>
		<StatsRow {stream} />
		{#if vodcast}
			<span class="vodcast" title={t("components.stream-item.vodcast")}><Icon icon={faRecycle} /></span>
		{/if}
	</footer>
</article>

<style>
	article {
		transition: opacity 0.12s;
	}
	.faded {
		opacity: 0.4;
	}
	.faded:hover,
	.faded:focus-within {
		opacity: 1;
	}
	header {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: 6px;
	}
	header a {
		min-width: 0;
		overflow: hidden;
		color: var(--text);
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	header a:hover {
		color: var(--accent);
	}
	.flag {
		display: none;
	}
	.flags .flag,
	article:hover .flag {
		display: inline-flex;
	}
	.image {
		position: relative;
		aspect-ratio: 16 / 9;
	}
	.info,
	.details {
		position: absolute;
		margin: 0;
		border-radius: 0 0 var(--radius) var(--radius);
		background: #000c;
		color: #fff;
		font-size: 12px;
	}
	.info {
		right: 2px;
		bottom: 2px;
		left: 2px;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 36px 4px 8px;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.12s;
	}
	.pinned .info,
	article:hover .info,
	article:focus-within .info {
		opacity: 1;
	}
	.info a,
	.info span {
		overflow: hidden;
		color: inherit;
		white-space: nowrap;
		text-overflow: ellipsis;
		pointer-events: auto;
	}
	.details {
		inset: 2px;
		padding: 8px 36px 8px 8px;
		overflow: auto;
		border-radius: var(--radius);
		overflow-wrap: anywhere;
		user-select: text;
	}
	button.expand {
		position: absolute;
		right: 4px;
		bottom: 4px;
		display: grid;
		padding: 5px;
		border: 0;
		background: transparent;
		color: #fff;
		font-size: 12px;
		opacity: 0;
	}
	article:hover .expand,
	.expand:focus-visible,
	.expand[aria-expanded="true"] {
		opacity: 1;
	}
	button.expand:hover {
		background: #fff3;
	}
	footer {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 6px;
		color: var(--text-muted);
		font-size: 12px;
	}
	footer > :global(span:nth-child(2)) {
		order: 3;
		margin-left: auto;
	}
	.vodcast {
		order: 2;
	}
</style>
