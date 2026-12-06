<script lang="ts">
	import config from "../../config/main.json";
	import { t } from "../i18n/index.svelte";
	import { openExternal } from "../links";
	import Modal from "./Modal.svelte";

	let { version, close }: { version: string; close: () => void } = $props();

	function show() {
		openExternal(config.urls.release.replace("{version}", version)).catch((e) => console.warn("Cannot open link", e));
		close();
	}
</script>

<Modal title={t("modal.changelog.header", { version })} {close}>
	{t("modal.changelog.body")}
	{#snippet footer()}
		<button type="button" onclick={close}>{t("modal.dialog.action.close")}</button>
		<button type="button" class="primary" onclick={show}>{t("modal.changelog.action.show")}</button>
	{/snippet}
</Modal>
