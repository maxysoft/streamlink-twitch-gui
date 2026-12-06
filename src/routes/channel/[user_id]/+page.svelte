<script lang="ts">
	import { faCalendar, faUser } from "@fortawesome/free-regular-svg-icons";
	import { faClockRotateLeft, faLanguage, faPerson, faRecycle } from "@fortawesome/free-solid-svg-icons";
	import { isVodcast, toDate } from "../../../lib/content/format";
	import LanguageBadge from "../../../lib/content/LanguageBadge.svelte";
	import PreviewImage from "../../../lib/content/PreviewImage.svelte";
	import QuickButtons from "../../../lib/content/QuickButtons.svelte";
	import StreamPreview from "../../../lib/content/StreamPreview.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { settings } from "../../../lib/settings/index.svelte";
	import Icon from "../../../lib/ui/Icon.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const user = $derived(data.channel?.user);
	const channel = $derived(data.channel?.channel);
	const stream = $derived(data.channel?.stream);
	const language = $derived.by(() => {
		const key = `languages.${(channel?.broadcaster_language ?? "").toLowerCase()}`;
		const name = t(key);
		return name === key ? "" : name;
	});
</script>

{#snippet title(icon: typeof faUser, key: string)}
	<dt><Icon {icon} /> {t(`routes.channel.details.${key}.title`)}</dt>
{/snippet}

{#if user}
	<section>
		<div class="image">
			{#if stream}
				<StreamPreview {stream} gotos={false} />
			{:else}
				<PreviewImage src={user.offline_image_url} />
			{/if}
		</div>
		<div class="info">
			<h2>{t("routes.channel.details.header")}</h2>
			<dl>
				{#if user.login.toLowerCase() !== user.display_name.toLowerCase()}
					{@render title(faUser, "name")}
					<dd>{user.login}</dd>
				{/if}
				{@render title(faCalendar, "created-at")}
				<dd>{t("routes.channel.details.created-at.format", { created_at: toDate(user.created_at) })}</dd>
				{#if channel?.broadcaster_language}
					{@render title(faLanguage, "language")}
					<dd><LanguageBadge lang={channel.broadcaster_language} /> {language}</dd>
				{/if}
				{@render title(faPerson, "content")}
				<dd>{t(`routes.channel.details.content.${stream?.is_mature ? "mature" : "ffa"}`)}</dd>
				{@render title(faClockRotateLeft, "delay")}
				<dd>{t("routes.channel.details.delay.data", { count: Number(channel?.delay) || 0 })}</dd>
				{#if stream && isVodcast(stream.title, settings.streams.vodcast_regexp)}
					{@render title(faRecycle, "vodcast")}
					<dd>{t("routes.channel.details.vodcast.data")}</dd>
				{/if}
			</dl>
			<QuickButtons login={user.login} id={user.id} name={user.display_name} keys />
		</div>
	</section>
{/if}

<style>
	section {
		display: flex;
		gap: 16px;
	}
	.image {
		flex: none;
		width: 59%;
		aspect-ratio: 16 / 9;
		overflow: hidden;
		border-radius: var(--radius);
	}
	.info {
		flex: 1;
		min-width: 0;
	}
	h2 {
		margin: 0 0 12px;
		font-size: 16px;
		font-weight: 500;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 16px;
		margin: 0 0 16px;
	}
	dt {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-muted);
	}
	dd {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
