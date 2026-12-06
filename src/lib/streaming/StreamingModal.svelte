<script lang="ts">
	import { faGamepad } from "@fortawesome/free-solid-svg-icons";
	import { onMount } from "svelte";
	import { getLaunchSettings, type Quality } from "../commands";
	import { detailedName, gamePath } from "../content/format";
	import QuickButtons from "../content/QuickButtons.svelte";
	import StatsRow from "../content/StatsRow.svelte";
	import { hotkeyTitle, hotkeys } from "../hotkeys/index";
	import { t } from "../i18n/index.svelte";
	import Modal from "../modal/Modal.svelte";
	import { settings } from "../settings/index.svelte";
	import { QUALITIES } from "../settings/schema";
	import type { TwitchStream } from "../twitch/client";
	import Icon from "../ui/Icon.svelte";
	import { errorStrings } from "./request";
	import { closeStream, isStarting, restartStream, sessionOf, setQuality } from "./start";

	let { stream, close }: { stream: TwitchStream; close: () => void } = $props();

	const PROVIDER = "Streamlink";

	const login = $derived(stream.user_login);
	const session = $derived(sessionOf(login));
	const name = $derived(detailedName(stream.user_login, stream.user_name, settings.streams.name));
	const values = $derived({ provider: PROVIDER, channel: name, name });
	const error = $derived(session?.error ? errorStrings(session.error) : null);
	const view = $derived(
		!session || session.status === "launching"
			? "preparing"
			: session.status === "ended"
				? "ended"
				: session.playerStarted
					? "watching"
					: "launching",
	);
	const active = $derived(view === "launching" || view === "watching");

	let showLog = $state(false);
	let defaultQuality: Quality | undefined = $state();
	let log: HTMLUListElement | undefined = $state();

	function shutdown() {
		closeStream(login);
		close();
	}
	const leave = () => (active ? close() : shutdown());
	const restart = () => void restartStream(login);

	$effect(() => {
		if (!session && !isStarting(login)) close();
	});
	$effect(() => {
		void session?.output.length;
		if (log) log.scrollTop = log.scrollHeight;
	});

	onMount(() => {
		getLaunchSettings().then(
			(launch) => (defaultQuality = launch.streaming.quality),
			() => {},
		);
		return hotkeys.register(["modalstreaming"], {
			confirm: () => {
				if (view === "ended") restart();
			},
			shutdown,
			log: () => {
				showLog = !showLog;
			},
		});
	});
</script>

{#snippet output()}
	{#if session?.output.length}
		<ul class="log" bind:this={log}>
			{#each session.output as entry, index (index)}
				<li class:stderr={entry.stream === "stderr"}>{entry.line}</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<Modal title={error ? t(error.header, values) : t(`modal.streaming.header.${view}`, values)} close={leave}>
	{#if view === "preparing"}
		<p role="status">{t("components.infinite-scroll.loading")}</p>
	{:else if error}
		<div class="error" role="alert">
			{#if error.message}<p class="message">{error.message}</p>{/if}
			{#if error.body}<p>{t(error.body, values)}</p>{/if}
		</div>
		{@render output()}
	{:else if view === "ended"}
		<p>{t("modal.streaming.body.ended")}</p>
	{:else if view === "launching"}
		<p role="status">{t("modal.streaming.body.launching", values)}</p>
		{@render output()}
	{:else}
		{#if stream.game_id}
			<p class="row"><Icon icon={faGamepad} /> <a href={gamePath(stream.game_id)}>{stream.game_name}</a></p>
		{/if}
		<p class="row"><StatsRow {stream} /></p>
		{#if showLog}
			{@render output()}
		{:else}
			<p>{stream.title}</p>
		{/if}
	{/if}

	{#snippet footer()}
		{#if view === "preparing"}
			<button type="button" onclick={shutdown}>{t("modal.streaming.action.abort")}</button>
		{:else if view === "ended"}
			<button type="button" title={hotkeyTitle("modalstreaming", "close", t("modal.dialog.action.close"))} onclick={shutdown}>
				{t("modal.dialog.action.close")}
			</button>
			<button
				type="button"
				class="primary"
				title={hotkeyTitle("modalstreaming", "confirm", t("modal.streaming.action.restart"))}
				onclick={restart}
			>
				{t("modal.streaming.action.restart")}
			</button>
		{:else}
			<div class="controls">
				<QuickButtons {login} id={stream.user_id} {name} keys />
				<select
					aria-label={t("contextmenu.change-quality")}
					value={session?.request.quality ?? defaultQuality}
					onchange={(event) => void setQuality(login, event.currentTarget.value as Quality)}
				>
					{#each QUALITIES as quality (quality)}
						<option value={quality}>{t(`qualities.${quality}`)}</option>
					{/each}
				</select>
			</div>
			{#if view === "watching"}
				<button
					type="button"
					aria-pressed={showLog}
					title={hotkeyTitle("modalstreaming", "log", t("modal.streaming.action.log", values))}
					onclick={() => (showLog = !showLog)}
				>
					{t("modal.streaming.action.log", values)}
				</button>
			{/if}
			<button type="button" title={hotkeyTitle("modalstreaming", "shutdown", t("modal.streaming.action.shutdown"))} onclick={shutdown}>
				{t("modal.streaming.action.shutdown")}
			</button>
			<button
				type="button"
				class="primary"
				title={hotkeyTitle("modalstreaming", "close", t("modal.streaming.action.continue"))}
				onclick={close}
			>
				{t("modal.streaming.action.continue")}
			</button>
		{/if}
	{/snippet}
</Modal>

<style>
	p {
		margin: 0 0 8px;
		overflow-wrap: anywhere;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.message {
		white-space: pre-line;
	}
	.log {
		max-height: 180px;
		margin: 8px 0 0;
		padding: 8px;
		overflow: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface-2);
		font:
			12px/1.4 ui-monospace,
			monospace;
		list-style: none;
		user-select: text;
		overflow-wrap: anywhere;
	}
	.stderr {
		color: var(--danger);
	}
	.controls {
		display: flex;
		flex: 1 0 100%;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
</style>
