import { describe, expect, it } from 'vitest';
import {
	commonFreeTime,
	conflictLevel,
	freeTime,
	plannerLayers,
	resolveStudent,
	sessionConflicts,
	stackDays
} from './freeTime';
import { GRID_END, GRID_START } from './time';
import type { AppData, Schedule, Session, Student } from './types';

const timmy: Student = { id: 't', name: 'Timmy', values: { g: '4th' } };
const stacy: Student = { id: 's', name: 'Stacy', values: { g: '5th' } };

const schoolHours: Schedule = {
	id: 'school',
	name: 'School Hours',
	color: '#000',
	protected: false,
	audience: { kind: 'everyone', conditions: [] },
	windows: [
		{ id: 'w1', startDay: 0, endDay: 4, start: GRID_START, end: 540, tier: 'busy' },
		{ id: 'w1b', startDay: 0, endDay: 4, start: 855, end: GRID_END, tier: 'busy' }
	]
};

const recess4: Schedule = {
	id: 'recess4',
	name: '4th Grade Recess',
	color: '#000',
	protected: false,
	audience: { kind: 'conditions', conditions: [{ propertyId: 'g', op: 'anyOf', values: ['4th'] }] },
	windows: [{ id: 'w2', startDay: 0, endDay: 4, start: 600, end: 645, tier: 'busy' }]
};

const data = (schedules: Schedule[], sessions: Session[] = []): AppData => ({
	properties: [],
	students: [timmy, stacy],
	schedules,
	sessions,
	providers: [],
	meId: null
});

describe('freeTime', () => {
	it('is the whole grid with no Schedules', () => {
		expect(freeTime(timmy, data([]), 0)).toEqual([[GRID_START, GRID_END]]);
	});

	it('is outside every Schedule that applies to the Student', () => {
		expect(freeTime(timmy, data([schoolHours]), 0)).toEqual([[540, 855]]);
		expect(freeTime(timmy, data([schoolHours, recess4]), 0)).toEqual([
			[540, 600],
			[645, 855]
		]);
		expect(freeTime(stacy, data([schoolHours, recess4]), 0)).toEqual([[540, 855]]);
	});

	it('adds back Protected Time over every Schedule', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			name: 'Speech block',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 500, end: 620, tier: 'busy' }]
		};
		expect(freeTime(timmy, data([schoolHours, recess4, speech]), 0)).toEqual([
			[500, 620],
			[645, 855]
		]);
		expect(freeTime(timmy, data([schoolHours, recess4, speech]), 1)).toEqual([
			[540, 600],
			[645, 855]
		]);
		// Only for the Students it applies to.
		expect(freeTime(stacy, data([schoolHours, speech]), 0)).toEqual([[540, 855]]);
	});

	it('never frees time taken by Sessions', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 645, tier: 'busy' }]
		};
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 600,
			end: 620,
			title: '',
			notes: '',
			studentIds: ['t'],
			providerIds: []
		};
		expect(freeTime(timmy, data([schoolHours, recess4, speech], [session]), 0)).toEqual([
			[540, 600],
			[620, 855]
		]);
	});

	it('removes the Student’s Sessions', () => {
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 700,
			end: 730,
			title: '',
			notes: '',
			studentIds: ['s'],
			providerIds: []
		};
		expect(freeTime(stacy, data([schoolHours], [session]), 0)).toEqual([
			[540, 700],
			[730, 855]
		]);
	});
});

