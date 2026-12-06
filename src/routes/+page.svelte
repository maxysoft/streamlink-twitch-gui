<script lang="ts">
	import { onMount } from "svelte";
	import { showWindow } from "../lib/commands";
	import { startup } from "../lib/startup";
	import TitleBar from "../lib/TitleBar.svelte";

	onMount(() => void startup().finally(showWindow));
</script>

<TitleBar />
