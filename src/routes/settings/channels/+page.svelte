<script lang="ts">
	import { onMount } from "svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { filterChannels, isChannelId } from "../../../lib/settings/channel";
	import { channelSettings, commit } from "../../../lib/settings/index.svelte";
	import { getUsersById, type TwitchUser } from "../../../lib/twitch/client";

	let filter = $state("");
	let erasing = $state<string | null>(null);
	let users = $state<Record<string, TwitchUser>>({});

	const ids = $derived(Object.keys(channelSettings));
	const visible = $derived(filterChannels(ids, users, filter));

	onMount(async () => {
		try {
			users = Object.fromEntries((await getUsersById(Object.keys(channelSettings).filter(isChannelId))).map((user) => [user.id, user]));
		} catch (error) {
			console.warn("Cannot load the channel names", error);
		}
	});

	function erase(id: string) {
		delete channelSettings[id];
		erasing = null;
		commit();
	}
</script>

<fieldset>
	{#if ids.length}
		<input type="search" class="wide" bind:value={filter} placeholder={t("settings.channels.find")} aria-label={t("settings.channels.find")} />
	{/if}
	<ul>
		{#each visible as id (id)}
			{@const user = users[id]}
			<li>
				{#if user}
					<img src={user.profile_image_url} alt="" width="48" height="48" loading="lazy" />
				{:else}
					<span class="logo"></span>
				{/if}
				<div>
					<a class="name" href="/channel/{id}">{user?.display_name ?? id}</a>
					{#if erasing === id}
						<p>{t("components.settings-channel-item.confirmation")}</p>
						<div class="actions">
							<button type="button" class="primary" onclick={() => erase(id)}>
								{t("components.settings-channel-item.confirm")}
							</button>
							<button type="button" onclick={() => (erasing = null)}>
								{t("components.settings-channel-item.decline")}
							</button>
						</div>
					{:else}
						<div class="actions">
							<a href="/channel/{id}/settings">{t("components.settings-channel-item.settings")}</a>
							<button type="button" onclick={() => (erasing = id)}>
								{t("components.settings-channel-item.erase")}
							</button>
						</div>
					{/if}
				</div>
			</li>
		{:else}
			<li class="muted">{t(ids.length ? "settings.channels.none" : "settings.channels.empty")}</li>
		{/each}
	</ul>
</fieldset>

<style>
	fieldset {
		padding-block: 16px;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 12px;
		margin: 12px 0 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		gap: 12px;
		min-width: 0;
	}
	img,
	.logo {
		flex: none;
		width: 48px;
		height: 48px;
		border-radius: 50%;
		background: var(--surface-2);
	}
	.name {
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	p {
		margin: 4px 0;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 4px;
	}
	button {
		padding: 4px 10px;
	}
</style>
