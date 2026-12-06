import { describe, expect, it } from 'vitest';
import { columnsInView, shownColumns, withHidden, withMoved } from './views';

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
});
