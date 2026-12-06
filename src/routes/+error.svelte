<script lang="ts">
	import { page } from "$app/state";
	import { t } from "../lib/i18n/index.svelte";
</script>

<h1>{t("routes.error.header")}</h1>
<p>{t("routes.error.text")}</p>
<p class="muted">{t("tauri.error.status", { status: page.status })}: {page.error?.message}</p>
