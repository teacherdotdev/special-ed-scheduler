import { describe, expect, it } from 'vitest';
import { csvFileName, toCsv, valueText } from './csv';
import { newProperty } from './options';
import { applySpreadsheet, guessMapping, parseCsv, toTable } from './spreadsheet';
import type { AppData, Property, Student } from './types';

const properties: Property[] = [
	{ ...newProperty('g', 'Grade', 'select'), options: ['4th', '5th'] },
	{
		...newProperty('sv', 'Services', 'multiSelect'),
		options: ['Speech', 'OT', 'Reading, Writing']
	},
	newProperty('el', 'EL', 'checkbox'),
	newProperty('room', 'Room', 'freeText')
];

const students: Student[] = [
	{ id: 'a', name: 'Ava "AJ" Lopez', values: { g: '4th', sv: ['Speech', 'OT'], el: true } },
	{ id: 'b', name: 'Ben Ortiz', values: { g: '5th', room: 'B-12' } },
	{ id: 'c', name: 'Cy Park', values: { sv: ['OT'] } }
];

const empty = (): AppData => ({
	properties: structuredClone(properties),
	students: [],
	schedules: [],
	folders: [],
	sessions: [],
	providers: [
		{
			id: 'ana',
			name: 'Ana',
			color: '',
			icon: '',
			minutesPeriod: 'week',
			assigned: [],
			requiredMinutes: {},
			markedScheduled: []
		}
	],
	meId: null,
	views: {}
});

describe('CSV export', () => {
	it('quotes cells only when it must', () => {
		expect(toCsv([['a', 'b, c', 'say "hi"', 'two\nlines']])).toBe(
			'a,"b, c","say ""hi""","two\nlines"\r\n'
		);
	});

	it('writes values the way the Spreadsheet import reads them', () => {
		expect(valueText(properties[1], ['Speech', 'OT'])).toBe('Speech, OT');
		expect(valueText(properties[2], true)).toBe('Yes');
		expect(valueText(properties[2], undefined)).toBe('');
		expect(valueText(properties[0], undefined)).toBe('');
	});

	it('names the file after the table and the day', () => {
		expect(csvFileName('Ms. Sammy caseload', new Date(2026, 11, 6))).toBe(
			'ms-sammy-caseload-2026-12-06.csv'
		);
	});

	it('round-trips through the Spreadsheet import, minutes included', () => {
		const rows = [
			['Name', ...properties.map((p) => p.name), 'Ana minutes (per week)'],
			...students.map((s, i) => [
				s.name,
				...properties.map((p) => valueText(p, s.values[p.id])),
				i === 0 ? '30' : ''
			])
		];
		const table = toTable(parseCsv(toCsv(rows)))!;
		const target = empty();
		applySpreadsheet(target, table, guessMapping(table, target.properties, target.providers), () =>
			crypto.randomUUID()
		);
		expect(target.students.map(({ name, values }) => ({ name, values }))).toEqual(
			students.map(({ name, values }) => ({ name, values }))
		);
		const ava = target.students[0].id;
		expect(target.providers[0]).toMatchObject({ requiredMinutes: { [ava]: 30 }, assigned: [ava] });
	});
});
