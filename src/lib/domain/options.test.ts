import { describe, expect, it } from 'vitest';
import {
	conditionChoices,
	defaultIcon,
	deleteOption,
	ensureOptions,
	inOptionOrder,
	withOption
} from './options';
import type { AppData } from './types';

function data(): AppData {
	return {
		properties: [
			{
				id: 'g',
				name: 'Grade',
				type: 'select',
				options: ['4th', '5th'],
				icon: 'tag',
				showInSessions: false
			}
		],
		students: [
			{ id: 'a', name: 'Iris', values: { g: '5th' } },
			{ id: 'b', name: 'Lena', values: { g: '5th' } }
		],
		schedules: [
			{
				id: 's',
				name: '4th Grade Recess',
				color: '#000',
				protected: false,
				audience: {
					kind: 'conditions',
					conditions: [{ propertyId: 'g', op: 'anyOf', values: ['4th', '5th'] }]
				},
				windows: []
			}
		],
		sessions: [],
		providers: [],
		meId: null
	};
}

describe('Options', () => {
	it('adds an Option once, ignoring case', () => {
		expect(withOption(['4th'], ' 4TH ')).toEqual(['4th']);
		expect(withOption(['4th'], '5th')).toEqual(['4th', '5th']);
	});

	it('keeps an Option no Student uses so Conditions can still offer it', () => {
		const d = data();
		const c = d.schedules[0].audience;
		if (c.kind !== 'conditions' || c.conditions[0].op !== 'anyOf') throw new Error();
		expect(conditionChoices(c.conditions[0], d)).toEqual(['4th', '5th']);
	});

	it('offers a Condition’s own values even if the Option was lost', () => {
		const d = data();
		d.properties[0].options = [];
		const c = d.schedules[0].audience;
		if (c.kind !== 'conditions' || c.conditions[0].op !== 'anyOf') throw new Error();
		expect(conditionChoices(c.conditions[0], d)).toEqual(['4th', '5th']);
	});

	it('deleting an Option clears it from Students and Conditions', () => {
		const d = data();
		deleteOption(d, 'g', '5TH');
		expect(d.properties[0].options).toEqual(['4th']);
		expect(d.students.map((s) => s.values)).toEqual([{}, {}]);
		const a = d.schedules[0].audience;
		expect(a.kind === 'conditions' && a.conditions[0]).toEqual({
			propertyId: 'g',
			op: 'anyOf',
			values: ['4th']
		});
	});

	it('fills in Options for data saved before Options existed', () => {
		const d = data();
		// @ts-expect-error older saves have no options
		delete d.properties[0].options;
		d.students[0].values.g = '3rd';
		ensureOptions(d);
		expect(d.properties[0].options).toEqual(['3rd', '5th', '4th']);
	});
});

describe('Multi-select Options', () => {
	function multi(): AppData {
		const d = data();
		d.properties.push({
			id: 'sv',
			name: 'Services',
			type: 'multiSelect',
			options: ['Speech', 'OT'],
			icon: 'list-checks',
			showInSessions: false
		});
		d.students[0].values.sv = ['Speech', 'OT'];
		d.students[1].values.sv = ['OT'];
		return d;
	}

	it('deleting an Option removes it from each Student, clearing those left with none', () => {
		const d = multi();
		deleteOption(d, 'sv', 'ot');
		expect(d.properties[1].options).toEqual(['Speech']);
		expect(d.students.map((s) => s.values.sv)).toEqual([['Speech'], undefined]);
		expect('sv' in d.students[1].values).toBe(false);
	});

	it('fills in Options every Student uses', () => {
		const d = multi();
		d.properties[1].options = [];
		d.students[1].values.sv = ['PT', 'OT'];
		ensureOptions(d);
		expect(d.properties[1].options).toEqual(['Speech', 'OT', 'PT']);
	});

	it('orders values by the Property’s Options, unknown ones last', () => {
		expect(inOptionOrder(['OT', 'Art', 'speech'], ['Speech', 'OT'])).toEqual([
			'speech',
			'OT',
			'Art'
		]);
	});
});

describe('defaultIcon', () => {
	it('picks icons that fit common Properties', () => {
		expect(defaultIcon('Grade', 'select')).toBe('graduation-cap');
		expect(defaultIcon('Teacher', 'select')).toBe('user');
		expect(defaultIcon('EL', 'checkbox')).toBe('languages');
		expect(defaultIcon('Bus rider', 'checkbox')).toBe('square-check');
		expect(defaultIcon('Room', 'select')).toBe('circle-chevron-down');
		expect(defaultIcon('Services', 'multiSelect')).toBe('list-checks');
		expect(defaultIcon('Room', 'freeText')).toBe('type');
	});
});

describe('Text Properties', () => {
	function withRoom(): AppData {
		const d = data();
		d.properties.push({
			id: 'r',
			name: 'Room',
			type: 'freeText',
			options: [],
			icon: 'type',
			showInSessions: false
		});
		d.students[0].values.r = '12';
		d.students[1].values.r = 'P1';
		return d;
	}

	it('have no Options, even after their values are loaded', () => {
		const d = withRoom();
		ensureOptions(d);
		expect(d.properties[1].options).toEqual([]);
	});

	it('offer the values Students have in a Condition, like Name', () => {
		expect(conditionChoices({ propertyId: 'r', op: 'anyOf', values: ['14'] }, withRoom())).toEqual([
			'12',
			'P1',
			'14'
		]);
	});
});
