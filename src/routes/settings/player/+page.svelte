<script lang="ts">
	import { onMount } from "svelte";
	import Check from "../../../lib/forms/Check.svelte";
	import RiskyInput from "../../../lib/forms/RiskyInput.svelte";
	import Select from "../../../lib/forms/Select.svelte";
	import SettingsRow from "../../../lib/forms/SettingsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import {
		PLAYER_SUBSTITUTIONS,
		playerExecPlaceholder,
		playerParams,
		playerPresets,
	} from "../../../lib/settings/launch";
	import { checkSetup, launch, loadLaunch, platform, updateLaunch } from "../../../lib/settings/launch.svelte";

	const streaming = $derived(launch.settings?.streaming);
	const presets = $derived(
		playerPresets(platform).map((id) => ({ id, label: t(`settings.player.players.${id}.label`) })),
	);
	const player = $derived(streaming?.player ?? "default");
	const data = $derived(streaming?.players[player]);
	const isDefault = $derived(player === "default");
	const unconfigured = $derived(isDefault && !data?.exec);
	const kind = $derived(isDefault ? "default" : "preset");

	onMount(() => void loadLaunch().then(checkSetup));
</script>

{#if streaming && data}
	<fieldset>
		<SettingsRow title={t("settings.player.preset.title")} description={t("settings.player.preset.description")}>
			<Select
				label={t("settings.player.preset.title")}
				value={player}
				options={presets}
				onchange={(value) => void updateLaunch(streaming, "player", value).then(checkSetup)}
			/>
		</SettingsRow>
		{#key player}
			<SettingsRow
				title={t(`settings.player.executable.${kind}.title`)}
				description={t(`settings.player.executable.${unconfigured ? "default" : "preset"}.description`)}
				defaultValue={unconfigured ? t("settings.player.executable.default.default-value") : ""}
				documentation="--player"
			>
				<RiskyInput
					field={{ field: "player_exec", player }}
					label={t(`settings.player.executable.${kind}.title`)}
					placeholder={playerExecPlaceholder(player, platform) ?? t(`settings.player.executable.${kind}.placeholder`)}
				/>
				{#if launch.setup}
					{#if launch.setup.playerError}
						<p class="error">{launch.setup.playerError}</p>
					{:else if launch.setup.player}
						<p class="muted">{t("tauri.settings.setup.player", { path: launch.setup.player })}</p>
					{/if}
				{/if}
			</SettingsRow>
			{#each playerParams(player, platform) as param (param.name)}
				<SettingsRow
					title={t(`settings.player.players.${player}.attributes.${param.name}.title`)}
					description={t(`settings.player.players.${player}.attributes.${param.name}.description`)}
					documentation={param.args}
					documentationLink={false}
				>
					<Check
						checked={data[param.name] === true}
						label={t(`settings.player.players.${player}.attributes.${param.name}.checkbox`)}
						onchange={(value) => updateLaunch(data, param.name, value)}
					/>
				</SettingsRow>
			{/each}
			{#if !unconfigured}
				<SettingsRow
					title={t(`settings.player.args.${kind}.title`)}
					description={t(`settings.player.args.${kind}.description`)}
					documentation="--player-args"
					substitutions={PLAYER_SUBSTITUTIONS}
				>
					<RiskyInput
						field={{ field: "player_args", player }}
						label={t(`settings.player.args.${kind}.title`)}
						placeholder={t("settings.player.args.placeholder")}
					/>
				</SettingsRow>
			{/if}
		{/key}
	</fieldset>
{/if}

<style>
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
