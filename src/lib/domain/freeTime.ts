import { matchesAudience } from './audience';
import { intersect, overlaps, subtract, union, type Interval } from './intervals';
import { coversDay } from './spans';
import { GRID_END, GRID_START } from './time';
import type { AppData, Day, Schedule, Session, Span, Student } from './types';

const WHOLE_DAY: Interval[] = [[GRID_START, GRID_END]];

export function spansOnDay(spans: Span[], day: Day): Interval[] {
	return union(spans.filter((s) => coversDay(s, day)).map((s) => [s.start, s.end] as Interval));
}

/**
 * The time a Schedule takes away from a Student on a day: its marked time,
 * less the Student's Protected Time. Protected Time itself takes nothing.
 */
export function takenBySchedule(schedule: Schedule, day: Day, kept: Interval[] = []): Interval[] {
	if (schedule.protected) return [];
	return subtract(spansOnDay(schedule.windows, day), kept);
}

/** The time a Student's Protected Time keeps free on a day, whatever else covers it. */
export function protectedTime(student: Student, schedules: Schedule[], day: Day): Interval[] {
	return intersect(
		WHOLE_DAY,
		union(
			...schedulesFor(student, schedules)
				.filter((s) => s.protected)
				.map((s) => spansOnDay(s.windows, day))
		)
	);
}

export function schedulesFor(student: Student, schedules: Schedule[]): Schedule[] {
	return schedules.filter((s) => matchesAudience(student, s.audience));
}

export function sessionsFor(studentId: string, sessions: Session[]): Session[] {
	return sessions.filter((s) => s.studentIds.includes(studentId));
}

/**
 * Time outside every Schedule, plus Protected Time, less Sessions. A Student
 * with no Schedules is free all day.
 */
export function freeTime(
	student: Student,
	data: Pick<AppData, 'schedules' | 'sessions'>,
	day: Day,
	options: { excludeSessionId?: string } = {}
): Interval[] {
	const applicable = schedulesFor(student, data.schedules);
	const busy = union(
		...applicable.filter((s) => !s.protected).map((s) => spansOnDay(s.windows, day))
	);
	const free = union(subtract(WHOLE_DAY, busy), protectedTime(student, data.schedules, day));
	const sessions = spansOnDay(
		sessionsFor(student.id, data.sessions).filter((s) => s.id !== options.excludeSessionId),
		day
	);
	return subtract(free, sessions);
}

/** The time any Student in a group has Protected Time, which the Planner keeps free for all of them. */
export function groupProtectedTime(
	students: Student[],
	schedules: Schedule[],
	day: Day
): Interval[] {
	return union(...students.map((st) => protectedTime(st, schedules, day)));
}

/**
 * Time free for every Student in the group, plus any of their Protected Time,
 * less all of their Sessions. Booking into Protected Time that isn't some
 * Student's own Free Time still makes a Conflict for that Student.
 */
export function commonFreeTime(
	students: Student[],
	data: Pick<AppData, 'schedules' | 'sessions'>,
	day: Day
): Interval[] {
	const free = students.reduce((acc, s) => intersect(acc, freeTime(s, data, day)), WHOLE_DAY);
	const sessions = union(...students.map((s) => spansOnDay(sessionsFor(s.id, data.sessions), day)));
	return union(free, subtract(groupProtectedTime(students, data.schedules, day), sessions));
}

export interface Layer {
	start: number;
	end: number;
	/** Schedules covering this time for at least one selected Student, in Schedule order. */
	scheduleIds: string[];
}

/**
 * Split a day into segments by which Schedules take time from at least one
 * selected Student, for the Planner. Any selected Student's Protected Time
 * leaves a hole in every Schedule, for the whole group.
 */
export function plannerLayers(students: Student[], schedules: Schedule[], day: Day): Layer[] {
	const kept = groupProtectedTime(students, schedules, day);
	const taken = schedules
		.filter((s) => !s.protected && students.some((st) => matchesAudience(st, s.audience)))
		.map((s) => ({ id: s.id, intervals: takenBySchedule(s, day, kept) }));
	return segment(taken);
}

