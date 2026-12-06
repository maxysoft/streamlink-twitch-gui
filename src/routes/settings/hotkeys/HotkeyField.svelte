<script lang="ts">
	import { faCheck, faPencil, faTrashCan, faXmark } from "@fortawesome/free-solid-svg-icons";
	import { tick } from "svelte";
	import config from "../../../config/hotkeys.json";
	import { findConflicts, recordHotkey, setHotkeyOverride, type Keys, type Slot } from "../../../lib/hotkeys/editor";
	import type { HotkeyLike } from "../../../lib/hotkeys/hotkeys";
	import { hotkeyText } from "../../../lib/hotkeys/index";
	import { t } from "../../../lib/i18n/index.svelte";
	import { commit, settings } from "../../../lib/settings/index.svelte";
	import Icon from "../../../lib/ui/Icon.svelte";

	let {
		namespace,
		action,
		type,
		fallback,
	}: { namespace: string; action: string; type: Slot; fallback: HotkeyLike | null } = $props();

	const override = $derived(settings.hotkeys[namespace]?.[action]?.[type]);
	const conflicts = $derived(
		findConflicts(config, $state.snapshot(settings.hotkeys), `${namespace}.${action}`, type).map((id) => {
			const [ns, name] = id.split(".");
			return `${t(`settings.hotkeys.${ns}.title`)}: ${t(`settings.hotkeys.${ns}.actions.${name}`)}`;
		}),
	);

	let recorded = $state<Keys | null>(null);
	let editing = $state(false);
	let input: HTMLInputElement | undefined = $state();

	const current = $derived(override?.code ? override : fallback);
	const text = $derived(
		editing
			? recorded
				? hotkeyText(recorded)
				: t("tauri.settings.hotkeys.recording")
			: current
				? hotkeyText(current)
				: t("components.settings-hotkey.empty"),
	);

	function change(patch: HotkeyLike) {
		setHotkeyOverride(settings.hotkeys, namespace, action, type, patch);
		commit();
	}

	async function edit() {
		editing = true;
		await tick();
		input?.focus();
	}

	function stop(save: boolean) {
		if (save && recorded) change(recorded);
		editing = false;
		recorded = null;
	}

	function keydown(event: KeyboardEvent) {
		if (event.code === "Tab") return;
		event.preventDefault();
		event.stopPropagation();
		recorded = recordHotkey(event) ?? recorded;
	}
</script>

<div class="hotkey">
	{#if editing}
		<input
			type="text"
			readonly
			bind:this={input}
			aria-label={t(`settings.hotkeys.${namespace}.actions.${action}`)}
			value={text}
			onkeydown={keydown}
		/>
	{:else}
		<span class="keys" class:empty={!current} class:off={override?.disabled}>{text}</span>
	{/if}
	{#if editing}
		<button type="button" title={t("components.settings-hotkey.discard")} aria-label={t("components.settings-hotkey.discard")} onclick={() => stop(false)}>
			<Icon icon={faXmark} />
		</button>
		<button type="button" class="primary" title={t("components.settings-hotkey.confirm")} aria-label={t("components.settings-hotkey.confirm")} onclick={() => stop(true)}>
			<Icon icon={faCheck} />
		</button>
	{:else}
		<button
			type="button"
			title={t("components.settings-hotkey.delete")}
			aria-label={t("components.settings-hotkey.delete")}
			disabled={!override?.code}
			onclick={() => change({ code: null, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false })}
		>
			<Icon icon={faTrashCan} />
		</button>
		<button type="button" title={t("components.settings-hotkey.edit")} aria-label={t("components.settings-hotkey.edit")} onclick={edit}>
			<Icon icon={faPencil} />
		</button>
	{/if}
	<input
		type="checkbox"
		title={t("components.settings-hotkey.toggle")}
		aria-label={t("components.settings-hotkey.toggle")}
		checked={!override?.disabled}
		onchange={(event) => change({ disabled: !event.currentTarget.checked })}
	/>
</div>
{#if conflicts.length}
	<p class="error">{t("tauri.settings.hotkeys.conflict", { actions: conflicts.join(", ") })}</p>
{/if}

<style>
	.hotkey {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	input[type="text"],
	.keys {
		flex: 1;
		min-width: 0;
	}
	.keys {
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface-2);
		overflow-wrap: anywhere;
	}
	.empty {
		font-style: italic;
		color: var(--text-muted);
	}
	.off {
		text-decoration: line-through;
		color: var(--text-muted);
	}
	button {
		padding: 8px 10px;
	}
	p {
		margin: 4px 0 0;
	}
</style>
