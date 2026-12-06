<script lang="ts">
	import { errorText, updateInstall, type UpdateInfo } from "../commands";
	import { t } from "../i18n/index.svelte";
	import { openExternal } from "../links";
	import { saveSettings } from "../settings/index.svelte";
	import { streams } from "../streaming/index.svelte";
	import Modal from "./Modal.svelte";

	let { update, version, snooze, close }: { update: UpdateInfo; version: string; snooze: () => void; close: () => void } = $props();

	const hasStreams = $derived(streams.some((stream) => stream.status !== "ended"));
	let installing = $state(false);
	let error = $state("");

	function ignore() {
		snooze();
		close();
	}

	function download() {
		openExternal(update.url).catch((e) => console.warn("Cannot open link", e));
		ignore();
	}

	async function install() {
		installing = true;
		error = "";
		try {
			await saveSettings();
			await updateInstall();
		} catch (e) {
			error = errorText(e);
		} finally {
			installing = false;
		}
	}
</script>

<Modal title={t("modal.newrelease.header", { version })} close={() => void (installing || close())}>
	{t("modal.newrelease.body", { version: update.version })}
	{#if update.notes}
		<p class="notes">{update.notes}</p>
	{/if}
	{#if update.installable && hasStreams}
		<p>{t("tauri.update.streams")}</p>
	{/if}
	{#if error}
		<p class="error" role="alert">{t("tauri.update.failed", { error })}</p>
	{/if}
	{#snippet footer()}
		<button type="button" disabled={installing} onclick={ignore}>{t("modal.newrelease.action.ignore")}</button>
		{#if error || !update.installable}
			<button type="button" class={{ primary: !update.installable }} onclick={download}>
				{t("modal.newrelease.action.download")}
			</button>
		{/if}
		{#if update.installable}
			<button type="button" class="primary" disabled={installing} onclick={install}>
				{t(installing ? "tauri.update.installing" : "tauri.update.install")}
			</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.notes {
		max-height: 30vh;
		overflow-y: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
