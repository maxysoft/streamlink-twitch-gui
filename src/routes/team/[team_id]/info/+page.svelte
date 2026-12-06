<script lang="ts">
	import { t } from "../../../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	// The team info is HTML from Twitch: only its text is shown. A parsed document runs no scripts and loads nothing.
	const info = $derived(
		(
			new DOMParser().parseFromString((data.team?.info ?? "").replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, "$&\n"), "text/html").body
				.textContent ?? ""
		).trim(),
	);
</script>

<h2>{t("routes.team.info.header")}</h2>
<p>{info}</p>

<style>
	h2 {
		margin: 0 0 12px;
		font-size: 16px;
		font-weight: 500;
	}
	p {
		max-width: 80ch;
		margin: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
		user-select: text;
	}
</style>
