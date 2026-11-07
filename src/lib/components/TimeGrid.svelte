<script lang="ts" module>
	import type { Day, Minute, Tier } from '$lib/domain/types';
	import type { SpanAction } from '$lib/domain/spans';
	import type { GridRect } from './gridDrag';

	export type { GridRect };

	export interface GridItem extends GridRect {
		id: string;
		color: string;
		title?: string;
		subtitle?: string;
		/** A Session's worst Conflict, outlined red for Busy or yellow for Non-preferred. */
		conflict?: Tier;
		/** A Window's tier: striped in its color when Busy, a pale tint when Non-preferred. */
		tier?: Tier;
		/** Icon names shown before the title, e.g. a Session's Providers. */
		icons?: string[];
		/** Drawn faded, as context rather than the focus. */
		muted?: boolean;
		/** One line each beneath the subtitle, e.g. a Session's Students with their details. */
		lines?: { name: string; details: string[] }[];
	}

	export interface BackgroundSegment {
		start: Minute;
		end: Minute;
		/** How many selected Students are Busy here. */
		busy: number;
		/** How many are Non-preferred here and not Busy. */
		nonPreferred: number;
	}

	/** Another Schedule's Window, drawn faded behind the items for reference. It can't be touched. */
	export interface OverlayBlock extends GridRect {
		key: string;
		color: string;
		tier: Tier;
		name: string;
	}

	/** Right-click and double-click actions for Windows: tier, color and Label. */
	export interface WindowActions {
		ontier: (ids: string[], tier: Tier) => void;
		oncolor: (ids: string[], color: string) => void;
		onlabel: (id: string, label: string) => void;
	}

	/**
	 * select: move, resize, and marquee-select. draw: also create on empty space.
	 * add: every drag creates, even over items. erase: every drag erases.
	 */
	export type Tool = 'select' | 'draw' | 'add' | 'erase';
	export type MenuAction = SpanAction;
	export type RectChange = { id: string; rect: GridRect };
</script>

