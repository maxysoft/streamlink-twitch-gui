<script lang="ts">
	let { src, title = "" }: { src: string | null | undefined; title?: string } = $props();

	let failed: string | null = $state(null);
</script>

{#if !src || failed === src}
	<div class="missing" title={title || undefined}></div>
{:else}
	<img {src} alt={title} title={title || undefined} loading="lazy" draggable="false" onerror={() => (failed = src)} />
{/if}

<style>
	img,
	.missing {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		background: var(--surface-2);
	}
</style>
