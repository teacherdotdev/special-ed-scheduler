import { describe, expect, it } from 'vitest';
import { audienceMembers } from './audience';
import { applyImport, buildExport, parseTransferFile, planImport, TransferError } from './transfer';
import { GRID_END, GRID_START } from './time';
import { NAME_PROPERTY_ID, type AppData } from './types';

function ids(prefix: string) {
	let n = 0;
	return () => `${prefix}${++n}`;
}

const noMinutes = () => ({
	minutesPeriod: 'week' as const,
	assigned: [] as string[],
	requiredMinutes: {},
	markedScheduled: [] as string[]
});

function source(): AppData {
	return {
		properties: [
			{ id: 'g', name: 'Grade', type: 'select', options: [], icon: 'tag', showInSessions: false },
			{ id: 't', name: 'Teacher', type: 'select', options: [], icon: 'tag', showInSessions: false },
			{ id: 'el', name: 'EL', type: 'checkbox', options: [], icon: 'tag', showInSessions: true }
		],
		students: [
			{ id: 's1', name: 'Iris', values: { g: '4th', el: true } },
			{ id: 's2', name: 'Lena', values: { g: '5th' } }
		],
		schedules: [
			{
				id: 'school',
				name: 'School Hours',
				audience: { kind: 'everyone', conditions: [] },
				windows: [
					{
						id: 'w1',
						startDay: 0,
						endDay: 4,
						start: 540,
						end: 855,
						tier: 'busy',
						color: '#5b6b82',
						label: ''
					}
				]
			},
			{
				id: 'recess',
				name: '4th Grade Recess',
				audience: {
					kind: 'conditions',
					conditions: [{ propertyId: 'g', op: 'anyOf', values: ['4th'] }]
				},
				windows: [
					{
						id: 'w2',
						startDay: 0,
						endDay: 4,
						start: 600,
						end: 645,
						tier: 'busy',
						color: '#30a46c',
						label: 'Recess'
					}
				]
			}
		],
		sessions: [
			{
				id: 'x',
				startDay: 0,
				endDay: 0,
				start: 700,
				end: 730,
				title: '',
				notes: '',
				studentIds: ['s1'],
				providerIds: []
			}
		],
		providers: [],
		folders: [],
		meId: null,
		views: {}
	};
}

function teammate(): AppData {
	return {
		properties: [
			{
				id: 'grade2',
				name: 'grade',
				type: 'select',
				options: [],
				icon: 'tag',
				showInSessions: false
			},
			{ id: 'room', name: 'Room', type: 'select', options: [], icon: 'tag', showInSessions: false }
		],
		students: [{ id: 'a', name: 'IRIS', values: { room: '12' } }],
		schedules: [],
		sessions: [],
		providers: [],
		folders: [],
		meId: null,
		views: {}
	};
}

const roundTrip = (file: unknown) => parseTransferFile(JSON.stringify(file));

describe('buildExport', () => {
	it('exports only the chosen Schedules and the Properties they use', () => {
		const file = buildExport(source(), { includeCaseload: false, scheduleIds: ['recess'] });
		expect(file.schedules?.map((s) => s.name)).toEqual(['4th Grade Recess']);
		expect(file.properties.map((p) => p.name)).toEqual(['Grade']);
		expect(file.students).toBeUndefined();
	});

	it('exports the Caseload with every Property but never Sessions', () => {
		const file = buildExport(source(), { includeCaseload: true, scheduleIds: [] });
		expect(file.students).toEqual([
			{ name: 'Iris', values: { g: '4th', el: true } },
			{ name: 'Lena', values: { g: '5th' } }
		]);
		expect(file.properties).toHaveLength(3);
		expect(file).not.toHaveProperty('sessions');
	});

	it('leaves Folders behind', () => {
		const data = source();
		data.folders = [{ id: 'f', name: 'Specials', color: '#d34247', parentId: null }];
		data.schedules[0].folderId = 'f';
		const file = buildExport(data, { includeCaseload: false, scheduleIds: ['school'] });
		expect(file.schedules?.[0]).not.toHaveProperty('folderId');
		expect(file).not.toHaveProperty('folders');
	});
});