function segment(taken: { id: string; intervals: Interval[] }[]): Layer[] {
	const edges = new Set<number>();
	for (const t of taken) for (const [s, e] of t.intervals) edges.add(s).add(e);
	const sorted = [...edges].sort((a, b) => a - b);

	const layers: Layer[] = [];
	for (let i = 0; i < sorted.length - 1; i++) {
		const [start, end] = [sorted[i], sorted[i + 1]];
		const scheduleIds = taken
			.filter((t) => t.intervals.some(([s, e]) => s <= start && end <= e))
			.map((t) => t.id);
		if (scheduleIds.length === 0) continue;
		const last = layers[layers.length - 1];
		if (last && last.end === start && sameIds(last.scheduleIds, scheduleIds)) last.end = end;
		else layers.push({ start, end, scheduleIds });
	}
	return layers;
}

function sameIds(a: string[], b: string[]) {
	return a.length === b.length && a.every((x, i) => x === b[i]);
}

export interface Blocker {
	label: string;
	kind: 'schedule' | 'session';
	id: string;
}

/** What keeps a Student from being free at some point inside a range on a day. */
export function blockersFor(
	student: Student,
	data: Pick<AppData, 'schedules' | 'sessions'>,
	day: Day,
	range: Interval,
	options: {
		excludeSessionId?: string;
		/** Protected Time of others the Student is grouped with, which also overrides their Schedules. */
		alsoKept?: Interval[];
	} = {}
): Blocker[] {
	const out: Blocker[] = [];
	const kept = union(protectedTime(student, data.schedules, day), options.alsoKept ?? []);
	for (const s of schedulesFor(student, data.schedules)) {
		if (overlaps(takenBySchedule(s, day, kept), [range]))
			out.push({ label: s.name || 'Untitled schedule', kind: 'schedule', id: s.id });
	}
	for (const s of sessionsFor(student.id, data.sessions)) {
		if (s.id === options.excludeSessionId) continue;
		if (overlaps(spansOnDay([s], day), [range]))
			out.push({ label: s.title || 'Another Session', kind: 'session', id: s.id });
	}
	return out;
}

export interface Conflict {
	studentId: string;
	day: Day;
	blockers: Blocker[];
}

/**
 * A Session conflicts wherever it covers time that isn't one of its Students'
 * Free Time, except that any of its Students' Protected Time frees it from
 * every Schedule for all of them. Other Sessions still conflict there.
 */
export function sessionConflicts(session: Session, data: AppData): Conflict[] {
	const out: Conflict[] = [];
	const students = session.studentIds
		.map((id) => data.students.find((s) => s.id === id))
		.filter((s) => !!s);
	for (const student of students) {
		for (let d = session.startDay; d <= session.endDay; d++) {
			const day = d as Day;
			const blockers = blockersFor(student, data, day, [session.start, session.end], {
				excludeSessionId: session.id,
				alsoKept: groupProtectedTime(students, data.schedules, day)
			});
			if (blockers.length > 0) out.push({ studentId: student.id, day, blockers });
		}
	}
	return out;
}

export interface ProviderConflict {
	providerId: string;
	day: Day;
	/** The Provider's other Session at the same time. */
	other: Session;
}

/** A Session conflicts wherever one of its Providers has another Session at the same time. */
export function providerConflicts(session: Session, sessions: Session[]): ProviderConflict[] {
	const out: ProviderConflict[] = [];
	for (const providerId of session.providerIds) {
		for (const other of sessions) {
			if (other.id === session.id || !other.providerIds.includes(providerId)) continue;
			if (other.start >= session.end || session.start >= other.end) continue;
			for (let d = session.startDay; d <= session.endDay; d++) {
				const day = d as Day;
				if (coversDay(other, day)) out.push({ providerId, day, other });
			}
		}
	}
	return out;
}

/** Whether a Session has any Conflict, for its Students or its Providers. */
export function hasConflict(session: Session, data: AppData): boolean {
	return (
		providerConflicts(session, data.sessions).length > 0 ||
		sessionConflicts(session, data).length > 0
	);
}

export interface Block {
	startDay: Day;
	endDay: Day;
	start: number;
	end: number;
}

/**
 * Join each day's intervals into blocks, stacking the same time on consecutive
 * days into one, so the Planner can outline Mon–Fri 10:00 as a single block.
 */
export function stackDays(byDay: Interval[][]): Block[] {
	const out: Block[] = [];
	let open: Block[] = [];
	byDay.forEach((intervals, d) => {
		const day = d as Day;
		const next: Block[] = [];
		for (const [start, end] of intervals) {
			const above = open.find((b) => b.start === start && b.end === end);
			if (above) {
				above.endDay = day;
				next.push(above);
			} else {
				const block = { startDay: day, endDay: day, start, end };
				out.push(block);
				next.push(block);
			}
		}
		open = next;
	});
	return out;
}
