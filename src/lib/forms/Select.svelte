<script lang="ts" generics="T extends string | number">
	let {
		label,
		value,
		options,
		disabled = false,
		onchange,
	}: {
		label: string;
		value: T;
		options: readonly { id: T; label: string }[];
		disabled?: boolean;
		onchange: (value: T) => void;
	} = $props();
</script>

<select
	aria-label={label}
	{disabled}
	onchange={(event) => {
		const option = options[event.currentTarget.selectedIndex];
		if (option) onchange(option.id);
	}}
>
	{#each options as option (option.id)}
		<option selected={option.id === value}>{option.label}</option>
	{/each}
</select>

<style>
	select {
		max-width: 100%;
	}
</style>
