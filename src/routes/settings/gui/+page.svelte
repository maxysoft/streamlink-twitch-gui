<script lang="ts">
	import Check from "../../../lib/forms/Check.svelte";
	import Radios from "../../../lib/forms/Radios.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { commit, settings, update } from "../../../lib/settings/index.svelte";
	import {
		fixMinimize,
		GUI_FOCUSREFRESH,
		GUI_INTEGRATION,
		GUI_MINIMIZE,
		GUI_RESTORE,
		INTEGRATION_BOTH,
		INTEGRATION_TASKBAR,
		INTEGRATION_TRAY,
		minimizeDisabled,
	} from "../../../lib/settings/options";

	const gui = $derived(settings.gui);
	const labels = (key: string, options: readonly { id: number; label: string }[]) =>
		options.map(({ id, label }) => ({ id, label: t(`settings.gui.${key}.values.${label}`) }));

	function setIntegration(integration: number) {
		gui.integration = integration;
		gui.minimize = fixMinimize(integration, gui.minimize);
		commit();
	}
</script>

<fieldset>
	<SettingsRow title={t("settings.gui.integration.title")} description={t("settings.gui.integration.description")}>
		<Radios
			name="settings-gui-integration"
			value={gui.integration}
			options={labels("integration", GUI_INTEGRATION)}
			onchange={setIntegration}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.gui.minimize.title")} description={t("settings.gui.minimize.description")}>
		<Radios
			name="settings-gui-minimize"
			value={gui.minimize}
			options={labels("minimize", GUI_MINIMIZE).map((option) => ({
				...option,
				disabled: minimizeDisabled(gui.integration, option.id),
			}))}
			onchange={(value) => update(gui, "minimize", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.gui.restore.title")} description={t("settings.gui.restore.description")}>
		<Radios
			name="settings-gui-restore"
			value={gui.restore}
			options={labels("restore", GUI_RESTORE)}
			onchange={(value) => update(gui, "restore", value)}
		/>
	</SettingsRow>
	{#if settings.advanced}
		<SettingsRow title={t("settings.gui.hidebuttons.title")} description={t("settings.gui.hidebuttons.description")}>
			<Check
				checked={gui.hidebuttons}
				label={t("settings.gui.hidebuttons.checkbox")}
				onchange={(value) => update(gui, "hidebuttons", value)}
			/>
		</SettingsRow>
	{/if}
	<SettingsRow title={t("settings.gui.minimizetotray.title")} description={t("settings.gui.minimizetotray.description")}>
		<Check
			checked={gui.minimizetotray}
			label={t("settings.gui.minimizetotray.checkbox")}
			disabled={gui.integration !== INTEGRATION_BOTH || gui.hidebuttons}
			onchange={(value) => update(gui, "minimizetotray", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.gui.closetotray.title")}
		description={t("settings.gui.closetotray.description")}
		requires={t("settings.gui.closetotray.requires")}
	>
		<Check
			checked={gui.closetotray}
			label={t("settings.gui.closetotray.checkbox")}
			disabled={(gui.integration & INTEGRATION_TRAY) === 0}
			onchange={(value) => update(gui, "closetotray", value)}
		/>
	</SettingsRow>
	<SettingsRow
		title={t("settings.gui.badgelabel.title")}
		description={t("settings.gui.badgelabel.description")}
		notes={t("settings.gui.badgelabel.notes")}
		requires={t("settings.gui.badgelabel.requires")}
	>
		<Check
			checked={settings.notification.badgelabel}
			label={t("settings.gui.badgelabel.checkbox")}
			disabled={(gui.integration & INTEGRATION_TASKBAR) === 0 || !settings.notification.enabled}
			onchange={(value) => update(settings.notification, "badgelabel", value)}
		/>
	</SettingsRow>
	<SettingsRow title={t("settings.gui.focusrefresh.title")} description={t("settings.gui.focusrefresh.description")}>
		<Select
			label={t("settings.gui.focusrefresh.title")}
			value={gui.focusrefresh}
			options={labels("focusrefresh", GUI_FOCUSREFRESH)}
			onchange={(value) => update(gui, "focusrefresh", value)}
		/>
	</SettingsRow>
</fieldset>
