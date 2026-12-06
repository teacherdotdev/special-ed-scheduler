import { normalBlocksFor, type NormalBlock } from './freeTime';
import type { Day, Minute, Schedule, Session, Student } from './types';

/**
 * What a Full Printout's day page is made of (see docs/plans/print-modes.md):
 * rows of Sessions in time order, with the day's Normal Blocks among them.
 */

/** Sessions that overlap one another, directly or through another, printed side by side. */
export interface SessionRow {
	kind: 'sessions';
	start: Minute;
	end: Minute;
	sessions: Session[];
}

/** A Normal Block printed for context, naming only the printed Students it applies to. */
export interface NormalRow {
	kind: 'normal';
	start: Minute;
	end: Minute;
	block: NormalBlock;
}

export type AgendaRow = SessionRow | NormalRow;

/** The Sessions on one day, in time order. */
export function sessionsOnDay(sessions: Session[], day: Day): Session[] {
	return sessions
		.filter((s) => s.startDay <= day && day <= s.endDay)
		.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** One day's Sessions grouped into rows of overlapping ones, in time order. */
export function sessionRows(daySessions: Session[]): SessionRow[] {
	const rows: SessionRow[] = [];
	for (const s of [...daySessions].sort((a, b) => a.start - b.start || a.end - b.end)) {
		const last = rows.at(-1);
		if (last && s.start < last.end) {
			last.sessions.push(s);
			last.end = Math.max(last.end, s.end);
		} else rows.push({ kind: 'sessions', start: s.start, end: s.end, sessions: [s] });
	}
	return rows;
}

/**
 * The day's Normal Blocks that apply to a Student in the day's printed
 * Sessions, each naming only those Students.
 */
export function normalBlocksToPrint(
	daySessions: Session[],
	day: Day,
	students: Student[],
	schedules: Schedule[]
): NormalBlock[] {
	const ids = new Set(daySessions.flatMap((s) => s.studentIds));
	const printed = students.filter((s) => ids.has(s.id));
	return normalBlocksFor(printed, schedules)
		.filter((n) => n.block.startDay <= day && day <= n.block.endDay)
		.sort((a, b) => a.block.start - b.block.start || a.block.end - b.block.end);
}

/**
 * A day page's rows: its Sessions grouped by overlap, with its Normal Blocks
 * among them in time order, a Normal Block first when they start together.
 * Pass no Schedules to leave Normal Blocks out.
 */
export function dayAgenda(
	sessions: Session[],
	day: Day,
	students: Student[],
	schedules: Schedule[]
): AgendaRow[] {
	const daySessions = sessionsOnDay(sessions, day);
	const normal: AgendaRow[] = normalBlocksToPrint(daySessions, day, students, schedules).map(
		(block) => ({ kind: 'normal', start: block.block.start, end: block.block.end, block })
	);
	return [...normal, ...sessionRows(daySessions)].sort(
		(a, b) =>
			a.start - b.start ||
			Number(a.kind === 'sessions') - Number(b.kind === 'sessions') ||
			a.end - b.end
	);
}
