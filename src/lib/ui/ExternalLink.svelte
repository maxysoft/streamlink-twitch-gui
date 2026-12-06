<script lang="ts">
	import type { Snippet } from "svelte";
	import { isAllowedUrl, openExternal } from "../links";

	let { href, children }: { href: string; children?: Snippet } = $props();

	function open(event: MouseEvent) {
		event.preventDefault();
		openExternal(href).catch((e) => console.warn("Cannot open link", e));
	}
</script>

{#if isAllowedUrl(href)}
	<a {href} title={href} onclick={open}>{#if children}{@render children()}{:else}{href}{/if}</a>
{:else}
	<span>{#if children}{@render children()}{:else}{href}{/if}</span>
{/if}
