import { describe, expect, it } from 'vitest';
import { commonFreeTime, freeTime, plannerLayers, sessionConflicts, stackDays } from './freeTime';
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
		{ id: 'w1', startDay: 0, endDay: 4, start: GRID_START, end: 540 },
		{ id: 'w1b', startDay: 0, endDay: 4, start: 855, end: GRID_END }
	]
};

const recess4: Schedule = {
	id: 'recess4',
	name: '4th Grade Recess',
	color: '#000',
	protected: false,
	audience: { kind: 'conditions', conditions: [{ propertyId: 'g', op: 'anyOf', values: ['4th'] }] },
	windows: [{ id: 'w2', startDay: 0, endDay: 4, start: 600, end: 645 }]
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
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 500, end: 620 }]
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
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 645 }]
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

	it('adds any selected Student’s Protected Time, less their Sessions', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: {
				kind: 'conditions',
				conditions: [{ propertyId: 'g', op: 'anyOf', values: ['5th'] }]
			},
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 630 }]
		};
		const session: Session = {
			id: 'x',
			startDay: 0,
			endDay: 0,
			start: 620,
			end: 630,
			title: '',
			notes: '',
			studentIds: ['t'],
			providerIds: []
		};
		// Timmy has Recess at 10:00 but Stacy's Protected Time frees it for the pair.
		expect(
			commonFreeTime([timmy, stacy], data([schoolHours, recess4, speech], [session]), 0)
		).toEqual([
			[540, 620],
			[645, 855]
		]);
	});
});

describe('plannerLayers', () => {
	it('marks each Schedule’s time, with overlaps listing both', () => {
		const lunch: Schedule = {
			...recess4,
			id: 'lunch',
			audience: { kind: 'everyone', conditions: [] },
			windows: [{ id: 'l', startDay: 0, endDay: 4, start: 630, end: 660 }]
		};
		expect(plannerLayers([timmy], [schoolHours, recess4, lunch], 0)).toEqual([
			{ start: GRID_START, end: 540, scheduleIds: ['school'] },
			{ start: 600, end: 630, scheduleIds: ['recess4'] },
			{ start: 630, end: 645, scheduleIds: ['recess4', 'lunch'] },
			{ start: 645, end: 660, scheduleIds: ['lunch'] },
			{ start: 855, end: GRID_END, scheduleIds: ['school'] }
		]);
	});

	it('ignores Schedules that apply to none of the selected Students', () => {
		expect(plannerLayers([stacy], [recess4], 0)).toEqual([]);
	});

	it('leaves a hole for the whole group wherever any selected Student is protected', () => {
		const ava: Student = { id: 'a', name: 'Ava', values: { g: '4th', sp: true } };
		const ben: Student = { id: 'b', name: 'Ben', values: { g: '4th' } };
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: { kind: 'conditions', conditions: [{ propertyId: 'sp', op: 'checked' }] },
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 630 }]
		};
		expect(plannerLayers([ava], [recess4, speech], 0)).toEqual([
			{ start: 630, end: 645, scheduleIds: ['recess4'] }
		]);
		expect(plannerLayers([ava, ben], [recess4, speech], 0)).toEqual([
			{ start: 630, end: 645, scheduleIds: ['recess4'] }
		]);
		expect(plannerLayers([ben], [recess4, speech], 0)).toEqual([
			{ start: 600, end: 645, scheduleIds: ['recess4'] }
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
});

describe('sessionConflicts with Protected Time', () => {
	it('doesn’t flag Schedules that Protected Time overrides', () => {
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			windows: [{ id: 'p', startDay: 0, endDay: 4, start: 600, end: 645 }]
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

	it('frees every Student in the Session from Schedules under any one’s Protected Time', () => {
		// Stacy's Protected Time covers Timmy's Recess for a Session they share.
		const speech: Schedule = {
			...recess4,
			id: 'speech',
			protected: true,
			audience: {
				kind: 'conditions',
				conditions: [{ propertyId: 'g', op: 'anyOf', values: ['5th'] }]
			},
			windows: [{ id: 'p', startDay: 0, endDay: 0, start: 600, end: 645 }]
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
		expect(sessionConflicts(group, data([schoolHours, recess4, speech], [group]))).toEqual([]);

		// Another Session for Timmy at the same time still conflicts.
		const other: Session = { ...group, id: 'y', title: 'Reading', studentIds: ['t'] };
		expect(sessionConflicts(group, data([schoolHours, recess4, speech], [group, other]))).toEqual([
			{ studentId: 't', day: 0, blockers: [{ label: 'Reading', kind: 'session', id: 'y' }] }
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