describe('parseTransferFile', () => {
	it('rejects files that are not ours', () => {
		expect(() => parseTransferFile('{"hello":1}')).toThrow(TransferError);
		expect(() => parseTransferFile('not json')).toThrow(TransferError);
	});
});

describe('applyImport', () => {
	it('maps Properties by name so Audiences keep working', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: false, scheduleIds: ['recess'] })
		);
		const target = teammate();
		target.students.push({ id: 'b', name: 'Jonah', values: { grade2: '4TH' } });
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['recess'] }, ids('n'));

		expect(target.properties.map((p) => p.name)).toEqual(['grade', 'Room']);
		const recess = target.schedules[0];
		expect(recess.audience).toEqual({
			kind: 'conditions',
			conditions: [{ propertyId: 'grade2', op: 'anyOf', values: ['4th'] }]
		});
		expect(audienceMembers(target.students, recess.audience).map((s) => s.name)).toEqual(['Jonah']);
	});

	it('gives imported Schedules and Windows fresh ids', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: false, scheduleIds: ['school'] })
		);
		const target = teammate();
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['school'] }, ids('n'));
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['school'] }, ids('m'));
		const allIds = target.schedules.flatMap((s) => [s.id, ...s.windows.map((w) => w.id)]);
		expect(new Set(allIds).size).toBe(4);
	});

	it('puts imported Schedules in the Folder being imported into', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: false, scheduleIds: ['school'] })
		);
		const target = teammate();
		target.folders = [{ id: 'mine', name: 'Mine', color: '#d34247', parentId: null }];
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['school'] }, ids('n'));
		applyImport(
			target,
			file,
			{ includeCaseload: false, scheduleIds: ['school'], folderId: 'mine' },
			ids('m')
		);
		expect(target.schedules.map((s) => s.folderId)).toEqual([null, 'mine']);
	});

	it('merges the Caseload by Name and creates missing Properties', () => {
		const file = roundTrip(buildExport(source(), { includeCaseload: true, scheduleIds: [] }));
		const target = teammate();
		applyImport(target, file, { includeCaseload: true, scheduleIds: [] }, ids('n'));

		expect(target.students.map((s) => s.name)).toEqual(['IRIS', 'Lena']);
		const el = target.properties.find((p) => p.name === 'EL')!;
		expect(target.students[0].values).toEqual({ room: '12', grade2: '4th', [el.id]: true });
		expect(target.students[1].values).toEqual({ grade2: '5th' });
	});

	it('replaces an existing Student’s Multi-select with the incoming one', () => {
		const services = (id: string): AppData['properties'][number] => ({
			id,
			name: 'Services',
			type: 'multiSelect',
			options: [],
			icon: 'list-checks',
			showInSessions: false
		});
		const from = source();
		from.properties.push(services('sv'));
		from.students[0].values.sv = ['OT'];
		const target = teammate();
		target.properties.push(services('mine'));
		target.students[0].values.mine = ['Speech'];

		const file = roundTrip(buildExport(from, { includeCaseload: true, scheduleIds: [] }));
		applyImport(target, file, { includeCaseload: true, scheduleIds: [] }, ids('n'));

		expect(target.students[0].values.mine).toEqual(['OT']);
		expect(target.properties.find((p) => p.id === 'mine')!.options).toEqual(['OT']);
	});

	it('carries whether new Properties show in Sessions, keeping existing ones as they are', () => {
		const data = source();
		data.properties[0].showInSessions = true;
		const file = roundTrip(buildExport(data, { includeCaseload: true, scheduleIds: [] }));
		const target = teammate();
		applyImport(target, file, { includeCaseload: true, scheduleIds: [] }, ids('n'));

		const shown = (name: string) => target.properties.find((p) => p.name === name)?.showInSessions;
		expect(shown('grade')).toBe(false);
		expect(shown('EL')).toBe(true);
		expect(shown('Teacher')).toBe(false);
	});

	it('accepts a file wrapped in a proxy, as Svelte state is', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: true, scheduleIds: ['recess'] })
		);
		const target = teammate();
		const proxied = new Proxy(file, {
			get: (t, k) => {
				const v = Reflect.get(t, k);
				return v && typeof v === 'object' ? new Proxy(v, {}) : v;
			}
		});
		applyImport(target, proxied, { includeCaseload: true, scheduleIds: ['recess'] }, ids('n'));
		expect(target.schedules).toHaveLength(1);
	});

	it('keeps Name Conditions', () => {
		const data = source();
		data.schedules[1].audience = {
			kind: 'conditions',
			conditions: [{ propertyId: NAME_PROPERTY_ID, op: 'anyOf', values: ['Iris'] }]
		};
		const file = roundTrip(buildExport(data, { includeCaseload: false, scheduleIds: ['recess'] }));
		const target = teammate();
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['recess'] }, ids('n'));
		expect(audienceMembers(target.students, target.schedules[0].audience)).toHaveLength(1);
	});
});

