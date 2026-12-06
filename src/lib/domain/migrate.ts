import { repairFolders } from './folders';
import { spansOnDay } from './freeTime';
import { subtract } from './intervals';
import { defaultIcon, ensureOptions } from './options';
import { RETIRED_COLORS, nextColor } from './palette';
import { DAYS, GRID_END, GRID_START } from './time';
import type {
	AppData,
	MinutesPeriod,
	Property,
	Provider,
	Schedule,
	Session,
	Span,
	Student,
	TableView,
	Tier,
	Window
} from './types';

/** Select Properties were called Text before; older saves and files still say so. */
export function migrateProperties(properties: Property[]): Property[] {
	return properties.map((p) => {
		const type = (p.type as string) === 'text' ? 'select' : p.type;
		return {
			...p,
			type,
			options: p.options ?? [],
			icon: p.icon ?? defaultIcon(p.name, type),
			// Properties weren't shown in Sessions before.
			showInSessions: p.showInSessions ?? false
		};
	});
}

type LegacyWindow = Span & { tier?: string; color?: string; label?: string };

type LegacySchedule = Omit<Schedule, 'windows'> & {
	kind?: string;
	mode?: string;
	protected?: boolean;
	color?: string;
	windows: LegacyWindow[];
};

const isProtected = (s: LegacySchedule) => s.kind === 'protected' || s.protected === true;

/**
 * The names of Protected Time Schedules in saved data or a file, which
 * migrating drops (ADR 0007), so the person can be told which went.
 */
export function protectedScheduleNames(schedules: unknown): string[] {
	if (!Array.isArray(schedules)) return [];
	return (schedules as LegacySchedule[])
		.filter((s) => s && isProtected(s))
		.map((s) => s.name || 'Untitled schedule');
}

const asTier = (t: unknown): Tier | undefined =>
	t === 'busy' || t === 'nonPreferred' || t === 'normal' ? t : undefined;

/**
 * Schedules used to be Allow (only the marked time is open) or Deny (the marked
 * time is taken), and before that Availability or Blocking. An Allow Schedule
 * becomes an ordinary Schedule over the rest of the day, so Free Time is
 * unchanged; see ADR 0003. Everyone Audiences used to carry no Conditions.
 *
 * Then a Schedule had a kind (Busy, Non-preferred or Protected Time) and one
 * color. Now each Window has its own tier, color and Label (ADR 0007): a
 * Schedule's Windows take its kind and color, and Protected Time is dropped.
 */
export function migrateSchedules(
	schedules: Schedule[],
	newId: () => string = () => crypto.randomUUID()
): Schedule[] {
	const legacy = schedules as unknown as LegacySchedule[];
	const used = legacy.flatMap((s) => (s.color ? [s.color] : []));
	return legacy
		.filter((s) => !isProtected(s))
		.map(({ mode, protected: _p, kind, color, ...s }) => {
			const allow = mode === 'allow' || mode === 'availability';
			const scheduleColor = color ? (RETIRED_COLORS[color] ?? color) : nextColor(used);
			const scheduleTier = allow ? 'busy' : asTier(kind);
			const spans = allow ? invertWindows(s.windows, newId) : s.windows;
			return {
				...s,
				windows: spans.map((w: LegacyWindow): Window => ({
					id: w.id,
					startDay: w.startDay,
					endDay: w.endDay,
					start: w.start,
					end: w.end,
					tier: scheduleTier ?? asTier(w.tier) ?? 'busy',
					color: w.color ? (RETIRED_COLORS[w.color] ?? w.color) : scheduleColor,
					label: typeof w.label === 'string' ? w.label : ''
				})),
				audience: { ...s.audience, conditions: s.audience.conditions ?? [] }
			};
		});
}

/** The time Windows leave open on each day, as Windows, joining identical times on neighbouring days. */
export function invertWindows(windows: Span[], newId: () => string): Span[] {
	const out: Span[] = [];
	for (const day of DAYS) {
		for (const [start, end] of subtract([[GRID_START, GRID_END]], spansOnDay(windows, day))) {
			const prev = out.find((w) => w.start === start && w.end === end && w.endDay === day - 1);
			if (prev) prev.endDay = day;
			else out.push({ id: newId(), startDay: day, endDay: day, start, end });
		}
	}
	return out;
}