describe('commonFreeTime', () => {
	it('is where every selected Student is free', () => {
		expect(commonFreeTime([timmy, stacy], data([schoolHours, recess4]), 0)).toEqual([
			[540, 600],
			[645, 855]
		]);
	});

	it('doesn’t free one Student’s time with another’s Protected Time', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: {
				kind: 'conditions',
				conditions: [{ propertyId: 'g', op: 'anyOf', values: ['5th'] }]
			},
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 630, tier: 'busy' }]
		};
		// Stacy's Protected Time says nothing about Timmy, who is at Recess at 10:00.
		expect(commonFreeTime([timmy, stacy], data([schoolHours, recess4, speech]), 0)).toEqual([
			[540, 600],
			[645, 855]
		]);
	});

	it('leaves out Non-preferred time', () => {
		const reading: Schedule = {
			...recess4,
			id: 'reading',
			audience: { kind: 'everyone', conditions: [] },
			windows: [{ id: 'r', startDay: 0, endDay: 0, start: 700, end: 760, tier: 'nonPreferred' }]
		};
		expect(commonFreeTime([timmy, stacy], data([schoolHours, reading]), 0)).toEqual([
			[540, 700],
			[760, 855]
		]);
	});
});

describe('resolveStudent', () => {
	const reading: Schedule = {
		...recess4,
		id: 'reading',
		windows: [{ id: 'r', startDay: 0, endDay: 0, start: 580, end: 700, tier: 'nonPreferred' }]
	};

	it('puts Busy over Non-preferred', () => {
		expect(resolveStudent(timmy, [recess4, reading], 0)).toEqual({
			busy: [[600, 645]],
			nonPreferred: [
				[580, 600],
				[645, 700]
			]
		});
	});

	it('puts Protected Time over both', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 590, end: 660, tier: 'busy' }]
		};
		expect(resolveStudent(timmy, [recess4, reading, speech], 0)).toEqual({
			busy: [],
			nonPreferred: [
				[580, 590],
				[660, 700]
			]
		});
	});

	it('counts overlapping Busy Schedules once', () => {
		const lunch: Schedule = {
			...recess4,
			id: 'lunch',
			windows: [{ id: 'l', startDay: 0, endDay: 0, start: 630, end: 660, tier: 'busy' }]
		};
		expect(resolveStudent(timmy, [recess4, lunch], 0).busy).toEqual([[600, 660]]);
	});
});

describe('plannerLayers', () => {
	it('counts each Student once however many Schedules overlap', () => {
		const lunch: Schedule = {
			...recess4,
			id: 'lunch',
			audience: { kind: 'everyone', conditions: [] },
			windows: [{ id: 'l', startDay: 0, endDay: 4, start: 630, end: 660, tier: 'busy' }]
		};
		expect(plannerLayers([timmy], [schoolHours, recess4, lunch], 0)).toEqual([
			{ start: GRID_START, end: 540, busy: 1, nonPreferred: 0 },
			{ start: 600, end: 660, busy: 1, nonPreferred: 0 },
			{ start: 855, end: GRID_END, busy: 1, nonPreferred: 0 }
		]);
	});

	it('counts how many selected Students are Busy or Non-preferred', () => {
		const reading: Schedule = {
			...recess4,
			id: 'reading',
			audience: { kind: 'everyone', conditions: [] },
			windows: [{ id: 'r', startDay: 0, endDay: 0, start: 620, end: 700, tier: 'nonPreferred' }]
		};
		expect(plannerLayers([timmy, stacy], [recess4, reading], 0)).toEqual([
			{ start: 600, end: 620, busy: 1, nonPreferred: 0 },
			{ start: 620, end: 645, busy: 1, nonPreferred: 1 },
			{ start: 645, end: 700, busy: 0, nonPreferred: 2 }
		]);
	});

	it('ignores Schedules that apply to none of the selected Students', () => {
		expect(plannerLayers([stacy], [recess4], 0)).toEqual([]);
	});

	it('frees time only for the Students with the Protected Time', () => {
		const ava: Student = { id: 'a', name: 'Ava', values: { g: '4th', sp: true } };
		const ben: Student = { id: 'b', name: 'Ben', values: { g: '4th' } };
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: { kind: 'conditions', conditions: [{ propertyId: 'sp', op: 'checked' }] },
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 630, tier: 'busy' }]
		};
		expect(plannerLayers([ava], [recess4, speech], 0)).toEqual([
			{ start: 630, end: 645, busy: 1, nonPreferred: 0 }
		]);
		expect(plannerLayers([ava, ben], [recess4, speech], 0)).toEqual([
			{ start: 600, end: 630, busy: 1, nonPreferred: 0 },
			{ start: 630, end: 645, busy: 2, nonPreferred: 0 }
		]);
	});
});