describe('planImport', () => {
	it('reports which Students and Schedules already exist', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: true, scheduleIds: ['school'] })
		);
		const target = teammate();
		target.schedules.push({ ...source().schedules[0], id: 'mine', name: 'school hours' });
		const plan = planImport(target, file);
		expect(plan.students).toEqual([
			{ name: 'Iris', exists: true },
			{ name: 'Lena', exists: false }
		]);
		expect(plan.schedules[0].exists).toBe(true);
		expect(plan.propertyMatches.map((m) => m.existingId)).toEqual(['grade2', null, null]);
	});
});

describe('older files', () => {
	it('reads Properties saved with the old Text type as Select', () => {
		const file = parseTransferFile(
			JSON.stringify({
				app: 'service-scheduler',
				version: 1,
				properties: [{ id: 'g', name: 'Grade', type: 'text' }]
			})
		);
		expect(file.properties[0].type).toBe('select');
		expect(file.properties[0].showInSessions).toBe(false);
	});
});

describe('older Schedule modes', () => {
	it('turns Allow/Availability into Schedules over the rest of the day, keeping Deny/Blocking', () => {
		const file = parseTransferFile(
			JSON.stringify({
				app: 'service-scheduler',
				version: 1,
				properties: [],
				schedules: [
					{ ...source().schedules[0], mode: 'availability' },
					{ ...source().schedules[1], mode: 'blocking' }
				]
			})
		);
		const [school, recess] = file.schedules!;
		expect(school.name).toBe('School Hours');
		expect(
			school.windows.map(({ startDay, endDay, start, end }) => [startDay, endDay, start, end])
		).toEqual([
			[0, 4, GRID_START, 540],
			[0, 4, 855, GRID_END]
		]);
		expect(recess.windows).toEqual(source().schedules[1].windows);
		expect(school.windows.every((w) => w.tier === 'busy')).toBe(true);
		expect(file.schedules!.every((s) => !('mode' in s))).toBe(true);
	});

	it('carries each Window’s tier, color and Label through an Export', () => {
		const data = source();
		Object.assign(data.schedules[1].windows[0], {
			tier: 'nonPreferred',
			color: '#6e56cf',
			label: 'Art'
		});
		const file = roundTrip(buildExport(data, { includeCaseload: false, scheduleIds: ['recess'] }));
		const target = source();
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['recess'] }, () => 'new');
		expect(target.schedules.at(-1)!.windows[0]).toMatchObject({
			tier: 'nonPreferred',
			color: '#6e56cf',
			label: 'Art'
		});
	});

	it('leaves out Protected Time Schedules from older files', () => {
		const old = (name: string, kind: string) => ({
			...source().schedules[1],
			name,
			kind,
			color: '#0090ff',
			windows: [{ id: 'w', startDay: 0, endDay: 0, start: 600, end: 645 }]
		});
		const file = parseTransferFile(
			JSON.stringify({
				app: 'service-scheduler',
				version: 1,
				properties: [],
				schedules: [old('Speech block', 'protected'), old('Reading', 'nonPreferred')]
			})
		);
		expect(file.schedules!.map((s) => s.name)).toEqual(['Reading']);
		expect(file.schedules![0].windows[0]).toMatchObject({
			tier: 'nonPreferred',
			color: '#0090ff',
			label: ''
		});
	});
});