/**
 * An earlier bug let an Option/Alt-drag copy keep its source's id (and display
 * fields like color). Give repeated ids fresh ones and keep only real fields.
 */
export function repairSpans(data: AppData, newId: () => string = () => crypto.randomUUID()) {
	const seen = new Set<string>();
	const unique = (id: string) => {
		const next = seen.has(id) ? newId() : id;
		seen.add(next);
		return next;
	};
	for (const s of data.schedules) {
		s.windows = s.windows.map((w): Window => ({
			id: unique(w.id),
			startDay: w.startDay,
			endDay: w.endDay,
			start: w.start,
			end: w.end,
			tier: w.tier,
			color: w.color,
			label: w.label
		}));
	}
	data.sessions = data.sessions.map((s): Session => ({
		id: unique(s.id),
		startDay: s.startDay,
		endDay: s.endDay,
		start: s.start,
		end: s.end,
		title: s.title,
		notes: s.notes,
		studentIds: s.studentIds,
		// Sessions had no Providers before.
		providerIds: s.providerIds ?? []
	}));
}

const asPeriod = (p: unknown): MinutesPeriod => (p === 'month' ? 'month' : 'week');

/**
 * Providers came without Required Minutes or Marked Scheduled (ADR 0008), and
 * then without a Caseload (ADR 0010). A save from before Caseloads puts every
 * Student on every Provider's Caseload, so nobody drops off anyone's list, and
 * a Provider who had no Minutes column enters them per week. Entries for
 * Students no longer on the Roster, or not on the Caseload, are dropped.
 */
export function migrateProviders(
	providers: Provider[],
	students: Pick<Student, 'id'>[]
): Provider[] {
	const live = new Set(students.map((s) => s.id));
	return providers.map((p) => {
		const assigned = Array.isArray(p.assigned)
			? [...new Set(p.assigned)].filter((id) => live.has(id))
			: students.map((s) => s.id);
		const onCaseload = new Set(assigned);
		const required: Record<string, number> = {};
		for (const [id, n] of Object.entries(p.requiredMinutes ?? {}))
			if (onCaseload.has(id) && typeof n === 'number' && n > 0) required[id] = Math.round(n);
		return {
			...p,
			color: RETIRED_COLORS[p.color] ?? p.color,
			minutesPeriod: asPeriod(p.minutesPeriod),
			assigned,
			requiredMinutes: required,
			markedScheduled: [...new Set(p.markedScheduled ?? [])].filter((id) => onCaseload.has(id))
		};
	});
}

/** A saved table view, kept only if it's the right shape. */
function migrateViews(views: unknown): Record<string, TableView> {
	if (!views || typeof views !== 'object') return {};
	const out: Record<string, TableView> = {};
	for (const [key, v] of Object.entries(views as Record<string, Partial<TableView>>))
		if (v && Array.isArray(v.order) && Array.isArray(v.hidden))
			out[key] = { order: [...v.order], hidden: [...v.hidden] };
	return out;
}

/** A Multi-select with no Options is unset, so it's stored without a value. */
export function dropEmptyValues(students: Pick<Student, 'values'>[]): void {
	for (const s of students)
		for (const [id, v] of Object.entries(s.values))
			if (Array.isArray(v) && !v.some((x) => x.trim())) delete s.values[id];
}

/** Bring saved data from any earlier version up to the current shape. */
export function migrateData(data: AppData): AppData {
	const next = {
		...data,
		properties: migrateProperties(data.properties),
		schedules: migrateSchedules(data.schedules),
		// Providers came later; a save without them has nobody named yet.
		providers: migrateProviders(data.providers ?? [], data.students),
		meId: data.meId ?? null,
		// Table views came with Caseloads (ADR 0010).
		views: migrateViews(data.views)
	};
	dropEmptyValues(next.students);
	ensureOptions(next);
	repairSpans(next);
	// Folders came later; older data has none, so every Schedule sits at the top level.
	repairFolders(next);
	return next;
}
