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

export function commonFreeTime(
	students: Student[],
	data: Pick<AppData, 'schedules' | 'sessions'>,
	day: Day
): Interval[] {
	return students.reduce((acc, s) => intersect(acc, freeTime(s, data, day)), WHOLE_DAY);
}

export interface Layer {
	start: number;
	end: number;
	/** Schedules covering this time for at least one selected Student, in Schedule order. */
	scheduleIds: string[];
}

/**
 * Split a day into segments by which Schedules take time from at least one
 * selected Student, for the Planner. A Schedule leaves a hole wherever every
 * selected Student it applies to has Protected Time.
 */
export function plannerLayers(students: Student[], schedules: Schedule[], day: Day): Layer[] {
	const kept = new Map(students.map((st) => [st.id, protectedTime(st, schedules, day)]));
	const taken = schedules
		.filter((s) => !s.protected)
		.map((s) => ({
			id: s.id,
			intervals: union(
				...students
					.filter((st) => matchesAudience(st, s.audience))
					.map((st) => takenBySchedule(s, day, kept.get(st.id)))
			)
		}));
	return segment(taken);
}

/** Split a day into segments by which Protected Time applies to at least one selected Student. */
export function protectedLayers(students: Student[], schedules: Schedule[], day: Day): Layer[] {
	return segment(
		schedules
			.filter((s) => s.protected && students.some((st) => matchesAudience(st, s.audience)))
			.map((s) => ({ id: s.id, intervals: intersect(WHOLE_DAY, spansOnDay(s.windows, day)) }))
	);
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
	options: { excludeSessionId?: string } = {}
): Blocker[] {
	const out: Blocker[] = [];
	const kept = protectedTime(student, data.schedules, day);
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

/** A Session conflicts wherever it covers time that isn't one of its Students' Free Time. */
export function sessionConflicts(session: Session, data: AppData): Conflict[] {
	const out: Conflict[] = [];
	for (const id of session.studentIds) {
		const student = data.students.find((s) => s.id === id);
		if (!student) continue;
		for (let d = session.startDay; d <= session.endDay; d++) {
			const day = d as Day;
			const blockers = blockersFor(student, data, day, [session.start, session.end], {
				excludeSessionId: session.id
			});
			if (blockers.length > 0) out.push({ studentId: id, day, blockers });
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
