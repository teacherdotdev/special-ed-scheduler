import { matchesAudience } from './audience';
import { intersect, overlaps, subtract, union, type Interval } from './intervals';
import { coversDay } from './spans';
import { GRID_END, GRID_START } from './time';
import type { AppData, Day, Schedule, Session, Span, Student, Tier } from './types';

const WHOLE_DAY: Interval[] = [[GRID_START, GRID_END]];

export function spansOnDay(spans: Span[], day: Day): Interval[] {
	return union(spans.filter((s) => coversDay(s, day)).map((s) => [s.start, s.end] as Interval));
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

/** The time a Schedule's Windows of one tier mark on a day, less any time kept free. */
function tierTime(schedule: Schedule, tier: Tier, day: Day, kept: Interval[]): Interval[] {
	if (schedule.protected) return [];
	return subtract(
		spansOnDay(
			schedule.windows.filter((w) => w.tier === tier),
			day
		),
		kept
	);
}

/** One Student's Schedules resolved on their own: where they're Busy, and where only Non-preferred. */
export interface Resolved {
	busy: Interval[];
	nonPreferred: Interval[];
}

/**
 * Resolve one Student's Schedules for a day: Protected Time over Busy over
 * Non-preferred. However many Schedules overlap, the Student is Busy once.
 * Only the Student's own Protected Time frees their time (ADR 0006).
 */
export function resolveStudent(student: Student, schedules: Schedule[], day: Day): Resolved {
	const mine = schedulesFor(student, schedules);
	const kept = protectedTime(student, schedules, day);
	const busy = union(...mine.map((s) => tierTime(s, 'busy', day, kept)));
	const nonPreferred = subtract(
		union(...mine.map((s) => tierTime(s, 'nonPreferred', day, kept))),
		busy
	);
	return { busy, nonPreferred };
}

/**
 * Time outside every Busy and Non-preferred Window, plus Protected Time, less
 * Sessions. A Student with no Schedules is free all day.
 */
export function freeTime(
	student: Student,
	data: Pick<AppData, 'schedules' | 'sessions'>,
	day: Day,
	options: { excludeSessionId?: string } = {}
): Interval[] {
	const { busy, nonPreferred } = resolveStudent(student, data.schedules, day);
	const sessions = spansOnDay(
		sessionsFor(student.id, data.sessions).filter((s) => s.id !== options.excludeSessionId),
		day
	);
	return subtract(WHOLE_DAY, union(busy, nonPreferred, sessions));
}

/** Where any Student in a group has Protected Time, for the Planner to outline. */
export function groupProtectedTime(
	students: Student[],
	schedules: Schedule[],
	day: Day
): Interval[] {
	return union(...students.map((st) => protectedTime(st, schedules, day)));
}

/** Time that's Free Time for every Student in the group. */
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
	/** How many selected Students are Busy here. */
	busy: number;
	/** How many are Non-preferred here and not Busy. */
	nonPreferred: number;
}

/**
 * Split a day into segments by how many selected Students are Busy or
 * Non-preferred, for the Planner. Each Student is resolved on their own first,
 * so a Student under two Schedules still counts once.
 */
export function plannerLayers(students: Student[], schedules: Schedule[], day: Day): Layer[] {
	const resolved = students.map((st) => resolveStudent(st, schedules, day));
	const edges = new Set<number>();
	for (const r of resolved)
		for (const [s, e] of [...r.busy, ...r.nonPreferred]) edges.add(s).add(e);
	const sorted = [...edges].sort((a, b) => a - b);
	const covers = (intervals: Interval[], start: number, end: number) =>
		intervals.some(([s, e]) => s <= start && end <= e);

	const layers: Layer[] = [];
	for (let i = 0; i < sorted.length - 1; i++) {
		const [start, end] = [sorted[i], sorted[i + 1]];
		const busy = resolved.filter((r) => covers(r.busy, start, end)).length;
		const nonPreferred = resolved.filter((r) => covers(r.nonPreferred, start, end)).length;
		if (busy === 0 && nonPreferred === 0) continue;
		const last = layers[layers.length - 1];
		if (last && last.end === start && last.busy === busy && last.nonPreferred === nonPreferred)
			last.end = end;
		else layers.push({ start, end, busy, nonPreferred });
	}
	return layers;
}

/** Busy: Busy time or another Session. Non-preferred: only Non-preferred time. */
export type ConflictLevel = Tier;

export interface Blocker {
	label: string;
	kind: 'schedule' | 'session';
	id: string;
	level: ConflictLevel;
}

/**
 * What keeps a Student from being free at some point inside a range on a day.
 * A Schedule with both tiers there is one Busy blocker.
 */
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
		const label = s.name || 'Untitled schedule';
		if (overlaps(tierTime(s, 'busy', day, kept), [range]))
			out.push({ label, kind: 'schedule', id: s.id, level: 'busy' });
		else if (overlaps(tierTime(s, 'nonPreferred', day, kept), [range]))
			out.push({ label, kind: 'schedule', id: s.id, level: 'nonPreferred' });
	}
	for (const s of sessionsFor(student.id, data.sessions)) {
		if (s.id === options.excludeSessionId) continue;
		if (overlaps(spansOnDay([s], day), [range]))
			out.push({ label: s.title || 'Another Session', kind: 'session', id: s.id, level: 'busy' });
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
 * Free Time. Each Student's own Protected Time frees only them.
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
				excludeSessionId: session.id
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

/**
 * A Session's worst Conflict, for its Students or its Providers: Busy, then
 * Non-preferred, or null if it has none.
 */
export function conflictLevel(session: Session, data: AppData): ConflictLevel | null {
	if (providerConflicts(session, data.sessions).length > 0) return 'busy';
	const levels = sessionConflicts(session, data).flatMap((c) => c.blockers.map((b) => b.level));
	if (levels.includes('busy')) return 'busy';
	return levels.length ? 'nonPreferred' : null;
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
