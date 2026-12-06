import { describe, expect, it } from 'vitest';
import {
	blockersFor,
	commonFreeTime,
	conflictLevel,
	freeTime,
	plannerLayers,
	resolveStudent,
	sessionConflicts
} from './freeTime';
import { GRID_END, GRID_START } from './time';
import type { AppData, Audience, Day, Schedule, Session, Student, Tier, Window } from './types';

const timmy: Student = { id: 't', name: 'Timmy', values: { g: '4th' } };
const stacy: Student = { id: 's', name: 'Stacy', values: { g: '5th' } };

const win = (
	id: string,
	[startDay, endDay]: [Day, Day],
	start: number,
	end: number,
	extra: Partial<Pick<Window, 'tier' | 'color' | 'label'>> = {}
): Window => ({
	id,
	startDay,
	endDay,
	start,
	end,
	tier: 'busy',
	color: '#000',
	label: '',
	...extra
});

const schoolHours: Schedule = {
	id: 'school',
	name: 'School Hours',
	audience: { kind: 'everyone', conditions: [] },
	windows: [win('w1', [0, 4], GRID_START, 540), win('w1b', [0, 4], 855, GRID_END)]
};

const fourth = {
	kind: 'conditions' as const,
	conditions: [{ propertyId: 'g', op: 'anyOf' as const, values: ['4th'] }]
};

const recess4: Schedule = {
	id: 'recess4',
	name: '4th Grade Recess',
	audience: fourth,
	windows: [win('w2', [0, 4], 600, 645)]
};

const schedule = (
	id: string,
	name: string,
	windows: Window[],
	audience: Audience = fourth
): Schedule => ({
	id,
	name,
	audience,
	windows
});

const everyone = { kind: 'everyone' as const, conditions: [] };

const session = (patch: Partial<Session>): Session => ({
	id: 'x',
	startDay: 0,
	endDay: 0,
	start: 600,
	end: 630,
	title: '',
	notes: '',
	studentIds: ['t'],
	providerIds: [],
	...patch
});

const data = (schedules: Schedule[], sessions: Session[] = []): AppData => ({
	properties: [],
	students: [timmy, stacy],
	schedules,
	sessions,
	providers: [],
	folders: [],
	meId: null,
	views: {}
});

const np: { tier: Tier } = { tier: 'nonPreferred' };

