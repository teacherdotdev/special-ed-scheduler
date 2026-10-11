/**
 * The made-up school day the welcome art draws, one Monday from 8:00 to 3:00:
 * the time outside school hours for Everyone, then recess, lunch and specials
 * for 4th and 5th grade. Together they leave three gaps, and a Session is booked in one.
 */
export type Span = [number, number];

export const DAY: Span = [8 * 60, 15 * 60];

export interface SampleSchedule {
	name: string;
	audience: string;
	color: string;
	windows: Span[];
}

import { SCHEDULE_COLOR } from '$lib/domain/palette';

const h = (hour: number, minute = 0) => hour * 60 + minute;

export const SCHOOL: SampleSchedule = {
	name: 'Outside School Hours',
	audience: 'Everyone',
	color: SCHEDULE_COLOR,
	windows: [
		[h(8), h(8, 30)],
		[h(14, 30), h(15)]
	]
};

export const FOURTH: SampleSchedule = {
	name: '4th Grade Day',
	audience: 'Grade is 4th',
	color: SCHEDULE_COLOR,
	windows: [
		[h(10), h(10, 30)],
		[h(11, 30), h(12, 15)],
		[h(13, 15), h(14)]
	]
};

export const FIFTH: SampleSchedule = {
	name: '5th Grade Day',
	audience: 'Grade is 5th',
	color: SCHEDULE_COLOR,
	windows: [
		[h(10, 30), h(11)],
		[h(12), h(12, 30)],
		[h(14), h(14, 30)]
	]
};

export const SESSION = { start: h(12, 30), end: h(13, 15), label: 'Speech group · 12:30' };

export const STUDENTS = [
	{ name: 'Ava Brooks', grade: '4th', teacher: 'Ms. Rivera' },
	{ name: 'Iris Chen', grade: '4th', teacher: 'Ms. Rivera' },
	{ name: 'Jonah Patel', grade: '4th', teacher: 'Mr. Chen' },
	{ name: 'Lena Park', grade: '5th', teacher: 'Mr. Brooks' },
	{ name: 'Milo Ortiz', grade: '5th', teacher: 'Mr. Brooks' }
];

export const formatHour = (m: number) => {
	const hr = Math.floor(m / 60);
	return `${hr > 12 ? hr - 12 : hr}:${String(m % 60).padStart(2, '0')}`;
};
