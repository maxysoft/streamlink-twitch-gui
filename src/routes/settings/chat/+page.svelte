<script lang="ts">
	import { onMount } from "svelte";
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import RiskyInput from "../../../lib/forms/RiskyInput.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import {
		CHAT_SUBSTITUTIONS,
		CHAT_URLS,
		chatAttributes,
		chatFilePlaceholder,
		chatProviders,
		chatRiskyField,
	} from "../../../lib/settings/launch";
	import { launch, loadLaunch, platform, updateLaunch } from "../../../lib/settings/launch.svelte";

	const chat = $derived(launch.settings?.chat);
	const providers = $derived(
		chatProviders(platform).map((id) => ({ id, label: t(`settings.chat.provider.providers.${id}.label`) })),
	);
	const data = $derived(chat?.providers[chat.provider]);
	const urls = $derived(
		CHAT_URLS.map((id) => ({
			id,
			label: t(`settings.chat.provider.url.${id}.label`),
			description: t(`settings.chat.provider.url.${id}.description`),
		})),
	);

	onMount(() => void loadLaunch());
</script>

{#if chat && data}
	{@const provider = chat.provider}
	<fieldset>
		<SettingsRow
			title={t("settings.chat.provider.title")}
			description={t("settings.chat.provider.description")}
			notes={provider === "browser" ? t("settings.chat.provider.notes-browser") : ""}
		>
			<Select
				label={t("settings.chat.provider.title")}
				value={provider}
				options={providers}
				onchange={(value) => updateLaunch(chat, "provider", value)}
			/>
		</SettingsRow>
		{#key provider}
			{#each chatAttributes(provider) as attribute (attribute.name)}
				{@const name = attribute.name}
				{@const key = `settings.chat.provider.providers.${provider}.attributes.${name}`}
				<SettingsRow
					title={t(`${key}.title`)}
					description={t(`${key}.description`)}
					substitutions={attribute.isArgs ? CHAT_SUBSTITUTIONS : []}
				>
					{#if name === "url"}
						<Radios
							name="settings-chat-url"
							value={data.url}
							options={urls}
							onchange={(value) => updateLaunch(data, "url", value)}
						/>
					{:else if name === "instance" || name === "auth"}
						<Check
							checked={data[name]}
							label={t(`${key}.checkbox`)}
							onchange={(value) => updateLaunch(data, name, value)}
						/>
					{:else}
						<RiskyInput
							field={chatRiskyField(provider, name)}
							label={t(`${key}.title`)}
							placeholder={name === "args"
								? t("settings.chat.provider.params-placeholder")
								: provider === "custom"
									? t("settings.chat.provider.file-placeholder")
									: (chatFilePlaceholder(provider, name, platform) ?? "")}
						/>
					{/if}
				</SettingsRow>
			{/each}
		{/key}
	</fieldset>
{/if}

<fieldset>
	<SettingsRow title={t("settings.chat.chat-open.title")} description={t("settings.chat.chat-open.description")}>
		<Check
			checked={settings.streams.chat_open}
			label={t("settings.chat.chat-open.checkbox")}
			onchange={(value) => update(settings.streams, "chat_open", value)}
		/>
		<Check
			checked={settings.streams.chat_open_context}
			label={t("settings.chat.chat-open.checkbox-context")}
			disabled={!settings.streams.chat_open}
			onchange={(value) => update(settings.streams, "chat_open_context", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.chat.twitchemotes.title")} description={t("settings.chat.twitchemotes.description")}>
		<Check
			checked={settings.streams.twitchemotes}
			label={t("settings.chat.twitchemotes.checkbox")}
			onchange={(value) => update(settings.streams, "twitchemotes", value)}
		/>
	</SettingsRow>
</fieldset>
