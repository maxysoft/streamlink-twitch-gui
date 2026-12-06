<script lang="ts">
	import { locales, systemLocale, t } from "../../../lib/i18n/index.svelte";
	import { saveSettings, settings } from "../../../lib/settings/index.svelte";
	import { themes } from "../../../lib/theme/theme";
	import Placeholder from "../../../lib/ui/Placeholder.svelte";

	let failed = $state(false);

	function set(key: "theme" | "language", value: string) {
		settings.gui[key] = value;
		failed = false;
		saveSettings().catch((error) => {
			console.error(error);
			failed = true;
		});
	}
</script>

<Placeholder title="settings.menu.gui" />

<div class="card">
	<label class="field">
		{t("settings.main.theme.title")}
		<select value={settings.gui.theme} onchange={(event) => set("theme", event.currentTarget.value)}>
			{#each ["system", ...themes] as id (id)}
				<option value={id}>{t(`themes.${id}`)}</option>
			{/each}
		</select>
	</label>
	<label class="field">
		{t("settings.main.language.title")}
		<select value={settings.gui.language} onchange={(event) => set("language", event.currentTarget.value)}>
			<option value="auto">{t("settings.main.language.labels.auto", { label: locales[systemLocale()] })}</option>
			{#each Object.entries(locales) as [id, name] (id)}
				<option value={id} lang={id}>{name}</option>
			{/each}
		</select>
	</label>
	{#if failed}
		<p class="error" role="alert">{t("tauri.settings.save-failed")}</p>
	{/if}
</div>
