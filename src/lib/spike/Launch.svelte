<script lang="ts">
	import { onMount } from "svelte";
	import {
		getLaunchSettings,
		killStream,
		launchChat,
		launchSetupCheck,
		launchStream,
		onStreamExit,
		onStreamOutput,
		setRiskyLaunchSetting,
		type Quality,
		type RiskyField,
	} from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();
	const qualities: Quality[] = ["source", "high", "medium", "low", "audio"];
	const riskyFields: Record<string, RiskyField> = {
		"Streamlink executable": { field: "streamlink_exec", provider: "streamlink" },
		"Custom Streamlink parameters": { field: "streamlink_params", provider: "streamlink" },
		"Default player executable": { field: "player_exec", player: "default" },
		"Default player arguments": { field: "player_args", player: "default" },
		"Custom chat executable": { field: "chat_exec", provider: "custom" },
		"Custom chat arguments": { field: "chat_args", provider: "custom" },
	};
	let channel = $state("");
	let quality = $state<Quality>("source");
	let title = $state("");
	let risky = $state(Object.keys(riskyFields)[0]);
	let riskyValue = $state("");
	let nextId = Math.floor(Date.now() / 1000);
	let running = $state<number[]>([]);

	const launch = async () => {
		const id = nextId++;
		const result = await log.run(`launch_stream #${id} ${channel}`, () =>
			launchStream(id, { channel, quality, name: channel, title }),
		);
		if (result) running.push(id);
	};

	const setRisky = async () => {
		const result = await log.run(`launch_settings_set_risky ${risky}`, () =>
			setRiskyLaunchSetting(riskyFields[risky], riskyValue || null),
		);
		if (result) log.add(`-> ${result.value.status}`);
	};

	const show = async (label: string, fn: () => Promise<unknown>) => {
		const result = await log.run(label, fn);
		if (result) log.add(JSON.stringify(result.value));
	};

	onMount(() => {
		const listeners = log.run("listen stream:output, stream:exit", () =>
			Promise.all([
				onStreamOutput(({ id, stream, line, started }) =>
					log.add(`#${id} ${stream}${started ? " (player started)" : ""}: ${line}`),
				),
				onStreamExit(({ id, code, signal, error }) => {
					running = running.filter((r) => r !== id);
					log.add(`#${id} exit code=${code} signal=${signal} error=${JSON.stringify(error)}`);
				}),
			]),
		);
		return () => listeners.then((r) => r?.value.forEach((f) => f()));
	});
</script>

<Section title="5. Launch stream" {log}>
	<label>channel <input bind:value={channel} placeholder="login" /></label>
	<label>
		quality
		<select bind:value={quality}>
			{#each qualities as q (q)}<option value={q}>{q}</option>{/each}
		</select>
	</label>
	<label>title <input bind:value={title} /></label>
	<button onclick={launch} disabled={!channel}>launch</button>
	<button onclick={() => log.run(`launch_chat ${channel}`, () => launchChat({ channel }))} disabled={!channel}>
		chat
	</button>
	{#each running as id (id)}
		<button onclick={() => log.run(`kill_stream #${id}`, () => killStream(id))}>kill #{id}</button>
	{/each}
	<button onclick={() => show("launch_setup_check", launchSetupCheck)}>setup check</button>
	<button onclick={() => show("launch_settings_get", getLaunchSettings)}>show settings</button>
	<label>
		risky field
		<select bind:value={risky}>
			{#each Object.keys(riskyFields) as name (name)}<option value={name}>{name}</option>{/each}
		</select>
	</label>
	<label>value <input bind:value={riskyValue} placeholder="empty resets" /></label>
	<button onclick={setRisky}>set (native confirm)</button>
</Section>
