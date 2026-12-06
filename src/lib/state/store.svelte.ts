import { normalizeText, removePropertyFromAudience } from '$lib/domain/audience';
import { migrateData, protectedScheduleNames } from '$lib/domain/migrate';
import {
	deleteOption,
	hasOptions,
	inOptionOrder,
	newProperty,
	withOption
} from '$lib/domain/options';
import { moveItems, nextFolderColor, removeFolder } from '$lib/domain/folders';
import {
	assign,
	assignSessionStudents,
	findProviderByName,
	newProvider,
	unassign
} from '$lib/domain/providers';
import { applySpreadsheet, type Mapping, type Table } from '$lib/domain/spreadsheet';
import { applyImport, type ExportChoice, type TransferFile } from '$lib/domain/transfer';
import type {
	AppData,
	Folder,
	Property,
	PropertyType,
	PropertyValue,
	MinutesPeriod,
	Provider,
	Schedule,
	Session,
	Span,
	TableView,
	Window
} from '$lib/domain/types';

const STORAGE_KEY = 'service-scheduler:v1';
const HISTORY_KEY = 'service-scheduler:v1:history';
const HISTORY_LIMIT = 100;

interface History {
	past: string[];
	future: string[];
}

export const newId = () => crypto.randomUUID();

function emptyData(): AppData {
	return {
		properties: [
			newProperty(newId(), 'Grade', 'select'),
			newProperty(newId(), 'Teacher', 'select')
		],
		students: [],
		schedules: [],
		folders: [],
		sessions: [],
		providers: [],
		meId: null,
		views: {}
	};
}

/** Whether a Session's Students or Providers differ, so its Students may need Assigning. */
const peopleChanged = (a: Session | undefined, b: Session) =>
	!a ||
	a.studentIds.join() !== b.studentIds.join() ||
	a.providerIds.join() !== b.providerIds.join();

/** The saved data, and the names of any Protected Time Schedules migrating it dropped (ADR 0007). */
function load(): { data: AppData; dropped: string[] } {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) {
			const parsed = JSON.parse(raw) as AppData;
			return { data: migrateData(parsed), dropped: protectedScheduleNames(parsed.schedules) };
		}
	} catch {
		// Unreadable or blocked storage: start fresh.
	}
	return { data: emptyData(), dropped: [] };
}

const loaded = load();

function loadHistory(): History {
	try {
		const raw = localStorage.getItem(HISTORY_KEY);
		if (raw) {
			const h = JSON.parse(raw) as History;
			if (Array.isArray(h.past) && Array.isArray(h.future)) return h;
		}
	} catch {
		// No usable history; start with none.
	}
	return { past: [], future: [] };
}

const initialHistory = loadHistory();

/** Snapshots may predate the current data shape. */
const restore = (snapshot: string): AppData => migrateData(JSON.parse(snapshot));

/**
 * All app data, kept in browser storage (ADR-0001). Every change goes through
 * `change`, which records an undo snapshot and persists both the data and the
 * undo history, so a refresh loses neither.
 */
class Store {
	data = $state<AppData>(loaded.data);
	/**
	 * Protected Time Schedules dropped from the saved data on this load, for a
	 * one-time notice. The migrated data is saved right away so it shows once.
	 */
	droppedProtected = $state<string[]>(loaded.dropped);
	#past = $state<string[]>(initialHistory.past);
	#future = $state<string[]>(initialHistory.future);

	constructor() {
		if (loaded.dropped.length) this.#save();
	}

	get canUndo() {
		return this.#past.length > 0;
	}
	get canRedo() {
		return this.#future.length > 0;
	}

	/** Applies `fn` to a copy and swaps it in only if it succeeds, so a failed change leaves no trace. */
	change(fn: (d: AppData) => void) {
		const before = JSON.stringify($state.snapshot(this.data));
		const draft: AppData = JSON.parse(before);
		fn(draft);
		const after = JSON.stringify(draft);
		if (after === before) return;
		this.#past = [...this.#past.slice(-HISTORY_LIMIT + 1), before];
		this.#future = [];
		this.data = JSON.parse(after);
		this.#save();
	}

	undo() {
		const prev = this.#past.at(-1);
		if (!prev) return;
		this.#future = [...this.#future, JSON.stringify($state.snapshot(this.data))];
		this.#past = this.#past.slice(0, -1);
		this.data = restore(prev);
		this.#save();
	}

	redo() {
		const next = this.#future.at(-1);
		if (!next) return;
		this.#past = [...this.#past, JSON.stringify($state.snapshot(this.data))];
		this.#future = this.#future.slice(0, -1);
		this.data = restore(next);
		this.#save();
	}

