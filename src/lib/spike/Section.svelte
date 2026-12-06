<script lang="ts">
	import type { Snippet } from "svelte";
	import type { Log } from "./log.svelte";

	let { title, log, children }: { title: string; log: Log; children: Snippet } = $props();
	let pre = $state<HTMLPreElement>();

	$effect(() => {
		if (pre && log.lines.length) pre.scrollTop = pre.scrollHeight;
	});
</script>

<section>
	<h2>{title}</h2>
	<div class="controls">{@render children()}</div>
	<pre bind:this={pre}>{log.lines.join("\n")}</pre>
</section>

<style>
	section {
		border: 1px solid #8884;
		border-radius: 4px;
		padding: 8px;
		min-width: 0;
	}
	h2 {
		margin: 0 0 8px;
		font-size: 15px;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	pre {
		margin: 8px 0 0;
		height: 120px;
		overflow: auto;
		background: #8882;
		padding: 4px;
		font-size: 12px;
		white-space: pre-wrap;
		word-break: break-all;
	}
</style>
