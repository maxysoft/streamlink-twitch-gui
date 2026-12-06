<script lang="ts">
	import { t } from "../i18n/index.svelte";

	let { lang }: { lang: string } = $props();
</script>

<span title={t(`languages.${lang.toLowerCase()}`)}>{lang}</span>

<style>
	span {
		flex: none;
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--surface-2);
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 500;
		text-transform: uppercase;
	}
</style>
