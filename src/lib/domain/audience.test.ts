import { describe, expect, it } from 'vitest';
import {
	describeCondition,
	duplicateProperties,
	matchesAudience,
	mergeConditions,
	removePropertyFromAudience
} from './audience';
import {
	NAME_PROPERTY_ID,
	type Audience,
	type Condition,
	type Property,
	type Student
} from './types';

const grade = 'grade';
const el = 'el';

const timmy: Student = { id: 't', name: 'Timmy', values: { [grade]: '4th', [el]: true } };
const stacy: Student = { id: 's', name: 'Stacy', values: {} };
const john: Student = { id: 'j', name: 'John', values: { [grade]: ' 4TH ' } };

describe('matchesAudience', () => {
	it('Everyone matches every Student', () => {
		expect(matchesAudience(stacy, { kind: 'everyone', conditions: [] })).toBe(true);
	});

	it('an Audience with no Conditions matches no one', () => {
		expect(matchesAudience(timmy, { kind: 'conditions', conditions: [] })).toBe(false);
	});

	it('matches Text values ignoring case and whitespace', () => {
		const a: Audience = {
			kind: 'conditions',
			conditions: [{ propertyId: grade, op: 'anyOf', values: ['4th', '5th'] }]
		};
		expect(matchesAudience(timmy, a)).toBe(true);
		expect(matchesAudience(john, a)).toBe(true);
		expect(matchesAudience(stacy, a)).toBe(false);
	});

	it('matches a Multi-select if the Student has any of the given Options', () => {
		const services = 'services';
		const ava: Student = { id: 'a', name: 'Ava', values: { [services]: ['Speech', 'OT'] } };
		const anyOf = (values: string[]): Audience => ({
			kind: 'conditions',
			conditions: [{ propertyId: services, op: 'anyOf', values }]
		});
		expect(matchesAudience(ava, anyOf(['ot']))).toBe(true);
		expect(matchesAudience(ava, anyOf(['PT', 'Speech']))).toBe(true);
		expect(matchesAudience(ava, anyOf(['PT']))).toBe(false);
		expect(matchesAudience(stacy, anyOf(['OT']))).toBe(false);
	});

	it('requires every Condition to match', () => {
		const a: Audience = {
			kind: 'conditions',
			conditions: [
				{ propertyId: grade, op: 'anyOf', values: ['4th'] },
				{ propertyId: el, op: 'checked' }
			]
		};
		expect(matchesAudience(timmy, a)).toBe(true);
		expect(matchesAudience(john, a)).toBe(false);
	});

	it('treats an unset Checkbox as unchecked', () => {
		const a: Audience = { kind: 'conditions', conditions: [{ propertyId: el, op: 'unchecked' }] };
		expect(matchesAudience(stacy, a)).toBe(true);
		expect(matchesAudience(timmy, a)).toBe(false);
	});

	it('can match on Name', () => {
		const a: Audience = {
			kind: 'conditions',
			conditions: [{ propertyId: NAME_PROPERTY_ID, op: 'anyOf', values: ['timmy'] }]
		};
		expect(matchesAudience(timmy, a)).toBe(true);
		expect(matchesAudience(stacy, a)).toBe(false);
	});
});

describe('removePropertyFromAudience', () => {
	it('drops only Conditions on that Property, possibly leaving No Audience', () => {
		const a: Audience = {
			kind: 'conditions',
			conditions: [{ propertyId: grade, op: 'anyOf', values: ['4th'] }]
		};
		expect(removePropertyFromAudience(a, grade)).toEqual({ kind: 'conditions', conditions: [] });
	});
});

describe('switching to Everyone', () => {
	it('keeps the Conditions for later without applying them', () => {
		const a: Audience = {
			kind: 'everyone',
			conditions: [{ propertyId: NAME_PROPERTY_ID, op: 'anyOf', values: ['Timmy'] }]
		};
		expect(matchesAudience(stacy, a)).toBe(true);
		expect(matchesAudience(stacy, { ...a, kind: 'conditions' })).toBe(false);
	});
});