describe('freeTime', () => {
	it('is the whole grid with no Schedules', () => {
		expect(freeTime(timmy, data([]), 0)).toEqual([[GRID_START, GRID_END]]);
	});

	it('is outside every Window of every Schedule that applies to the Student', () => {
		expect(freeTime(timmy, data([schoolHours]), 0)).toEqual([[540, 855]]);
		expect(freeTime(timmy, data([schoolHours, recess4]), 0)).toEqual([
			[540, 600],
			[645, 855]
		]);
		expect(freeTime(stacy, data([schoolHours, recess4]), 0)).toEqual([[540, 855]]);
	});

	it('leaves out Busy and Non-preferred Windows of the same Schedule', () => {
		const specials = schedule('specials', 'Specials', [
			win('pe', [0, 0], 600, 645, { label: 'PE' }),
			win('lib', [0, 0], 700, 745, { ...np, label: 'Library' })
		]);
		expect(freeTime(timmy, data([schoolHours, specials]), 0)).toEqual([
			[540, 600],
			[645, 700],
			[745, 855]
		]);
	});

	it('removes the Student’s Sessions', () => {
		const s = session({ start: 700, end: 730, studentIds: ['s'] });
		expect(freeTime(stacy, data([schoolHours], [s]), 0)).toEqual([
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

	it('leaves out Non-preferred time', () => {
		const reading = schedule('reading', 'Reading', [win('r', [0, 0], 700, 760, np)], everyone);
		expect(commonFreeTime([timmy, stacy], data([schoolHours, reading]), 0)).toEqual([
			[540, 700],
			[760, 855]
		]);
	});
});

describe('resolveStudent', () => {
	const reading = schedule('reading', 'Reading', [win('r', [0, 0], 580, 700, np)]);

	it('puts Busy over Non-preferred', () => {
		expect(resolveStudent(timmy, [recess4, reading], 0)).toEqual({
			busy: [[600, 645]],
			nonPreferred: [
				[580, 600],
				[645, 700]
			]
		});
	});

	it('puts Busy over Non-preferred within one Schedule', () => {
		const specials = schedule('specials', 'Specials', [
			win('pe', [0, 0], 600, 645),
			win('lib', [0, 0], 630, 700, np)
		]);
		expect(resolveStudent(timmy, [specials], 0)).toEqual({
			busy: [[600, 645]],
			nonPreferred: [[645, 700]]
		});
	});

	it('counts overlapping Busy Windows once', () => {
		const lunch = schedule('lunch', 'Lunch', [win('l', [0, 0], 630, 660)]);
		expect(resolveStudent(timmy, [recess4, lunch], 0).busy).toEqual([[600, 660]]);
	});
});

describe('plannerLayers', () => {
	it('counts each Student once however many Windows overlap', () => {
		const lunch = schedule('lunch', 'Lunch', [win('l', [0, 4], 630, 660)], everyone);
		expect(plannerLayers([timmy], [schoolHours, recess4, lunch], 0)).toEqual([
			{ start: GRID_START, end: 540, busy: 1, nonPreferred: 0 },
			{ start: 600, end: 660, busy: 1, nonPreferred: 0 },
			{ start: 855, end: GRID_END, busy: 1, nonPreferred: 0 }
		]);
	});

	it('counts how many selected Students are Busy or Non-preferred', () => {
		const reading = schedule('reading', 'Reading', [win('r', [0, 0], 620, 700, np)], everyone);
		expect(plannerLayers([timmy, stacy], [recess4, reading], 0)).toEqual([
			{ start: 600, end: 620, busy: 1, nonPreferred: 0 },
			{ start: 620, end: 645, busy: 1, nonPreferred: 1 },
			{ start: 645, end: 700, busy: 0, nonPreferred: 2 }
		]);
	});

	it('ignores Schedules that apply to none of the selected Students', () => {
		expect(plannerLayers([stacy], [recess4], 0)).toEqual([]);
	});
});

describe('blockersFor', () => {
	it('names a labelled Window with its Schedule, and an unlabelled one by its Schedule', () => {
		const specials = schedule('specials', 'Specials', [
			win('art', [0, 0], 600, 645, { label: 'Art' }),
			win('lib', [0, 0], 600, 645, { ...np, label: 'Library' })
		]);
		expect(blockersFor(timmy, data([recess4, specials]), 0, [600, 630])).toEqual([
			{ label: '4th Grade Recess', kind: 'schedule', id: 'recess4', level: 'busy' },
			{ label: 'Art (Specials)', kind: 'schedule', id: 'specials', level: 'busy' },
			{ label: 'Library (Specials)', kind: 'schedule', id: 'specials', level: 'nonPreferred' }
		]);
	});
});

describe('sessionConflicts', () => {
	it('flags Students whose Free Time the Session leaves', () => {
		const s = session({ endDay: 1, start: 630, end: 660, studentIds: ['t', 's'] });
		const conflicts = sessionConflicts(s, data([schoolHours, recess4], [s]));
		expect(conflicts.map((c) => [c.studentId, c.day, c.blockers.map((b) => b.label)])).toEqual([
			['t', 0, ['4th Grade Recess']],
			['t', 1, ['4th Grade Recess']]
		]);
	});

	it('is Non-preferred when only Non-preferred time is covered', () => {
		const reading = schedule('reading', 'Reading', [win('r', [0, 0], 700, 760, np)]);
		const s = session({ start: 700, end: 730 });
		const all = data([schoolHours, recess4, reading], [s]);
		expect(sessionConflicts(s, all)).toEqual([
			{
				studentId: 't',
				day: 0,
				blockers: [{ label: 'Reading', kind: 'schedule', id: 'reading', level: 'nonPreferred' }]
			}
		]);
		expect(conflictLevel(s, all)).toBe('nonPreferred');
		expect(conflictLevel({ ...s, start: 620 }, all)).toBe('busy');
		expect(conflictLevel({ ...s, start: 760, end: 790 }, all)).toBeNull();
	});

	it('flags other Sessions of the same Student', () => {
		const s = session({});
		const other = session({ id: 'y', title: 'Reading', start: 540, end: 570 });
		const overlapping = { ...other, start: 600, end: 630 };
		expect(sessionConflicts(s, data([schoolHours], [s, other]))).toEqual([]);
		expect(sessionConflicts(s, data([schoolHours], [s, overlapping]))).toEqual([
			{
				studentId: 't',
				day: 0,
				blockers: [{ label: 'Reading', kind: 'session', id: 'y', level: 'busy' }]
			}
		]);
	});
});
