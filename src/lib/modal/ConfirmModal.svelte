<script lang="ts">
	import { t } from "../i18n/index.svelte";
	import Modal from "./Modal.svelte";

	let {
		text,
		title = t("modal.confirm.header"),
		confirmLabel = t("modal.confirm.action.apply"),
		close,
		onconfirm,
	}: { text: string; title?: string; confirmLabel?: string; close: () => void; onconfirm: () => void } = $props();
</script>

<Modal {title} {close}>
	{text}
	{#snippet footer()}
		<button type="button" onclick={close}>{t("modal.confirm.action.cancel")}</button>
		<button type="button" class="primary" onclick={onconfirm}>{confirmLabel}</button>
	{/snippet}
</Modal>
