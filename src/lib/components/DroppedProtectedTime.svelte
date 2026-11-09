<script lang="ts">
	/** Explains that Protected Time Schedules were left out (ADR 0007), naming each one. */
	let { names, verb = 'were removed' }: { names: string[]; verb?: string } = $props();

	const list = $derived(
		names.length < 2
			? (names[0] ?? '')
			: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
	);
</script>

<p class="note">
	Protected Time is no longer part of Special Ed Scheduler, so
	{names.length === 1 ? 'the Protected Time Schedule' : 'the Protected Time Schedules'}
	<strong>{list}</strong>
	{names.length === 1 ? verb.replace('were', 'was') : verb}. To keep time open, leave it unmarked,
	or mark the time around it Non-preferred.
</p>

<style>
	.note {
		font-size: 13px;
		color: #9a5b00;
		background: #fff8e6;
		border-radius: 6px;
		padding: 8px 10px;
	}
</style>
