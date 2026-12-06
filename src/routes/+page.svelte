<script lang="ts">
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import { resolveRoute } from "../lib/routes";
	import { settings } from "../lib/settings/index.svelte";

	onMount(() => {
		const target = resolveRoute(settings.gui.homepage);
		void goto(!target || target === "/" ? "/streams" : target, { replaceState: true });
	});
</script>
