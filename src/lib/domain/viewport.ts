import { GRID_END, GRID_START } from './time';
import type { Minute } from './types';

/** The stretch of the day a grid shows across its width, as zoomed and scrolled. */
export interface View {
	start: Minute;
	end: Minute;
}

/** Zoomed all the way in, a grid shows this much of the day. */
export const MIN_SPAN = 60;
const RANGE = GRID_END - GRID_START;

export const WHOLE_DAY_VIEW: View = { start: GRID_START, end: GRID_END };

/** Keep a view's span between an hour and the whole day, and the view inside the day. */
export function clampView(view: View): View {
	return place(view.start, view.end - view.start);
}

function place(start: Minute, span: number): View {
	const s = Math.min(RANGE, Math.max(MIN_SPAN, span));
	const at = Math.min(GRID_END - s, Math.max(GRID_START, start));
	return { start: at, end: at + s };
}

/** Zoom by a factor (below 1 zooms in) keeping the minute under the anchor where it is. */
export function zoomAbout(view: View, factor: number, anchor: Minute): View {
	const span = view.end - view.start;
	const next = Math.min(RANGE, Math.max(MIN_SPAN, span * factor));
	const at = Math.min(view.end, Math.max(view.start, anchor));
	return place(at - ((at - view.start) * next) / span, next);
}

/** The same span, moved to start at a minute. */
export function panTo(view: View, start: Minute): View {
	return place(start, view.end - view.start);
}

/** The same span, moved so a minute sits in the middle. */
export function centerOn(view: View, minute: Minute): View {
	return panTo(view, minute - (view.end - view.start) / 2);
}

/** Drag one edge of a view to a minute, the other edge staying put: zooms in or out. */
export function moveEdge(view: View, edge: 'start' | 'end', minute: Minute): View {
	if (edge === 'start') {
		const start = Math.min(view.end - MIN_SPAN, Math.max(GRID_START, minute));
		return { start, end: view.end };
	}
	const end = Math.max(view.start + MIN_SPAN, Math.min(GRID_END, minute));
	return { start: view.start, end };
}

/** How wide, in pixels, the whole day is drawn when a viewport this wide shows the view. */
export function dayWidth(view: View, viewportWidth: number): number {
	return (viewportWidth * RANGE) / (view.end - view.start);
}
