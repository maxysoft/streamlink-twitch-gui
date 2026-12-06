<script lang="ts">
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { hotkeys } from "../hotkeys/index";
	import { t } from "../i18n/index.svelte";
	import { streams } from "../streaming/index.svelte";
	import Modal from "./Modal.svelte";

	let { close }: { close: () => void } = $props();

	const hasStreams = $derived(streams.some((stream) => stream.status !== "ended"));

	const quit = () => void getCurrentWindow().destroy().catch(console.error);

	$effect(() => hotkeys.register(["modalquit"], { shutdown: quit }));
</script>

<Modal title={t("modal.quit.header")} {close}>
	{t(hasStreams ? "modal.quit.body.streams" : "modal.quit.body.no-streams")}
	{#snippet footer()}
		<button type="button" onclick={close}>{t("modal.quit.action.close")}</button>
		<button type="button" class="primary" onclick={quit}>
			{t(hasStreams ? "modal.quit.action.shutdown" : "modal.quit.action.quit")}
		</button>
	{/snippet}
</Modal>