describe('Window colors', () => {
	it('travel with the file so teammates see the same colors', () => {
		const file = roundTrip(
			buildExport(source(), { includeCaseload: false, scheduleIds: ['school', 'recess'] })
		);
		const target = teammate();
		applyImport(
			target,
			file,
			{ includeCaseload: false, scheduleIds: ['school', 'recess'] },
			ids('n')
		);
		expect(target.schedules.map((s) => s.windows[0].color)).toEqual(['#5b6b82', '#30a46c']);
		expect(planImport(teammate(), file).schedules.map((s) => s.colors)).toEqual([
			['#5b6b82'],
			['#30a46c']
		]);
	});

	it('update retired colors from older files', () => {
		const file = parseTransferFile(
			JSON.stringify({
				app: 'service-scheduler',
				version: 1,
				properties: [],
				schedules: [
					{ ...source().schedules[0], windows: [], kind: 'busy', color: '#7c7c75' },
					{
						...source().schedules[1],
						windows: [{ ...source().schedules[1].windows[0], color: '#e93d82' }]
					}
				]
			})
		);
		expect(file.schedules?.[0]).not.toHaveProperty('color');
		expect(file.schedules?.[1].windows[0].color).toBe('#d23775');
	});
});

describe('Provider weeks', () => {
	function withProviders(): AppData {
		const data = source();
		data.providers = [
			{ id: 'pa', name: 'Ana', color: '#a00', icon: 'mic', ...noMinutes() },
			{ id: 'pb', name: 'Ben', color: '#0a0', icon: 'ear', ...noMinutes() }
		];
		data.sessions = [
			{ ...data.sessions[0], id: 'x1', studentIds: ['s1'], providerIds: ['pa'] },
			{ ...data.sessions[0], id: 'x2', studentIds: ['s1', 's2'], providerIds: ['pa', 'pb'] },
			{ ...data.sessions[0], id: 'x3', studentIds: ['s2'], providerIds: ['pb'] }
		];
		return data;
	}
	const choice = { includeCaseload: false, scheduleIds: [], providerIds: ['pa'] };

	it('exports a Provider’s Sessions with their Students by Name', () => {
		const file = buildExport(withProviders(), choice);
		expect(file.providers?.map((p) => p.name)).toEqual(['Ana']);
		expect(file.sessions?.map((s) => s.studentNames)).toEqual([['Iris'], ['Iris', 'Lena']]);
		expect(file.sessions?.every((s) => s.providerIds.join() === 'pa')).toBe(true);
		expect(file.sessionStudents?.map((s) => s.name)).toEqual(['Iris', 'Lena']);
		expect(file.properties.map((p) => p.name)).toEqual(['Grade', 'EL']);
		expect(file.students).toBeUndefined();
	});

	it('adds a new Provider with their week and any missing Students', () => {
		const file = roundTrip(buildExport(withProviders(), choice));
		const target = teammate();
		applyImport(target, file, choice, ids('n'));

		expect(target.providers).toMatchObject([{ name: 'Ana', color: '#a00', icon: 'mic' }]);
		expect(target.students.map((s) => s.name)).toEqual(['IRIS', 'Lena']);
		expect(target.students[0].values).toEqual({ room: '12' });
		expect(target.students[1].values).toEqual({ grade2: '5th' });
		const [ana] = target.providers;
		expect(target.sessions.map((s) => s.studentIds)).toEqual([['a'], ['a', target.students[1].id]]);
		expect(target.sessions.every((s) => s.providerIds.join() === ana.id)).toBe(true);
	});

	it('replaces an existing Provider’s week, keeping Sessions shared with others', () => {
		const file = roundTrip(buildExport(withProviders(), choice));
		const target = withProviders();
		target.providers[0].name = 'ana';
		const before = planImport(target, file).providers[0];
		expect(before).toMatchObject({ existingId: 'pa', existingSessions: 2, sessions: 2 });

		applyImport(target, file, choice, ids('n'));
		expect(target.providers).toHaveLength(2);
		expect(target.sessions.map((s) => s.id)).not.toContain('x1');
		expect(target.sessions.find((s) => s.id === 'x2')?.providerIds).toEqual(['pb']);
		expect(target.sessions.find((s) => s.id === 'x3')).toBeDefined();
		expect(target.sessions.filter((s) => s.providerIds.includes('pa'))).toHaveLength(2);

		applyImport(target, file, choice, ids('m'));
		expect(target.sessions.filter((s) => s.providerIds.includes('pa'))).toHaveLength(2);
	});

	it('leaves Providers and Sessions alone unless chosen', () => {
		const file = roundTrip(buildExport(withProviders(), choice));
		const target = teammate();
		applyImport(target, file, { includeCaseload: false, scheduleIds: [] }, ids('n'));
		expect(target.providers).toEqual([]);
		expect(target.sessions).toEqual([]);
		expect(target.students).toHaveLength(1);
	});
});

