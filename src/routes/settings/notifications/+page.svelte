<script lang="ts">
	import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings, update } from "../../../lib/settings/index.svelte";
	import { NOTIFICATION_CLICK, NOTIFICATION_FILTER } from "../../../lib/settings/options";

	const notification = $derived(settings.notification);
	const clicks = (key: string) =>
		NOTIFICATION_CLICK.map(({ id, label }) => ({ id, label: t(`settings.notifications.${key}.values.${label}`) }));

	let testFailed = $state(false);

	async function test() {
		testFailed = false;
		try {
			if (!(await isPermissionGranted()) && (await requestPermission()) !== "granted") throw new Error("denied");
			sendNotification({ title: "Streamlink Twitch GUI", body: t("settings.notifications.provider.test.message") });
		} catch (error) {
			console.warn("Test notification failed", error);
			testFailed = true;
		}
	}
</script>

<fieldset>
	<SettingsRow title={t("settings.notifications.enabled.title")} description={t("settings.notifications.enabled.description")}>
		<Check
			checked={notification.enabled}
			label={t("settings.notifications.enabled.checkbox")}
			onchange={(value) => update(notification, "enabled", value)}
		/>
		<button type="button" disabled={!notification.enabled} onclick={test}>
			{t("settings.notifications.provider.test.button")}
		</button>
		{#if testFailed}
			<p class="error" role="alert">{t("tauri.settings.notification-failed")}</p>
		{/if}
	</SettingsRow>
	<SettingsRow title={t("settings.notifications.filter.title")} description={t("settings.notifications.filter.description")}>
		<Radios
			name="settings-notifications-filter"
			value={notification.filter}
			options={NOTIFICATION_FILTER.map(({ id, label }) => ({
				id,
				label: t(`settings.notifications.filter.values.${label}`),
			}))}
			disabled={!notification.enabled}
			onchange={(value) => update(notification, "filter", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.notifications.filter-vodcasts.title")}
		description={t("settings.notifications.filter-vodcasts.description")}
	>
		<Check
			checked={notification.filter_vodcasts}
			label={t("settings.notifications.filter-vodcasts.checkbox")}
			onchange={(value) => update(notification, "filter_vodcasts", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.notifications.grouping.title")} description={t("settings.notifications.grouping.description")}>
		<Check
			checked={notification.grouping}
			label={t("settings.notifications.grouping.checkbox")}
			disabled={!notification.enabled}
			onchange={(value) => update(notification, "grouping", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.notifications.click.title")} description={t("settings.notifications.click.description")}>
		<Select
			label={t("settings.notifications.click.title")}
			value={notification.click}
			options={clicks("click")}
			disabled={!notification.enabled}
			onchange={(value) => update(notification, "click", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.notifications.click-group.title")}
		description={t("settings.notifications.click-group.description")}
	>
		<Select
			label={t("settings.notifications.click-group.title")}
			value={notification.click_group}
			options={clicks("click-group")}
			disabled={!notification.enabled || !notification.grouping}
			onchange={(value) => update(notification, "click_group", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.notifications.click-restore.title")}
		description={t("settings.notifications.click-restore.description")}
	>
		<Check
			checked={notification.click_restore}
			label={t("settings.notifications.click-restore.checkbox")}
			disabled={!notification.enabled}
			onchange={(value) => update(notification, "click_restore", value)}
		/>
	</SettingsRow>
</fieldset>

<style>
	p {
		margin: 0;
	}
</style>
