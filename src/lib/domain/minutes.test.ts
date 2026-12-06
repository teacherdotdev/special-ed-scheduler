import { describe, expect, it } from 'vitest';
import { convertMinutes, minutesStatus, parseMinutes, scheduledMinutes } from './minutes';
import type { Day, Provider, Session } from './types';

const session = (
	id: string,
	startDay: Day,
	endDay: Day,
	start: number,
	end: number,
	studentIds: string[],
	providerIds = ['me']
): Session => ({ id, startDay, endDay, start, end, studentIds, providerIds, title: '', notes: '' });

const provider = (over: Partial<Provider> = {}): Provider => ({
	id: 'me',
	name: 'Elliot',
	color: '#000',
	icon: 'user',
	minutesPeriod: 'week',
	assigned: [],
	requiredMinutes: {},
	markedScheduled: [],
	...over
});

describe('scheduledMinutes', () => {
	it('multiplies each Session’s length by its Linked Days', () => {
		expect(scheduledMinutes('ava', 'me', [session('a', 0, 2, 540, 570, ['ava'])])).toBe(90);
	});

	it('counts time the Student’s own Sessions overlap once', () => {
		const sessions = [
			session('a', 0, 0, 540, 570, ['ava']),
			session('b', 0, 0, 555, 585, ['ava', 'ben'])
		];
		expect(scheduledMinutes('ava', 'me', sessions)).toBe(45);
		// A group Session counts in full for each of its Students.
		expect(scheduledMinutes('ben', 'me', sessions)).toBe(30);
	});

	it('counts only the Provider’s Sessions with the Student', () => {
		const sessions = [
			session('a', 0, 0, 540, 570, ['ava']),
			session('ot', 1, 1, 540, 600, ['ava'], ['ot']),
			session('shared', 2, 2, 540, 560, ['ava'], ['ot', 'me']),
			session('other', 3, 3, 540, 600, ['ben'])
		];
		expect(scheduledMinutes('ava', 'me', sessions)).toBe(50);
		expect(scheduledMinutes('ava', 'ot', sessions)).toBe(80);
	});
});

describe('minutesStatus', () => {
	const sessions = [session('a', 0, 1, 540, 570, ['ava'])];

	it('is Fully Scheduled once Scheduled reaches Required', () => {
		const s = minutesStatus(provider({ requiredMinutes: { ava: 60 } }), 'ava', sessions);
		expect(s).toMatchObject({ scheduled: 60, required: 60, full: true, over: false });
		expect(s.scheduledStudent).toBe(true);
	});

	it('flags going over, but still counts it as Fully Scheduled', () => {
		const s = minutesStatus(provider({ requiredMinutes: { ava: 45 } }), 'ava', sessions);
		expect(s).toMatchObject({ full: true, over: true });
	});

	it('reads a month as 4 weeks', () => {
		const p = provider({ minutesPeriod: 'month', requiredMinutes: { ava: 240 } });
		expect(minutesStatus(p, 'ava', sessions)).toMatchObject({
			scheduled: 240,
			required: 240,
			full: true
		});
		expect(minutesStatus({ ...p, requiredMinutes: { ava: 300 } }, 'ava', sessions).full).toBe(
			false
		);
	});

	it('leaves Students without Required Minutes unscheduled unless Marked Scheduled', () => {
		expect(minutesStatus(provider(), 'ava', sessions)).toMatchObject({
			required: undefined,
			full: false,
			scheduledStudent: false
		});
		expect(minutesStatus(provider({ markedScheduled: ['ava'] }), 'ava', sessions)).toMatchObject({
			marked: true,
			scheduledStudent: true
		});
	});
});

describe('parseMinutes and convertMinutes', () => {
	it('reads whole minutes, with or without units', () => {
		expect(parseMinutes('60')).toBe(60);
		expect(parseMinutes(' 120 min/month ')).toBe(120);
		expect(parseMinutes('30 mins')).toBe(30);
		expect(parseMinutes('')).toBeUndefined();
		expect(parseMinutes('0')).toBeUndefined();
		expect(parseMinutes('weekly')).toBe('invalid');
	});

	it('converts between weeks and months', () => {
		expect(convertMinutes(120, 'month', 'week')).toBe(30);
		expect(convertMinutes(30, 'week', 'month')).toBe(120);
		expect(convertMinutes(60, 'week', 'week')).toBe(60);
	});
});
