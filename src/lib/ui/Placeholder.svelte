<script lang="ts">
	import { t } from "../i18n/index.svelte";

	let { title }: { title: string } = $props();
</script>

<h1>{t(title)}</h1>
<p class="muted">{t("tauri.placeholder")}</p>
