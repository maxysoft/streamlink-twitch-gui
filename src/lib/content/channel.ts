import { auth } from "../auth/index.svelte";
import { errorText, getLaunchSettings, launchChat, tokenKeyringGet } from "../commands";
import { stored } from "../settings/index.svelte";
import { channelUrl, chatRequest } from "./format";

export async function openChat(login: string): Promise<void> {
	try {
		const { chat } = await getLaunchSettings();
		const wanted = chat.providers[chat.provider]?.auth === true && !!auth.user;
		const token = !wanted ? null : stored.auth.storage === "keyring" ? await tokenKeyringGet() : stored.auth.token;
		await launchChat(chatRequest(login, chat, auth.user?.login, token));
	} catch (e) {
		console.warn(`Cannot open the chat: ${errorText(e)}`);
	}
}

export const copyChannelUrl = (login: string): Promise<void> => navigator.clipboard.writeText(channelUrl(login));
