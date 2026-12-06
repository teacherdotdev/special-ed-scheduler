import { describe, expect, it } from 'vitest';
import {
	columnsInView,
	dropSlot,
	neighbourOf,
	placementForSlot,
	shownColumns,
	withHidden,
	withMoved,
	withPlacedBeside
} from './views';
import { NAME_PROPERTY_ID } from './types';

const keys = ['grade', 'teacher', 'el', 'providers'];

describe('table views', () => {
	it('show every column in its usual order until the view says otherwise', () => {
		expect(shownColumns(keys, undefined)).toEqual(keys);
	});

	it('keep their order and hidden columns, adding new columns at the end', () => {
		const view = { order: ['el', 'grade', 'gone'], hidden: ['teacher'] };
		expect(columnsInView(keys, view)).toEqual([
			{ key: 'el', hidden: false },
			{ key: 'grade', hidden: false },
			{ key: 'teacher', hidden: true },
			{ key: 'providers', hidden: false }
		]);
		expect(shownColumns(keys, view)).toEqual(['el', 'grade', 'providers']);
	});

	it('hide and show a column without moving it', () => {
		const hidden = withHidden(keys, undefined, 'teacher', true);
		expect(hidden).toEqual({ order: keys, hidden: ['teacher'] });
		expect(withHidden(keys, hidden, 'teacher', false).hidden).toEqual([]);
	});

	it('move a column, keeping what’s hidden', () => {
		const view = withMoved(keys, { order: [], hidden: ['el'] }, 'providers', 0);
		expect(view).toEqual({ order: ['providers', 'grade', 'teacher', 'el'], hidden: ['el'] });
		expect(withMoved(keys, view, 'providers', 99).order).toEqual([
			'grade',
			'teacher',
			'el',
			'providers'
		]);
	});

	describe('from a column header', () => {
		it('find the shown column to either side, skipping hidden ones', () => {
			const view = { order: keys, hidden: ['teacher'] };
			expect(neighbourOf(keys, view, 'el', 'left')).toBe('grade');
			expect(neighbourOf(keys, view, 'grade', 'right')).toBe('el');
			expect(neighbourOf(keys, view, 'grade', 'left')).toBeNull();
			expect(neighbourOf(keys, view, 'providers', 'right')).toBeNull();
		});

		it('move a column past its shown neighbour, keeping hidden columns where they were', () => {
			const view = { order: keys, hidden: ['teacher'] };
			const left = withPlacedBeside(
				keys,
				view,
				'el',
				neighbourOf(keys, view, 'el', 'left')!,
				'left'
			);
			expect(left).toEqual({ order: ['el', 'grade', 'teacher', 'providers'], hidden: ['teacher'] });
			const right = withPlacedBeside(keys, view, 'grade', 'el', 'right');
			expect(shownColumns(keys, right)).toEqual(['el', 'grade', 'providers']);
		});

		it('place a new Property beside the column it was inserted from', () => {
			const withNew = [...keys.slice(0, 3), 'new', 'providers'];
			const view = { order: ['providers', 'grade', 'teacher', 'el'], hidden: [] };
			expect(
				shownColumns(withNew, withPlacedBeside(withNew, view, 'new', 'providers', 'right'))
			).toEqual(['providers', 'new', 'grade', 'teacher', 'el']);
			expect(
				shownColumns(withNew, withPlacedBeside(withNew, view, 'new', 'grade', 'left'))
			).toEqual(['providers', 'new', 'grade', 'teacher', 'el']);
		});

		it('put a column first when it goes to the right of Name', () => {
			const view = withPlacedBeside(keys, undefined, 'el', NAME_PROPERTY_ID, 'right');
			expect(shownColumns(keys, view)).toEqual(['el', 'grade', 'teacher', 'providers']);
		});
	});

	describe('dragging a header', () => {
		// Three shown columns, 100px wide each, starting at x = 200 (after Name).
		const edges = [
			{ left: 200, right: 300 },
			{ left: 300, right: 400 },
			{ left: 400, right: 500 }
		];

		it('drop into the gap nearest the pointer', () => {
			expect(dropSlot(edges, 150)).toBe(0);
			expect(dropSlot(edges, 240)).toBe(0);
			expect(dropSlot(edges, 260)).toBe(1);
			expect(dropSlot(edges, 449)).toBe(2);
			expect(dropSlot(edges, 451)).toBe(3);
			expect(dropSlot(edges, 900)).toBe(3);
		});

		it('turn a gap into a place beside a shown column', () => {
			const shown = ['grade', 'teacher', 'el'];
			expect(placementForSlot(shown, 'el', 0)).toEqual({ beside: 'grade', side: 'left' });
			expect(placementForSlot(shown, 'grade', 3)).toEqual({ beside: 'el', side: 'right' });
			expect(placementForSlot(shown, 'grade', 2)).toEqual({ beside: 'el', side: 'left' });
		});

		it('do nothing when dropped back where it started', () => {
			const shown = ['grade', 'teacher', 'el'];
			expect(placementForSlot(shown, 'teacher', 1)).toBeNull();
			expect(placementForSlot(shown, 'teacher', 2)).toBeNull();
		});

		it('move only the dragged column, so hidden ones keep their place', () => {
			const view = { order: keys, hidden: ['teacher'] };
			const shown = shownColumns(keys, view); // grade, el, providers
			const place = placementForSlot(shown, 'providers', 1)!;
			const next = withPlacedBeside(keys, view, 'providers', place.beside, place.side);
			expect(next).toEqual({
				order: ['grade', 'teacher', 'providers', 'el'],
				hidden: ['teacher']
			});
		});
	});
});
