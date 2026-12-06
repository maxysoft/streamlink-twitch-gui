<script lang="ts">
	import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

	let { icon }: { icon: IconDefinition } = $props();

	const data = $derived(icon.icon);
</script>

<svg viewBox="0 0 {data[0]} {data[1]}" aria-hidden="true" focusable="false">
	{#each [data[4]].flat() as d (d)}
		<path {d} />
	{/each}
</svg>

<style>
	svg {
		width: 1em;
		height: 1em;
		flex: none;
		fill: currentColor;
	}
</style>