describe('has all of Conditions', () => {
	it('travel with Exports and keep matching after import', () => {
		const data = source();
		data.properties.push({
			id: 'svc',
			name: 'Services',
			type: 'multiSelect',
			options: ['Speech', 'OT'],
			icon: 'tag',
			showInSessions: false
		});
		data.schedules[1].audience = {
			kind: 'conditions',
			conditions: [{ propertyId: 'svc', op: 'allOf', values: ['Speech', 'OT'] }]
		};
		const file = roundTrip(buildExport(data, { includeCaseload: false, scheduleIds: ['recess'] }));
		const target = teammate();
		applyImport(target, file, { includeCaseload: false, scheduleIds: ['recess'] }, ids('n'));
		const svc = target.properties.find((p) => p.name === 'Services')!;
		expect(target.schedules[0].audience.conditions).toEqual([
			{ propertyId: svc.id, op: 'allOf', values: ['Speech', 'OT'] }
		]);
	});
});

describe('Required Minutes', () => {
	function withMinutes(): AppData {
		const data = source();
		data.providers = [
			{
				id: 'pa',
				name: 'Ana',
				color: '#a00',
				icon: 'mic',
				minutesPeriod: 'month',
				assigned: ['s1', 's2'],
				requiredMinutes: { s1: 120, s2: 60 },
				markedScheduled: ['s2']
			},
			{ id: 'pb', name: 'Ben', color: '#0a0', icon: 'ear', ...noMinutes() }
		];
		return data;
	}

	it('travel with the Caseload, keyed by Provider and Student name', () => {
		const file = buildExport(withMinutes(), { includeCaseload: true, scheduleIds: [] });
		expect(file.minutes).toEqual([
			{
				provider: 'Ana',
				color: '#a00',
				icon: 'mic',
				period: 'month',
				assigned: ['Iris', 'Lena'],
				required: { Iris: 120, Lena: 60 },
				marked: ['Lena']
			}
		]);
		expect(buildExport(withMinutes(), { includeCaseload: false, scheduleIds: [] }).minutes).toBe(
			undefined
		);
	});

	it('leave Student ids out of the Providers in a file', () => {
		const data = withMinutes();
		data.sessions = [{ ...data.sessions[0], providerIds: ['pa'] }];
		const file = buildExport(data, {
			includeCaseload: false,
			scheduleIds: [],
			providerIds: ['pa']
		});
		expect(file.providers).toEqual([{ id: 'pa', name: 'Ana', color: '#a00', icon: 'mic' }]);
	});

	it('create a missing Provider on import and match Students by Name', () => {
		const file = parseTransferFile(
			JSON.stringify(buildExport(withMinutes(), { includeCaseload: true, scheduleIds: [] }))
		);
		const target: AppData = { ...source(), students: [], providers: [] };
		applyImport(target, file, { includeCaseload: true, scheduleIds: [] }, ids('n'));
		const [ana] = target.providers;
		const idOf = (name: string) => target.students.find((s) => s.name === name)!.id;
		expect(ana).toMatchObject({ name: 'Ana', color: '#a00', minutesPeriod: 'month' });
		expect(ana.requiredMinutes).toEqual({ [idOf('Iris')]: 120, [idOf('Lena')]: 60 });
		expect(ana.markedScheduled).toEqual([idOf('Lena')]);
		expect(planImport(target, file).minutes).toEqual([
			{ provider: 'Ana', students: 2, exists: true }
		]);
	});

	it('convert into an existing Provider’s period', () => {
		const file = buildExport(withMinutes(), { includeCaseload: true, scheduleIds: [] });
		const target = source();
		target.providers = [
			{ id: 'x', name: 'ana', color: '#00f', icon: 'user', ...noMinutes(), minutesPeriod: 'week' }
		];
		applyImport(target, file, { includeCaseload: true, scheduleIds: [] }, ids('n'));
		expect(target.providers).toHaveLength(1);
		expect(target.providers[0].requiredMinutes).toEqual({ s1: 30, s2: 15 });
	});
});