	#save() {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(this.data)));
		} catch {
			// Storage full or blocked; the in-memory copy still works for this visit.
			return;
		}
		this.#saveHistory();
	}

	/** History is a nice-to-have: if storage runs short, drop the oldest steps until it fits. */
	#saveHistory() {
		let past = this.#past;
		const future = this.#future;
		while (true) {
			try {
				localStorage.setItem(HISTORY_KEY, JSON.stringify({ past, future }));
				return;
			} catch {
				if (past.length === 0) {
					try {
						localStorage.removeItem(HISTORY_KEY);
					} catch {
						// Nothing more to do.
					}
					return;
				}
				past = past.slice(Math.ceil(past.length / 2));
				this.#past = past;
			}
		}
	}

	importFile(file: TransferFile, choice: ExportChoice) {
		this.change((d) => applyImport(d, file, choice, newId));
	}

	/** Adds a Spreadsheet's new Students in one step, so one Undo takes it all back. */
	importSpreadsheet(table: Table, mapping: Mapping) {
		this.change((d) => applySpreadsheet(d, table, mapping, newId));
	}

	/** Replaces everything with a backup. It's one step, so Undo brings the old data back. */
	restoreBackup(backup: AppData) {
		this.change((d) => {
			d.properties = backup.properties;
			d.students = backup.students;
			d.schedules = backup.schedules;
			d.folders = backup.folders;
			d.sessions = backup.sessions;
			d.providers = backup.providers;
			d.meId = backup.meId;
			d.views = backup.views;
		});
	}

	// Providers

	/**
	 * Names the Provider the person using the tool is. Sessions nobody serves
	 * yet (all of them, on a first naming) become theirs.
	 */
	setMe(name: string) {
		if (!name.trim()) return;
		this.change((d) => {
			let me = findProviderByName(d.providers, name);
			if (!me) {
				me = newProvider(newId(), name, d.providers);
				d.providers.unshift(me);
			}
			d.meId = me.id;
			for (const s of d.sessions) if (s.providerIds.length === 0) s.providerIds = [me.id];
		});
	}

	/** Adds a Provider, or returns the one already called that. */
	addProvider(name: string): string | null {
		if (!name.trim()) return null;
		const existing = findProviderByName(this.data.providers, name);
		if (existing) return existing.id;
		const provider = newProvider(newId(), name, this.data.providers);
		this.change((d) => void d.providers.push(provider));
		return provider.id;
	}

	isProviderNameTaken(name: string, exceptId?: string) {
		const p = findProviderByName(this.data.providers, name);
		return !!p && p.id !== exceptId;
	}

	updateProvider(id: string, fn: (p: Provider) => void) {
		this.change((d) => {
			const p = d.providers.find((p) => p.id === id);
			if (p) fn(p);
		});
	}

	renameProvider(id: string, name: string): boolean {
		if (!name.trim() || this.isProviderNameTaken(name, id)) return false;
		this.updateProvider(id, (p) => (p.name = name.trim()));
		return true;
	}

	/**
	 * Removes the Provider from their Sessions; the Sessions themselves are kept.
	 * Their Required Minutes and Marked Scheduled go with them.
	 */
	deleteProvider(id: string) {
		this.change((d) => {
			d.providers = d.providers.filter((p) => p.id !== id);
			for (const s of d.sessions) s.providerIds = s.providerIds.filter((x) => x !== id);
			if (d.meId === id) d.meId = null;
			delete d.views[id];
		});
	}

	// Caseloads (ADR 0010)

	/** Puts Students on a Provider's Caseload as one step. */
	assignStudents(providerId: string, studentIds: string[]) {
		this.updateProvider(providerId, (p) => assign(p, studentIds));
	}

	/**
	 * Takes Students off a Provider's Caseload as one step, with their Required
	 * Minutes and Marked Scheduled. Their Sessions stay.
	 */
	unassignStudents(providerId: string, studentIds: string[]) {
		this.updateProvider(providerId, (p) => unassign(p, studentIds));
	}

	// Required Minutes (ADR 0008)

	/** Minutes are kept as entered, so switching reads the same numbers in the other period. */
	setMinutesPeriod(providerId: string, period: MinutesPeriod) {
		this.updateProvider(providerId, (p) => (p.minutesPeriod = period));
	}

	/** Only Students on the Caseload have Required Minutes, so setting some Assigns them. */
	setRequiredMinutes(providerId: string, studentId: string, minutes: number | undefined) {
		this.updateProvider(providerId, (p) => {
			if (minutes && minutes > 0) {
				p.requiredMinutes[studentId] = Math.round(minutes);
				assign(p, [studentId]);
			} else delete p.requiredMinutes[studentId];
		});
	}

	/** Marks or clears Marked Scheduled for some Students with one Provider, as one step. */
	setMarkedScheduled(providerId: string, studentIds: string[], marked: boolean) {
		this.updateProvider(providerId, (p) => {
			const rest = p.markedScheduled.filter((id) => !studentIds.includes(id));
			p.markedScheduled = marked ? [...rest, ...studentIds] : rest;
			if (marked) assign(p, studentIds);
		});
	}

	// Table views

	/** Saves which columns a table hides and their order: `roster`, or a Provider's id. */
	setView(key: string, view: TableView) {
		this.change((d) => (d.views[key] = { order: [...view.order], hidden: [...view.hidden] }));
	}

	// Properties

	/**
	 * Adds a Property. `place` also sets a table's view in the same change, so
	 * one undo takes back both, e.g. when a header's Insert left adds it there.
	 */
	addProperty(
		type: PropertyType,
		place?: { viewKey: string; view: (propertyId: string) => TableView }
	): Property {
		const names = {
			select: 'Select',
			multiSelect: 'Multi-select',
			checkbox: 'Checkbox',
			freeText: 'Text'
		};
		const property = newProperty(newId(), names[type], type);
		this.change((d) => {
			d.properties.push(property);
			if (place) {
				const view = place.view(property.id);
				d.views[place.viewKey] = { order: [...view.order], hidden: [...view.hidden] };
			}
		});
		return property;
	}

	renameProperty(id: string, name: string) {
		this.change((d) => {
			const p = d.properties.find((p) => p.id === id);
			if (p && name.trim()) p.name = name.trim();
		});
	}

	setPropertyIcon(id: string, icon: string) {
		this.change((d) => {
			const p = d.properties.find((p) => p.id === id);
			if (p) p.icon = icon;
		});
	}

	setShowInSessions(id: string, show: boolean) {
		this.change((d) => {
			const p = d.properties.find((p) => p.id === id);
			if (p) p.showInSessions = show;
		});
	}

	/** Also drops the Property's values and every Condition that used it. */
	deleteProperty(id: string) {
		this.change((d) => {
			d.properties = d.properties.filter((p) => p.id !== id);
			for (const s of d.students) delete s.values[id];
			for (const s of d.schedules) s.audience = removePropertyFromAudience(s.audience, id);
		});
	}

	// Students

	isNameTaken(name: string, exceptId?: string) {
		const key = normalizeText(name);
		return this.data.students.some((s) => s.id !== exceptId && normalizeText(s.name) === key);
	}

	/** Adds a Student to the Roster, and to a Provider's Caseload when added from it. */
	addStudent(name: string, assignTo?: string): string | null {
		if (!name.trim() || this.isNameTaken(name)) return null;
		const id = newId();
		this.change((d) => {
			d.students.push({ id, name: name.trim(), values: {} });
			const p = assignTo ? d.providers.find((p) => p.id === assignTo) : undefined;
			if (p) assign(p, [id]);
		});
		return id;
	}

	renameStudent(id: string, name: string): boolean {
		if (!name.trim() || this.isNameTaken(name, id)) return false;
		this.change((d) => {
			const s = d.students.find((s) => s.id === id);
			if (s) s.name = name.trim();
		});
		return true;
	}

	setValue(studentId: string, propertyId: string, value: PropertyValue | undefined) {
		this.change((d) => {
			const s = d.students.find((s) => s.id === studentId);
			const p = d.properties.find((p) => p.id === propertyId);
			if (!s || !p) return;
			if (typeof value === 'string') value = value.trim();
			if (value === undefined || value === '' || value === false) {
				delete s.values[propertyId];
				return;
			}
			if (typeof value === 'string' && hasOptions(p.type)) p.options = withOption(p.options, value);
			if (Array.isArray(value)) {
				// Kept once each, in Option order; none left means unset.
				p.options = value.reduce(withOption, p.options);
				value = inOptionOrder(value.reduce(withOption, [] as string[]), p.options);
				if (!value.length) {
					delete s.values[propertyId];
					return;
				}
			}
			s.values[propertyId] = value;
		});
	}

	deleteOption(propertyId: string, option: string) {
		this.change((d) => deleteOption(d, propertyId, option));
	}

	/** Removes the Student from their Sessions; the Sessions themselves are kept. */
	deleteStudent(id: string) {
		this.change((d) => {
			d.students = d.students.filter((s) => s.id !== id);
			for (const s of d.sessions) s.studentIds = s.studentIds.filter((x) => x !== id);
			for (const p of d.providers) unassign(p, [id]);
		});
	}

	// Schedules

	/** Adds a Schedule in the Folder the person is in (null for the top level). */
	createSchedule(folderId: string | null = null): string {
		const id = newId();
		this.change((d) =>
			d.schedules.push({
				id,
				name: 'Untitled schedule',
				audience: { kind: 'conditions', conditions: [] },
				windows: [],
				folderId
			})
		);
		return id;
	}

	updateSchedule(id: string, fn: (s: Schedule) => void) {
		this.change((d) => {
			const s = d.schedules.find((s) => s.id === id);
			if (s) fn(s);
		});
	}

	setWindows(id: string, windows: Window[]) {
		this.updateSchedule(id, (s) => (s.windows = windows));
	}

	deleteSchedule(id: string) {
		this.change((d) => (d.schedules = d.schedules.filter((s) => s.id !== id)));
	}

	// Folders (ADR 0009)

	createFolder(parentId: string | null, name = 'Untitled folder'): string {
		const id = newId();
		this.change((d) => d.folders.push({ id, name, color: nextFolderColor(d.folders), parentId }));
		return id;
	}

	updateFolder(id: string, fn: (f: Folder) => void) {
		this.change((d) => {
			const f = d.folders.find((f) => f.id === id);
			if (f) fn(f);
		});
	}

	/** Moves Schedules and Folders in one step, so one Undo puts them all back. */
	moveItems(items: { scheduleIds: string[]; folderIds: string[] }, target: string | null) {
		this.change((d) => moveItems(d, items, target));
	}

	/** Deletes a Folder with everything inside it; one Undo restores it all. */
	deleteFolder(id: string) {
		this.change((d) => removeFolder(d, id));
	}

	// Sessions

	createSession(span: Omit<Span, 'id'>, studentIds: string[], providerIds: string[]): string {
		const id = newId();
		this.change((d) => {
			const session = { ...span, id, title: '', notes: '', studentIds, providerIds };
			d.sessions.push(session);
			assignSessionStudents(d.providers, session);
		});
		return id;
	}

	/** Students booked in, or Providers added, are Assigned (ADR 0010). */
	updateSession(id: string, fn: (s: Session) => void) {
		this.change((d) => {
			const s = d.sessions.find((s) => s.id === id);
			if (!s) return;
			const before = structuredClone(s);
			fn(s);
			if (peopleChanged(before, s)) assignSessionStudents(d.providers, s);
		});
	}

	setSessions(sessions: Session[]) {
		this.change((d) => {
			const old = new Map(d.sessions.map((s) => [s.id, s]));
			d.sessions = sessions;
			for (const s of sessions)
				if (peopleChanged(old.get(s.id), s)) assignSessionStudents(d.providers, s);
		});
	}

	/** Move or resize several Sessions as one step. */
	moveSessions(changes: { id: string; rect: Omit<Span, 'id'> }[]) {
		this.change((d) => {
			for (const c of changes) {
				const s = d.sessions.find((s) => s.id === c.id);
				if (s) Object.assign(s, c.rect);
			}
		});
	}

	/** Copies with the same Students, Providers, title and notes at new times. Returns the copies' ids. */
	duplicateSessions(copies: { id: string; rect: Omit<Span, 'id'> }[]): string[] {
		const ids: string[] = [];
		this.change((d) => {
			for (const c of copies) {
				const source = d.sessions.find((s) => s.id === c.id);
				if (!source) continue;
				const id = newId();
				ids.push(id);
				d.sessions.push({ ...structuredClone(source), ...c.rect, id });
			}
		});
		return ids;
	}

	deleteSessions(ids: string[]) {
		this.change((d) => (d.sessions = d.sessions.filter((s) => !ids.includes(s.id))));
	}

	/**
	 * Merge Sessions into the first one: it takes the combined time, keeps its
	 * title, and gathers every distinct note.
	 */
	mergeSessions(ids: string[], rect: Omit<Span, 'id'>): string {
		const [keep] = ids;
		this.change((d) => {
			const merged = ids.map((id) => d.sessions.find((s) => s.id === id)!).filter(Boolean);
			const first = merged[0];
			Object.assign(first, rect);
			first.notes = [...new Set(merged.map((s) => s.notes.trim()).filter(Boolean))].join('\n\n');
			d.sessions = d.sessions.filter((s) => s.id === keep || !ids.includes(s.id));
		});
		return keep;
	}

	deleteSession(id: string) {
		this.change((d) => (d.sessions = d.sessions.filter((s) => s.id !== id)));
	}
}

export const store = new Store();
