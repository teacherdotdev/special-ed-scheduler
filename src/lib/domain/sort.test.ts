import { describe, expect, it } from 'vitest';
import { sortStudents } from './sort';
import { NAME_PROPERTY_ID, type Property, type Student } from './types';

const properties: Property[] = [
	{
		id: 'g',
		name: 'Grade',
		type: 'select',
		options: ['K', '1st', '2nd'],
		icon: 'tag',
		showInSessions: false
	},
	{
		id: 'sv',
		name: 'Services',
		type: 'multiSelect',
		options: ['Speech', 'OT'],
		icon: 'tag',
		showInSessions: false
	},
	{ id: 'el', name: 'EL', type: 'checkbox', options: [], icon: 'tag', showInSessions: false },
	{ id: 'room', name: 'Room', type: 'freeText', options: [], icon: 'tag', showInSessions: false }
];

const students: Student[] = [
	{ id: '1', name: 'lena', values: { g: '2nd', sv: ['OT'], room: 'Room 10' } },
	{ id: '2', name: 'Ava', values: { g: 'K', el: true, room: 'Room 9' } },
	{ id: '3', name: 'Ben', values: { g: '1st', sv: ['Speech', 'OT'] } },
	{ id: '4', name: 'Cal', values: { sv: ['Speech'], el: true } }
];

const names = (by: string, dir: 'asc' | 'desc' = 'asc') =>
	sortStudents(students, properties, { by, dir }).map((s) => s.name);

describe('sortStudents', () => {
	it('sorts Names alphabetically, ignoring case', () => {
		expect(names(NAME_PROPERTY_ID)).toEqual(['Ava', 'Ben', 'Cal', 'lena']);
		expect(names(NAME_PROPERTY_ID, 'desc')).toEqual(['lena', 'Cal', 'Ben', 'Ava']);
	});

	it('sorts Select alphabetically, not by Option order, with no value last either way', () => {
		expect(names('g')).toEqual(['Ben', 'lena', 'Ava', 'Cal']);
		expect(names('g', 'desc')).toEqual(['Ava', 'lena', 'Ben', 'Cal']);
	});

	it('sorts Multi-select by its Options alphabetically', () => {
		expect(names('sv')).toEqual(['lena', 'Ben', 'Cal', 'Ava']);
	});

	it('puts checked first, keeping ties in order', () => {
		expect(names('el')).toEqual(['Ava', 'Cal', 'lena', 'Ben']);
		expect(names('el', 'desc')).toEqual(['lena', 'Ben', 'Ava', 'Cal']);
	});

	it('sorts Text with numbers in number order', () => {
		expect(names('room')).toEqual(['Ava', 'lena', 'Ben', 'Cal']);
	});

	it('leaves the order alone for no sort or a removed Property', () => {
		expect(sortStudents(students, properties, null)).toBe(students);
		expect(sortStudents(students, properties, { by: 'gone', dir: 'asc' })).toBe(students);
	});
});
