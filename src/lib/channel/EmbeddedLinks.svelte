<script lang="ts">
	import { channelPath } from "../content/format";
	import ExternalLink from "../ui/ExternalLink.svelte";
	import { splitLinks } from "./links";

	let { text }: { text: string } = $props();
</script>

<!-- No line breaks between the pieces: they would add spaces to the text. -->
{#each splitLinks(text) as piece, index (index)}{#if piece.channel}<a href={channelPath(piece.channel)}>{piece.text}</a>{:else if piece.url}<ExternalLink href={piece.url}>{piece.text}</ExternalLink>{:else}{piece.text}{/if}{/each}
