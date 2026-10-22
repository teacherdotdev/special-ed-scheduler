<script lang="ts">
	import { subtract, union, type Interval } from '$lib/domain/intervals';
	import { BUSY_COLOR, NON_PREFERRED_COLOR, PROTECTED_COLOR } from '$lib/domain/palette';
	import { DAYS, GRID_END, GRID_START } from '$lib/domain/time';
	import type { Day, Schedule, Tier } from '$lib/domain/types';

	let { schedule }: { schedule: Schedule } = $props();

	const W = 110;
	const ROW = 9;
	const GAP = 2;
	const H = ROW * 5 + GAP * 4;
	const x = (m: number) => ((m - GRID_START) / (GRID_END - GRID_START)) * W;

	const on = (d: Day, tier?: Tier) =>
		union(
			schedule.windows
				.filter((w) => w.startDay <= d && d <= w.endDay && (!tier || w.tier === tier))
				.map((w) => [w.start, w.end] as Interval)
		);

	/**
	 * The Schedule's marked time, as drawn in its editor: Busy in red and
	 * Non-preferred in amber, or for Protected Time, the time it keeps free.
	 */
	const marked = $derived(
		DAYS.map((d) => {
			if (schedule.protected) return [{ color: PROTECTED_COLOR, spans: on(d) }];
			const busy = on(d, 'busy');
			return [
				{ color: BUSY_COLOR, spans: busy },
				{ color: NON_PREFERRED_COLOR, spans: subtract(on(d, 'nonPreferred'), busy) }
			];
		})
	);
</script>

<svg
	width={W}
	height={H}
	viewBox="0 0 {W} {H}"
	role="img"
	aria-label="Week preview of when {schedule.name} {schedule.protected
		? 'keeps time free'
		: 'blocks time'}"
>
	{#each DAYS as d (d)}
		<rect x="0" y={d * (ROW + GAP)} width={W} height={ROW} rx="2" fill="#f1f2f4" />
		{#each marked[d] as { color, spans } (color)}
			{#each spans as [start, end] (start)}
				<rect
					x={x(start)}
					y={d * (ROW + GAP)}
					width={Math.max(1.5, x(end) - x(start))}
					height={ROW}
					rx="2"
					fill={color}
					fill-opacity={schedule.protected ? 0.15 : 0.75}
					stroke={schedule.protected ? color : 'none'}
					stroke-dasharray="2 1.5"
				/>
			{/each}
		{/each}
	{/each}
</svg>
