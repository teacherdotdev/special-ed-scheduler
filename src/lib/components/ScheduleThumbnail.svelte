<script lang="ts">
	import { DAYS, GRID_END, GRID_START } from '$lib/domain/time';
	import type { Schedule } from '$lib/domain/types';

	let { schedule }: { schedule: Schedule } = $props();

	const W = 110;
	const ROW = 9;
	const GAP = 2;
	const H = ROW * 5 + GAP * 4;
	const x = (m: number) => ((m - GRID_START) / (GRID_END - GRID_START)) * W;

	/**
	 * Each Block in its own color: Busy striped and drawn on top, Non-preferred
	 * a plain tint, and Normal a faint tint behind a dashed edge, drawn first.
	 */
	const uid = $props.id();
	const patternId = (color: string) => `stripes-${uid}-${color.replace('#', '')}`;
	const busyColors = $derived([
		...new Set(schedule.windows.filter((w) => w.tier === 'busy').map((w) => w.color))
	]);

	const RANK = { normal: 0, nonPreferred: 1, busy: 2 } as const;
	const OPACITY = { normal: 0.15, nonPreferred: 0.4, busy: 0.75 } as const;

	const rects = $derived(
		[...schedule.windows]
			.sort((a, b) => RANK[a.tier] - RANK[b.tier])
			.flatMap((w) =>
				DAYS.filter((d) => w.startDay <= d && d <= w.endDay).map((d) => ({
					key: `${w.id}-${d}`,
					d,
					start: Math.max(w.start, GRID_START),
					end: Math.min(w.end, GRID_END),
					color: w.color,
					tier: w.tier
				}))
			)
			.filter((r) => r.end > r.start)
	);
</script>

<svg
	width={W}
	height={H}
	viewBox="0 0 {W} {H}"
	role="img"
	aria-label="Week preview of {schedule.name}"
>
	<defs>
		{#each busyColors as c (c)}
			<pattern
				id={patternId(c)}
				width="4"
				height="4"
				patternUnits="userSpaceOnUse"
				patternTransform="rotate(45)"
			>
				<rect width="4" height="4" fill={c} fill-opacity="0.35" />
				<rect width="2" height="4" fill={c} fill-opacity="0.85" />
			</pattern>
		{/each}
	</defs>
	{#each DAYS as d (d)}
		<rect x="0" y={d * (ROW + GAP)} width={W} height={ROW} rx="2" fill="#f1f2f4" />
	{/each}
	{#each rects as r (r.key)}
		<rect
			x={x(r.start)}
			y={r.d * (ROW + GAP)}
			width={Math.max(1.5, x(r.end) - x(r.start))}
			height={ROW}
			rx="2"
			fill={r.color}
			fill-opacity={OPACITY[r.tier]}
			stroke={r.tier === 'normal' ? r.color : undefined}
			stroke-width={r.tier === 'normal' ? 0.75 : undefined}
			stroke-dasharray={r.tier === 'normal' ? '1.5 1' : undefined}
		/>
	{/each}
</svg>
