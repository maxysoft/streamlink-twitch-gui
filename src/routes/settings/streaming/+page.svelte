<script lang="ts">
	import { onMount } from "svelte";
	import streamingConfig from "../../../config/streaming.json";
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import RiskyInput from "../../../lib/forms/RiskyInput.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings } from "../../../lib/settings/index.svelte";
	import { clampInt, NUMBER_RANGES, PLAYER_INPUTS, streamingProviders } from "../../../lib/settings/launch";
	import { checkSetup, launch, loadLaunch, platform, updateLaunch } from "../../../lib/settings/launch.svelte";
	import ExternalLink from "../../../lib/ui/ExternalLink.svelte";

	const providers = streamingProviders(platform);
	const streaming = $derived(launch.settings?.streaming);
	const provider = $derived(providers.find(({ id }) => id === streaming?.provider));
	const passthrough = $derived(streaming?.player_input === "passthrough");
	const playerInputs = $derived(
		PLAYER_INPUTS.map(({ id }) => ({
			id,
			label: t(`settings.streaming.playerinput.values.${id}.label`),
			description: t(`settings.streaming.playerinput.values.${id}.description`),
		})),
	);

	onMount(() => void loadLaunch().then(checkSetup));
</script>

{#snippet number(key: keyof typeof NUMBER_RANGES, documentation: string, disabled: boolean)}
	{@const range = NUMBER_RANGES[key]}
	{@const name = key.replaceAll("_", "-")}
	{#if streaming}
		<SettingsRow
			title={t(`settings.streaming.${name}.title`)}
			description={t(`settings.streaming.${name}.description`)}
			{documentation}
		>
			<input
				type="number"
				aria-label={t(`settings.streaming.${name}.title`)}
				min={range.min}
				max={range.max}
				step="1"
				{disabled}
				value={streaming[key]}
				onchange={(event) => {
					const value = clampInt(event.currentTarget.value, range);
					event.currentTarget.value = String(value);
					void updateLaunch(streaming, key, value);
				}}
			/>
		</SettingsRow>
	{/if}
{/snippet}

{#if streaming}
	<fieldset>
		<SettingsRow
			title={t("settings.streaming.provider.title")}
			description={t("settings.streaming.provider.description")}
			notes={t("settings.streaming.provider.notes")}
			requires={provider?.python ? `Python ${provider.python}` : ""}
		>
			<Select
				label={t("settings.streaming.provider.title")}
				value={streaming.provider}
				options={providers}
				onchange={(value) => void updateLaunch(streaming, "provider", value).then(checkSetup)}
			/>
			{#if provider}
				{#key provider.id}
					<span>{t(`settings.streaming.provider.executable.${provider.id}`)}</span>
					<RiskyInput
						field={{ field: "streamlink_exec", provider: provider.id }}
						label={t(`settings.streaming.provider.executable.${provider.id}`)}
						placeholder={provider.exec}
					/>
					{#if provider.pythonscript !== null}
						<span>{t(`settings.streaming.provider.python-script.${provider.id}`)}</span>
						<RiskyInput
							field={{ field: "streamlink_pythonscript", provider: provider.id }}
							label={t(`settings.streaming.provider.python-script.${provider.id}`)}
							placeholder={provider.pythonscript}
						/>
					{/if}
					{#if settings.advanced}
						<span>{t("settings.streaming.provider.parameters.title")}</span>
						<RiskyInput
							field={{ field: "streamlink_params", provider: provider.id }}
							label={t("settings.streaming.provider.parameters.title")}
							placeholder={t("settings.streaming.provider.parameters.placeholder")}
						/>
					{/if}
				{/key}
			{/if}
			{#if launch.setup}
				{#if launch.setup.streamlinkError}
					<p class="error">{launch.setup.streamlinkError}</p>
				{:else if launch.setup.streamlink}
					<p class="muted">
						{t("tauri.settings.setup.streamlink", {
							version: launch.setup.streamlinkVersion ?? "?",
							path: launch.setup.streamlink,
						})}
					</p>
				{/if}
			{/if}
		</SettingsRow>
	</fieldset>

	<fieldset>
		<SettingsRow
			title={t("settings.streaming.webbrowser.title")}
			description={t("settings.streaming.webbrowser.description")}
			notes={t("settings.streaming.webbrowser.notes")}
			documentation="--webbrowser"
		>
			<Check
				checked={streaming.webbrowser}
				label={t("settings.streaming.webbrowser.checkbox")}
				onchange={(value) => updateLaunch(streaming, "webbrowser", value)}
			/>
			<p class="muted">{t("settings.streaming.webbrowser.details")}</p>
			<p>
				<ExternalLink href={streamingConfig["client-integrity-docs"]}>
					{t("settings.streaming.webbrowser.documentation")}
				</ExternalLink>
			</p>
		</SettingsRow>
		<SettingsRow
			title={t("settings.streaming.webbrowser_executable.title")}
			description={t("settings.streaming.webbrowser_executable.description")}
			documentation="--webbrowser-executable"
		>
			<RiskyInput
				field={{ field: "webbrowser_executable" }}
				label={t("settings.streaming.webbrowser_executable.title")}
				placeholder={t("settings.streaming.webbrowser_executable.placeholder")}
				disabled={!streaming.webbrowser}
			/>
		</SettingsRow>
		<SettingsRow
			title={t("settings.streaming.webbrowser_headless.title")}
			description={t("settings.streaming.webbrowser_headless.description")}
			documentation="--webbrowser-headless"
		>
			<Check
				checked={streaming.webbrowser_headless}
				label={t("settings.streaming.webbrowser_headless.checkbox")}
				disabled={!streaming.webbrowser}
				onchange={(value) => updateLaunch(streaming, "webbrowser_headless", value)}
			/>
		</SettingsRow>
	</fieldset>

	<fieldset>
		<SettingsRow
			title={t("settings.streaming.playerinput.title")}
			description={t("settings.streaming.playerinput.description")}
			notes={t("settings.streaming.playerinput.notes")}
			documentation={PLAYER_INPUTS.find(({ id }) => id === streaming.player_input)?.documentation}
		>
			<Radios
				name="settings-streaming-playerinput"
				value={streaming.player_input}
				options={playerInputs}
				onchange={(value) => updateLaunch(streaming, "player_input", value)}
			/>
		</SettingsRow>
	</fieldset>

	<fieldset>
		<SettingsRow
			title={t("settings.streaming.low-latency.title")}
			description={t("settings.streaming.low-latency.description")}
			notes={t("settings.streaming.low-latency.notes")}
			documentation="--twitch-low-latency"
		>
			<Check
				checked={streaming.low_latency}
				label={t("settings.streaming.low-latency.checkbox")}
				onchange={(value) => updateLaunch(streaming, "low_latency", value)}
			/>
		</SettingsRow>
		{@render number("hls_live_edge", "--hls-live-edge", passthrough)}
		{@render number("stream_segment_threads", "--stream-segment-threads", passthrough)}
		<SettingsRow
			title={t("settings.streaming.player-no-close.title")}
			description={t("settings.streaming.player-no-close.description")}
			notes={t("settings.streaming.player-no-close.notes", { provider: provider?.name ?? "Streamlink" })}
			documentation="--player-no-close"
		>
			<Check
				checked={streaming.player_no_close}
				label={t("settings.streaming.player-no-close.checkbox")}
				onchange={(value) => updateLaunch(streaming, "player_no_close", value)}
			/>
		</SettingsRow>
		{@render number("retry_open", "--retry-open", false)}
		{@render number("retry_streams", "--retry-streams", false)}
	</fieldset>
{/if}

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
