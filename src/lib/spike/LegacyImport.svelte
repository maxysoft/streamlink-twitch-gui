<script lang="ts">
	import { importLegacyData, maskTokens, type LegacyData } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();
	let data = $state<LegacyData | null>(null);

	const pretty = (value: string) => {
		try {
			return maskTokens(JSON.stringify(JSON.parse(value), null, 2));
		} catch {
			return maskTokens(value);
		}
	};

	const load = async () => {
		const r = await log.run("import_legacy_data", importLegacyData);
		if (!r) return;
		data = r.value;
		log.add(data ? `profile ${data.profile}, ${data.entries.length} entries` : "no NW.js profile found");
	};
</script>

<Section title="6. Legacy data import" {log}>
	<button onclick={load}>import</button>
</Section>
{#if data}
	<div class="entries">
		<p>profile: {data.profile}</p>
		{#each data.entries as entry, i (i)}
			<h3>{entry.origin} / {entry.key} ({entry.value.length} chars)</h3>
			<pre>{pretty(entry.value)}</pre>
		{/each}
	</div>
{/if}

<style>
	.entries {
		grid-column: 1 / -1;
	}
	h3 {
		font-size: 13px;
		margin: 8px 0 4px;
	}
	pre {
		margin: 0;
		max-height: 240px;
		overflow: auto;
		background: #8882;
		font-size: 12px;
	}
</style>
