<script lang="ts">
	import { goto } from "$app/navigation";
	import config from "../../config/main.json";
	import { t, tLines } from "../i18n/index.svelte";
	import Modal from "./Modal.svelte";

	let { close }: { close: () => void } = $props();

	const name = config["display-name"];

	function openSettings() {
		void goto("/settings");
		close();
	}
</script>

<Modal title={name} {close}>
	<span class="lines">{tLines("modal.firstrun.body", { name })}</span>
	{#snippet footer()}
		<button type="button" onclick={close}>{t("modal.firstrun.action.start")}</button>
		<button type="button" class="primary" onclick={openSettings}>{t("modal.firstrun.action.settings")}</button>
	{/snippet}
</Modal>

<style>
	.lines {
		white-space: pre-line;
	}
</style>
