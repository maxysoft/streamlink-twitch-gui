/** Index that keeps the list sorted by ascending priority, a new entry going above older ones of the same priority. The last entry is the visible modal. */
export function insertIndex(list: readonly { priority: number }[], priority: number): number {
	const index = list.findIndex((entry) => entry.priority > priority);
	return index === -1 ? list.length : index;
}
