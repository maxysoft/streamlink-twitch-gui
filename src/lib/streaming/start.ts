import { getCurrentWindow } from "@tauri-apps/api/window";
import { errorText, showWindow, type Quality } from "../commands";
import { openChat } from "../content/channel";
import { closeModal, openModal } from "../modal/index.svelte";
import { channelSettings, settings } from "../settings/index.svelte";
import { getChannels, type TwitchChannel, type TwitchStream } from "../twitch/client";
import { changeQuality, dismiss, hooks, kill, launch, streams, type StreamSession } from "./index.svelte";
import { buildRequest, opensChat } from "./request";
import StreamingModal from "./StreamingModal.svelte";

const MINIMIZE = { minimize: 1, tray: 2 };
const TASKBAR_ONLY = 1;
const RESTORE = { any: 1, all: 2 };

const modals = new Map<string, number>();
const busy = new Set<string>();
const chat = new Set<string>();

const warn = (what: string) => (e: unknown) => console.warn(`${what}: ${errorText(e)}`);

export const sessionOf = (login: string): StreamSession | undefined =>
	streams.find((session) => session.request.channel === login);
export const isStarting = (login: string): boolean => busy.has(login);

export function launchAction(gui: { minimize: number; integration: number }): "minimize" | "hide" | null {
	if (gui.minimize === MINIMIZE.tray) return gui.integration === TASKBAR_ONLY ? "minimize" : "hide";
	return gui.minimize === MINIMIZE.minimize ? "minimize" : null;
}

async function during<T>(login: string, action: () => Promise<T>): Promise<T> {
	busy.add(login);
	try {
		return await action();
	} finally {
		busy.delete(login);
	}
}

function showModal(stream: TwitchStream) {
	const login = stream.user_login;
	if (modals.has(login)) return;
	modals.set(
		login,
		openModal(StreamingModal, { stream }, 0, () => {
			modals.delete(login);
			const session = sessionOf(login);
			if (session?.status === "ended") dismiss(session.id);
		}),
	);
}

function hideModal(login: string) {
	const id = modals.get(login);
	if (id !== undefined) closeModal(id);
}

hooks.started = (session) => {
	const login = session.request.channel;
	if (settings.streams.modal_close_launch) hideModal(login);
	if (chat.delete(login)) void openChat(login);
	const action = launchAction(settings.gui);
	if (action) void getCurrentWindow()[action]().catch(warn(`Cannot ${action} the window`));
};

hooks.ended = (session) => {
	const login = session.request.channel;
	chat.delete(login);
	if (!session.error && settings.streams.modal_close_end) hideModal(login);
	if (!modals.has(login) && (!session.error || session.error.kind === "exitSignal")) dismiss(session.id);
	const { restore } = settings.gui;
	if (restore === RESTORE.any || (restore === RESTORE.all && streams.every((other) => other.status === "ended"))) {
		void showWindow().catch(warn("Cannot restore the window"));
	}
};

/** Without `quality` the per-channel setting applies, then the global one. A channel that already runs only gets its dialog back; an ended one is relaunched when a quality is given. */
export async function startStream(stream: TwitchStream, quality?: Quality): Promise<void> {
	const login = stream.user_login;
	const existing = sessionOf(login);
	const relaunch = existing?.status === "ended" && quality !== undefined;
	if ((existing && !relaunch) || busy.has(login)) {
		showModal(stream);
		if (existing && !relaunch && quality !== undefined && existing.request.quality !== quality) {
			await setQuality(login, quality);
		}
		return;
	}
	await during(login, async () => {
		showModal(stream);
		const own = channelSettings[stream.user_id];
		const [channel] = await getChannels([stream.user_id]).catch((): TwitchChannel[] => []);
		// The dialog was closed while this waited: the user aborted.
		if (!modals.has(login)) return;
		if (opensChat(settings.streams, own, quality !== undefined)) chat.add(login);
		await launch(buildRequest(stream, own, settings.streams.name, quality, channel?.delay));
	});
}

export function closeStream(login: string): void {
	const session = sessionOf(login);
	if (!session) return;
	if (session.status === "ended") dismiss(session.id);
	else void kill(session.id).catch(warn("Cannot close the stream"));
}

export async function restartStream(login: string): Promise<void> {
	const session = sessionOf(login);
	if (session?.status === "ended" && !busy.has(login)) await during(login, () => launch({ ...session.request }));
}

export async function setQuality(login: string, quality: Quality): Promise<void> {
	const session = sessionOf(login);
	if (session && !busy.has(login)) await during(login, () => changeQuality(session.id, quality)).catch(warn("Cannot change the quality"));
}
