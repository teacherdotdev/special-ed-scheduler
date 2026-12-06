import { describe, expect, it } from 'vitest';
import { freeTime } from './freeTime';
import { intersect, subtract, union, type Interval } from './intervals';
import {
	dropEmptyValues,
	migrateData,
	migrateProperties,
	migrateSchedules,
	protectedScheduleNames,
	repairSpans
} from './migrate';
import { GRID_END, GRID_START } from './time';
import type { AppData, Day, Property, Schedule, Student, Window } from './types';

describe('repairSpans', () => {
	const look = { tier: 'busy', color: '#30a46c', label: 'Lunch' };
	it('gives repeated Window ids fresh ones and drops fields Windows don’t have', () => {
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
						{ id: 'w', startDay: 0, endDay: 0, start: 480, end: 655, ...look },
						{ id: 'w', startDay: 0, endDay: 0, start: 665, end: 840, ...look, title: 'x' }
					]
				}
			]
		} as unknown as AppData;
		let n = 0;
		repairSpans(data, () => `fresh${++n}`);
		expect(data.schedules[0].windows).toEqual([
			{ id: 'w', startDay: 0, endDay: 0, start: 480, end: 655, ...look },
			{ id: 'fresh1', startDay: 0, endDay: 0, start: 665, end: 840, ...look }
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
	/** What a migrated Window of a legacy Schedule looks like besides its time. */
	const look = { tier: 'busy', color: '#000', label: '' };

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
		expect(s.windows).toEqual([
			{ ...look, id: 'n1', startDay: 0, endDay: 4, start: GRID_START, end: 540 },
			{ ...look, id: 'n2', startDay: 0, endDay: 4, start: 855, end: GRID_END }
		]);
	});

	it('keeps Deny and Blocking Schedules as they are', () => {
		const [deny, blocking] = migrateSchedules([
			legacy('recess', 'deny', [[0, 4, 600, 645]]),
			legacy('lunch', 'blocking', [[0, 4, 660, 690]])
		]);
		expect(deny.windows).toEqual([
			{ ...look, id: 'recess0', startDay: 0, endDay: 4, start: 600, end: 645 }
		]);
		expect(blocking.windows.map((w) => w.tier)).toEqual(['busy']);
		expect(blocking).not.toHaveProperty('mode');
	});

	const tiered = (tiers: string[]) =>
		tiers.map((tier, i) => ({ id: `w${i}`, startDay: 0, endDay: 0, start: 600, end: 645, tier }));

	it('drops Protected Time, whether a flag or a kind', () => {
		const base = legacy('x', 'deny', []);
		const schedules = [
			{ ...base, name: 'Speech block', protected: true },
			{ ...base, name: 'Iris’s block', kind: 'protected' },
			{ ...base, name: 'Recess', kind: 'busy' }
		] as unknown as Schedule[];
		expect(migrateSchedules(schedules).map((s) => s.name)).toEqual(['Recess']);
		expect(protectedScheduleNames(schedules)).toEqual(['Speech block', 'Iris’s block']);
		expect(protectedScheduleNames(undefined)).toEqual([]);
	});

	it('gives each Window its Schedule’s kind and color', () => {
		const base = legacy('x', 'deny', []);
		const [busy, nonPreferred] = migrateSchedules([
			{ ...base, kind: 'busy', color: '#30a46c', windows: tiered(['nonPreferred']) },
			{ ...base, kind: 'nonPreferred', windows: tiered(['busy', 'busy']) }
		] as unknown as Schedule[]);
		expect(busy.windows.map((w) => [w.tier, w.color, w.label])).toEqual([['busy', '#30a46c', '']]);
		expect(nonPreferred.windows.map((w) => w.tier)).toEqual(['nonPreferred', 'nonPreferred']);
		for (const s of [busy, nonPreferred]) {
			expect(s).not.toHaveProperty('kind');
			expect(s).not.toHaveProperty('color');
		}
	});

	it('keeps Normal Blocks Normal', () => {
		const [s] = migrateSchedules([
			{ ...legacy('x', 'deny', []), windows: tiered(['normal', 'busy']) }
		] as unknown as Schedule[]);
		expect(s.windows.map((w) => w.tier)).toEqual(['normal', 'busy']);
	});

	it('keeps the Window tiers of Schedules from before they had a kind', () => {
		const [s] = migrateSchedules([
			{ ...legacy('x', 'deny', []), windows: tiered(['busy', 'nonPreferred']) }
		] as unknown as Schedule[]);
		expect(s.windows.map((w) => w.tier)).toEqual(['busy', 'nonPreferred']);
	});

	it('moves retired colors on, and keeps Windows already migrated as they are', () => {
		const window = { id: 'w', startDay: 0, endDay: 0, start: 600, end: 645 } as const;
		const [old, current] = migrateSchedules([
			{ ...legacy('x', 'deny', []), color: '#e5484d', windows: [window] },
			{
				id: 'y',
				name: 'Specials',
				audience: everyone,
				windows: [{ ...window, tier: 'nonPreferred', color: '#6e56cf', label: 'Art' }]
			}
		] as unknown as Schedule[]);
		expect(old.windows[0].color).toBe('#d34247');
		expect(current.windows).toEqual([
			{ ...window, tier: 'nonPreferred', color: '#6e56cf', label: 'Art' }
		]);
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
		} as unknown as AppData);
		expect(data.providers.map((p) => p.color)).toEqual(['#d34247', '#0090ff']);
	});

	it('loads a save from before Folders with every Schedule at the top level', () => {
		const data = migrateData({
			properties: [],
			students: [],
			schedules: [
				{ id: 's', name: 'Recess', audience: { kind: 'everyone', conditions: [] }, windows: [] }
			],
			sessions: [],
			providers: [],
			meId: null
		} as unknown as AppData);
		expect(data.folders).toEqual([]);
		expect(data.schedules[0].folderId).toBeNull();
	});
});

