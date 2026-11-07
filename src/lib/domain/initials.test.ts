import { describe, expect, it } from 'vitest';
import { displayNames, initialsOf } from './initials';

const of = (...names: string[]) => {
	const map = initialsOf(names.map((name) => ({ id: name, name })));
	return names.map((n) => map.get(n));
};

describe('initialsOf', () => {
	it('takes the first and last names’ first letters', () => {
		expect(of('Ava Brooks', 'Leo Mart', 'mia de la cruz', 'Zed')).toEqual(['AB', 'LM', 'MC', 'Z']);
	});

	it('adds letters from the last name until shared initials differ', () => {
		expect(of('Ava Brooks', 'Adam Brown', 'Amy Bell', 'Leo Mart')).toEqual([
			'ABroo',
			'ABrow',
			'ABe',
			'LM'
		]);
	});

	it('adds letters from the first name when the last names are the same', () => {
		expect(of('Ava Brooks', 'Adam Brooks')).toEqual(['AvB', 'AdB']);
	});

	it('leaves everyone with a unique label', () => {
		const names = ['Ava Brooks', 'Aiden Brooks', 'Adam Brown', 'Al B', 'Ann B', 'A Bo'];
		expect(new Set(of(...names)).size).toBe(names.length);
	});
});

describe('displayNames', () => {
	it('gives full Names unless initials are asked for', () => {
		const students = [{ id: '1', name: 'Ava Brooks' }];
		expect(displayNames(students, false).get('1')).toBe('Ava Brooks');
		expect(displayNames(students, true).get('1')).toBe('AB');
	});
});