describe('sessionConflicts', () => {
	it('flags Students whose Free Time the Session leaves', () => {
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 1,
			start: 630,
			end: 660,
			title: '',
			notes: '',
			studentIds: ['t', 's'],
			providerIds: []
		};
		const conflicts = sessionConflicts(session, data([schoolHours, recess4], [session]));
		expect(conflicts.map((c) => [c.studentId, c.day, c.blockers.map((b) => b.label)])).toEqual([
			['t', 0, ['4th Grade Recess']],
			['t', 1, ['4th Grade Recess']]
		]);
	});

	it('is Non-preferred when only Non-preferred time is covered', () => {
		const reading: Schedule = {
			...recess4,
			id: 'reading',
			name: 'Reading',
			windows: [{ id: 'r', startDay: 0, endDay: 0, start: 700, end: 760, tier: 'nonPreferred' }]
		};
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 700,
			end: 730,
			title: '',
			notes: '',
			studentIds: ['t'],
			providerIds: []
		};
		const all = data([schoolHours, recess4, reading], [session]);
		expect(sessionConflicts(session, all)).toEqual([
			{
				studentId: 't',
				day: 0,
				blockers: [{ label: 'Reading', kind: 'schedule', id: 'reading', level: 'nonPreferred' }]
			}
		]);
		expect(conflictLevel(session, all)).toBe('nonPreferred');
		expect(conflictLevel({ ...session, start: 620 }, all)).toBe('busy');
		expect(conflictLevel({ ...session, start: 760, end: 790 }, all)).toBeNull();
	});
});

describe('sessionConflicts with Protected Time', () => {
	it('doesn’t flag Schedules that Protected Time overrides', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 4, start: 600, end: 645, tier: 'busy' }]
		};
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 600,
			end: 630,
			title: '',
			notes: '',
			studentIds: ['t'],
			providerIds: []
		};
		expect(sessionConflicts(session, data([schoolHours, recess4, speech], [session]))).toEqual([]);
	});

	it('frees only the Students whose Protected Time it is', () => {
		// Stacy's Protected Time doesn't cover Timmy's Recess for a Session they share.
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: {
				kind: 'conditions',
				conditions: [{ propertyId: 'g', op: 'anyOf', values: ['5th'] }]
			},
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 645, tier: 'busy' }]
		};
		const group: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 600,
			end: 630,
			title: '',
			notes: '',
			studentIds: ['t', 's'],
			providerIds: []
		};
		expect(sessionConflicts(group, data([schoolHours, recess4, speech], [group]))).toEqual([
			{
				studentId: 't',
				day: 0,
				blockers: [{ label: '4th Grade Recess', kind: 'schedule', id: 'recess4', level: 'busy' }]
			}
		]);
	});

	it('still flags other Sessions inside Protected Time', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 645, tier: 'busy' }]
		};
		const group: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 600,
			end: 630,
			title: '',
			notes: '',
			studentIds: ['t'],
			providerIds: []
		};
		const other: Session = { ...group, id: 'y', title: 'Reading' };
		expect(sessionConflicts(group, data([schoolHours, recess4, speech], [group, other]))).toEqual([
			{
				studentId: 't',
				day: 0,
				blockers: [{ label: 'Reading', kind: 'session', id: 'y', level: 'busy' }]
			}
		]);
	});
});

describe('stackDays', () => {
	it('stacks the same time on consecutive days into one block', () => {
		expect(
			stackDays([
				[[600, 630]],
				[[600, 630]],
				[],
				[
					[600, 630],
					[700, 720]
				],
				[[600, 630]]
			])
		).toEqual([
			{ startDay: 0, endDay: 1, start: 600, end: 630 },
			{ startDay: 3, endDay: 4, start: 600, end: 630 },
			{ startDay: 3, endDay: 3, start: 700, end: 720 }
		]);
	});
});
