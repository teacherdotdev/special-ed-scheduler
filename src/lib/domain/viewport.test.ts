import { describe, expect, it } from 'vitest';
import {
	centerOn,
	clampView,
	dayWidth,
	MIN_SPAN,
	moveEdge,
	panTo,
	WHOLE_DAY_VIEW,
	zoomAbout
} from './viewport';

// The grid runs 7:00 (420) to 17:00 (1020).

describe('clampView', () => {
	it('keeps the span between an hour and the whole day', () => {
		expect(clampView({ start: 600, end: 610 })).toEqual({ start: 600, end: 660 });
		expect(clampView({ start: 300, end: 1200 })).toEqual(WHOLE_DAY_VIEW);
	});

	it('slides a view back inside the day', () => {
		expect(clampView({ start: 960, end: 1080 })).toEqual({ start: 900, end: 1020 });
		expect(clampView({ start: 360, end: 480 })).toEqual({ start: 420, end: 540 });
	});
});

describe('zoomAbout', () => {
	it('keeps the anchor minute at the same place across the width', () => {
		const view = { start: 480, end: 720 };
		const next = zoomAbout(view, 0.5, 540);
		expect(next).toEqual({ start: 510, end: 630 });
		const at = (v: typeof view, m: number) => (m - v.start) / (v.end - v.start);
		expect(at(next, 540)).toBeCloseTo(at(view, 540));
	});

	it('stops at an hour and at the whole day', () => {
		expect(zoomAbout({ start: 600, end: 660 }, 0.5, 630)).toEqual({ start: 600, end: 660 });
		expect(zoomAbout({ start: 480, end: 900 }, 4, 600)).toEqual(WHOLE_DAY_VIEW);
	});
});

describe('panTo and centerOn', () => {
	it('move the view without changing its span', () => {
		expect(panTo({ start: 480, end: 600 }, 700)).toEqual({ start: 700, end: 820 });
		expect(panTo({ start: 480, end: 600 }, 1000)).toEqual({ start: 900, end: 1020 });
		expect(centerOn({ start: 480, end: 600 }, 720)).toEqual({ start: 660, end: 780 });
	});
});

describe('moveEdge', () => {
	it('resizes from one edge, keeping at least an hour', () => {
		expect(moveEdge({ start: 480, end: 720 }, 'start', 600)).toEqual({ start: 600, end: 720 });
		expect(moveEdge({ start: 480, end: 720 }, 'start', 700)).toEqual({
			start: 720 - MIN_SPAN,
			end: 720
		});
		expect(moveEdge({ start: 480, end: 720 }, 'end', 2000)).toEqual({ start: 480, end: 1020 });
	});
});

describe('dayWidth', () => {
	it('scales the whole day to the zoom', () => {
		expect(dayWidth(WHOLE_DAY_VIEW, 800)).toBe(800);
		expect(dayWidth({ start: 480, end: 600 }, 800)).toBe(4000);
	});
});
