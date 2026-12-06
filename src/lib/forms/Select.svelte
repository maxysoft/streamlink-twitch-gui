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

	const all = $derived(
		options.some((option) => option.id === value) ? options : [...options, { id: value, label: String(value) }],
	);
</script>

<select
	aria-label={label}
	{disabled}
	onchange={(event) => {
		const option = all[event.currentTarget.selectedIndex];
		if (option) onchange(option.id);
	}}
>
	{#each all as option (option.id)}
		<option selected={option.id === value}>{option.label}</option>
	{/each}
</select>

<style>
	select {
		max-width: 100%;
	}
</style>
