<script lang="ts">
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import { hasAnyLanguage, LANGUAGES, STREAMS_LANGUAGES_FILTER } from "../../../lib/settings/options";

	const streams = $derived(settings.streams);
	const filters = $derived(
		STREAMS_LANGUAGES_FILTER.map(({ id, label }) => ({
			id,
			label: t(`settings.languages.filter.values.${label}.text`),
			description: t(`settings.languages.filter.values.${label}.description`),
		})),
	);
</script>

<fieldset>
	<SettingsRow title={t("settings.languages.filter.title")} description={t("settings.languages.filter.description")}>
		<Radios
			name="settings-languages-filter"
			value={streams.languages_filter}
			options={filters}
			disabled={!hasAnyLanguage(streams.languages)}
			onchange={(value) => update(streams, "languages_filter", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.languages.languages.title")} description={t("settings.languages.languages.description")}>
		<ul>
			{#each LANGUAGES as code (code)}
				<li>
					<Check
						checked={streams.languages[code] === true}
						label="{t(`languages.${code}`)} ({code})"
						onchange={(value) => update(streams.languages, code, value)}
					/>
				</li>
			{/each}
		</ul>
		<button type="button" onclick={() => update(streams, "languages", {})}>
			{t("settings.languages.languages.uncheck-all")}
		</button>
	</SettingsRow>
</fieldset>

<style>
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: 6px 12px;
		width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
