<script lang="ts">
	let {
		checked,
		label,
		disabled = false,
		onchange,
	}: { checked: boolean; label: string; disabled?: boolean; onchange: (checked: boolean) => void } = $props();
</script>

<label class:disabled>
	<input type="checkbox" {checked} {disabled} onchange={(event) => onchange(event.currentTarget.checked)} />
	{label}
</label>

<style>
	label {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.disabled {
		color: var(--text-muted);
	}
</style>
