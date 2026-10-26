import { describe, expect, it } from 'vitest';
import { freeTime } from './freeTime';
import { intersect, subtract, union, type Interval } from './intervals';
import {
	dropEmptyValues,
	migrateData,
	migrateProperties,
	migrateSchedules,
	repairSpans
} from './migrate';
import { GRID_END, GRID_START } from './time';
import type { AppData, Day, Property, Schedule, Student, Window } from './types';

describe('repairSpans', () => {
	it('gives repeated Window ids fresh ones and drops display fields', () => {
		const data = {
			properties: [],
			students: [],
			sessions: [],
			schedules: [
				{
					id: 's',
					name: 'School Hours',
					color: '#000',
					mode: 'allow',
					audience: { kind: 'everyone', conditions: [] },
					windows: [
						{ id: 'w', startDay: 0, endDay: 0, start: 480, end: 655 },
						{ id: 'w', startDay: 0, endDay: 0, start: 665, end: 840, color: '#978365' }
					]
				}
			]
		} as unknown as AppData;
		let n = 0;
		repairSpans(data, () => `fresh${++n}`);
		expect(data.schedules[0].windows).toEqual([
			{ id: 'w', startDay: 0, endDay: 0, start: 480, end: 655 },
			{ id: 'fresh1', startDay: 0, endDay: 0, start: 665, end: 840 }
		]);
	});
});

describe('dropEmptyValues', () => {
	it('leaves a Multi-select with no Options unset', () => {
		const students = [{ id: 'a', name: 'Ava', values: { sv: [' ', ''], g: '4th', ot: ['OT'] } }];
		dropEmptyValues(students);
		expect(students[0].values).toEqual({ g: '4th', ot: ['OT'] });
	});
});

describe('migrateProperties', () => {
	const base = { id: 'p', name: 'Room', options: [], icon: 'tag', showInSessions: false };

	it('reads the old Text type as Select and keeps the new Text type', () => {
		const [legacy, text] = migrateProperties([
			{ ...base, type: 'text' as Property['type'] },
			{ ...base, type: 'freeText' }
		]);
		expect(legacy.type).toBe('select');
		expect(text.type).toBe('freeText');
	});
});

/** Free Time as it was worked out before Allow and Deny were retired. */
function legacyFreeTime(schedules: (Schedule & { mode: string })[], day: Day): Interval[] {
	const on = (s: Schedule) =>
		union(
			s.windows
				.filter((w) => w.startDay <= day && day <= w.endDay)
				.map((w) => [w.start, w.end] as Interval)
		);
	let free: Interval[] = [[GRID_START, GRID_END]];
	for (const s of schedules.filter((s) => s.mode === 'allow')) free = intersect(free, on(s));
	return subtract(free, union(...schedules.filter((s) => s.mode === 'deny').map(on)));
}

describe('migrateSchedules', () => {
	const everyone = { kind: 'everyone' as const, conditions: [] };
	const legacy = (id: string, mode: string, windows: [number, number, number, number][]) =>
		({
			id,
			name: id,
			color: '#000',
			mode,
			audience: everyone,
			windows: windows.map(([startDay, endDay, start, end], i) => ({
				id: `${id}${i}`,
				startDay,
				endDay,
				start,
				end
			}))
		}) as unknown as Schedule & { mode: string };
	const ava: Student = { id: 'a', name: 'Ava', values: {} };

	const cases = {
		'an Allow for Everyone': [legacy('school', 'allow', [[0, 4, 540, 855]])],
		'several Allows intersecting': [
			legacy('school', 'allow', [[0, 4, 540, 855]]),
			legacy('building', 'allow', [
				[0, 1, 480, 600],
				[3, 3, 700, 900]
			])
		],
		'an Allow and a Deny': [
			legacy('school', 'allow', [
				[0, 3, 540, 855],
				[4, 4, 540, 720]
			]),
			legacy('recess', 'deny', [[0, 4, 600, 645]])
		]
	};

	for (const [name, schedules] of Object.entries(cases)) {
		it(`keeps Free Time the same for ${name}`, () => {
			let n = 0;
			const migrated = migrateSchedules(structuredClone(schedules), () => `n${++n}`);
			for (const day of [0, 1, 2, 3, 4] as Day[])
				expect(freeTime(ava, { schedules: migrated, sessions: [] }, day)).toEqual(
					legacyFreeTime(schedules, day)
				);
		});
	}

	it('inverts an Allow Schedule, keeping its name and joining identical days', () => {
		let n = 0;
		const [s] = migrateSchedules(
			[legacy('School Hours', 'availability', [[0, 4, 540, 855]])],
			() => `n${++n}`
		);
		expect(s).not.toHaveProperty('mode');
		expect(s.name).toBe('School Hours');
		expect(s.kind).toBe('busy');
		expect(s.windows).toEqual([
			{ id: 'n1', startDay: 0, endDay: 4, start: GRID_START, end: 540 },
			{ id: 'n2', startDay: 0, endDay: 4, start: 855, end: GRID_END }
		]);
	});

	it('keeps Deny and Blocking Schedules as they are', () => {
		const [deny, blocking] = migrateSchedules([
			legacy('recess', 'deny', [[0, 4, 600, 645]]),
			legacy('lunch', 'blocking', [[0, 4, 660, 690]])
		]);
		expect(deny.windows).toEqual([{ id: 'recess0', startDay: 0, endDay: 4, start: 600, end: 645 }]);
		expect(blocking.kind).toBe('busy');
		expect(blocking).not.toHaveProperty('mode');
	});

	it('gives each Schedule a kind from the old Protected flag and Window tiers', () => {
		const tiered = (tiers: string[]) =>
			tiers.map((tier, i) => ({ id: `w${i}`, startDay: 0, endDay: 0, start: 600, end: 645, tier }));
		const base = legacy('x', 'deny', []);
		const [plain, prot, nonPreferred, mixed, empty] = migrateSchedules([
			base,
			{ ...base, protected: true, windows: tiered(['nonPreferred']) },
			{ ...base, windows: tiered(['nonPreferred', 'nonPreferred']) },
			{ ...base, windows: tiered(['busy', 'nonPreferred']) },
			{ ...base, windows: [] }
		] as unknown as Schedule[]);
		expect([plain, prot, nonPreferred, mixed, empty].map((s) => s.kind)).toEqual([
			'busy',
			'protected',
			'nonPreferred',
			'busy',
			'busy'
		]);
		expect(prot).not.toHaveProperty('protected');
		expect(nonPreferred.windows.every((w) => !('tier' in w))).toBe(true);
	});

	it('keeps a kind already set', () => {
		const [s] = migrateSchedules([{ ...legacy('x', 'deny', []), kind: 'nonPreferred' }]);
		expect(s.kind).toBe('nonPreferred');
	});
});

describe('migrateData', () => {
	it('moves Providers off colors retired for low text contrast', () => {
		const data = migrateData({
			properties: [],
			students: [],
			schedules: [],
			sessions: [],
			providers: [
				{ id: 'p', name: 'Pat', color: '#e5484d', icon: 'user' },
				{ id: 'q', name: 'Quinn', color: '#0090ff', icon: 'user' }
			],
			meId: 'p'
		});
		expect(data.providers.map((p) => p.color)).toEqual(['#d34247', '#0090ff']);
	});
});
