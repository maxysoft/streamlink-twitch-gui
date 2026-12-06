import {
	errorText,
	killStream,
	launchStream,
	onStreamExit,
	onStreamOutput,
	type Quality,
	type StreamErrorKind,
	type StreamExit,
	type StreamOutput,
	type StreamRequest,
} from "../commands";

export const MAX_LINES = 500;
export const EXIT_TIMEOUT = 10_000;

export type StreamSession = {
	id: number;
	request: StreamRequest;
	status: "launching" | "running" | "ended";
	playerStarted: boolean;
	output: { stream: StreamOutput["stream"]; line: string }[];
	exit: StreamExit | null;
	error: { kind: StreamErrorKind | "launch"; message: string } | null;
};

export const streams: StreamSession[] = $state([]);
export const hooks: { started?: (session: StreamSession) => void; ended?: (session: StreamSession) => void } = {};

let nextId = Math.floor(Date.now() / 1000);
let listening: Promise<unknown> | null = null;
const waiting = new Map<number, (() => void)[]>();
const changing = new Set<number>();
const killed = new Map<number, "user" | "change">();

const find = (id: number) => streams.find((stream) => stream.id === id);

function end(session: StreamSession, exit: StreamExit | null, error: StreamSession["error"]) {
	const by = killed.get(session.id);
	Object.assign(session, { status: "ended", exit, error: by ? null : error });
	waiting.get(session.id)?.forEach((resolve) => resolve());
	waiting.delete(session.id);
	if (by !== "change") hooks.ended?.(session);
}

function onOutput({ id, stream, line, started }: StreamOutput) {
	const session = find(id);
	if (!session) return;
	session.output.push({ stream, line });
	if (session.output.length > MAX_LINES) session.output.splice(0, session.output.length - MAX_LINES);
	if (started && !session.playerStarted) {
		session.playerStarted = true;
		hooks.started?.(session);
	}
}

function onExit(exit: StreamExit) {
	const session = find(exit.id);
	if (session && session.status !== "ended") end(session, exit, exit.error);
}

const listen = () =>
	(listening ??= Promise.all([onStreamOutput(onOutput), onStreamExit(onExit)]).catch((e) => {
		listening = null;
		throw e;
	}));

const exited = (id: number) =>
	new Promise<void>((resolve) => {
		if (find(id)?.status !== "ended") waiting.set(id, [...(waiting.get(id) ?? []), resolve]);
		else resolve();
	});

/** One process per channel: a channel that is still running returns its session instead of a second launch. */
export async function launch(request: StreamRequest): Promise<StreamSession> {
	await listen();
	const existing = streams.find((stream) => stream.request.channel === request.channel);
	if (existing && existing.status !== "ended") return existing;
	if (existing) dismiss(existing.id);
	const id = nextId++;
	streams.push({ id, request, status: "launching", playerStarted: false, output: [], exit: null, error: null });
	const session = find(id)!;
	try {
		await launchStream(id, request);
		if (session.status === "launching") session.status = "running";
	} catch (e) {
		if (session.status !== "ended") end(session, null, { kind: "launch", message: errorText(e) });
	}
	return session;
}

/** A stream the user killed ends without an error, also when the kill lands during the launch. */
export function kill(id: number): Promise<void> {
	const session = find(id);
	if (session && session.status !== "ended") killed.set(id, "user");
	return killStream(id).catch((e) => {
		if (killed.get(id) === "user" && find(id)?.status !== "ended") killed.delete(id);
		throw e;
	});
}

export function dismiss(id: number) {
	const index = streams.findIndex((stream) => stream.id === id && stream.status === "ended");
	if (index < 0) return;
	streams.splice(index, 1);
	killed.delete(id);
}

/** Null when nothing was relaunched: unknown id, a change in flight, no exit within EXIT_TIMEOUT, or the user killed the stream meanwhile. */
export async function changeQuality(id: number, quality: Quality): Promise<StreamSession | null> {
	const session = find(id);
	if (!session || changing.has(id)) return null;
	changing.add(id);
	try {
		if (session.status !== "ended") {
			const done = exited(id);
			if (!killed.has(id)) killed.set(id, "change");
			await killStream(id).catch((e) => {
				if (session.status !== "ended") throw e;
			});
			let timer: ReturnType<typeof setTimeout> | undefined;
			const expired = new Promise<false>((resolve) => {
				timer = setTimeout(() => resolve(false), EXIT_TIMEOUT);
			});
			const ended = await Promise.race([done.then(() => true), expired]);
			clearTimeout(timer);
			if (!ended || killed.get(id) === "user") return null;
		}
	} finally {
		changing.delete(id);
		if (killed.get(id) === "change") killed.delete(id);
	}
	dismiss(id);
	return launch({ ...session.request, quality });
}
