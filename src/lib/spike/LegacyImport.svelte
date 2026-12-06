<script lang="ts">
	import { importLegacyData } from "./commands";
	import { Log } from "./log.svelte";
	import Section from "./Section.svelte";

	const log = new Log();

	const keys = (value: string) => {
		try {
			const v: unknown = JSON.parse(value);
			return v !== null && typeof v === "object" ? `keys: ${Object.keys(v).join(", ")}` : `JSON ${typeof v}`;
		} catch {
			return "not JSON";
		}
	};

	const load = async () => {
		const r = await log.run("import_legacy_data", importLegacyData);
		if (!r) return;
		if (!r.value) return log.add("no NW.js profile found");
		log.add(`profile ${r.value.profile}, ${r.value.entries.length} entries`);
		for (const { origin, key, value } of r.value.entries) log.add(`${origin} / ${key}: ${value.length} chars, ${keys(value)}`);
	};
</script>

<Section title="6. Legacy data import" {log}>
	<button onclick={load}>import</button>
</Section>
