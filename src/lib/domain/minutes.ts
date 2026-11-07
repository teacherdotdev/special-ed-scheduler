import { spansOnDay } from './freeTime';
import { union } from './intervals';
import { DAYS } from './time';
import type { MinutesPeriod, Provider, Session } from './types';

/** A month counts as 4 weeks, since the Template Week repeats and can't say "every fourth week". */
export const WEEKS_PER_MONTH = 4;

export const weeksIn = (period: MinutesPeriod) => (period === 'month' ? WEEKS_PER_MONTH : 1);

export const PERIOD_LABEL: Record<MinutesPeriod, string> = { week: 'week', month: 'month' };

export const MINUTES_TIP =
	'Your week repeats, so a month counts as 4 weeks: 120 min/month needs 30 min of Sessions each week.';

/**
 * How many minutes of one Provider's Sessions a Student is in each Template
 * Week: each Session's length times its Linked Days, with time the Student's
 * own Sessions overlap counted once. A group Session counts in full for each
 * of its Students, and Conflicts don't matter.
 */
export function scheduledMinutes(
	studentId: string,
	providerId: string,
	sessions: Session[]
): number {
	const theirs = sessions.filter(
		(s) => s.providerIds.includes(providerId) && s.studentIds.includes(studentId)
	);
	let total = 0;
	for (const day of DAYS)
		for (const [start, end] of union(spansOnDay(theirs, day))) total += end - start;
	return total;
}

/** A Student's Required Minutes with a Provider as entered, or undefined if they have none. */
export function requiredMinutes(provider: Provider, studentId: string): number | undefined {
	const n = provider.requiredMinutes[studentId];
	return typeof n === 'number' && n > 0 ? n : undefined;
}

export interface MinutesStatus {
	/** Scheduled Minutes, in the Provider's period (a month is 4 Template Weeks). */
	scheduled: number;
	/** Required Minutes as entered, in the Provider's period. */
	required?: number;
	period: MinutesPeriod;
	/** Scheduled reaches Required. */
	full: boolean;
	/** Scheduled goes over Required; still Fully Scheduled, but flagged. */
	over: boolean;
	marked: boolean;
	/** Fully Scheduled or Marked Scheduled: one of the Provider's scheduled Students. */
	scheduledStudent: boolean;
}

export function minutesStatus(
	provider: Provider,
	studentId: string,
	sessions: Session[]
): MinutesStatus {
	const period = provider.minutesPeriod ?? 'week';
	const scheduled = scheduledMinutes(studentId, provider.id, sessions) * weeksIn(period);
	const required = requiredMinutes(provider, studentId);
	const full = required !== undefined && scheduled >= required;
	const marked = provider.markedScheduled.includes(studentId);
	return {
		scheduled,
		required,
		period,
		full,
		over: required !== undefined && scheduled > required,
		marked,
		scheduledStudent: full || marked
	};
}

/** Converts minutes entered in one period to another. */
export function convertMinutes(n: number, from: MinutesPeriod, to: MinutesPeriod): number {
	return Math.round((n * weeksIn(to)) / weeksIn(from));
}

/** A Spreadsheet or typed cell as Required Minutes: a positive whole number, or undefined. */
export function parseMinutes(text: string): number | undefined | 'invalid' {
	const t = text.trim();
	if (!t) return undefined;
	const m = /^(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?\.?)?(?:\s*\/\s*(?:wk|week|mo|month))?$/i.exec(t);
	if (!m) return 'invalid';
	const n = Math.round(Number(m[1]));
	return n > 0 ? n : undefined;
}
