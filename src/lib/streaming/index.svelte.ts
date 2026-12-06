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

let nextId = Math.floor(Date.now() / 1000);
let listening: Promise<unknown> | null = null;
const waiting = new Map<number, (() => void)[]>();
const changing = new Set<number>();

const find = (id: number) => streams.find((stream) => stream.id === id);

function end(session: StreamSession, exit: StreamExit | null, error: StreamSession["error"]) {
	Object.assign(session, { status: "ended", exit, error });
	waiting.get(session.id)?.forEach((resolve) => resolve());
	waiting.delete(session.id);
}

function onOutput({ id, stream, line, started }: StreamOutput) {
	const session = find(id);
	if (!session) return;
	if (started) session.playerStarted = true;
	session.output.push({ stream, line });
	if (session.output.length > MAX_LINES) session.output.splice(0, session.output.length - MAX_LINES);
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

export async function launch(request: StreamRequest): Promise<StreamSession> {
	await listen();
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

export const kill = (id: number): Promise<void> => killStream(id);

export function dismiss(id: number) {
	const index = streams.findIndex((stream) => stream.id === id && stream.status === "ended");
	if (index >= 0) streams.splice(index, 1);
}

export async function changeQuality(id: number, quality: Quality): Promise<StreamSession | null> {
	const session = find(id);
	if (!session || changing.has(id)) return null;
	changing.add(id);
	try {
		if (session.status !== "ended") {
			const done = exited(id);
			await kill(id).catch((e) => {
				if (session.status !== "ended") throw e;
			});
			await done;
		}
	} finally {
		changing.delete(id);
	}
	dismiss(id);
	return launch({ ...session.request, quality });
}
