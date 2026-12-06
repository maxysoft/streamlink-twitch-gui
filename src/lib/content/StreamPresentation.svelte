<script lang="ts">
	import { faGamepad } from "@fortawesome/free-solid-svg-icons";
	import type { Snippet } from "svelte";
	import { settings } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import type { StreamItem } from "./data";
	import { channelPath, detailedName, gamePath, hasLanguage } from "./format";
	import LanguageBadge from "./LanguageBadge.svelte";
	import StatsRow from "./StatsRow.svelte";
	import StreamPreview from "./StreamPreview.svelte";

	let { item, clickable = true, children }: { item: StreamItem; clickable?: boolean; children?: Snippet } = $props();

	const stream = $derived(item.stream);
</script>

<section>
	<div class="image"><StreamPreview {stream} {clickable} menu={clickable} /></div>
	<div class="info">
		<h3>
			{#if hasLanguage(stream.language)}<LanguageBadge lang={stream.language} />{/if}
			<a href={channelPath(stream.user_id)}>{detailedName(stream.user_login, stream.user_name, settings.streams.name)}</a>
		</h3>
		{#if stream.game_id}
			<div class="row"><Icon icon={faGamepad} /> <a href={gamePath(stream.game_id)}>{stream.game_name}</a></div>
		{/if}
		<div class="row"><StatsRow {stream} /></div>
		<p>{stream.title}</p>
		{#if children}
			<footer>{@render children()}</footer>
		{/if}
	</div>
</section>

<style>
	section {
		display: flex;
		gap: 16px;
	}
	.image {
		flex: none;
		width: min(320px, 40%);
		aspect-ratio: 16 / 9;
	}
	.info {
		flex: 1;
		min-width: 0;
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 6px;
		font-size: 18px;
		font-weight: 500;
	}
	h3 a {
		color: var(--text);
		text-decoration: none;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 4px;
		color: var(--text-muted);
	}
	p {
		margin: 8px 0 0;
		overflow-wrap: anywhere;
		user-select: text;
	}
	footer {
		margin-top: 12px;
	}
</style>
