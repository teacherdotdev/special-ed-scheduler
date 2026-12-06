import { describe, expect, it } from 'vitest';
import { dayAgenda, normalBlocksToPrint, sessionRows, sessionsOnDay } from './printDay';
import type { Day, Schedule, Session, Student, Tier } from './types';

const session = (
	id: string,
	startDay: Day,
	endDay: Day,
	start: number,
	end: number,
	studentIds: string[] = []
): Session => ({
	id,
	startDay,
	endDay,
	start,
	end,
	title: id,
	notes: '',
	studentIds,
	providerIds: []
});

const students: Student[] = [
	{ id: 'k1', name: 'Ava', values: { g: 'K' } },
	{ id: 'k2', name: 'Ben', values: { g: 'K' } },
	{ id: 'f1', name: 'Lena', values: { g: '5th' } }
];

const block = (
	id: string,
	tier: Tier,
	start: number,
	end: number,
	startDay: Day = 0,
	endDay: Day = 4
) => ({
	id,
	startDay,
	endDay,
	start,
	end,
	tier,
	color: '#30a46c',
	label: id
});

const schedules: Schedule[] = [
	{
		id: 'lunchK',
		name: 'Lunch K',
		audience: { kind: 'conditions', conditions: [{ propertyId: 'g', op: 'anyOf', values: ['K'] }] },
		windows: [block('Lunch', 'normal', 660, 690), block('Recess', 'busy', 690, 710)]
	},
	{
		id: 'lunch5',
		name: 'Lunch 5',
		audience: {
			kind: 'conditions',
			conditions: [{ propertyId: 'g', op: 'anyOf', values: ['5th'] }]
		},
		windows: [block('Lunch 5th', 'normal', 720, 750, 1, 1)]
	}
];

describe('sessionsOnDay', () => {
	it('keeps the Sessions that cover the day, in time order', () => {
		const list = [
			session('b', 0, 4, 600, 630),
			session('a', 0, 0, 540, 570),
			session('c', 1, 2, 500, 530)
		];
		expect(sessionsOnDay(list, 0).map((s) => s.id)).toEqual(['a', 'b']);
		expect(sessionsOnDay(list, 2).map((s) => s.id)).toEqual(['c', 'b']);
		expect(sessionsOnDay(list, 3).map((s) => s.id)).toEqual(['b']);
	});
});

describe('sessionRows', () => {
	it('puts Sessions that overlap, even through another, side by side in one row', () => {
		const rows = sessionRows([
			session('a', 0, 0, 540, 600),
			session('b', 0, 0, 570, 630),
			session('c', 0, 0, 620, 660),
			session('d', 0, 0, 660, 690),
			session('e', 0, 0, 800, 830)
		]);
		expect(rows.map((r) => [r.start, r.end, r.sessions.map((s) => s.id)])).toEqual([
			[540, 660, ['a', 'b', 'c']],
			[660, 690, ['d']],
			[800, 830, ['e']]
		]);
	});

	it('has no rows without Sessions', () => {
		expect(sessionRows([])).toEqual([]);
	});
});

describe('normalBlocksToPrint', () => {
	it('keeps the day’s Normal Blocks that apply to a printed Student, naming only those', () => {
		const printed = [session('s', 0, 4, 540, 570, ['k1', 'f1'])];
		const monday = normalBlocksToPrint(printed, 0, students, schedules);
		expect(monday.map((n) => [n.name, n.studentIds])).toEqual([['Lunch', ['k1']]]);
		const tuesday = normalBlocksToPrint(printed, 1, students, schedules);
		expect(tuesday.map((n) => [n.name, n.studentIds])).toEqual([
			['Lunch', ['k1']],
			['Lunch 5th', ['f1']]
		]);
	});

	it('prints none when no printed Student has one', () => {
		const printed = [session('s', 0, 0, 540, 570, ['f1'])];
		expect(normalBlocksToPrint(printed, 0, students, schedules)).toEqual([]);
		expect(normalBlocksToPrint([], 0, students, schedules)).toEqual([]);
	});
});

describe('dayAgenda', () => {
	it('merges Session rows and Normal Blocks in time order, a Normal Block first on a tie', () => {
		const list = [
			session('late', 0, 0, 700, 730, ['k2']),
			session('early', 0, 0, 540, 570, ['k1']),
			session('noon', 0, 0, 660, 680, ['k1'])
		];
		const rows = dayAgenda(list, 0, students, schedules);
		expect(
			rows.map((r) =>
				r.kind === 'normal' ? `normal:${r.block.name}` : r.sessions.map((s) => s.id).join('+')
			)
		).toEqual(['early', 'normal:Lunch', 'noon', 'late']);
		const lunch = rows.find((r) => r.kind === 'normal');
		expect(lunch?.kind === 'normal' && lunch.block.studentIds).toEqual(['k1', 'k2']);
	});

	it('leaves Normal Blocks out when asked', () => {
		const list = [session('noon', 0, 0, 660, 680, ['k1'])];
		expect(dayAgenda(list, 0, students, []).map((r) => r.kind)).toEqual(['sessions']);
	});
});
