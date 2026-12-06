<script lang="ts" generics="T extends string | number | boolean">
	let {
		name,
		value,
		options,
		disabled = false,
		onchange,
	}: {
		name: string;
		value: T;
		options: readonly { id: T; label: string; description?: string; disabled?: boolean }[];
		disabled?: boolean;
		onchange: (value: T) => void;
	} = $props();
</script>

<div role="radiogroup">
	{#each options as option (option.id)}
		<label class:disabled={disabled || option.disabled}>
			<input
				type="radio"
				{name}
				checked={option.id === value}
				disabled={disabled || option.disabled}
				onchange={() => onchange(option.id)}
			/>
			<span>
				{option.label}
				{#if option.description}<small>{option.description}</small>{/if}
			</span>
		</label>
	{/each}
</div>

<style>
	div {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	label {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.disabled {
		color: var(--text-muted);
	}
	small {
		display: block;
		color: var(--text-muted);
	}
</style>