describe('Required Minutes', () => {
	it('start empty for older saves, and drop Students no longer on the Caseload', () => {
		const data = migrateData({
			properties: [],
			students: [{ id: 'a', name: 'Ava', values: {} }],
			schedules: [],
			sessions: [],
			providers: [
				{ id: 'p', name: 'Pat', color: '#0090ff', icon: 'user' },
				{
					id: 'q',
					name: 'Quinn',
					color: '#0090ff',
					icon: 'user',
					minutesPeriod: 'month',
					requiredMinutes: { a: 60, gone: 30 },
					markedScheduled: ['a', 'gone']
				}
			],
			meId: 'p'
		} as unknown as AppData);
		expect(data.providers[0]).toMatchObject({
			minutesPeriod: 'week',
			requiredMinutes: {},
			markedScheduled: []
		});
		expect(data.providers[1]).toMatchObject({
			minutesPeriod: 'month',
			requiredMinutes: { a: 60 },
			markedScheduled: ['a']
		});
	});
});

describe('Caseloads (ADR 0010)', () => {
	const students = [
		{ id: 'a', name: 'Ava', values: {} },
		{ id: 'b', name: 'Ben', values: {} },
		{ id: 'c', name: 'Cy', values: {} }
	];
	const legacy = (providers: unknown[], sessions: unknown[] = []) =>
		migrateData({
			properties: [],
			students: structuredClone(students),
			schedules: [],
			sessions,
			providers,
			meId: 'p'
		} as unknown as AppData);

	it('puts every Student on every Provider’s Caseload in a save from before Caseloads', () => {
		const data = legacy([
			{ id: 'p', name: 'Pat', color: '#0090ff', icon: 'user' },
			{
				id: 'q',
				name: 'Quinn',
				color: '#30a46c',
				icon: 'ear',
				minutesPeriod: 'month',
				requiredMinutes: { a: 120 },
				markedScheduled: ['b']
			}
		]);
		expect(data.providers.map((p) => p.assigned)).toEqual([
			['a', 'b', 'c'],
			['a', 'b', 'c']
		]);
		expect(data.providers[1]).toMatchObject({
			minutesPeriod: 'month',
			requiredMinutes: { a: 120 },
			markedScheduled: ['b']
		});
	});

	it('turns a Provider without a Minutes column into one entering minutes per week', () => {
		const data = legacy([
			{
				id: 'p',
				name: 'Pat',
				color: '#0090ff',
				icon: 'user',
				minutesPeriod: null,
				requiredMinutes: {},
				markedScheduled: ['a']
			}
		]);
		expect(data.providers[0]).toMatchObject({ minutesPeriod: 'week', markedScheduled: ['a'] });
	});

	it('keeps a Caseload once there is one, dropping Students who are gone', () => {
		const data = legacy([
			{
				id: 'p',
				name: 'Pat',
				color: '#0090ff',
				icon: 'user',
				minutesPeriod: 'week',
				requiredMinutes: { a: 30 },
				markedScheduled: [],
				assigned: ['a', 'gone']
			}
		]);
		expect(data.providers[0].assigned).toEqual(['a']);
	});

	it('keeps an empty Caseload empty, rather than treating it as a save from before Caseloads', () => {
		const data = legacy([
			{
				id: 'p',
				name: 'Pat',
				color: '#0090ff',
				icon: 'user',
				minutesPeriod: 'week',
				requiredMinutes: {},
				markedScheduled: [],
				assigned: []
			}
		]);
		expect(data.providers[0].assigned).toEqual([]);
	});

	it('drops minutes and marks for Students who aren’t on the Caseload', () => {
		const data = legacy([
			{
				id: 'p',
				name: 'Pat',
				color: '#0090ff',
				icon: 'user',
				minutesPeriod: 'week',
				requiredMinutes: { a: 30, b: 60 },
				markedScheduled: ['a', 'b'],
				assigned: ['a']
			}
		]);
		expect(data.providers[0]).toMatchObject({ requiredMinutes: { a: 30 }, markedScheduled: ['a'] });
	});

	it('starts with no saved table views, and keeps the ones there are', () => {
		expect(legacy([]).views).toEqual({});
		const data = migrateData({
			...legacy([]),
			views: { roster: { order: ['x'], hidden: ['y'] } }
		});
		expect(data.views).toEqual({ roster: { order: ['x'], hidden: ['y'] } });
	});
});
