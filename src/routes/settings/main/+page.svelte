<script lang="ts">
	import Check from "../../../lib/forms/Check.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { locales, systemLocale, t, tLines } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import { launch, loadLaunch, syncAdvanced } from "../../../lib/settings/launch.svelte";
	import { themes } from "../../../lib/theme/theme";

	const languages = $derived([
		{ id: "auto", label: t("settings.main.language.labels.auto", { label: locales[systemLocale()] }) },
		...Object.keys(locales)
			.sort()
			.map((id) => ({ id, label: locales[id] })),
	]);
	const themeOptions = $derived(["system", ...themes].map((id) => ({ id, label: t(`themes.${id}`) })));

	async function setAdvanced(advanced: boolean) {
		update(settings, "advanced", advanced);
		if (!launch.settings) await loadLaunch();
		else syncAdvanced();
	}
</script>

<fieldset>
	<SettingsRow
		title={t("settings.main.language.title")}
		description={t("settings.main.language.description")}
		notes={t("settings.main.language.notes")}
	>
		<Select
			label={t("settings.main.language.title")}
			value={Object.hasOwn(locales, settings.gui.language) ? settings.gui.language : "auto"}
			options={languages}
			onchange={(value) => update(settings.gui, "language", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.main.advanced.title")} description={tLines("settings.main.advanced.description")}>
		<Check checked={settings.advanced} label={t("settings.main.advanced.checkbox")} onchange={setAdvanced} />
	</SettingsRow>
</fieldset>

<fieldset>
	<SettingsRow
		title={t("settings.main.theme.title")}
		description={t("settings.main.theme.description")}
		notes={settings.gui.theme === "system" ? t("settings.main.theme.notes-system") : ""}
	>
		<Select
			label={t("settings.main.theme.title")}
			value={settings.gui.theme}
			options={themeOptions}
			onchange={(value) => update(settings.gui, "theme", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.main.homepage.title")} description={t("settings.main.homepage.description")}>
		<em class="muted">{t("settings.main.homepage.text.first")}<br />{t("settings.main.homepage.text.second")}</em>
	</SettingsRow>
	<SettingsRow title={t("settings.main.scrolling.title")} description={t("settings.main.scrolling.description")}>
		<Check
			checked={settings.gui.smoothscroll}
			label={t("settings.main.scrolling.checkbox")}
			onchange={(value) => update(settings.gui, "smoothscroll", value)}
		/>
	</SettingsRow>
	{#if settings.advanced}
		<SettingsRow
			title={t("settings.main.externalcommands.title")}
			description={t("settings.main.externalcommands.description")}
			notes={t("settings.main.externalcommands.notes")}
		>
			<Check
				checked={settings.gui.externalcommands}
				label={t("settings.main.externalcommands.checkbox")}
				onchange={(value) => update(settings.gui, "externalcommands", value)}
			/>
		</SettingsRow>
	{/if}
</fieldset>