<script lang="ts">
	import {
		GRID_END,
		GRID_START,
		DAY_SHORT,
		DAYS,
		SNAP,
		clampDay,
		formatRange,
		formatTime,
		snap
	} from '$lib/domain/time';
	import {
		Combine,
		Scissors,
		SplitSquareVertical,
		Trash2,
		CalendarMinus,
		TriangleAlert,
		Ban,
		Tag
	} from '@lucide/svelte';
	import {
		NON_PREFERRED_COLOR,
		PALETTE,
		busyFill,
		nonPreferredFill,
		textOn
	} from '$lib/domain/palette';
	import { applySpanAction, mergeAdditions, mergeCheck } from '$lib/domain/spans';
	import {
		WHOLE_DAY_VIEW,
		clampView,
		dayWidth,
		panTo,
		zoomAbout,
		type View
	} from '$lib/domain/viewport';
	import type { Attachment } from 'svelte/attachments';
	import MiniMap from './MiniMap.svelte';
	import PropertyIcon from './PropertyIcon.svelte';
	import { isTyping } from './shortcuts';
	import { bandLayout } from './bands';
	import {
		HANDLE_CURSOR,
		applyDrag,
		moveGroup,
		resizeGroup,
		sameRect,
		type Handle,
		type Point
	} from './gridDrag';

	interface Props {
		items: GridItem[];
		tool: Tool;
		selectedIds: string[];
		/** What one item is called in menus, e.g. "Window" or "Session". */
		noun: string;
		variant: 'window' | 'session';
		background?: BackgroundSegment[][];
		/** Other Schedules' Windows, shown for reference behind the items. */
		overlay?: OverlayBlock[];
		tooltip?: (day: Day, minute: Minute) => string[] | null;
		/** Extra reason a geometrically mergeable selection can't merge (e.g. different Students). */
		mergeBlocker?: (ids: string[]) => string | null;
		/**
		 * `settled` is true when a selection action is finished and wasn't additive
		 * (a plain click, the end of a drag or marquee): the moment to show details.
		 */
		onselect: (ids: string[], settled?: boolean) => void;
		oncreate: (rect: GridRect) => void;
		/** One or more items moved or resized together, as one step. */
		onchange: (changes: RectChange[]) => void;
		onerase: (rect: GridRect) => void;
		onmenu: (action: MenuAction, id: string, day: Day) => void;
		/** Option/Alt-drag drops copies at the new spot and leaves the originals, like Figma. */
		onduplicate: (copies: RectChange[]) => void;
		ondelete: (ids: string[]) => void;
		onmerge: (ids: string[], rect: GridRect) => void;
		/** When set, Windows can be switched Busy or Non-preferred, recolored and labelled. */
		windowActions?: WindowActions;
		/** The part of the day shown, bindable so a page can keep its zoom across visits. */
		view?: View | null;
	}

	let {
		items,
		tool,
		selectedIds,
		noun,
		variant,
		background,
		overlay = [],
		tooltip,
		mergeBlocker,
		onselect,
		oncreate,
		onchange,
		onerase,
		onmenu,
		onduplicate,
		ondelete,
		onmerge,
		windowActions,
		view = $bindable(null)
	}: Props = $props();

	const RANGE = GRID_END - GRID_START;
	const sessions = $derived(variant === 'session');
	/** The size of the area that scrolls sideways, which the week fills. */
	let viewportW = $state(0);
	let viewportH = $state(0);
	/** The hour labels above the track, and the track's top and bottom border. */
	const HEADER_H = 26;
	const TRACK_BORDER = 2;
	/** The week always fits the height it's given: rows share it, squishing blocks if need be. */
	const ROW_H = $derived(Math.max(24, (viewportH - HEADER_H - TRACK_BORDER) / 5));
	/**
	 * Sessions carry their Students in full, so the Planner opens zoomed in to
	 * this many pixels an hour to wrap less. Windows open on the whole day.
	 */
	const HOUR_W = 200;
	const PAD = 8;
	const LANE = 8;
	const BAND_GAP = 3;
	const HOURS = Array.from({ length: RANGE / 60 + 1 }, (_, i) => GRID_START + i * 60);
	const EDGES: Handle[] = ['l', 'r', 't', 'b', 'tl', 'tr', 'bl', 'br'];
	const SIDE_EDGES: Handle[] = ['l', 'r'];
	const COPY_SUFFIX = '::copy';

	let track: HTMLDivElement | undefined = $state();
	let root: HTMLDivElement | undefined = $state();
	let scroller: HTMLDivElement | undefined = $state();

	/** The part of the day shown across the width; null until the grid has been measured or a saved one is given. */
	$effect(() => {
		if (viewportW === 0) return;
		if (view) {
			// A saved view from before the day's range changed still has to fit.
			const fitted = clampView(view);
			if (fitted.start !== view.start || fitted.end !== view.end) view = fitted;
			return;
		}
		view = sessions
			? clampView({ start: GRID_START, end: GRID_START + (viewportW / HOUR_W) * 60 })
			: WHOLE_DAY_VIEW;
	});
	const canvasW = $derived(view ? dayWidth(view, viewportW) : viewportW);

	// The view drives the scroll position; scrolling sideways (e.g. a trackpad) moves the view.
	$effect(() => {
		if (!view || !scroller) return;
		const left = ((view.start - GRID_START) / RANGE) * canvasW;
		if (Math.abs(scroller.scrollLeft - left) > 1) scroller.scrollLeft = left;
	});
	function onscroll() {
		if (!view || !scroller) return;
		const left = ((view.start - GRID_START) / RANGE) * canvasW;
		if (Math.abs(scroller.scrollLeft - left) <= 1) return;
		view = panTo(view, GRID_START + (scroller.scrollLeft / canvasW) * RANGE);
	}

	/** Zoom in (factor below 1) or out, keeping the minute under the pointer, or the middle, in place. */
	function zoom(factor: number, clientX?: number) {
		if (!view || !track) return;
		const r = track.getBoundingClientRect();
		const over = clientX !== undefined && scroller && inside(scroller, clientX);
		const anchor = over
			? GRID_START + ((clientX - r.left) / r.width) * RANGE
			: (view.start + view.end) / 2;
		view = zoomAbout(view, factor, anchor);
	}
	const inside = (el: HTMLElement, x: number) => {
		const r = el.getBoundingClientRect();
		return x >= r.left && x <= r.right;
	};

	/** ⌘/Ctrl-scroll (and trackpad pinch, which arrives as one) zooms instead of the page. */
	const wheelZoom: Attachment<HTMLElement> = (node) => {
		const onwheel = (e: WheelEvent) => {
			if (!e.ctrlKey && !e.metaKey) return;
			e.preventDefault();
			const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
			zoom(Math.exp(Math.max(-100, Math.min(100, dy)) * 0.0025), e.clientX);
		};
		node.addEventListener('wheel', onwheel, { passive: false });
		return () => node.removeEventListener('wheel', onwheel);
	};

	/** ⌘/Ctrl = and − zoom about the middle, ⌘/Ctrl 0 shows the whole day; not while typing. */
	function zoomKeys(e: KeyboardEvent) {
		if (!(e.metaKey || e.ctrlKey) || e.altKey || isTyping(e) || !view) return;
		if (e.key === '=' || e.key === '+') zoom(0.8);
		else if (e.key === '-' || e.key === '_') zoom(1.25);
		else if (e.key === '0') view = WHOLE_DAY_VIEW;
		else return;
		e.preventDefault();
	}

	type Drag =
		| { kind: 'create' | 'erase'; from: Point; to: Point; moved: boolean }
		| {
				kind: 'marquee';
				/** Viewport pixels, for drawing the box. */
				x0: number;
				y0: number;
				x1: number;
				y1: number;
				from: Point;
				to: Point;
				moved: boolean;
				/** What stays selected underneath, when Shift/⌘ was held. */
				base: string[];
		  }
		| {
				kind: 'item';
				handle: Handle;
				orig: GridItem;
				/** Everything that moves with it: the whole selection for a body drag, else just it. */
				group: GridItem[];
				x0: number;
				y0: number;
				down: Point;
				now: Point;
				moved: boolean;
				/** Option/Alt held while moving the body: the drop makes copies. */
				copy: boolean;
				/** Shift/⌘/Ctrl held: a click toggles instead of replacing the selection. */
				additive: boolean;
		  };

	let drag = $state<Drag | null>(null);
	let menu = $state<{ x: number; y: number; id: string; day: Day; multi: boolean } | null>(null);
	let tip = $state<{ x: number; y: number; lines: string[] } | null>(null);

	const editable = $derived(tool === 'select' || tool === 'draw');
	const selected = $derived(new Set(selectedIds));
	const pct = (m: Minute) => ((m - GRID_START) / RANGE) * 100;
	const isAdditive = (e: MouseEvent) => e.shiftKey || e.metaKey || e.ctrlKey;

	function pointAt(e: PointerEvent | MouseEvent): Point {
		const r = track!.getBoundingClientRect();
		const m = GRID_START + ((e.clientX - r.left) / r.width) * RANGE;
		const d = clampDay(Math.floor((e.clientY - r.top) / ROW_H));
		return { d, m: Math.min(GRID_END, Math.max(GRID_START, m)) };
	}

	function rectBetween(a: Point, b: Point): GridRect {
		const start = snap(Math.min(a.m, b.m), 'floor');
		return {
			startDay: Math.min(a.d, b.d) as Day,
			endDay: Math.max(a.d, b.d) as Day,
			start,
			end: Math.max(snap(Math.max(a.m, b.m), 'ceil'), start + SNAP)
		};
	}

	/** Where each dragged item ends up, keyed by id. */
	/** Just the geometry: ids, colors and labels must never leak into saved data. */
	const rectOf = ({ startDay, endDay, start, end }: GridRect): GridRect => ({
		startDay,
		endDay,
		start,
		end
	});

	function dragResult(d: Extract<Drag, { kind: 'item' }>): Map<string, GridRect> {
		if (d.handle === 'body') {
			const moved = moveGroup(d.group, d.down, d.now);
			return new Map(moved.map((m) => [m.id, rectOf(m)]));
		}
		if ((d.handle === 'l' || d.handle === 'r') && d.group.length > 1) {
			const resized = resizeGroup(d.group, d.handle, d.down, d.now);
			return new Map(resized.map((m) => [m.id, rectOf(m)]));
		}
		return new Map([[d.orig.id, applyDrag(d.orig, d.handle, d.down, d.now)]]);
	}

	const moving = $derived.by(() => {
		const d = drag;
		return d && d.kind === 'item' && d.moved ? dragResult(d) : null;
	});

	/** The right-click action being hovered, previewed on the grid until the menu closes. */
	let menuHover = $state<MenuChoice | null>(null);

	type TierChoice = 'markBusy' | 'markNonPreferred';
	type MenuChoice = MenuAction | 'merge' | 'deleteAll' | 'editLabel' | TierChoice;
	const TIER_OF: Record<TierChoice, Tier> = { markBusy: 'busy', markNonPreferred: 'nonPreferred' };
	const isTierChoice = (c: MenuChoice): c is TierChoice => c in TIER_OF;
	/** What a menu action applies to: the selection, or the item right-clicked. */
	const menuTargets = () => (menu ? (menu.multi ? [...selectedIds] : [menu.id]) : []);
	/** A color swatch hovered in the menu, previewed on its targets. */
	let colorHover = $state<string | null>(null);

	/** The Window whose Label is being typed, right on its block. */
	let editingId = $state<string | null>(null);
	let editingText = $state('');

	/** Start typing a Window's Label in place (double-click, Enter, or the menu). */
	export function editLabel(id: string) {
		if (!windowActions) return;
		const item = items.find((i) => i.id === id);
		if (!item) return;
		editingId = id;
		editingText = item.title ?? '';
	}

	function commitLabel() {
		if (editingId === null) return;
		const id = editingId;
		editingId = null;
		const item = items.find((i) => i.id === id);
		if (item && editingText.trim() !== (item.title ?? ''))
			windowActions?.onlabel(id, editingText.trim());
	}

	const focusOnMount: Attachment<HTMLInputElement> = (node) => {
		node.focus();
		node.select();
	};

	type Shown = GridItem & { look?: 'piece' | 'removed' | 'copy' | 'added' };

	/** Set while the toolbar's Merge button is hovered, to preview the merge from outside the menu. */
	let mergePreview = $state(false);

	export function previewMerge(on: boolean) {
		mergePreview = on;
	}

	/** Items as they look mid-drag: moved in place, or with copies following the pointer. */
	function withDrag(list: GridItem[]): Shown[] {
		const d = drag;
		if (!moving || !d || d.kind !== 'item') return list;
		if (!d.copy) return list.map((i) => (moving.has(i.id) ? { ...i, ...moving.get(i.id)! } : i));
		const copies = list
			.filter((i) => moving.has(i.id))
			.map((i) => ({ ...i, ...moving.get(i.id)!, id: i.id + COPY_SUFFIX, look: 'copy' as const }));
		return [...list, ...copies];
	}

	/** Items with a hovered menu action applied: the resulting pieces, over a ghost of what's removed. */
	function withMenuPreview(list: Shown[]): Shown[] {
		const hover = mergePreview ? 'merge' : menu ? menuHover : null;
		if (!hover) return list;
		const ghost = (i: GridItem, patch: Partial<GridRect> = {}) => ({
			...i,
			...patch,
			id: `${i.id}::before`,
			look: 'removed' as const
		});
		if (hover === 'deleteAll')
			return [
				...list.filter((i) => !selected.has(i.id)),
				...list.filter((i) => selected.has(i.id)).map((i) => ghost(i))
			];
		if (hover === 'merge') {
			const chosen = list.filter((i) => selected.has(i.id));
			const check = mergeCheck(chosen);
			if (!check.rect || mergeReason) return list;
			// The merged block, with the time it fills in that nobody covered shown as added.
			return [
				...list.filter((i) => !selected.has(i.id)),
				{ ...chosen[0], ...check.rect, id: `${chosen[0].id}::merged`, look: 'piece' as const },
				...mergeAdditions(chosen).map((a, n) => ({
					...chosen[0],
					...a,
					title: undefined,
					subtitle: undefined,
					id: `${chosen[0].id}::added${n}`,
					look: 'added' as const
				}))
			];
		}
		if (!menu) return list;
		if (isTierChoice(hover) || colorHover) {
			const targets = new Set(menuTargets());
			return list.map((i) =>
				targets.has(i.id)
					? {
							...i,
							...(isTierChoice(hover) ? { tier: TIER_OF[hover] } : {}),
							...(colorHover ? { color: colorHover } : {})
						}
					: i
			);
		}
		if (hover === 'editLabel') return list;
		const target = list.find((i) => i.id === menu!.id);
		if (!target) return list;
		let n = 0;
		const pieces = applySpanAction(hover, target, menu.day, () => `${target.id}::p${++n}`);
		// Ghost only what goes away: the whole block, or just the one day.
		const removed =
			hover === 'delete'
				? [ghost(target)]
				: hover === 'deleteDay'
					? [ghost(target, { startDay: menu.day, endDay: menu.day })]
					: [];
		return [
			...list.filter((i) => i.id !== target.id),
			...removed,
			...pieces.map((p) => ({ ...p, id: `${p.id}::piece`, look: 'piece' as const }))
		];
	}

	const shown = $derived<Shown[]>(withMenuPreview(withDrag(items)));

	const area = (i: GridRect) => (i.end - i.start) * (i.endDay - i.startDay + 1);

	/**
	 * Overlapping items are nudged down a lane each, like Google Calendar. Bigger
	 * items take the lower lanes and sit underneath, so nothing is ever fully hidden.
	 */
	const lanes = $derived.by(() => {
		const out = new Map<string, number>();
		const sorted = [...shown].sort((a, b) => area(b) - area(a) || a.start - b.start);
		const placed: { item: GridItem; lane: number }[] = [];
		for (const item of sorted) {
			const used = new Set(
				placed
					.filter(
						(p) =>
							p.item.start < item.end &&
							item.start < p.item.end &&
							p.item.startDay <= item.endDay &&
							item.startDay <= p.item.endDay
					)
					.map((p) => p.lane)
			);
			let lane = 0;
			while (used.has(lane)) lane++;
			placed.push({ item, lane });
			out.set(item.id, Math.min(lane, 4));
		}
		return out;
	});

	/** Sessions split overlapping rows into bands instead, so each is fully readable. */
	const bands = $derived(sessions ? bandLayout(shown) : null);

	function place(item: GridItem): { top: number; height: number } {
		const days = item.endDay - item.startDay;
		const b = bands?.get(item.id);
		if (b) {
			const bandH = (ROW_H - 2 * PAD - (b.of - 1) * BAND_GAP) / b.of;
			return {
				top: item.startDay * ROW_H + PAD + b.band * (bandH + BAND_GAP),
				height: Math.max(18, days * ROW_H + bandH)
			};
		}
		const lane = lanes.get(item.id) ?? 0;
		return {
			top: item.startDay * ROW_H + PAD + lane * LANE,
			height: Math.max(18, (days + 1) * ROW_H - 2 * PAD - lane * LANE)
		};
	}

	/** 1 for each item whose content is taller than its block (and so scrolls inside it), keyed by id. */
	let hidden = $state<Record<string, number>>({});

	/** Notes whether a block's content overflows, re-measuring whenever the block resizes. */
	function fit(item: GridItem): Attachment<HTMLElement> {
		return (node) => {
			void item.lines;
			const measure = () => {
				const n = node.scrollHeight > node.clientHeight + 1 ? 1 : 0;
				if ((hidden[item.id] ?? 0) !== n) hidden[item.id] = n;
			};
			const observer = new ResizeObserver(measure);
			observer.observe(node);
			measure();
			return () => observer.disconnect();
		};
	}

	/** Everything an item says, for the hover tip when its block can't show it all. */
	const fullText = (item: GridItem) => [
		[item.title, formatRange(item.start, item.end)].filter(Boolean).join(' · '),
		...(item.subtitle ? [item.subtitle] : []),
		...(item.lines ?? []).map((l) => [l.name, ...l.details].join(' · '))
	];

	/** Stacking order: the smaller an item, the higher it sits. */
	const stack = $derived(
		new Map(
			[...shown].sort((a, b) => area(b) - area(a)).map((item, i) => [item.id, 2 + i] as const)
		)
	);

	const ghost = $derived.by(() => {
		const d = drag;
		if (!d || (d.kind !== 'create' && d.kind !== 'erase') || !d.moved || tool === 'select')
			return null;
		return { kind: d.kind, ...rectBetween(d.from, d.to) };
	});

	const marquee = $derived.by(() => {
		const d = drag;
		if (!d || d.kind !== 'marquee' || !d.moved) return null;
		return {
			left: Math.min(d.x0, d.x1),
			top: Math.min(d.y0, d.y1),
			width: Math.abs(d.x1 - d.x0),
			height: Math.abs(d.y1 - d.y0)
		};
	});

	/** While dragging, the whole grid shows the cursor for what's being dragged. */
	const dragCursor = $derived.by(() => {
		const d = drag;
		if (!d) return null;
		if (d.kind === 'marquee') return 'default';
		if (d.kind !== 'item') return d.kind === 'erase' ? 'cell' : 'crosshair';
		if (d.copy) return 'copy';
		return d.handle === 'body' ? 'grabbing' : HANDLE_CURSOR[d.handle];
	});

	/** Viewport coordinates: the marquee is drawn fixed, above everything, never clipped. */
	function local(e: PointerEvent) {
		return { x: e.clientX, y: e.clientY };
	}

	/** Items a marquee between two points touches. */
	function hits(a: Point, b: Point): string[] {
		const [d0, d1] = [Math.min(a.d, b.d), Math.max(a.d, b.d)];
		const [m0, m1] = [Math.min(a.m, b.m), Math.max(a.m, b.m)];
		return items
			.filter((i) => i.startDay <= d1 && d0 <= i.endDay && i.start < m1 && m0 < i.end)
			.map((i) => i.id);
	}

	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		closeMenu();
		tip = null;
		const target = e.target as HTMLElement;
		const block = target.closest<HTMLElement>('[data-item]');
		const p = pointAt(e);
		track!.setPointerCapture(e.pointerId);
		if (tool === 'erase' || tool === 'add' || (!block && tool === 'draw')) {
			drag = { kind: tool === 'erase' ? 'erase' : 'create', from: p, to: p, moved: false };
			return;
		}
		if (!block) {
			const { x, y } = local(e);
			const base = isAdditive(e) ? [...selectedIds] : [];
			drag = { kind: 'marquee', x0: x, y0: y, x1: x, y1: y, from: p, to: p, moved: false, base };
			return;
		}
		const orig = items.find((i) => i.id === block.dataset.item)!;
		const handle = (target.closest<HTMLElement>('[data-handle]')?.dataset.handle ??
			'body') as Handle;
		const additive = isAdditive(e);
		const inSelection = selected.has(orig.id);
		// A plain press on an unselected item selects just it, ready to drag.
		if (!additive && !inSelection) onselect([orig.id], false);
		// The body moves the whole selection; a side edge resizes that side on all of it.
		const side = handle === 'l' || handle === 'r';
		const groupIds =
			(handle === 'body' && (inSelection || additive)) || (side && inSelection)
				? new Set([...selectedIds, orig.id])
				: new Set([orig.id]);
		drag = {
			kind: 'item',
			handle,
			orig,
			group: items.filter((i) => groupIds.has(i.id)),
			x0: e.clientX,
			y0: e.clientY,
			down: p,
			now: p,
			moved: false,
			copy: handle === 'body' && e.altKey,
			additive
		};
	}

	function onpointermove(e: PointerEvent) {
		const d = drag;
		if (!d) {
			updateTip(e);
			return;
		}
		const p = pointAt(e);
		if (d.kind === 'item') {
			if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
			d.moved = true;
			d.now = p;
			// Like Figma, pressing or releasing Option/Alt mid-drag switches between move and copy.
			d.copy = d.handle === 'body' && e.altKey;
		} else if (d.kind === 'marquee') {
			const { x, y } = local(e);
			d.x1 = x;
			d.y1 = y;
			d.to = p;
			if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 3) d.moved = true;
			if (d.moved) onselect([...new Set([...d.base, ...hits(d.from, d.to)])], false);
		} else {
			d.to = p;
			if (Math.abs(pct(d.to.m) - pct(d.from.m)) > 0.3 || d.to.d !== d.from.d) d.moved = true;
		}
	}

	function onpointerup(e: PointerEvent) {
		const d = drag;
		if (!d) return;
		drag = null;
		if (d.kind === 'item') {
			if (!d.moved) {
				// Shift/⌘-click toggles; a plain click narrows to just this item.
				if (d.additive)
					onselect(
						selected.has(d.orig.id)
							? selectedIds.filter((id) => id !== d.orig.id)
							: [...selectedIds, d.orig.id],
						false
					);
				else onselect([d.orig.id], true);
				return;
			}
			const result = dragResult(d);
			const changes = d.group
				.filter((g) => result.has(g.id) && !sameRect(result.get(g.id)!, g))
				.map((g) => ({ id: g.id, rect: result.get(g.id)! }));
			if (changes.length === 0) {
				if (!d.additive) onselect([...selectedIds], true);
				return;
			}
			if (d.copy) onduplicate(changes);
			else {
				const ids = selected.has(d.orig.id) ? [...selectedIds] : [...selectedIds, d.orig.id];
				onselect(ids, !d.additive);
				onchange(changes);
			}
			return;
		}
		if (d.kind === 'marquee') {
			if (!d.moved) onselect(d.base, d.base.length === 0);
			else onselect([...new Set([...d.base, ...hits(d.from, d.to)])], d.base.length === 0);
			return;
		}
		if (!d.moved) {
			// A plain click selects what's under it (in Add/Erase too) or clears the selection.
			const block = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
			onselect(block ? [block.dataset.item!] : [], true);
			return;
		}
		const rect = rectBetween(d.from, d.to);
		if (d.kind === 'create') oncreate(rect);
		else onerase(rect);
	}

	function oncontextmenu(e: MouseEvent) {
		const block = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
		if (!block) return;
		e.preventDefault();
		const item = items.find((i) => i.id === block.dataset.item)!;
		const day = Math.min(item.endDay, Math.max(item.startDay, pointAt(e).d)) as Day;
		const multi = selected.has(item.id) && selectedIds.length > 1;
		if (!multi) onselect([item.id], false);
		// Viewport coordinates: the menu is fixed so the grid's scroll area can't clip it.
		const MENU_W = 220;
		const MENU_H = windowActions ? 300 : 150;
		menu = {
			x: Math.min(e.clientX, window.innerWidth - MENU_W - 8),
			y: e.clientY + MENU_H > window.innerHeight ? e.clientY - MENU_H : e.clientY,
			id: item.id,
			day,
			multi
		};
	}

	function updateTip(e: PointerEvent) {
		const block = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
		if (block) {
			const item = shown.find((i) => i.id === block.dataset.item);
			tip =
				item && hidden[item.id]
					? { x: e.clientX + 14, y: e.clientY + 14, lines: fullText(item) }
					: null;
			return;
		}
		if (!tooltip) {
			tip = null;
			return;
		}
		const p = pointAt(e);
		const lines = tooltip(p.d, snap(p.m, 'floor'));
		tip = lines && lines.length ? { x: e.clientX + 14, y: e.clientY + 14, lines } : null;
	}

	function closeMenu() {
		menu = null;
		menuHover = null;
		colorHover = null;
	}

	function ondblclick(e: MouseEvent) {
		// The track captures the pointer, so the event targets it: find the block under the pointer.
		const block = document
			.elementsFromPoint(e.clientX, e.clientY)
			.map((el) => el.closest<HTMLElement>('[data-item]'))
			.find((el) => !!el);
		if (block && windowActions && items.some((i) => i.id === block.dataset.item))
			editLabel(block.dataset.item!);
	}

	function pickColor(color: string) {
		windowActions?.oncolor(menuTargets(), color);
		closeMenu();
	}

	/** Why the current selection can't merge, or null if it can. */
	const mergeReason = $derived.by(() => {
		if (selectedIds.length < 2) return 'Select two or more to merge';
		const check = mergeCheck(items.filter((i) => selected.has(i.id)));
		return check.reason ?? mergeBlocker?.(selectedIds) ?? null;
	});

	export function getMergeReason() {
		return mergeReason;
	}

	export function mergeSelection() {
		const check = mergeCheck(items.filter((i) => selected.has(i.id)));
		if (check.rect && !mergeReason) onmerge([...selectedIds], rectOf(check.rect));
	}

	function act(action: MenuChoice) {
		if (!menu) return;
		if (isTierChoice(action)) windowActions?.ontier(menuTargets(), TIER_OF[action]);
		else if (action === 'editLabel') editLabel(menu.id);
		else if (action === 'merge') mergeSelection();
		else if (action === 'deleteAll') ondelete([...selectedIds]);
		else onmenu(action, menu.id, menu.day);
		closeMenu();
	}

	/** Red for Busy and yellow where they're only Non-preferred, each darker the more Students are. */
	const shade = (seg: BackgroundSegment) =>
		seg.busy > 0 ? busyFill(seg.busy) : nonPreferredFill(seg.nonPreferred);

	/** Mark Busy and Mark Non-preferred, leaving out whichever every target already is. */
	const tierActions = $derived.by(() => {
		if (!menu || !windowActions) return [];
		const targets = new Set(menuTargets());
		const tiers = items.filter((i) => targets.has(i.id)).map((i) => i.tier);
		const all = (t: Tier) => tiers.length > 0 && tiers.every((x) => x === t);
		const n = targets.size;
		const what = n > 1 ? ` ${n} ${noun}s` : '';
		return [
			...(all('busy')
				? []
				: [
						{
							action: 'markBusy' as const,
							icon: Ban,
							label: `Mark${what} Busy`,
							disabled: null,
							group: 'top' as const,
							swatch: busyFill(2)
						}
					]),
			...(all('nonPreferred')
				? []
				: [
						{
							action: 'markNonPreferred' as const,
							icon: TriangleAlert,
							label: `Mark${what} Non-preferred`,
							disabled: null,
							group: 'top' as const,
							swatch: nonPreferredFill(2)
						}
					])
		];
	});

	/** The one color every menu target shares, if they do. */
	const menuColor = $derived.by(() => {
		if (!menu) return null;
		const targets = new Set(menuTargets());
		const colors = new Set(items.filter((i) => targets.has(i.id)).map((i) => i.color));
		return colors.size === 1 ? [...colors][0] : null;
	});

	const menuItem = $derived(menu ? items.find((i) => i.id === menu!.id) : undefined);
	const multiDay = $derived(menuItem ? menuItem.startDay !== menuItem.endDay : false);
	interface MenuEntry {
		action: MenuChoice;
		icon: typeof Trash2;
		label: string;
		disabled: string | null;
		/** 'top' holds what a Window is (tier, Label, color); a line divides it from the rest. */
		group: 'top' | 'rest';
		/** A fill shown at the right, previewing what the action looks like. */
		swatch?: string;
	}

	const menuActions = $derived.by((): MenuEntry[] => {
		if (!menu) return [];
		if (menu.multi) {
			const n = selectedIds.length;
			return [
				...tierActions,
				{
					action: 'merge',
					icon: Combine,
					label: `Merge ${n} ${noun}s`,
					disabled: mergeReason,
					group: 'rest'
				},
				{
					action: 'deleteAll',
					icon: Trash2,
					label: `Delete ${n} ${noun}s`,
					disabled: null,
					group: 'rest'
				}
			];
		}
		const day = DAY_SHORT[menu.day];
		return [
			...tierActions,
			...(windowActions
				? [
						{
							action: 'editLabel' as const,
							icon: Tag,
							label: menuItem?.title ? 'Edit label' : 'Add label',
							disabled: null,
							group: 'top' as const
						}
					]
				: []),
			...(multiDay
				? [
						{
							action: 'detach' as const,
							icon: Scissors,
							label: `Detach ${day}`,
							disabled: null,
							group: 'rest' as const
						},
						{
							action: 'split' as const,
							icon: SplitSquareVertical,
							label: 'Split all days',
							disabled: null,
							group: 'rest' as const
						},
						{
							action: 'deleteDay' as const,
							icon: CalendarMinus,
							label: `Delete ${day} only`,
							disabled: null,
							group: 'rest' as const
						}
					]
				: []),
			{ action: 'delete', icon: Trash2, label: `Delete ${noun}`, disabled: null, group: 'rest' }
		];
	});

	const topActions = $derived(menuActions.filter((a) => a.group === 'top'));
	const restActions = $derived(menuActions.filter((a) => a.group === 'rest'));
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			closeMenu();
			drag = null;
		}
		zoomKeys(e);
	}}
	onpointerdown={(e) => {
		const target = e.target as HTMLElement;
		if (menu && !target.closest('.menu')) closeMenu();
		// Clicking anywhere outside the grid deselects, except in places that edit the selection.
		if (selectedIds.length && !root?.contains(target) && !target.closest('[data-keeps-selection]'))
			onselect([]);
	}}
