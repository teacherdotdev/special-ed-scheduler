import type { TableView } from './types';

/**
 * A table's columns in the order its view shows them, each with whether it's
 * hidden. Columns the view doesn't know yet (a Property added since) follow,
 * in their usual order; ones that are gone are dropped.
 */
export function columnsInView(
	keys: string[],
	view: TableView | undefined
): { key: string; hidden: boolean }[] {
	const known = new Set(keys);
	const ordered = (view?.order ?? []).filter((k) => known.has(k));
	const rest = keys.filter((k) => !ordered.includes(k));
	const hidden = new Set(view?.hidden ?? []);
	return [...new Set([...ordered, ...rest])].map((key) => ({ key, hidden: hidden.has(key) }));
}

/** The keys of the columns a view shows, in order. */
export const shownColumns = (keys: string[], view: TableView | undefined): string[] =>
	columnsInView(keys, view)
		.filter((c) => !c.hidden)
		.map((c) => c.key);

/** The view with one column shown or hidden. */
export function withHidden(
	keys: string[],
	view: TableView | undefined,
	key: string,
	hide: boolean
): TableView {
	const columns = columnsInView(keys, view);
	return {
		order: columns.map((c) => c.key),
		hidden: columns.filter((c) => (c.key === key ? hide : c.hidden)).map((c) => c.key)
	};
}

/** The view with one column moved to a new position among all of its columns. */
export function withMoved(
	keys: string[],
	view: TableView | undefined,
	key: string,
	to: number
): TableView {
	const columns = columnsInView(keys, view);
	const from = columns.findIndex((c) => c.key === key);
	if (from < 0) return { order: columns.map((c) => c.key), hidden: [...(view?.hidden ?? [])] };
	const [moved] = columns.splice(from, 1);
	columns.splice(Math.max(0, Math.min(to, columns.length)), 0, moved);
	return {
		order: columns.map((c) => c.key),
		hidden: columns.filter((c) => c.hidden).map((c) => c.key)
	};
}

/** The shown column just left or right of one in a view, or null at the edge. Name doesn't count. */
export function neighbourOf(
	keys: string[],
	view: TableView | undefined,
	key: string,
	side: 'left' | 'right'
): string | null {
	const shown = shownColumns(keys, view);
	const i = shown.indexOf(key);
	if (i < 0) return null;
	return shown[side === 'left' ? i - 1 : i + 1] ?? null;
}

/**
 * The view with one column placed just left or right of another, as a header
 * menu's Move and Insert do. Right of Name (which isn't in the view) is first.
 */
export function withPlacedBeside(
	keys: string[],
	view: TableView | undefined,
	key: string,
	beside: string,
	side: 'left' | 'right'
): TableView {
	const columns = columnsInView(keys, view);
	const from = columns.findIndex((c) => c.key === key);
	if (from < 0) return { order: columns.map((c) => c.key), hidden: [...(view?.hidden ?? [])] };
	const [moved] = columns.splice(from, 1);
	const at = columns.findIndex((c) => c.key === beside);
	const to = at < 0 ? 0 : side === 'left' ? at : at + 1;
	columns.splice(to, 0, moved);
	return {
		order: columns.map((c) => c.key),
		hidden: columns.filter((c) => c.hidden).map((c) => c.key)
	};
}

/**
 * Which gap a dragged header would drop into: 0 is before the first shown
 * column, `edges.length` after the last. Each column's midpoint splits it
 * between the gaps on either side.
 */
export function dropSlot(edges: { left: number; right: number }[], x: number): number {
	const i = edges.findIndex((e) => x < (e.left + e.right) / 2);
	return i < 0 ? edges.length : i;
}

/**
 * Where dropping a column into a gap puts it, as a place beside a shown
 * column; null when that gap is either side of the column itself.
 */
export function placementForSlot(
	shown: string[],
	key: string,
	slot: number
): { beside: string; side: 'left' | 'right' } | null {
	const from = shown.indexOf(key);
	if (from < 0 || slot === from || slot === from + 1) return null;
	return slot < shown.length
		? { beside: shown[slot], side: 'left' }
		: { beside: shown[shown.length - 1], side: 'right' };
}
