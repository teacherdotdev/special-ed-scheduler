<script lang="ts">
	import {
		DAY_NAMES,
		DAYS,
		GRID_END,
		GRID_START,
		carryMinuteWrap,
		fromTimeInput,
		toTimeInput
	} from '$lib/domain/time';
	import type { Day, Span } from '$lib/domain/types';

	/** From/To days and Start/End times, for a Session's or a Block's panel. */
	let {
		span,
		onchange
	}: {
		span: Pick<Span, 'startDay' | 'endDay' | 'start' | 'end'>;
		onchange: (patch: Partial<Pick<Span, 'startDay' | 'endDay' | 'start' | 'end'>>) => void;
	} = $props();

	function setDays(startDay: Day, endDay: Day) {
		onchange({
			startDay: Math.min(startDay, endDay) as Day,
			endDay: Math.max(startDay, endDay) as Day
		});
	}

	/** Only arrow-key steps carry into the hour; typing ":00" means :00. */
	let stepping = false;

	function setTime(which: 'start' | 'end', input: HTMLInputElement) {
		const typed = fromTimeInput(input.value);
		const m = typed === null ? null : stepping ? carryMinuteWrap(span[which], typed) : typed;
		const ok =
			m !== null &&
			m >= GRID_START &&
			m <= GRID_END &&
			(which === 'start' ? m < span.end : m > span.start);
		if (!ok) {
			input.value = toTimeInput(span[which]);
			return;
		}
		if (m !== typed) input.value = toTimeInput(m);
		onchange({ [which]: m });
	}
</script>

<div class="row">
	<label>
		From
		<select
			value={span.startDay}
			onchange={(e) => setDays(Number(e.currentTarget.value) as Day, span.endDay)}
		>
			{#each DAYS as d (d)}<option value={d}>{DAY_NAMES[d]}</option>{/each}
		</select>
	</label>
	<label>
		To
		<select
			value={span.endDay}
			onchange={(e) => setDays(span.startDay, Number(e.currentTarget.value) as Day)}
		>
			{#each DAYS as d (d)}<option value={d}>{DAY_NAMES[d]}</option>{/each}
		</select>
	</label>
</div>
<div class="row">
	<label>
		Start
		<input
			type="time"
			step="300"
			value={toTimeInput(span.start)}
			onkeydown={(e) => (stepping = e.key === 'ArrowUp' || e.key === 'ArrowDown')}
			onchange={(e) => setTime('start', e.currentTarget)}
		/>
	</label>
	<label>
		End
		<input
			type="time"
			step="300"
			value={toTimeInput(span.end)}
			onkeydown={(e) => (stepping = e.key === 'ArrowUp' || e.key === 'ArrowDown')}
			onchange={(e) => setTime('end', e.currentTarget)}
		/>
	</label>
</div>

<style>
	.row {
		display: flex;
		gap: 8px;
	}
	.row label {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--muted);
	}
</style>
