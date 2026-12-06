<script lang="ts">
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import { platform } from "../../../lib/settings/launch.svelte";
	import {
		DEFAULT_VODCAST_REGEXP,
		isValidRegexp,
		STREAMS_CLICK,
		STREAMS_INFO,
		STREAMS_NAME,
	} from "../../../lib/settings/options";

	const streams = $derived(settings.streams);
	const labels = (key: string, options: readonly { id: number; label: string }[]) =>
		options.map(({ id, label }) => ({ id, label: t(`settings.streams.${key}.values.${label}`) }));
	const clicks = $derived(labels("click", STREAMS_CLICK));

	let regexpInvalid = $state(false);

	function setRegexp(value: string) {
		regexpInvalid = !isValidRegexp(value);
		if (!regexpInvalid) update(streams, "vodcast_regexp", value);
	}
</script>

<fieldset>
	<SettingsRow title={t("settings.streams.channelname.title")} description={t("settings.streams.channelname.description")}>
		<Select
			label={t("settings.streams.channelname.title")}
			value={streams.name}
			options={labels("channelname", STREAMS_NAME)}
			onchange={(value) => update(streams, "name", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.streams.show-flag.title")} description={t("settings.streams.show-flag.description")}>
		<Check
			checked={streams.show_flag}
			label={t("settings.streams.show-flag.checkbox")}
			onchange={(value) => update(streams, "show_flag", value)}
		/>
	</SettingsRow>
</fieldset>

<fieldset>
	<SettingsRow
		title={t("settings.streams.filter-vodcast.title")}
		description={t("settings.streams.filter-vodcast.description")}
	>
		<Check
			checked={streams.filter_vodcast}
			label={t("settings.streams.filter-vodcast.checkbox")}
			onchange={(value) => update(streams, "filter_vodcast", value)}
		/>
	</SettingsRow>
	{#if settings.advanced}
		<SettingsRow
			title={t("settings.streams.vodcast-regexp.title")}
			description={t("settings.streams.vodcast-regexp.description")}
			notes={t("settings.streams.vodcast-regexp.notes")}
		>
			<input
				type="text"
				class="wide"
				maxlength="500"
				spellcheck="false"
				aria-label={t("settings.streams.vodcast-regexp.title")}
				aria-invalid={regexpInvalid}
				value={streams.vodcast_regexp}
				placeholder={DEFAULT_VODCAST_REGEXP}
				onchange={(event) => setRegexp(event.currentTarget.value)}
			/>
			{#if regexpInvalid}
				<p class="error" role="alert">{t("tauri.settings.regexp-invalid")}</p>
			{/if}
		</SettingsRow>
	{/if}
</fieldset>

<fieldset>
	<SettingsRow title={t("settings.streams.show-info.title")} description={t("settings.streams.show-info.description")}>
		<Check
			checked={streams.show_info}
			label={t("settings.streams.show-info.checkbox")}
			onchange={(value) => update(streams, "show_info", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.streams.info.title")} description={t("settings.streams.info.description")}>
		<Radios
			name="settings-streams-info"
			value={streams.info}
			options={labels("info", STREAMS_INFO)}
			onchange={(value) => update(streams, "info", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.streams.uptime-hours-only.title")}
		description={t("settings.streams.uptime-hours-only.description")}
	>
		<Check
			checked={streams.uptime_hours_only}
			label={t("settings.streams.uptime-hours-only.checkbox")}
			onchange={(value) => update(streams, "uptime_hours_only", value)}
		/>
	</SettingsRow>
</fieldset>

<fieldset>
	<SettingsRow title={t("settings.streams.click.title")} description={t("settings.streams.click.description")}>
		<label>
			{t(platform === "darwin" ? "settings.streams.click.cmd" : "settings.streams.click.ctrl")}
			<Select
				label={t(platform === "darwin" ? "settings.streams.click.cmd" : "settings.streams.click.ctrl")}
				value={streams.click_modify}
				options={clicks}
				onchange={(value) => update(streams, "click_modify", value)}
			/>
		</label>
		<label>
			{t("settings.streams.click.middle")}
			<Select
				label={t("settings.streams.click.middle")}
				value={streams.click_middle}
				options={clicks}
				onchange={(value) => update(streams, "click_middle", value)}
			/>
		</label>
	</SettingsRow>
</fieldset>

<style>
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	p {
		margin: 0;
	}
</style>
