<script lang="ts">
	import {
		faCircleInfo,
		faEye,
		faGamepad,
		faGear,
		faHeart,
		faMagnifyingGlass,
		faUser,
		faUsers,
		faVideo,
		type IconDefinition,
	} from "@fortawesome/free-solid-svg-icons";
	import { page } from "$app/state";
	import { auth } from "../auth/index.svelte";
	import { hotkeyTitle } from "../hotkeys/index";
	import { t } from "../i18n/index.svelte";
	import Icon from "./Icon.svelte";

	type Entry = { href: string; label: string; icon: IconDefinition; hotkey?: string };

	const groups: { header: string; entries: Entry[] }[] = [
		{
			header: "components.main-menu.browse.header",
			entries: [
				{ href: "/games", label: "components.main-menu.browse.games", icon: faGamepad, hotkey: "routeGames" },
				{ href: "/streams", label: "components.main-menu.browse.streams", icon: faVideo, hotkey: "routeStreams" },
			],
		},
		{
			header: "components.main-menu.followed.header",
			entries: [
				{ href: "/user/followedStreams", label: "components.main-menu.followed.streams", icon: faHeart, hotkey: "routeUserFollowedStreams" },
				{ href: "/user/followedChannels", label: "components.main-menu.followed.channels", icon: faUsers, hotkey: "routeUserFollowedChannels" },
			],
		},
		{
			header: "components.main-menu.misc.header",
			entries: [
				{ href: "/search", label: "tauri.menu.search", icon: faMagnifyingGlass },
				{ href: "/watching", label: "tauri.menu.watching", icon: faEye, hotkey: "routeWatching" },
				{ href: "/settings", label: "components.main-menu.misc.settings", icon: faGear, hotkey: "routeSettings" },
				{ href: "/about", label: "components.main-menu.misc.about", icon: faCircleInfo, hotkey: "routeAbout" },
			],
		},
	];

	const active = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
</script>

{#snippet link(entry: Entry, label: string)}
	<a
		href={entry.href}
		aria-current={active(entry.href) ? "page" : undefined}
		title={entry.hotkey ? hotkeyTitle("navigation", entry.hotkey, label) : undefined}
	>
		<Icon icon={entry.icon} />
		<span>{label}</span>
	</a>
{/snippet}

<nav aria-label={t("tauri.menu.label")}>
	{#each groups as group (group.header)}
		<h2>{t(group.header)}</h2>
		<ul>
			{#each group.entries as entry (entry.href)}
				<li>{@render link(entry, t(entry.label))}</li>
			{/each}
		</ul>
	{/each}
	<div class="user">
		{@render link(
			{ href: "/user/auth", label: "", icon: faUser, hotkey: "routeUserAuth" },
			auth.user ? auth.user.displayName : t("routes.user.auth.sign-in"),
		)}
	</div>
</nav>

<style>
	nav {
		display: flex;
		flex-direction: column;
		width: var(--sidebar-width);
		padding: 8px;
		overflow-y: auto;
		border-right: 1px solid var(--border);
		background: var(--surface);
	}
	h2 {
		margin: 16px 12px 6px;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 9px 12px;
		border-radius: var(--radius);
		color: var(--text-muted);
		text-decoration: none;
		transition:
			background-color 0.12s,
			color 0.12s;
	}
	a:hover {
		background: var(--surface-2);
		color: var(--text);
	}
	a[aria-current="page"] {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 500;
	}
	span {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.user {
		margin-top: auto;
		padding-top: 8px;
		border-top: 1px solid var(--border);
	}
</style>
