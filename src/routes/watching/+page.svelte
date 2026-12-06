<script lang="ts">
	import { faArrowUp, faGamepad, faXmark } from "@fortawesome/free-solid-svg-icons";
	import { invalidate } from "$app/navigation";
	import { onMount } from "svelte";
	import { auth } from "../../lib/auth/index.svelte";
	import { watchingList, watchingPath, type Watching } from "../../lib/channel/data";
	import { errorText, getLaunchSettings, type Quality } from "../../lib/commands";
	import PageHeader from "../../lib/content/PageHeader.svelte";
	import QuickButtons from "../../lib/content/QuickButtons.svelte";
	import StreamPresentation from "../../lib/content/StreamPresentation.svelte";
	import { t } from "../../lib/i18n/index.svelte";
	import { QUALITIES } from "../../lib/settings/schema";
	import { streams } from "../../lib/streaming/index.svelte";
	import { closeStream, setQuality, startStream } from "../../lib/streaming/start";
	import Icon from "../../lib/ui/Icon.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const list = $derived(watchingList(streams, data.live ?? []));
	let defaultQuality: Quality | undefined = $state();

	const open = (entry: Watching) =>
		void startStream(entry.stream).catch((e) => console.warn(`Cannot open the stream dialog: ${errorText(e)}`));

	$effect(() => {
		const logins = streams.map((session) => session.request.channel);
		// Compared with what the load saw, not unconditional: the reloaded data re-runs this effect.
		if (logins.sort().join() !== data.logins) void invalidate("app:watching");
	});

	onMount(() => {
		getLaunchSettings().then(
			(launch) => (defaultQuality = launch.streaming.quality),
			() => {},
		);
	});
</script>

{#snippet actions(entry: Watching)}
	{@const login = entry.session.request.channel}
	<div class="actions">
		<div class="buttons">
			<button
				type="button"
				aria-label={t("routes.watching.buttons.open")}
				title={t("routes.watching.buttons.open")}
				onclick={() => open(entry)}
			>
				<Icon icon={faArrowUp} />
			</button>
			<button
				type="button"
				class="close"
				aria-label={t("routes.watching.buttons.close")}
				title={t("routes.watching.buttons.close")}
				onclick={() => closeStream(login)}
			>
				<Icon icon={faXmark} />
			</button>
		</div>
		<QuickButtons {login} id={entry.stream.user_id} twitch={false} />
		<select
			aria-label={t("contextmenu.change-quality")}
			value={entry.session.request.quality ?? defaultQuality}
			onchange={(event) => void setQuality(login, event.currentTarget.value as Quality)}
		>
			{#each QUALITIES as quality (quality)}
				<option value={quality}>{t(`qualities.${quality}`)}</option>
			{/each}
		</select>
	</div>
{/snippet}

{#if list.length}
	<PageHeader title={t("routes.watching.header")} />
	<ul>
		{#each list as entry (entry.session.request.channel)}
			<li>
				{#if entry.live}
					<StreamPresentation item={{ stream: entry.stream }} clickable={false}>{@render actions(entry)}</StreamPresentation>
				{:else}
					{@const path = watchingPath(entry.stream)}
					<h3>{#if path}<a href={path}>{entry.stream.user_name}</a>{:else}{entry.stream.user_name}{/if}</h3>
					{#if entry.stream.game_name}
						<div class="game"><Icon icon={faGamepad} /> {entry.stream.game_name}</div>
					{/if}
					<p>{entry.stream.title}</p>
					{@render actions(entry)}
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<PageHeader title={t("routes.watching.empty.header")} />
	<p>{t("routes.watching.empty.next")}</p>
	<ul class="next">
		<li><a href="/streams">{t("routes.watching.empty.streams")}</a></li>
		{#if auth.status === "loggedIn"}
			<li><a href="/user/followedStreams">{t("routes.watching.empty.followed")}</a></li>
		{/if}
	</ul>
{/if}

<style>
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		margin-bottom: 32px;
	}
	.next li {
		margin: 6px 0 0;
	}
	h3 {
		margin: 0 0 6px;
		font-size: 18px;
		font-weight: 500;
	}
	h3 a {
		color: var(--text);
		text-decoration: none;
	}
	.game {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
	}
	p {
		margin: 8px 0 12px;
		overflow-wrap: anywhere;
		user-select: text;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 16px;
	}
	.buttons {
		display: flex;
		gap: 6px;
	}
	.buttons button {
		display: grid;
		padding: 8px;
	}
	.close {
		color: var(--danger);
	}
</style>
