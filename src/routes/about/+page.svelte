<script lang="ts">
	import { author, homepage, version } from "../../../package.json";
	import { t } from "../../lib/i18n/index.svelte";
</script>

<h1>{t("routes.about.about.header")}</h1>
<dl class="card">
	<dt>{t("routes.about.about.version")}</dt>
	<dd>{version}</dd>
	<dt>{t("routes.about.about.author")}</dt>
	<dd>{author}</dd>
	<dt>{t("routes.about.about.homepage")}</dt>
	<dd>{homepage}</dd>
</dl>

<style>
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 10px 24px;
		margin: 0;
	}
	dt {
		color: var(--text-muted);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
		user-select: text;
	}
</style>
