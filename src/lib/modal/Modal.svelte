<script lang="ts">
	import type { Snippet } from "svelte";
	import { hotkeys } from "../hotkeys/index";

	let { title, close, children, footer }: { title: string; close: () => void; children: Snippet; footer?: Snippet } = $props();

	const id = $props.id();
	let dialog: HTMLDialogElement;

	$effect(() => {
		const previous = document.activeElement;
		dialog.showModal();
		const unregister = hotkeys.register(["modaldialog"], { close: () => close() });
		return () => {
			unregister();
			dialog.close();
			if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
		};
	});
</script>

<dialog
	bind:this={dialog}
	aria-modal="true"
	aria-labelledby={id}
	oncancel={(event) => {
		event.preventDefault();
		close();
	}}
>
	<h2 {id}>{title}</h2>
	<div class="body">{@render children()}</div>
	{#if footer}
		<footer>{@render footer()}</footer>
	{/if}
</dialog>

<style>
	dialog {
		width: min(440px, calc(100vw - 48px));
		padding: 24px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 24px 64px #0006;
	}
	dialog::backdrop {
		background: #0009;
	}
	h2 {
		margin: 0 0 12px;
		font-size: 18px;
		font-weight: 500;
	}
	.body {
		color: var(--text-muted);
		line-height: 1.5;
	}
	footer {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 24px;
	}
</style>
