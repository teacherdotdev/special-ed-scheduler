/**
 * The made-up school day the welcome art draws, one Monday from 8:00 to 3:00:
 * the time outside school hours for Everyone, then recess, lunch and specials
 * for 4th and 5th grade. Together they leave three gaps, and a Session is booked in one.
 */
export type Span = [number, number];

export const DAY: Span = [8 * 60, 15 * 60];

/** Each sample Window has its own color, as in the Schedule editor. */
export interface SampleSchedule {
	name: string;
	audience: string;
	windows: { span: Span; color: string }[];
}

const h = (hour: number, minute = 0) => hour * 60 + minute;

const GREY = '#5b6b82';
const RECESS = '#30a46c';
const LUNCH = '#f76b15';
const SPECIALS = '#6e56cf';

export const SCHOOL: SampleSchedule = {
	name: 'Outside School Hours',
	audience: 'Everyone',
	windows: [
		{ span: [h(8), h(8, 30)], color: GREY },
		{ span: [h(14, 30), h(15)], color: GREY }
	]
};

export const FOURTH: SampleSchedule = {
	name: '4th Grade Day',
	audience: 'Grade is 4th',
	windows: [
		{ span: [h(10), h(10, 30)], color: RECESS },
		{ span: [h(11, 30), h(12, 15)], color: LUNCH },
		{ span: [h(13, 15), h(14)], color: SPECIALS }
	]
};

export const FIFTH: SampleSchedule = {
	name: '5th Grade Day',
	audience: 'Grade is 5th',
	windows: [
		{ span: [h(10, 30), h(11)], color: RECESS },
		{ span: [h(12), h(12, 30)], color: LUNCH },
		{ span: [h(14), h(14, 30)], color: SPECIALS }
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
