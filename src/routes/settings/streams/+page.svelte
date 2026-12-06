<script lang="ts">
	import { onMount } from "svelte";
	import Check from "../../../lib/forms/Check.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import type { Quality } from "../../../lib/commands";
	import { isValidQuality, QUALITY_PRESETS } from "../../../lib/settings/launch";
	import { launch, loadLaunch, updateLaunch } from "../../../lib/settings/launch.svelte";

	const streaming = $derived(launch.settings?.streaming);
	const qualities = $derived(QUALITY_PRESETS.map(({ id }) => ({ id, label: t(`qualities.${id}`) })));

	let invalid = $state<Record<string, boolean>>({});

	function setPreset(id: Quality, key: "quality" | "exclude", input: string) {
		const value = input.trim();
		const custom = streaming?.qualities[id];
		invalid[`${id}.${key}`] = !isValidQuality(value);
		if (custom && isValidQuality(value)) void updateLaunch(custom, key, value || null);
	}

	onMount(() => void loadLaunch());
</script>

{#if streaming}
	<fieldset>
		<SettingsRow title={t("settings.streams.quality.title")} description={t("settings.streams.quality.description")}>
			<Select
				label={t("settings.streams.quality.title")}
				value={streaming.quality}
				options={qualities}
				onchange={(value) => updateLaunch(streaming, "quality", value)}
			/>
		</SettingsRow>
		{#if settings.advanced}
			<SettingsRow
				title={t("settings.streams.qualitypresets.title")}
				description={t("settings.streams.qualitypresets.description")}
				notes={t("settings.streams.qualitypresets.notes")}
				documentation="--stream-sorting-excludes"
			>
				{#each QUALITY_PRESETS as preset (preset.id)}
					{@const custom = streaming.qualities[preset.id]}
					{#if custom}
						<div class="preset">
							<span>{t(`qualities.${preset.id}`)}</span>
							<input
								type="text"
								maxlength="200"
								aria-label="{t(`qualities.${preset.id}`)}: --stream-sorting-excludes"
								value={custom.exclude ?? ""}
								placeholder={preset.exclude ?? t("settings.streams.qualitypresets.dont-exclude")}
								disabled={preset.exclude === null}
								aria-invalid={invalid[`${preset.id}.exclude`] ?? false}
								onchange={(event) => setPreset(preset.id, "exclude", event.currentTarget.value)}
							/>
							<input
								type="text"
								maxlength="200"
								aria-label={t(`qualities.${preset.id}`)}
								value={custom.quality ?? ""}
								placeholder={preset.quality}
								aria-invalid={invalid[`${preset.id}.quality`] ?? false}
								onchange={(event) => setPreset(preset.id, "quality", event.currentTarget.value)}
							/>
						</div>
					{/if}
				{/each}
				{#if Object.values(invalid).some(Boolean)}
					<p class="error" role="alert">{t("tauri.settings.quality-invalid")}</p>
				{/if}
			</SettingsRow>
		{/if}
	</fieldset>
{/if}

<fieldset>
	<SettingsRow
		title={t("settings.streams.modal-close-launch.title")}
		description={t("settings.streams.modal-close-launch.description")}
	>
		<Check
			checked={settings.streams.modal_close_launch}
			label={t("settings.streams.modal-close-launch.checkbox")}
			onchange={(value) => update(settings.streams, "modal_close_launch", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.streams.modal-close-end.title")}
		description={t("settings.streams.modal-close-end.description")}
	>
		<Check
			checked={settings.streams.modal_close_end}
			label={t("settings.streams.modal-close-end.checkbox")}
			onchange={(value) => update(settings.streams, "modal_close_end", value)}
		/>
	</SettingsRow>
</fieldset>

<style>
	.preset {
		display: grid;
		grid-template-columns: 90px minmax(0, 1fr) minmax(0, 2fr);
		align-items: center;
		gap: 8px;
		width: 100%;
	}
</style>