/>

<div
	class="grid tool-{tool}"
	style:--non-preferred="color-mix(in srgb, {NON_PREFERRED_COLOR} 75%, black)"
	class:sessions
	bind:this={root}
	class:dragging={dragCursor}
	style:--drag-cursor={dragCursor}
	{@attach wheelZoom}
>
	<div class="frame">
		<div class="days">
			<!-- Down to the track's first row, below its top border. -->
			<div style:height="{HEADER_H + TRACK_BORDER / 2}px"></div>
			{#each DAYS as d (d)}
				<div class="day" style:height="{ROW_H}px">{DAY_SHORT[d]}</div>
			{/each}
		</div>
		<div
			class="viewport"
			bind:this={scroller}
			bind:clientWidth={viewportW}
			bind:clientHeight={viewportH}
			{onscroll}
		>
			<div class="canvas" style:width="{canvasW}px">
				<div class="hours" style:height="{HEADER_H}px">
					{#each HOURS as h (h)}
						<span class="hour" style:left="{pct(h)}%">{formatTime(h)}</span>
					{/each}
				</div>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="track"
					bind:this={track}
					style:height="{ROW_H * 5}px"
					{onpointerdown}
					{onpointermove}
					{onpointerup}
					onpointercancel={() => (drag = null)}
					onpointerleave={() => (tip = null)}
					{oncontextmenu}
					{ondblclick}
				>
					{#each DAYS as d (d)}
						<div class="row" style:top="{d * ROW_H}px" style:height="{ROW_H}px"></div>
					{/each}

					{#if background}
						{#each background as segs, d (d)}
							{#each segs as seg (seg.start)}
								<div
									class="bg"
									style:top="{d * ROW_H}px"
									style:height="{ROW_H}px"
									style:left="{pct(seg.start)}%"
									style:width="{pct(seg.end) - pct(seg.start)}%"
									style:background={shade(seg)}
								></div>
							{/each}
						{/each}
					{/if}

					{#each overlay as o (o.key)}
						<div
							class="overlay"
							class:busy={o.tier === 'busy'}
							style:--c={o.color}
							style:top="{o.startDay * ROW_H + PAD}px"
							style:height="{(o.endDay - o.startDay + 1) * ROW_H - 2 * PAD}px"
							style:left="{pct(o.start)}%"
							style:width="{pct(o.end) - pct(o.start)}%"
						>
							<span>{o.name}</span>
						</div>
					{/each}

					{#each shown as item (item.id)}
						{@const box = place(item)}
						{@const isSelected = selected.has(item.id) && !item.look}
						<div
							class="item {variant}"
							class:busy={item.tier === 'busy'}
							class:selected={isSelected || item.look === 'copy'}
							class:cornered={isSelected && editable && selectedIds.length === 1}
							class:copying={item.look === 'copy'}
							class:piece={item.look === 'piece'}
							class:removed={item.look === 'removed'}
							class:added={item.look === 'added'}
							class:conflict={!!item.conflict}
							class:non-preferred-conflict={item.conflict === 'nonPreferred'}
							class:muted={item.muted}
							data-item={item.id}
							style:--c={item.color}
							style:--fg={variant === 'session' ? textOn(item.color) : undefined}
							style:left="{pct(item.start)}%"
							style:width="{pct(item.end) - pct(item.start)}%"
							style:top="{box.top}px"
							style:height="{box.height}px"
							style:z-index={stack.get(item.id) ?? 2}
						>
							{#if editingId === item.id}
								<input
									class="label-input"
									aria-label="{noun} label"
									placeholder="Label"
									bind:value={editingText}
									onpointerdown={(e) => e.stopPropagation()}
									ondblclick={(e) => e.stopPropagation()}
									onkeydown={(e) => {
										e.stopPropagation();
										if (e.key === 'Enter') commitLabel();
										else if (e.key === 'Escape') editingId = null;
									}}
									onblur={commitLabel}
									{@attach focusOnMount}
								/>
							{/if}
							<div class="content" class:overflowing={hidden[item.id]} {@attach fit(item)}>
								<div class="label">
									{#if item.tier === 'busy'}<span class="tier-icon" title="Busy"
											><Ban size={12} /></span
										>{:else if item.tier === 'nonPreferred'}<span
											class="tier-icon"
											title="Non-preferred"><TriangleAlert size={12} /></span
										>{/if}
									{#if item.conflict}<TriangleAlert size={12} />{/if}
									{#each item.icons ?? [] as icon, i (i)}<PropertyIcon
											name={icon}
											size={12}
										/>{/each}
									{#if item.title}<strong>{item.title}</strong>{/if}
									<span>{formatRange(item.start, item.end)}</span>
								</div>
								{#if item.subtitle}<div class="sub">{item.subtitle}</div>{/if}
								{#each item.lines ?? [] as line, i (i)}
									<div class="line">
										<span class="name">{line.name}</span>{#if line.details.length}<span
												class="detail">{' · ' + line.details.join(' · ')}</span
											>{/if}
									</div>
								{/each}
							</div>
							{#if editable && !item.look}
								<!-- With several selected, only side edges resize (together); no vertical resizing. -->
								{#each isSelected && selectedIds.length > 1 ? SIDE_EDGES : EDGES as h (h)}
									<div class="handle h-{h}" data-handle={h} style:cursor={HANDLE_CURSOR[h]}></div>
								{/each}
								{#if isSelected}
									<!-- Several selected resize only sideways, so only the side knobs show. -->
									{#each selectedIds.length === 1 ? ['tl', 'tr', 'bl', 'br'] : ['l', 'r'] as c (c)}<span
											class="knob k-{c}"
										></span>{/each}
								{/if}
							{/if}
						</div>
					{/each}

					{#if ghost}
						<div
							class="ghost {ghost.kind}"
							style:top="{ghost.startDay * ROW_H + PAD}px"
							style:height="{(ghost.endDay - ghost.startDay + 1) * ROW_H - 2 * PAD}px"
							style:left="{pct(ghost.start)}%"
							style:width="{pct(ghost.end) - pct(ghost.start)}%"
						>
							<span>{formatRange(ghost.start, ghost.end)}</span>
						</div>
					{/if}

					{#if marquee}
						<div
							class="marquee"
							style:left="{marquee.left}px"
							style:top="{marquee.top}px"
							style:width="{marquee.width}px"
							style:height="{marquee.height}px"
						></div>
					{/if}
				</div>
			</div>
		</div>
	</div>

	{#if view}
		<MiniMap {view} {background} {items} {variant} onview={(v) => (view = v)} />
	{/if}

	{#if menu}
		<div
			class="menu"
			style:left="{menu.x}px"
			style:top="{menu.y}px"
			role="menu"
			tabindex="-1"
			onpointerleave={() => (menuHover = null)}
		>
			{#snippet entry(a: MenuEntry)}
				<button
					role="menuitem"
					class:danger={a.action === 'delete' || a.action === 'deleteAll'}
					disabled={!!a.disabled}
					title={a.disabled ?? ''}
					onpointerenter={() => (menuHover = a.disabled ? null : a.action)}
					onfocus={() => (menuHover = a.disabled ? null : a.action)}
					onclick={() => act(a.action)}
				>
					<a.icon size={14} />
					{a.label}
					{#if a.swatch}<span class="tier-swatch end" style:background={a.swatch}></span>{/if}
				</button>
				{#if a.disabled}<div class="why">{a.disabled}</div>{/if}
			{/snippet}
			{#each topActions as a (a.action)}{@render entry(a)}{/each}
			{#if windowActions}
				<div class="swatches" role="group" aria-label="Color">
					{#each PALETTE as c (c)}
						<button
							class="swatch"
							class:on={c === menuColor}
							style:background={c}
							aria-label="Color {c}"
							title="Color"
							onpointerenter={() => (colorHover = c)}
							onpointerleave={() => (colorHover = null)}
							onclick={() => pickColor(c)}
						></button>
					{/each}
				</div>
			{/if}
			{#if (topActions.length || windowActions) && restActions.length}<hr />{/if}
			{#each restActions as a (a.action)}{@render entry(a)}{/each}
		</div>
	{/if}

	{#if tip}
		<div class="tip" style:left="{tip.x}px" style:top="{tip.y}px">
			{#each tip.lines as line, i (i)}<div>{line}</div>{/each}
		</div>
	{/if}
</div>

<style>
	/* The grid fills the height it's given: the week above, the mini-map below, no vertical scroll. */
	.grid {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		user-select: none;
		--line: #e7e7ea;
		--line-strong: #d4d4d8;
	}
	/* Keep the dragged-thing's cursor no matter what the pointer passes over. */
	.grid.dragging,
	.grid.dragging :global(*) {
		cursor: var(--drag-cursor) !important;
	}
	.frame {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.days {
		width: 52px;
		flex: none;
	}
	/* Scrolls sideways when zoomed in; the mini-map is its scrollbar. */
	.viewport {
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: none;
	}
	.viewport::-webkit-scrollbar {
		display: none;
	}
	.hours {
		position: relative;
	}
	.hour {
		position: absolute;
		transform: translateX(-50%);
		font-size: 11px;
		color: var(--muted);
		top: 6px;
		white-space: nowrap;
	}
	.hour:first-child {
		transform: none;
	}
	.hour:last-child {
		transform: translateX(-100%);
	}
	.day {
		display: flex;
		align-items: center;
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
	}
	.track {
		position: relative;
		box-sizing: content-box;
		cursor: default;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		background:
			repeating-linear-gradient(
				to right,
				var(--line-strong) 0 1px,
				transparent 1px calc(100% / 10)
			),
			repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px calc(100% / 40)), white;
		touch-action: none;
	}
	.tool-draw .track,
	.tool-add .track,
	.tool-add .item {
		cursor: crosshair;
	}
	.tool-erase .track,
	.tool-erase .item {
		cursor: cell;
	}
	.row {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 1px solid var(--line-strong);
		pointer-events: none;
	}
	.row:first-child {
		border-top: none;
	}
	.outline {
		position: absolute;
		box-sizing: border-box;
		pointer-events: none;
		border: 2px dashed;
		border-radius: 4px;
	}
	.bg {
		position: absolute;
		pointer-events: none;
		opacity: 0.9;
	}
	/* Another Schedule's Window: faint, dashed and untouchable, named at the bottom so this Schedule's Windows can sit on top. */
	.overlay {
		position: absolute;
		box-sizing: border-box;
		pointer-events: none;
		z-index: 1;
		display: flex;
		align-items: flex-end;
		overflow: hidden;
		border: 1px dashed color-mix(in srgb, var(--c) 55%, white);
		border-radius: 5px;
		background: color-mix(in srgb, var(--c) 8%, white);
		font-size: 11px;
		color: color-mix(in srgb, var(--c) 45%, #6b7079);
		opacity: 0.85;
	}
	.overlay.busy {
		background: repeating-linear-gradient(
			45deg,
			color-mix(in srgb, var(--c) 11%, white) 0 6px,
			color-mix(in srgb, var(--c) 4%, white) 6px 12px
		);
	}
	.overlay span {
		padding: 1px 5px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		opacity: 0.85;
	}
	.item {
		position: absolute;
		box-sizing: border-box;
		border-radius: 5px;
		font-size: 11px;
		line-height: 1.3;
		cursor: grab;
	}
	/* A squished block keeps everything: what doesn't fit scrolls inside it. */
	.content {
		position: absolute;
		inset: 0;
		padding: 3px 6px;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	.item.window {
		background: color-mix(in srgb, var(--c) 24%, white);
		border: 1px solid color-mix(in srgb, var(--c) 60%, white);
		border-left: 4px solid var(--c);
		color: #1f2328;
	}
	/* Busy Windows are striped in their own color, everywhere they're drawn. */
	.item.window.busy {
		background: repeating-linear-gradient(
			45deg,
			color-mix(in srgb, var(--c) 34%, white) 0 6px,
			color-mix(in srgb, var(--c) 16%, white) 6px 12px
		);
	}
	.label-input {
		position: absolute;
		inset: 2px 2px auto 2px;
		z-index: 4;
		font: inherit;
		font-weight: 600;
		padding: 2px 4px;
		border: 1px solid var(--c);
		border-radius: 4px;
		background: white;
		min-width: 60px;
	}
	/* A Session is its Provider's color through and through. */
	.item.session {
		background: var(--c);
		border: 1px solid color-mix(in srgb, var(--c) 75%, black);
		/* Keeps the 4px left border the corner knobs are placed against. */
		border-left: 4px solid color-mix(in srgb, var(--c) 75%, black);
		color: var(--fg, white);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}
	.item.selected {
		box-shadow:
			0 0 0 2px white,
			0 0 0 4px var(--c);
	}
	.item.session.selected {
		box-shadow:
			0 0 0 2px white,
			0 0 0 4px var(--c);
	}
	/*
	 * With corner knobs showing, the ring is square so it runs straight into
	 * them; it's drawn by a pseudo-element because a box-shadow follows the
	 * block's rounded corners. Offsets match the knobs': 4px of border on the
	 * left, 1px elsewhere, then the 2px gap and 2px ring.
	 */
	.item.cornered {
		box-shadow: none;
	}
	.item.cornered::before {
		content: '';
		position: absolute;
		inset: -5px -5px -5px -8px;
		border: 2px solid var(--c);
		box-shadow: inset 0 0 0 2px white;
		pointer-events: none;
	}
	.item.session.cornered::before {
		border-color: var(--c);
	}
	.item.copying {
		opacity: 0.75;
		z-index: 1000 !important;
	}
	/* Right-click preview: the pieces an action would leave, over a ghost of what goes away. */
	.item.piece {
		outline: 2px dashed var(--c);
		outline-offset: 1px;
		pointer-events: none;
	}
	.item.session.piece {
		outline-color: var(--c);
	}
	.item.removed {
		background: rgb(229 72 77 / 0.08) !important;
		border: 2px dashed #e5484d !important;
		color: #c62a2f !important;
		pointer-events: none;
		z-index: 1 !important;
	}
	/* Merge preview: time the merge fills in that no selected block covered. */
	.item.added {
		background: repeating-linear-gradient(
			135deg,
			rgb(37 99 235 / 0.22) 0 6px,
			rgb(37 99 235 / 0.08) 6px 12px
		) !important;
		border: 2px dashed var(--accent) !important;
		color: var(--accent-strong);
		pointer-events: none;
		z-index: 1002 !important;
	}
	.item.conflict {
		outline: 2px dashed #e5484d;
		outline-offset: 1px;
	}
	.item.non-preferred-conflict {
		outline-color: var(--non-preferred);
	}
	.item.muted:not(.selected) {
		opacity: 0.5;
	}
	.label {
		display: flex;
		gap: 4px;
		align-items: center;
		white-space: nowrap;
	}
	.label span:not(.tier-swatch) {
		opacity: 0.75;
	}
	/* Icons keep their size however narrow the block. */
	.label :global(svg) {
		flex: none;
	}
	/* Sessions wrap rather than cut anything off. */
	.session .label {
		flex-wrap: wrap;
		white-space: normal;
		column-gap: 3px;
		row-gap: 0;
	}
	.session .label strong {
		overflow-wrap: anywhere;
	}
	.session .label span {
		white-space: nowrap;
	}
	.session .sub {
		white-space: normal !important;
		overflow-wrap: anywhere;
	}
	.session .content {
		padding: 3px 4px;
	}
	.line {
		overflow-wrap: anywhere;
	}
	.line .detail {
		opacity: 0.75;
	}
	.sub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		opacity: 0.85;
	}
	/* Grab zones straddle the edge, so they reach just outside the block too. */
	.handle {
		position: absolute;
		z-index: 1;
	}
	.h-l,
	.h-r {
		top: 6px;
		bottom: 6px;
		width: 12px;
	}
	.h-l {
		left: -7px;
	}
	.h-r {
		right: -7px;
	}
	.h-t,
	.h-b {
		left: 6px;
		right: 6px;
		height: 12px;
	}
	.h-t {
		top: -7px;
	}
	.h-b {
		bottom: -7px;
	}
	.h-tl,
	.h-tr,
	.h-bl,
	.h-br {
		width: 16px;
		height: 16px;
		z-index: 2;
	}
	.h-tl {
		left: -8px;
		top: -8px;
	}
	.h-tr {
		right: -8px;
		top: -8px;
	}
	.h-bl {
		left: -8px;
		bottom: -8px;
	}
	.h-br {
		right: -8px;
		bottom: -8px;
	}
	.knob {
		position: absolute;
		width: 8px;
		height: 8px;
		background: white;
		border: 2px solid var(--c);
		border-radius: 2px;
		box-sizing: border-box;
		pointer-events: none;
		z-index: 3;
	}
	.session .knob {
		border-color: var(--c);
	}
	/*
	 * Knobs sit centred on the corners of the selection ring (2px gap + 2px ring
	 * outside the border). Offsets are from the padding edge, so they include
	 * each side's border: 4px on the left, 1px elsewhere.
	 */
	.k-tl {
		left: -11px;
		top: -8px;
	}
	.k-tr {
		right: -8px;
		top: -8px;
	}
	.k-bl {
		left: -11px;
		bottom: -8px;
	}
	.k-br {
		right: -8px;
		bottom: -8px;
	}
	.k-l,
	.k-r {
		width: 6px;
		height: 14px;
		top: calc(50% - 7px);
		border-radius: 3px;
	}
	.k-l {
		left: -10px;
	}
	.k-r {
		right: -7px;
	}
	.marquee {
		position: fixed;
		z-index: 1001;
		pointer-events: none;
		background: rgb(37 99 235 / 0.08);
		border: 1px solid rgb(37 99 235 / 0.7);
	}
	.ghost {
		position: absolute;
		border-radius: 5px;
		pointer-events: none;
		z-index: 1001;
		font-size: 11px;
		padding: 3px 6px;
		box-sizing: border-box;
	}
	.ghost.create {
		background: rgb(0 144 255 / 0.15);
		border: 2px solid #0090ff;
	}
	.ghost.erase {
		background: rgb(229 72 77 / 0.12);
		border: 2px dashed #e5484d;
	}
	.menu {
		position: fixed;
		z-index: 1003;
		background: white;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.14);
		padding: 4px;
		display: flex;
		flex-direction: column;
		min-width: 180px;
	}
	.menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		border: none;
		background: none;
		text-align: left;
		padding: 7px 10px;
		border-radius: 5px;
		font-size: 13px;
		cursor: pointer;
	}
	.menu button:hover {
		background: #f2f2f4;
	}
	.menu button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.menu button:disabled:hover {
		background: none;
	}
	.menu .why {
		font-size: 11px;
		color: var(--muted);
		padding: 0 10px 6px 32px;
		max-width: 200px;
	}
	.menu .danger {
		color: #c62a2f;
	}
	.menu .swatches {
		display: grid;
		grid-template-columns: repeat(6, 22px);
		gap: 5px;
		padding: 4px 10px 6px;
	}
	.menu hr {
		border: none;
		border-top: 1px solid var(--line);
		margin: 4px 0;
	}
	.tier-icon {
		display: inline-flex;
		flex: none;
		color: color-mix(in srgb, var(--c) 70%, black);
	}
	.tier-swatch {
		display: inline-block;
		flex: none;
		width: 11px;
		height: 11px;
		border-radius: 3px;
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15);
		vertical-align: -1px;
	}
	.tier-swatch.end {
		margin-left: auto;
		width: 14px;
		height: 14px;
	}
	.menu .swatch {
		width: 22px;
		height: 22px;
		padding: 0;
		border-radius: 5px;
	}
	.menu .swatch:hover {
		outline: 2px solid #1f2328;
		outline-offset: 1px;
	}
	.menu .swatch.on {
		outline: 2px solid #1f2328;
		outline-offset: 1px;
	}
	.tip {
		position: fixed;
		z-index: 1002;
		pointer-events: none;
		background: #1f2328;
		color: white;
		font-size: 12px;
		padding: 6px 8px;
		border-radius: 6px;
		max-width: 320px;
		line-height: 1.45;
	}
</style>
