import { spansOnDay } from './freeTime';
import { subtract } from './intervals';
import { defaultIcon, ensureOptions } from './options';
import { RETIRED_COLORS } from './palette';
import { DAYS, GRID_END, GRID_START } from './time';
import type { AppData, Property, Schedule, Session, Student, Window } from './types';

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

type LegacySchedule = Omit<Schedule, 'kind' | 'windows'> & {
	kind?: Schedule['kind'];
	mode?: string;
	protected?: boolean;
	windows: (Window & { tier?: string })[];
};

/**
 * Schedules used to be Allow (only the marked time is open) or Deny (the marked
 * time is taken), and before that Availability or Blocking. An Allow Schedule
 * becomes an ordinary Schedule over the rest of the day, so Free Time is
 * unchanged; see ADR 0003. Everyone Audiences used to carry no Conditions.
 * Protected Time was a flag, and for a while each Window had its own tier: a
 * Schedule whose Windows were all Non-preferred becomes Non-preferred.
 */
export function migrateSchedules(
	schedules: Schedule[],
	newId: () => string = () => crypto.randomUUID()
): Schedule[] {
	return (schedules as unknown as LegacySchedule[]).map(({ mode, protected: prot, ...s }) => {
		const allow = mode === 'allow' || mode === 'availability';
		const allNonPreferred =
			s.windows.length > 0 && s.windows.every((w) => w.tier === 'nonPreferred');
		const kind: Schedule['kind'] =
			s.kind ?? (allow ? 'busy' : prot ? 'protected' : allNonPreferred ? 'nonPreferred' : 'busy');
		return {
			...s,
			kind,
			windows: allow ? invertWindows(s.windows, newId) : s.windows.map(({ tier: _, ...w }) => w),
			color: RETIRED_COLORS[s.color] ?? s.color,
			audience: { ...s.audience, conditions: s.audience.conditions ?? [] }
		};
	});
}

/** The time Windows leave open on each day, as Windows, joining identical times on neighbouring days. */
export function invertWindows(windows: Window[], newId: () => string): Window[] {
	const out: Window[] = [];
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
			end: w.end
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
		providers: (data.providers ?? []).map((p) => ({
			...p,
			color: RETIRED_COLORS[p.color] ?? p.color
		})),
		meId: data.meId ?? null
	};
	dropEmptyValues(next.students);
	ensureOptions(next);
	repairSpans(next);
	return next;
}
