<script module lang="ts">
	let asking = false;
	let leaving = false;
</script>

<script lang="ts">
	import { beforeNavigate, goto } from "$app/navigation";
	import type { RiskyField } from "../commands";
	import { t } from "../i18n/index.svelte";
	import { confirmModal } from "../modal/index.svelte";
	import { riskyValue } from "../settings/launch";
	import { launch, saveRisky } from "../settings/launch.svelte";

	let {
		field,
		label,
		placeholder = "",
		disabled = false,
	}: { field: RiskyField; label: string; placeholder?: string; disabled?: boolean } = $props();

	const saved = $derived(launch.settings ? (riskyValue(launch.settings, field) ?? "") : "");
	let draft = $state("");
	let message = $state("");

	$effect(() => {
		draft = saved;
	});

	beforeNavigate((navigation) => {
		if (draft === saved || leaving || navigation.willUnload) return;
		navigation.cancel();
		const to = navigation.to;
		if (asking || !to) return;
		asking = true;
		void confirmModal({ text: t("modal.confirm.body"), confirmLabel: t("modal.confirm.action.discard") }).then(
			async (discard) => {
				asking = false;
				if (!discard) return;
				leaving = true;
				await goto(to.url).finally(() => (leaving = false));
			},
		);
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		message = "";
		const result = await saveRisky(field, draft);
		if (result.status === "cancelled") {
			draft = saved;
			message = t("tauri.settings.risky.cancelled");
		} else if (result.status === "error") {
			message = t("tauri.settings.risky.error", { error: result.message });
		}
	}
</script>

<form onsubmit={submit}>
	<input type="text" aria-label={label} {placeholder} {disabled} maxlength="4096" spellcheck="false" bind:value={draft} />
	<button type="submit" disabled={disabled || launch.busy || draft === saved}>
		{t("components.settings-submit.apply")}
	</button>
	{#if draft !== saved}
		<button type="button" disabled={launch.busy} onclick={() => (draft = saved)}>
			{t("components.settings-submit.discard")}
		</button>
	{/if}
</form>
{#if message}
	<p class="error" role="alert">{message}</p>
{:else if draft !== saved}
	<p class="muted">{t("tauri.settings.risky.hint")}</p>
{/if}

<style>
	form {
		display: flex;
		gap: 8px;
		width: 100%;
	}
	input {
		flex: 1;
		min-width: 0;
	}
	p {
		margin: 0;
	}
</style>
