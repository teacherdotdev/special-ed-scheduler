import { describe, expect, it } from 'vitest';
import { newProperty } from './options';
import {
	applySpreadsheet,
	columnReport,
	convertCell,
	guessMapping,
	guessSettings,
	guessType,
	parseCsv,
	planSpreadsheet,
	toTable,
	type Mapping,
	type Table
} from './spreadsheet';
import type { AppData } from './types';

function data(): AppData {
	return {
		properties: [
			{ ...newProperty('g', 'Grade', 'select'), options: ['4th', '5th'] },
			newProperty('t', 'Teacher', 'select'),
			newProperty('el', 'EL', 'checkbox')
		],
		students: [{ id: 'cal', name: 'Cal Reyes', values: { g: '4th' } }],
		schedules: [],
		sessions: [],
		providers: [],
		folders: [],
		meId: null,
		views: {}
	};
}

const table: Table = {
	headers: ['First Name', 'Last Name', 'grade', 'Services', 'IEP', 'Room'],
	rows: [
		['Ava', 'Lopez', '4TH', 'Speech, OT', 'Y', '12'],
		['Ben', 'Ortiz', '5th', 'OT', 'N', 'P1'],
		['Cal', 'Reyes', '4th', 'Speech', 'Y', '14'],
		['', '', '3rd', '', 'N', '15'],
		['Ava', 'Lopez', '5th', 'PT', 'Y', '16'],
		['Dee', 'Park', '3rd', 'Speech, PT', 'Pending', '']
	]
};

describe('parseCsv', () => {
	it('reads quotes, escaped quotes, embedded line breaks, CRLF and a BOM', () => {
		const text = '﻿Name,Notes\r\n"Lopez, Ava","Says ""hi""\ntwice"\r\nBen,\r\n';
		expect(parseCsv(text)).toEqual([
			['Name', 'Notes'],
			['Lopez, Ava', 'Says "hi"\ntwice'],
			['Ben', '']
		]);
	});

	it('reads semicolon- and tab-separated files', () => {
		expect(parseCsv('Name;Grade\nAva;4th')).toEqual([
			['Name', 'Grade'],
			['Ava', '4th']
		]);
		expect(parseCsv('Name\tGrade\nAva\t4th')).toEqual([
			['Name', 'Grade'],
			['Ava', '4th']
		]);
	});
});

describe('toTable', () => {
	it('takes the first non-empty row as headers and pads short rows', () => {
		expect(toTable([['', ''], ['Name', '', 'Grade'], ['Ava'], ['', ' ', '']])).toEqual({
			headers: ['Name', 'Column 2', 'Grade'],
			rows: [['Ava', '', '']]
		});
	});

	it('has nothing to offer for an empty file', () => {
		expect(toTable([[''], []])).toBeNull();
	});
});

describe('guessing types', () => {
	it('suggests Checkbox for yes/no values, even with a stray one', () => {
		expect(guessType(['Y', 'N', 'Y', 'Pending', 'N', 'Y'])).toBe('checkbox');
	});

	it('suggests Multi-select when a delimiter splits values that repeat', () => {
		expect(guessType(['Speech, OT', 'OT', 'Speech', 'Speech, PT'])).toBe('multiSelect');
		expect(guessType(['Lopez, Ava', 'Ortiz, Ben', 'Reyes, Cal'])).toBe('freeText');
	});

	it('suggests Select for a few repeated values, Text otherwise', () => {
		expect(guessType(['4th', '5th', '4th', '4th', '5th'])).toBe('select');
		expect(guessType(['12', 'P1', '14', '16'])).toBe('freeText');
		expect(guessType([])).toBe('freeText');
	});

	it('pre-fills the delimiter and yes/no values from the data', () => {
		const s = guessSettings(['Speech; OT', 'OT', 'Speech; PT']);
		expect(s.delimiter).toBe(';');
		expect(guessSettings(['Y', 'N', 'Pending'])).toMatchObject({
			checked: ['Y'],
			unchecked: ['N']
		});
	});

	it('splits two unknown values into checked and unchecked when one is yes-ish', () => {
		expect(guessSettings(['Yes', 'Exempt', 'Yes'])).toMatchObject({
			checked: ['Yes'],
			unchecked: ['Exempt']
		});
	});
});

