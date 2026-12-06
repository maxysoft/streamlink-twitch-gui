<script lang="ts">
	import { faClock } from "@fortawesome/free-regular-svg-icons";
	import { faUsers } from "@fortawesome/free-solid-svg-icons";
	import { t } from "../i18n/index.svelte";
	import { settings } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import { formatViewers, startedAtKey, toDate, uptime } from "./format";
	import { clock } from "./now.svelte";

	let { stream }: { stream: { started_at: string; viewer_count: number } } = $props();

	const up = $derived(uptime(stream.started_at, clock.now, settings.streams.uptime_hours_only));
	const viewers = $derived(Number(stream.viewer_count) || 0);
</script>

<span title={t(startedAtKey(stream.started_at, clock.now), { started_at: toDate(stream.started_at) })}>
	<Icon icon={faClock} />
	{t(up[0], up[1])}
</span>
<span title={t("models.twitch.stream.viewer_count", { count: viewers })}>
	<Icon icon={faUsers} />
	{formatViewers(viewers)}
</span>

<style>
	span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		white-space: nowrap;
	}
</style>
