<script lang="ts">
	import type { TwitchGame } from "../twitch/client";
	import { gamePath, imageUrl } from "./format";
	import PreviewImage from "./PreviewImage.svelte";

	let { game }: { game: TwitchGame } = $props();
</script>

<a href={gamePath(game.id)} title={game.name}>
	<span class="art"><PreviewImage src={imageUrl(game.box_art_url, 285, 380)} /></span>
	<span class="name">{game.name}</span>
</a>

<style>
	a {
		display: block;
		color: var(--text);
		text-decoration: none;
	}
	a:hover .name {
		color: var(--accent);
	}
	.art {
		display: block;
		aspect-ratio: 3 / 4;
		overflow: hidden;
		border-radius: var(--radius);
	}
	.name {
		display: block;
		margin-top: 6px;
		overflow: hidden;
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
