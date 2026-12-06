<script lang="ts">
	import config from "../../../config/hotkeys.json";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { editableHotkeys, SLOTS } from "../../../lib/hotkeys/editor";
	import { t, tLines } from "../../../lib/i18n/index.svelte";
	import HotkeyField from "./HotkeyField.svelte";

	const namespaces = editableHotkeys(config);
</script>

<fieldset>
	{#each namespaces as { namespace, actions } (namespace)}
		<SettingsRow
			title={t(`settings.hotkeys.${namespace}.title`)}
			description={t(`settings.hotkeys.${namespace}.description`)}
			notes={namespace === "navigation" ? tLines("settings.hotkeys.navigation.notes") : ""}
		>
			{#each actions as { name, defaults } (name)}
				<div class="action">
					<h4>{t(`settings.hotkeys.${namespace}.actions.${name}`)}</h4>
					<div class="slots">
						{#each SLOTS as type, index (type)}
							<div><HotkeyField {namespace} action={name} {type} fallback={defaults[index]} /></div>
						{/each}
					</div>
				</div>
			{/each}
		</SettingsRow>
	{/each}
</fieldset>

<style>
	.action {
		width: 100%;
	}
	h4 {
		margin: 0 0 4px;
		font-weight: 500;
	}
	.slots {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
</style>
