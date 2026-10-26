<script lang="ts">
	import type { Block } from '$lib/domain/freeTime';
	import { PROTECTED_COLOR, busyFill, nonPreferredFill, tierFill } from '$lib/domain/palette';
	import { DAYS, GRID_END, GRID_START, formatTime } from '$lib/domain/time';
	import type { Minute } from '$lib/domain/types';
	import { centerOn, moveEdge, panTo, type View } from '$lib/domain/viewport';
	import type { BackgroundSegment, GridItem } from './TimeGrid.svelte';

	/**
	 * The whole week in miniature under a grid, with the part the grid shows
	 * highlighted: drag the highlight to scroll, drag its edges to zoom, or
	 * click elsewhere to jump there.
	 */
	let {
		view,
		background,
		outlines = [],
		items,
		variant,
		onview
	}: {
		view: View;
		background?: BackgroundSegment[][];
		outlines?: Block[];
		items: GridItem[];
		variant: 'window' | 'session';
		onview: (view: View) => void;
	} = $props();

	const RANGE = GRID_END - GRID_START;
	const ROW = 8;
	const GAP = 2;
	const pct = (m: Minute) => ((m - GRID_START) / RANGE) * 100;

	let bar: HTMLDivElement | undefined = $state();
	let drag = $state<{ mode: 'pan' | 'start' | 'end'; offset: number } | null>(null);

	function minuteAt(e: PointerEvent): Minute {
		const r = bar!.getBoundingClientRect();
		return GRID_START + ((e.clientX - r.left) / r.width) * RANGE;
	}

	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const m = minuteAt(e);
		const edge = (e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined;
		if (edge) drag = { mode: edge, offset: 0 };
		else if (m >= view.start && m <= view.end) drag = { mode: 'pan', offset: m - view.start };
		else {
			const next = centerOn(view, m);
			onview(next);
			drag = { mode: 'pan', offset: m - next.start };
		}
		bar!.setPointerCapture(e.pointerId);
	}

	function onpointermove(e: PointerEvent) {
		if (!drag) return;
		const m = minuteAt(e);
		onview(drag.mode === 'pan' ? panTo(view, m - drag.offset) : moveEdge(view, drag.mode, m));
	}

	/** As the grid draws it: red for Busy, darker the more Students are; yellow for Non-preferred. */
	const shade = (seg: BackgroundSegment) =>
		seg.busy > 0 ? busyFill(seg.busy) : nonPreferredFill(seg.nonPreferred);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="minimap"
	class:dragging={drag}
	bind:this={bar}
	style:height="{ROW * 5 + GAP * 4 + 4}px"
	{onpointerdown}
	{onpointermove}
	onpointerup={() => (drag = null)}
	onpointercancel={() => (drag = null)}
	title="Drag to scroll · drag the edges to zoom · click to jump"
>
	{#each DAYS as d (d)}
		<div class="row" style:top="{2 + d * (ROW + GAP)}px" style:height="{ROW}px">
			{#each background?.[d] ?? [] as seg (seg.start)}
				<span
					class="bg"
					style:left="{pct(seg.start)}%"
					style:width="{pct(seg.end) - pct(seg.start)}%"
					style:background={shade(seg)}
				></span>
			{/each}
			{#each items.filter((i) => i.startDay <= d && d <= i.endDay) as item (item.id)}
				<span
					class="item {variant}"
					class:dashed={item.dashed}
					class:muted={item.muted}
					style:left="{pct(item.start)}%"
					style:width="{pct(item.end) - pct(item.start)}%"
					style:--c={item.color}
					style:background={item.tier && !item.dashed ? tierFill(item.tier) : undefined}
				></span>
			{/each}
		</div>
	{/each}
	{#each outlines as block (`${block.startDay}-${block.start}-${block.end}`)}
		<span
			class="outline"
			style:top="{2 + block.startDay * (ROW + GAP)}px"
			style:height="{(block.endDay - block.startDay + 1) * (ROW + GAP) - GAP}px"
			style:left="{pct(block.start)}%"
			style:width="{pct(block.end) - pct(block.start)}%"
			style:border-color={PROTECTED_COLOR}
		></span>
	{/each}
	<div
		class="lens"
		style:left="{pct(view.start)}%"
		style:width="{pct(view.end) - pct(view.start)}%"
		aria-label="Showing {formatTime(Math.round(view.start))} to {formatTime(Math.round(view.end))}"
	>
		<span class="edge start" data-edge="start"></span>
		<span class="edge end" data-edge="end"></span>
	</div>
</div>

<style>
	.minimap {
		position: relative;
		flex: none;
		margin: 8px 0 0 52px;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		background: #f6f7f9;
		cursor: pointer;
		touch-action: none;
		user-select: none;
	}
	.minimap.dragging {
		cursor: grabbing;
	}
	.row {
		position: absolute;
		left: 0;
		right: 0;
		background: white;
		pointer-events: none;
	}
	.bg,
	.item,
	.outline {
		position: absolute;
		top: 0;
		bottom: 0;
		pointer-events: none;
	}
	.item.window {
		background: color-mix(in srgb, var(--c) 60%, white);
	}
	.item.window.dashed {
		background: color-mix(in srgb, var(--c) 18%, white);
		outline: 1px dashed var(--c);
		outline-offset: -1px;
	}
	.item.session {
		top: 1px;
		bottom: 1px;
		background: var(--c);
		border-radius: 1px;
	}
	.item.muted {
		opacity: 0.5;
	}
	.outline {
		box-sizing: border-box;
		border: 1px dashed;
		border-radius: 2px;
		background: color-mix(in srgb, #0090ff 10%, transparent);
	}
	.lens {
		position: absolute;
		top: -1px;
		bottom: -1px;
		box-sizing: border-box;
		border: 2px solid var(--accent);
		border-radius: 5px;
		background: color-mix(in srgb, var(--accent) 10%, transparent);
		cursor: grab;
	}
	.minimap.dragging .lens {
		cursor: grabbing;
	}
	.edge {
		position: absolute;
		top: -2px;
		bottom: -2px;
		width: 10px;
		cursor: ew-resize;
	}
	.edge::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 4px;
		height: 16px;
		transform: translate(-50%, -50%);
		border-radius: 2px;
		background: var(--accent);
	}
	.edge.start {
		left: -6px;
	}
	.edge.end {
		right: -6px;
	}
</style>