describe('convertCell', () => {
	const base = { delimiter: ',', checked: ['y'], unchecked: ['n'] };

	it('converts by type, treating blanks as unset', () => {
		expect(convertCell(' Room 12 ', { ...base, type: 'freeText' })).toEqual({ value: 'Room 12' });
		expect(convertCell('Speech, OT,, speech', { ...base, type: 'multiSelect' })).toEqual({
			value: ['Speech', 'OT']
		});
		expect(convertCell('Y', { ...base, type: 'checkbox' })).toEqual({ value: true });
		expect(convertCell('n', { ...base, type: 'checkbox' })).toEqual({ value: false });
		expect(convertCell('Pending', { ...base, type: 'checkbox' })).toEqual({ misfit: true });
		expect(convertCell('  ', { ...base, type: 'checkbox' })).toEqual({});
	});

	it('splits on line breaks whatever their kind', () => {
		expect(convertCell('Speech\r\nOT', { ...base, type: 'multiSelect', delimiter: '\n' })).toEqual({
			value: ['Speech', 'OT']
		});
	});
});

describe('guessMapping', () => {
	it('joins First and Last into Name and matches Properties by name', () => {
		const m = guessMapping(table, data().properties);
		expect(m.columns.map((c) => c.destination)).toEqual([
			{ kind: 'firstName' },
			{ kind: 'lastName' },
			{ kind: 'property', propertyId: 'g' },
			{ kind: 'skip' },
			{ kind: 'skip' },
			{ kind: 'skip' }
		]);
		expect(m.nameOrder).toBe('firstLast');
		// A column matched to a Property takes its type, whatever the data looks like.
		expect(m.columns[2].conversion.type).toBe('select');
		expect(m.columns[3].suggested).toBe('multiSelect');
		expect(m.columns[4].suggested).toBe('checkbox');
	});

	it('prefers a single Name column over First and Last', () => {
		const m = guessMapping({ headers: ['Student', 'First', 'Last'], rows: [] }, []);
		expect(m.columns.map((c) => c.destination.kind)).toEqual(['name', 'skip', 'skip']);
	});
});

function mapping(): Mapping {
	const m = guessMapping(table, data().properties);
	m.columns[3].destination = { kind: 'new', name: 'Services' };
	m.columns[3].conversion.type = 'multiSelect';
	m.columns[4].destination = { kind: 'new', name: 'IEP' };
	m.columns[4].conversion.type = 'checkbox';
	m.columns[5].destination = { kind: 'new', name: 'Room' };
	m.columns[5].conversion.type = 'freeText';
	return m;
}

describe('planSpreadsheet', () => {
	it('only adds new Names, counting what it skips', () => {
		const plan = planSpreadsheet(data(), table, mapping());
		expect(plan.students.map((s) => s.name)).toEqual(['Ava Lopez', 'Ben Ortiz', 'Dee Park']);
		expect(plan.skipped).toEqual({ existing: 1, blankName: 1, duplicate: 1 });
		expect(plan.problems).toEqual([]);
	});

	it('joins names Last, First when asked', () => {
		const m = mapping();
		m.nameOrder = 'lastFirst';
		expect(planSpreadsheet(data(), table, m).students[0].name).toBe('Lopez, Ava');
	});

	it('needs a Name and distinct, unused new Property names', () => {
		const m = mapping();
		m.columns[0].destination = { kind: 'skip' };
		m.columns[1].destination = { kind: 'skip' };
		m.columns[5].destination = { kind: 'new', name: ' grade ' };
		m.columns[4].destination = { kind: 'new', name: 'services' };
		expect(planSpreadsheet(data(), table, m).problems).toEqual([
			'Choose a column for Name.',
			'There’s already a Property called “grade”.',
			'Two new Properties are called “services”.'
		]);
	});

	it('won’t match two columns to one Property', () => {
		const m = mapping();
		m.columns[5].destination = { kind: 'property', propertyId: 'g' };
		expect(planSpreadsheet(data(), table, m).problems).toEqual([
			'Two columns are matched to “Grade”.'
		]);
	});
});

