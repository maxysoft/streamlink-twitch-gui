export const INTERVAL_SUCCESS = 60_000;
export const INTERVAL_RETRY = 1_000;
export const INTERVAL_ERROR = 120_000;
export const MAX_RETRIES = 3;

export async function collectPages<T extends { id: string }>(pages: AsyncIterable<T[]>, maxPages: number): Promise<T[]> {
	const items = new Map<string, T>();
	let count = 0;
	for await (const page of pages) {
		for (const item of page) if (!items.has(item.id)) items.set(item.id, item);
		if (++count >= maxPages) break;
	}
	return [...items.values()];
}

export function createPoller<T>(options: {
	query: () => Promise<T>;
	onResult: (result: T, firstRun: boolean) => unknown;
	onError: (error: boolean) => void;
}) {
	let run = 0;
	let tries = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function stop() {
		run++;
		tries = 0;
		clearTimeout(timer);
		options.onError(false);
	}

	async function poll(id: number, firstRun: boolean) {
		let delay = INTERVAL_SUCCESS;
		let result: T | undefined;
		let failed = false;
		try {
			result = await options.query();
		} catch {
			failed = true;
		}
		if (id !== run) return;
		if (failed) {
			const error = ++tries > MAX_RETRIES;
			if (error) {
				tries = 0;
				options.onError(true);
			}
			delay = error ? INTERVAL_ERROR : INTERVAL_RETRY;
		} else {
			try {
				await options.onResult(result as T, firstRun);
			} catch (e) {
				console.warn("Notification dispatch failed", e);
			}
			if (id !== run) return;
			tries = 0;
			firstRun = false;
			options.onError(false);
		}
		timer = setTimeout(() => void poll(id, firstRun), delay);
	}

	return {
		start() {
			stop();
			void poll(run, true);
		},
		stop,
		generation: () => run,
	};
}
