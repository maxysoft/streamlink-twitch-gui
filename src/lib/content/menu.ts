import { Menu, type MenuOptions } from "@tauri-apps/api/menu";
import { goto } from "$app/navigation";
import { errorText, type Quality } from "../commands";
import { t } from "../i18n/index.svelte";
import { QUALITIES } from "../settings/schema";
import { closeStream, sessionOf, startStream } from "../streaming/start";
import type { TwitchStream } from "../twitch/client";
import { copyChannelUrl, openChat } from "./channel";
import { channelPath, channelSettingsPath } from "./format";

const warn = (e: unknown) => console.warn(`Stream menu: ${errorText(e)}`);

export async function streamMenu(event: MouseEvent, stream: TwitchStream, gotos = true): Promise<void> {
	event.preventDefault();
	const login = stream.user_login;
	const qualities = QUALITIES.map((quality: Quality) => ({
		text: t(`qualities.${quality}`),
		action: () => void startStream(stream, quality).catch(warn),
	}));
	const items: NonNullable<MenuOptions["items"]> = sessionOf(login)
		? [
				{ text: t("contextmenu.close-stream"), action: () => closeStream(login) },
				{ text: t("contextmenu.change-quality"), items: qualities },
			]
		: [{ text: t("contextmenu.launch-stream"), items: qualities }];
	items.push(
		{ text: t("contextmenu.open-chat"), action: () => void openChat(login) },
		{ text: t("contextmenu.copy-channel-url"), action: () => void copyChannelUrl(login).catch(warn) },
	);
	if (gotos) {
		items.push(
			{ text: t("contextmenu.channel-page"), action: () => void goto(channelPath(stream.user_id)) },
			{ text: t("contextmenu.channel-settings"), action: () => void goto(channelSettingsPath(stream.user_id)) },
		);
	}
	try {
		// shortcut: the menu resource is never closed (an item handler may still run after popup resolves); close it once Tauri reports the menu as dismissed.
		await (await Menu.new({ items })).popup();
	} catch (e) {
		warn(e);
	}
}
