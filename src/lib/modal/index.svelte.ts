import type { Component } from "svelte";
import ConfirmModal from "./ConfirmModal.svelte";
import { insertIndex } from "./stack";

type Entry = {
	id: number;
	component: Component<any>;
	props: Record<string, unknown>;
	priority: number;
	onclose?: () => void;
};

let nextId = 0;

export const modals: Entry[] = $state([]);

/** The component gets `props` plus a `close()` prop. Returns the id for `closeModal`. */
export function openModal(
	component: Component<any>,
	props: Record<string, unknown> = {},
	priority = 0,
	onclose?: () => void,
): number {
	const id = ++nextId;
	modals.splice(insertIndex(modals, priority), 0, { id, component, props, priority, onclose });
	return id;
}

export function closeModal(id: number): void {
	const index = modals.findIndex((entry) => entry.id === id);
	if (index !== -1) modals.splice(index, 1)[0].onclose?.();
}

export function confirmModal(options: { text: string; title?: string; confirmLabel?: string; priority?: number }): Promise<boolean> {
	return new Promise((resolve) => {
		let confirmed = false;
		const { priority, ...props } = options;
		const id = openModal(
			ConfirmModal,
			{
				...props,
				onconfirm: () => {
					confirmed = true;
					closeModal(id);
				},
			},
			priority,
			() => resolve(confirmed),
		);
	});
}
