import { matchesAudience } from './audience';
import { intersect, overlaps, subtract, union, type Interval } from './intervals';
import { coversDay } from './spans';
import { GRID_END, GRID_START } from './time';
import type {
	AppData,
	BlockingTier,
	Day,
	Schedule,
	Session,
	Span,
	Student,
	Tier,
	Window
} from './types';

const WHOLE_DAY: Interval[] = [[GRID_START, GRID_END]];

export function spansOnDay(spans: Span[], day: Day): Interval[] {
	return union(spans.filter((s) => coversDay(s, day)).map((s) => [s.start, s.end] as Interval));
}

export function schedulesFor(student: Student, schedules: Schedule[]): Schedule[] {
	return schedules.filter((s) => matchesAudience(student, s.audience));
}

export function sessionsFor(studentId: string, sessions: Session[]): Session[] {
	return sessions.filter((s) => s.studentIds.includes(studentId));
}

/** What each Kind of Block is called. */
export const KIND_NAMES: Record<Tier, string> = {
	busy: 'Busy',
	nonPreferred: 'Non-preferred',
	normal: 'Normal'
};

/** What a Block goes by: its Label, or its Schedule's name. */
export function windowName(window: Window, schedule: Schedule): string {
	return window.label.trim() || schedule.name || 'Untitled schedule';
}

/** One Window of a Student's Schedules on a day, clipped to the day shown. */
export interface Marked {
	scheduleId: string;
	name: string;
	color: string;
	tier: Tier;
	start: number;
	end: number;
}

/** Every Window marking time for a Student on a day. */
export function markedFor(student: Student, schedules: Schedule[], day: Day): Marked[] {
	return schedulesFor(student, schedules).flatMap((s) =>
		s.windows
			.filter((w) => coversDay(w, day))
			.flatMap((w) =>
				intersect(WHOLE_DAY, [[w.start, w.end]]).map(([start, end]) => ({
					scheduleId: s.id,
					name: windowName(w, s),
					color: w.color,
					tier: w.tier,
					start,
					end
				}))
			)
	);
}

/** A Normal Block shown in the Planner, with the selected Students it applies to. */
export interface NormalBlock {
	scheduleId: string;
	block: Window;
	/** Its Label, or its Schedule's name. */
	name: string;
	studentIds: string[];
}

/**
 * Every Normal Block that applies to at least one of the Students, in Schedule
 * order, with which of them it applies to (ADR 0012).
 */
export function normalBlocksFor(students: Student[], schedules: Schedule[]): NormalBlock[] {
	return schedules.flatMap((s) => {
		const studentIds = students.filter((st) => matchesAudience(st, s.audience)).map((st) => st.id);
		if (!studentIds.length) return [];
		return s.windows
			.filter((w) => w.tier === 'normal')
			.map((block) => ({ scheduleId: s.id, block, name: windowName(block, s), studentIds }));
	});
}

const intervalsOf = (marked: Marked[], tier: BlockingTier): Interval[] =>
	union(marked.filter((m) => m.tier === tier).map((m) => [m.start, m.end] as Interval));

/** One Student's Schedules resolved on their own: where they're Busy, and where only Non-preferred. */
export interface Resolved {
	busy: Interval[];
	nonPreferred: Interval[];
}

/**
 * Resolve one Student's Windows for a day: Busy over Non-preferred. However
 * many Windows overlap, the Student is Busy once.
 */
export function resolveStudent(student: Student, schedules: Schedule[], day: Day): Resolved {
	return resolveMarked(markedFor(student, schedules, day));
}

function resolveMarked(marked: Marked[]): Resolved {
	const busy = intervalsOf(marked, 'busy');
	return { busy, nonPreferred: subtract(intervalsOf(marked, 'nonPreferred'), busy) };
}

/**
 * Time outside every Busy and Non-preferred Window, less Sessions. A Student
 * with no Schedules is free all day.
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
 * so a Student under two Schedules still counts once. What blocks them is named
 * on hover, not here.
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
export type ConflictLevel = BlockingTier;

export interface Blocker {
	label: string;
	kind: 'schedule' | 'session';
	id: string;
	level: ConflictLevel;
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
	const seen = new Set<string>();
	for (const s of schedulesFor(student, data.schedules)) {
		for (const w of s.windows) {
			// A Normal Block is there for context; it never keeps anyone from being seen.
			if (w.tier === 'normal' || !overlaps(spansOnDay([w], day), [range])) continue;
			const name = windowName(w, s);
			const label = w.label.trim() ? `${name} (${s.name || 'Untitled schedule'})` : name;
			const key = `${s.id}|${label}|${w.tier}`;
			if (seen.has(key)) continue;
			seen.add(key);
			out.push({ label, kind: 'schedule', id: s.id, level: w.tier });
		}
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
 * Free Time.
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
