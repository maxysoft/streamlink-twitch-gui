<script lang="ts">
	import { closeModal, modals } from "./index.svelte";

	const top = $derived(modals.at(-1));
</script>

{#if top}
	{#key top.id}
		{@const id = top.id}
		<top.component {...top.props} close={() => closeModal(id)} />
	{/key}
{/if}
