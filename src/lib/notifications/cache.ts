import type { TwitchStream } from "../twitch/client";

export const MAX_MISSED_POLLS = 1;

type Item = { id: string; since: string; fails: number };

export function createCache() {
	let items: Item[] = [];

	return {
		clear() {
			items = [];
		},
		/** Returns the streams that went live since the last call, none on the first run. */
		fill(streams: readonly TwitchStream[], firstRun: boolean): TwitchStream[] {
			const fresh = [...streams];
			items = items.filter((item) => {
				const index = fresh.findIndex((stream) => stream.id === item.id);
				if (index === -1) return ++item.fails <= MAX_MISSED_POLLS;
				if (item.since < fresh[index].started_at) return false;
				fresh.splice(index, 1);
				item.fails = 0;
				return true;
			});
			items.push(...fresh.map((stream) => ({ id: stream.id, since: stream.started_at, fails: 0 })));
			return firstRun ? [] : fresh;
		},
	};
}
