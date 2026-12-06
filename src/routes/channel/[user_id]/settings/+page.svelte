<script lang="ts">
	import { page } from "$app/state";
	import { onMount } from "svelte";
	import Check from "../../../../lib/forms/Check.svelte";
	import Select from "../../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../../lib/i18n/index.svelte";
	import { isChannelId, resolveChannel, setChannelValue } from "../../../../lib/settings/channel";
	import { channelSettings, commit, runtime, settings, type ChannelSettings } from "../../../../lib/settings/index.svelte";
	import { QUALITY_PRESETS } from "../../../../lib/settings/launch";
	import { launch, loadLaunch } from "../../../../lib/settings/launch.svelte";

	const id = $derived(page.params.user_id ?? "");
	const custom = $derived(Object.hasOwn(channelSettings, id) ? channelSettings[id] : undefined);
	const streaming = $derived(launch.settings?.streaming);
	const globals = $derived({
		streaming_quality: streaming?.quality ?? "source",
		streaming_low_latency: streaming?.low_latency ?? false,
		streams_chat_open: settings.streams.chat_open,
		notification_enabled: settings.notification.enabled,
	});
	const values = $derived(resolveChannel(custom, globals));
	const qualities = $derived(QUALITY_PRESETS.map(({ id: quality }) => ({ id: quality, label: t(`qualities.${quality}`) })));

	onMount(() => void loadLaunch());

	function set<K extends keyof ChannelSettings>(key: K, value: ChannelSettings[K]) {
		setChannelValue(channelSettings, id, key, value);
		commit();
	}
	const toggle = (key: keyof ChannelSettings) => (enabled: boolean) => set(key, enabled ? globals[key] : null);
	const enabled = (key: keyof ChannelSettings) => custom != null && custom[key] !== null;
</script>

{#if !isChannelId(id)}
	<p class="error" role="alert">{t("tauri.settings.channel-invalid")}</p>
{:else}
	{#if runtime.saveFailed}
		<p class="error" role="alert">{t("tauri.settings.save-failed")}</p>
	{/if}
	<fieldset>
		<legend>{t("routes.channel.settings.stream.header")}</legend>
		{#if streaming}
			<SettingsRow
				title={t("routes.channel.settings.stream.quality.title")}
				description={t("routes.channel.settings.stream.quality.description")}
				enabled={enabled("streaming_quality")}
				ontoggle={toggle("streaming_quality")}
			>
				<Select
					label={t("routes.channel.settings.stream.quality.title")}
					value={values.streaming_quality}
					options={qualities}
					disabled={!enabled("streaming_quality")}
					onchange={(value) => set("streaming_quality", value)}
				/>
			</SettingsRow>
			<SettingsRow
				title={t("routes.channel.settings.stream.low-latency.title")}
				description={t("routes.channel.settings.stream.low-latency.description")}
				documentation="--twitch-low-latency"
				enabled={enabled("streaming_low_latency")}
				ontoggle={toggle("streaming_low_latency")}
			>
				<Check
					checked={values.streaming_low_latency}
					label={t("routes.channel.settings.stream.low-latency.checkbox")}
					disabled={!enabled("streaming_low_latency")}
					onchange={(value) => set("streaming_low_latency", value)}
				/>
			</SettingsRow>
		{:else if launch.error}
			<p class="error" role="alert">{t("tauri.settings.launch-error", { error: launch.error })}</p>
		{/if}
		<SettingsRow
			title={t("routes.channel.settings.stream.chat.title")}
			description={t("routes.channel.settings.stream.chat.description")}
			enabled={enabled("streams_chat_open")}
			ontoggle={toggle("streams_chat_open")}
		>
			<Check
				checked={values.streams_chat_open}
				label={t("routes.channel.settings.stream.chat.checkbox")}
				disabled={!enabled("streams_chat_open")}
				onchange={(value) => set("streams_chat_open", value)}
			/>
		</SettingsRow>
	</fieldset>
	{#if settings.notification.enabled}
		<fieldset>
			<legend>{t("routes.channel.settings.notifications.header")}</legend>
			<SettingsRow
				title={t("routes.channel.settings.notifications.enabled.title")}
				description={t("routes.channel.settings.notifications.enabled.description")}
				notes={t("routes.channel.settings.notifications.enabled.notes")}
				enabled={enabled("notification_enabled")}
				ontoggle={toggle("notification_enabled")}
			>
				<Check
					checked={values.notification_enabled}
					label={t("routes.channel.settings.notifications.enabled.checkbox")}
					disabled={!enabled("notification_enabled")}
					onchange={(value) => set("notification_enabled", value)}
				/>
			</SettingsRow>
		</fieldset>
	{/if}
{/if}

<style>
	fieldset {
		max-width: 960px;
		min-width: 0;
		margin: 0 0 16px;
		padding: 4px 20px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	legend {
		padding: 0 6px;
		font-weight: 500;
	}
</style>