describe('columnReport', () => {
	it('previews converted values and lists what doesn’t fit', () => {
		const d = data();
		const m = mapping();
		const plan = planSpreadsheet(d, table, m);
		const iep = columnReport(table, 4, m.columns[4], d.properties, plan.rows);
		expect(iep.samples.map((s) => [s.raw, s.value, s.misfit])).toEqual([
			['Y', true, false],
			['N', false, false],
			['Pending', undefined, true]
		]);
		expect(iep.misfits).toEqual([{ value: 'Pending', count: 1 }]);

		const grade = columnReport(table, 2, m.columns[2], d.properties, plan.rows);
		expect(grade.newOptions).toEqual(['3rd']);
	});
});

describe('applySpreadsheet', () => {
	it('adds Students and new Properties, reusing existing Options’ spelling', () => {
		const d = data();
		let n = 0;
		applySpreadsheet(d, table, mapping(), () => `id${++n}`);
		expect(d.properties.slice(3).map((p) => [p.name, p.type, p.options])).toEqual([
			['Services', 'multiSelect', ['Speech', 'OT', 'PT']],
			['IEP', 'checkbox', []],
			['Room', 'freeText', []]
		]);
		expect(d.properties[0].options).toEqual(['4th', '5th', '3rd']);
		const [services, iep, room] = d.properties.slice(3).map((p) => p.id);
		expect(d.students.slice(1).map((s) => [s.name, s.values])).toEqual([
			['Ava Lopez', { g: '4th', [services]: ['Speech', 'OT'], [iep]: true, [room]: '12' }],
			['Ben Ortiz', { g: '5th', [services]: ['OT'], [room]: 'P1' }],
			['Dee Park', { g: '3rd', [services]: ['Speech', 'PT'] }]
		]);
		expect(d.students[0]).toEqual({ id: 'cal', name: 'Cal Reyes', values: { g: '4th' } });
	});
});

describe('Minutes columns', () => {
	const ids = () => {
		let n = 0;
		return () => `id${++n}`;
	};
	const minutesTable: Table = {
		headers: ['Name', 'Minutes', 'Ana minutes'],
		rows: [
			['Ava Lopez', '60', '120 min/month'],
			['Ben Ortiz', 'weekly', ''],
			['Cal Reyes', '30', '30']
		]
	};
	const withProviders = (): AppData => ({
		...data(),
		providers: [
			{
				id: 'me',
				name: 'Elliot',
				color: '',
				icon: '',
				minutesPeriod: 'week',
				assigned: [],
				requiredMinutes: {},
				markedScheduled: []
			},
			{
				id: 'ana',
				name: 'Ana',
				color: '',
				icon: '',
				minutesPeriod: 'month',
				assigned: [],
				requiredMinutes: {},
				markedScheduled: []
			}
		],
		meId: 'me'
	});

	it('guesses Me for "Minutes" and a Provider by name', () => {
		const d = withProviders();
		const m = guessMapping(minutesTable, d.properties, d.providers, d.meId);
		expect(m.columns.map((c) => c.destination)).toEqual([
			{ kind: 'name' },
			{ kind: 'minutes', providerId: 'me' },
			{ kind: 'minutes', providerId: 'ana' }
		]);
		expect(columnReport(minutesTable, 1, m.columns[1], d.properties).misfits).toEqual([
			{ value: 'weekly', count: 1 }
		]);
	});

	it('sets new Students’ Required Minutes as entered, Assigning them to that Provider', () => {
		const d = withProviders();
		applySpreadsheet(
			d,
			minutesTable,
			guessMapping(minutesTable, d.properties, d.providers, d.meId),
			ids()
		);
		const idOf = (name: string) => d.students.find((s) => s.name === name)!.id;
		const [me, ana] = d.providers;
		expect(me.minutesPeriod).toBe('week');
		expect(me.requiredMinutes).toEqual({ [idOf('Ava Lopez')]: 60 });
		expect(ana.requiredMinutes).toEqual({ [idOf('Ava Lopez')]: 120 });
		expect(me.assigned).toEqual([idOf('Ava Lopez')]);
		expect(ana.assigned).toEqual([idOf('Ava Lopez')]);
		expect(d.students.find((s) => s.name === 'Ben Ortiz')).toBeDefined();
	});

	it('won’t match two columns to one Provider’s minutes', () => {
		const d = withProviders();
		const m = guessMapping(minutesTable, d.properties, d.providers, d.meId);
		m.columns[2].destination = { kind: 'minutes', providerId: 'me' };
		expect(planSpreadsheet(d, minutesTable, m).problems).toEqual([
			'Two columns are matched to Minutes for Elliot.'
		]);
	});
});