const properties: Property[] = [
	{ id: grade, name: 'Grade', type: 'select', options: [], icon: 'tag', showInSessions: false },
	{
		id: 'services',
		name: 'Services',
		type: 'multiSelect',
		options: [],
		icon: 'tag',
		showInSessions: false
	},
	{ id: el, name: 'EL', type: 'checkbox', options: [], icon: 'tag', showInSessions: false }
];

describe('has all of', () => {
	const ava: Student = { id: 'a', name: 'Ava', values: { services: ['Speech', 'OT'] } };
	const ben: Student = { id: 'b', name: 'Ben', values: { services: ['Speech'] } };
	const allOf = (values: string[]): Audience => ({
		kind: 'conditions',
		conditions: [{ propertyId: 'services', op: 'allOf', values }]
	});

	it('matches only Students with every given Option', () => {
		expect(matchesAudience(ava, allOf(['speech', 'OT']))).toBe(true);
		expect(matchesAudience(ben, allOf(['Speech', 'OT']))).toBe(false);
		expect(matchesAudience(ben, allOf(['Speech']))).toBe(true);
	});

	it('matches no one until an Option is chosen', () => {
		expect(matchesAudience(ava, allOf([]))).toBe(false);
	});
});

describe('describeCondition', () => {
	it('reads Select as "is … or", Multi-select as "has … or" or "has … and"', () => {
		const d = (c: Condition) => describeCondition(c, properties);
		expect(d({ propertyId: grade, op: 'anyOf', values: ['4th', '5th'] })).toBe(
			'Grade is 4th or 5th'
		);
		expect(d({ propertyId: 'services', op: 'anyOf', values: ['Speech', 'OT'] })).toBe(
			'Services has Speech or OT'
		);
		expect(d({ propertyId: 'services', op: 'allOf', values: ['Speech', 'OT'] })).toBe(
			'Services has Speech and OT'
		);
		expect(d({ propertyId: 'services', op: 'allOf', values: [] })).toBe('Services has …');
		expect(d({ propertyId: el, op: 'checked' })).toBe('EL is checked');
	});
});

describe('duplicate Conditions', () => {
	const audience = (conditions: Condition[]): Audience => ({ kind: 'conditions', conditions });

	it('finds Properties with more than one Condition', () => {
		const a = audience([
			{ propertyId: grade, op: 'anyOf', values: ['4th'] },
			{ propertyId: el, op: 'checked' },
			{ propertyId: grade, op: 'anyOf', values: ['5th'] }
		]);
		expect(duplicateProperties(a)).toEqual([grade]);
		expect(duplicateProperties(audience([{ propertyId: el, op: 'checked' }]))).toEqual([]);
	});

	it('merges a Select’s Conditions into one "is any of", where the first was', () => {
		const merged = mergeConditions(
			[
				{ propertyId: el, op: 'checked' },
				{ propertyId: grade, op: 'anyOf', values: ['4th'] },
				{ propertyId: grade, op: 'anyOf', values: ['5th', '4TH'] }
			],
			grade,
			properties
		);
		expect(merged).toEqual([
			{ propertyId: el, op: 'checked' },
			{ propertyId: grade, op: 'anyOf', values: ['4th', '5th'] }
		]);
		expect(matchesAudience(timmy, audience(merged))).toBe(true);
	});

	it('keeps one-value Multi-select Conditions meaning "has all of"', () => {
		const services = (values: string[]): Condition => ({
			propertyId: 'services',
			op: 'anyOf',
			values
		});
		expect(
			mergeConditions([services(['Speech']), services(['OT'])], 'services', properties)
		).toEqual([{ propertyId: 'services', op: 'allOf', values: ['Speech', 'OT'] }]);
		expect(
			mergeConditions([services(['Speech', 'PT']), services(['OT'])], 'services', properties)
		).toEqual([{ propertyId: 'services', op: 'anyOf', values: ['Speech', 'PT', 'OT'] }]);
	});

	it('keeps a Checkbox’s first Condition', () => {
		expect(
			mergeConditions(
				[
					{ propertyId: el, op: 'unchecked' },
					{ propertyId: el, op: 'checked' }
				],
				el,
				properties
			)
		).toEqual([{ propertyId: el, op: 'unchecked' }]);
	});
});
