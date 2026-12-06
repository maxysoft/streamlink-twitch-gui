<script lang="ts">
	import { onMount } from "svelte";
	import { killStream, launchStream, onStreamExit, onStreamOutput } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();
	let exec = $state("");
	let argsText = $state("");
	let nextId = Math.floor(Date.now() / 1000);
	let lastId = $state(0);

	const launch = () => {
		const id = (lastId = nextId++);
		const args = argsText
			.split("\n")
			.map((a) => a.trim())
			.filter(Boolean);
		log.add(`#${id} ${exec} ${JSON.stringify(args)}`);
		return log.run(`launch_stream #${id}`, () => launchStream(id, exec, args));
	};

	onMount(() => {
		const listeners = log.run("listen stream:output, stream:exit", () =>
			Promise.all([
				onStreamOutput(({ id, stream, line }) => log.add(`#${id} ${stream}: ${line}`)),
				onStreamExit(({ id, code, signal }) => log.add(`#${id} exit code=${code} signal=${signal}`)),
			]),
		);
		return () => listeners.then((r) => r?.value.forEach((f) => f()));
	});
</script>

<Section title="5. Launch stream" {log}>
	<label class="wide">executable <input bind:value={exec} placeholder="/usr/bin/streamlink" /></label>
	<label class="wide">arguments, one per line <textarea bind:value={argsText} rows="3"></textarea></label>
	<button onclick={launch} disabled={!exec}>launch</button>
	<button onclick={() => log.run(`kill_stream #${lastId}`, () => killStream(lastId))} disabled={!lastId}>kill #{lastId}</button>
	<span>last id: {lastId}</span>
</Section>

<style>
	.wide {
		display: flex;
		flex-direction: column;
		width: 100%;
	}
</style>
