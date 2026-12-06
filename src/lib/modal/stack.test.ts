import { expect, it } from "vitest";
import { insertIndex } from "./stack";

it("orders modals by priority, newest on top within one priority", () => {
	const list: { id: string; priority: number }[] = [];
	for (const [id, priority] of [["a", 0], ["quit", 10], ["b", 0], ["low", -1], ["c", 10]] as const) {
		list.splice(insertIndex(list, priority), 0, { id, priority });
	}
	expect(list.map((entry) => entry.id)).toEqual(["low", "a", "b", "quit", "c"]);
});
