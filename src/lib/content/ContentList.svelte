<script lang="ts" generics="T">
	import { faArrowDown, faBolt } from "@fortawesome/free-solid-svg-icons";
	import { untrack, type Snippet } from "svelte";
	import { t } from "../i18n/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import { createList, fetchMore, type Fetched, type Loader } from "./pager";

	let {
		first,
		more,
		key,
		item,
		empty,
		layout = "streams",
	}: {
		first: Fetched<T>;
		more?: Loader<T>;
		key: (item: T) => string;
		item: Snippet<[T]>;
		empty?: Snippet;
		layout?: "streams" | "games" | "channels";
	} = $props();

	const THRESHOLD = 2 / 3;

	// A new first page (refresh, other route parameters) starts a new list; a page still in flight then lands in the old one.
	const list = $derived.by(() => {
		const state = $state(createList(first, untrack(() => key)));
		return state;
	});
	let root: HTMLElement | undefined = $state();

	function fetch(force: boolean) {
		if (more) void fetchMore(list, more, key, force);
	}

	function check() {
		const scroller = root?.closest("main");
		if (scroller && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= THRESHOLD * scroller.clientHeight) {
			fetch(false);
		}
	}

	$effect(() => {
		const scroller = root?.closest("main");
		if (!scroller) return;
		scroller.addEventListener("scroll", check, { passive: true });
		window.addEventListener("resize", check);
		return () => {
			scroller.removeEventListener("scroll", check);
			window.removeEventListener("resize", check);
		};
	});
	$effect(() => {
		void list.items.length;
		check();
	});
</script>

<div bind:this={root}>
	{#if list.items.length}
		<ul class={layout}>
			{#each list.items as entry (key(entry))}
				<li>{@render item(entry)}</li>
			{/each}
		</ul>
		{#if more && list.cursor !== null}
			<button type="button" class="more" disabled={list.fetching} onclick={() => fetch(true)}>
				{#if list.error}
					<Icon icon={faBolt} /> {t("components.infinite-scroll.error")}
				{:else if list.fetching}
					{t("components.infinite-scroll.loading")}
				{:else}
					<Icon icon={faArrowDown} /> {t("components.infinite-scroll.fetch")}
				{/if}
			</button>
		{/if}
	{:else if empty}
		<div class="muted">{@render empty()}</div>
	{/if}
</div>

<style>
	ul {
		display: grid;
		gap: 16px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		min-width: 0;
	}
	.streams {
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	}
	.games {
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	}
	.channels {
		grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
	}
	.more {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 20px auto 0;
	}
</style>
