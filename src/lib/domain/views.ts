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
