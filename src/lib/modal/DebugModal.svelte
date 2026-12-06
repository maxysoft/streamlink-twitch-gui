<script lang="ts">
	import config from "../../config/main.json";
	import { t, tLines } from "../i18n/index.svelte";
	import Modal from "./Modal.svelte";

	let { version, close }: { version: string; close: () => void } = $props();
</script>

<Modal title={t("modal.debug.header", { version })} {close}>
	<span class="lines">{tLines("modal.debug.body", { name: config["display-name"] })}</span>
	{#snippet footer()}
		<button type="button" class="primary" onclick={close}>{t("modal.debug.action.close")}</button>
	{/snippet}
</Modal>

<style>
	.lines {
		white-space: pre-line;
	}
</style>