describe('Caseloads in files (ADR 0010)', () => {
	const caseload = { includeCaseload: true, scheduleIds: [] };
	function withCaseloads(): AppData {
		const data = source();
		data.providers = [
			{ id: 'pa', name: 'Ana', color: '#a00', icon: 'mic', ...noMinutes(), assigned: ['s2'] },
			{ id: 'pb', name: 'Ben', color: '#0a0', icon: 'ear', ...noMinutes() }
		];
		return data;
	}

	it('are version 2 files, and carry each Caseload by Student name', () => {
		const file = buildExport(withCaseloads(), caseload);
		expect(file.version).toBe(2);
		expect(file.minutes).toEqual([
			{
				provider: 'Ana',
				color: '#a00',
				icon: 'mic',
				period: 'week',
				assigned: ['Lena'],
				required: {},
				marked: []
			}
		]);
	});

	it('Assign only the Students on the file’s Caseload', () => {
		const file = roundTrip(buildExport(withCaseloads(), caseload));
		const target = teammate();
		applyImport(target, file, caseload, ids('n'));
		const lena = target.students.find((s) => s.name === 'Lena')!;
		expect(target.providers).toMatchObject([{ name: 'Ana', assigned: [lena.id] }]);
	});

	it('add to a Caseload already here rather than replacing it', () => {
		const file = roundTrip(buildExport(withCaseloads(), caseload));
		const target = withCaseloads();
		target.providers[0].assigned = ['s1'];
		applyImport(target, file, caseload, ids('n'));
		expect(target.providers[0].assigned).toEqual(['s1', 's2']);
	});

	it('Assign every Student in a version 1 file to each Provider with minutes in it', () => {
		const file = roundTrip({
			app: 'service-scheduler',
			version: 1,
			properties: [],
			students: [
				{ name: 'Iris', values: {} },
				{ name: 'Lena', values: {} }
			],
			minutes: [
				{
					provider: 'Ana',
					color: '#a00',
					icon: 'mic',
					period: null,
					required: {},
					marked: ['Lena']
				}
			]
		});
		const target: AppData = { ...source(), students: [], providers: [] };
		applyImport(target, file, caseload, ids('n'));
		const [ana] = target.providers;
		expect(ana.assigned).toHaveLength(2);
		expect(ana.minutesPeriod).toBe('week');
		expect(ana.markedScheduled).toEqual([target.students.find((s) => s.name === 'Lena')!.id]);
	});

	it('Assign a Provider’s Session Students when their week is imported', () => {
		const data = withCaseloads();
		data.sessions = [{ ...data.sessions[0], studentIds: ['s1', 's2'], providerIds: ['pa'] }];
		const week = { includeCaseload: false, scheduleIds: [], providerIds: ['pa'] };
		const file = roundTrip(buildExport(data, week));
		const target = teammate();
		applyImport(target, file, week, ids('n'));
		const [ana] = target.providers;
		expect(ana.assigned.map((id) => target.students.find((s) => s.id === id)!.name)).toEqual([
			'IRIS',
			'Lena'
		]);
	});

	it('refuse a version newer than the app knows', () => {
		expect(() =>
			parseTransferFile(JSON.stringify({ app: 'service-scheduler', version: 3, properties: [] }))
		).toThrow(TransferError);
	});
});
