<script lang="ts">
	import { faTrashCan } from "@fortawesome/free-regular-svg-icons";
	import { faChevronDown, faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import { errorText } from "../commands";
	import { hotkeyTitle, hotkeys } from "../hotkeys/index";
	import { t } from "../i18n/index.svelte";
	import { saveSettings, searchHistory, type SearchFilter } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import { toDate } from "./format";
	import { addSearch, FILTERS, MAX_QUERY, parseSearch, searchPath } from "./search";

	let query = $state("");
	let filter: SearchFilter = $state("all");
	let open = $state(false);
	let root: HTMLFormElement;
	let input: HTMLInputElement;

	const recent = $derived([...searchHistory].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)));
	const save = () => void saveSettings().catch((e) => console.warn(`Cannot save the search history: ${errorText(e)}`));

	function search(text: string, kind: SearchFilter) {
		open = false;
		addSearch(searchHistory, text, kind, new Date().toISOString());
		save();
		void goto(searchPath(text, kind));
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const parsed = parseSearch(query, filter);
		if (parsed) search(parsed.query, parsed.filter);
	}

	function clearHistory() {
		searchHistory.splice(0);
		save();
	}

	onMount(() => hotkeys.register(["searchbar"], { focus: () => input.focus() }));
</script>

<svelte:document
	onclick={(event) => {
		if (open && !root.contains(event.target as Node)) open = false;
	}}
/>

<form bind:this={root} role="search" onsubmit={submit}>
	<input
		bind:this={input}
		bind:value={query}
		type="search"
		maxlength={MAX_QUERY}
		placeholder={t("components.search-bar.placeholder")}
		aria-label={t("components.search-bar.placeholder")}
		title={hotkeyTitle("searchbar", "focus", t("components.search-bar.placeholder"))}
		onfocus={() => input.select()}
	/>
	<button type="submit" aria-label={t("components.search-bar.placeholder")}><Icon icon={faMagnifyingGlass} /></button>
	<button
		type="button"
		aria-expanded={open}
		aria-label={t("components.search-bar.filter")}
		title={t("components.search-bar.filter")}
		onclick={() => (open = !open)}
	>
		<Icon icon={faChevronDown} />
	</button>
	{#if open}
		<div class="dropdown">
			<fieldset>
				<legend>{t("components.search-bar.filter")}</legend>
				{#each FILTERS as value (value)}
					<label><input type="radio" name="searchfilter" {value} bind:group={filter} /> {t(`components.search-bar.filters.${value}`)}</label>
				{/each}
			</fieldset>
			{#if recent.length}
				<header>
					<span>{t("components.search-bar.recent")}</span>
					<button type="button" aria-label={t("tauri.lists.clear-history")} title={t("tauri.lists.clear-history")} onclick={clearHistory}>
						<Icon icon={faTrashCan} />
					</button>
				</header>
				<ul>
					{#each recent as entry (`${entry.filter}:${entry.query}`)}
						<li>
							<button type="button" onclick={() => search(entry.query, entry.filter)}>
								<span class="muted">{t(`components.search-bar.filters.${entry.filter}`)}</span>
								<span class="query">{entry.query}</span>
								<span class="muted">{toDate(entry.date).toLocaleDateString()}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</form>

<style>
	form {
		position: relative;
		display: flex;
		align-items: center;
		gap: 2px;
		margin-left: 16px;
	}
	input[type="search"] {
		width: 220px;
		height: 26px;
		padding: 0 8px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}
	button {
		display: grid;
		place-items: center;
		height: 26px;
		padding: 0 7px;
		border: 0;
		background: transparent;
		color: var(--text-muted);
		font-size: 12px;
	}
	.dropdown {
		position: absolute;
		top: 32px;
		left: 0;
		z-index: 10;
		width: 320px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 12px 32px #0004;
		font-size: 13px;
	}
	fieldset {
		display: flex;
		gap: 12px;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend,
	header {
		margin-bottom: 6px;
		padding: 0;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 500;
		text-transform: uppercase;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 12px;
	}
	ul {
		max-height: 240px;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}
	li button {
		display: flex;
		gap: 8px;
		width: 100%;
		height: auto;
		padding: 5px 6px;
		border-radius: 6px;
		color: var(--text);
		font-size: 13px;
		text-align: left;
	}
	.query {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
