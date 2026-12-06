export type Fetched<T> = { items: T[]; cursor?: string | null; total?: number };
export type Loader<T> = (cursor?: string) => Promise<Fetched<T>>;
export type ListState<T> = { items: T[]; cursor: string | null; fetching: boolean; error: boolean; pages: number };

export const MAX_AUTO_FETCHES = 3;

function unique<T>(existing: readonly T[], incoming: readonly T[], key: (item: T) => string): T[] {
	const seen = new Set(existing.map(key));
	return incoming.filter((item) => !seen.has(key(item)) && !!seen.add(key(item)));
}

export const createList = <T>(first: Fetched<T>, key: (item: T) => string): ListState<T> => ({
	items: unique([], first.items, key),
	cursor: (first.items.length && first.cursor) || null,
	fetching: false,
	error: false,
	pages: 1,
});

/** Scrolling fetches a few pages on its own (`force` false); after that, and after an error, the button has to be used. */
export async function fetchMore<T>(state: ListState<T>, more: Loader<T>, key: (item: T) => string, force: boolean): Promise<void> {
	if (state.fetching || state.cursor === null) return;
	if (!force && (state.error || state.pages > MAX_AUTO_FETCHES)) return;
	state.fetching = true;
	state.error = false;
	try {
		const page = await more(state.cursor);
		state.items.push(...unique(state.items, page.items, key));
		state.cursor = (page.items.length && page.cursor) || null;
		state.pages++;
	} catch {
		state.error = true;
	} finally {
		state.fetching = false;
	}
}
