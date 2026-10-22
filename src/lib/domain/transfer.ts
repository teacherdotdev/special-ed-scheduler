import { normalizeText } from './audience';
import { clone } from './clone';
import { dropEmptyValues, migrateProperties, migrateSchedules } from './migrate';
import { ensureOptions, newProperty, withOption } from './options';
import { findProviderByName, newProvider, sessionsOf } from './providers';
import {
	NAME_PROPERTY_ID,
	type AppData,
	type Audience,
	type Property,
	type PropertyValue,
	type Provider,
	type Schedule,
	type Session,
	type Student
} from './types';

type FileStudent = { name: string; values: Record<string, PropertyValue> };

/** A Session in a file names its Students, since Student ids don't travel. */
export type FileSession = Omit<Session, 'id' | 'studentIds'> & { studentNames: string[] };

/**
 * A file a Provider can send to teammates: some Schedules, a Caseload, some
 * Providers' weeks, or any mix. Ids inside the file are only meaningful within
 * the file; on import, Properties, Students and Providers are matched by name
 * and everything else gets fresh ids.
 */
export interface TransferFile {
	app: 'service-scheduler';
	version: 1;
	properties: Property[];
	students?: FileStudent[];
	schedules?: Schedule[];
	providers?: Provider[];
	/** The Providers' Sessions; their providerIds point only at the file's Providers. */
	sessions?: FileSession[];
	/** The Sessions' Students, when the Caseload isn't in the file. */
	sessionStudents?: FileStudent[];
}

export interface ExportChoice {
	includeCaseload: boolean;
	scheduleIds: string[];
	/** Providers whose weeks to include; none when omitted. */
	providerIds?: string[];
}

function usedPropertyIds(audience: Audience): string[] {
	return audience.conditions.map((c) => c.propertyId);
}

const toFileStudent = ({ name, values }: FileStudent): FileStudent => ({ name, values });

export function buildExport(data: AppData, choice: ExportChoice): TransferFile {
	const schedules = data.schedules.filter((s) => choice.scheduleIds.includes(s.id));
	const providerIds = choice.providerIds ?? [];
	const providers = data.providers.filter((p) => providerIds.includes(p.id));
	const sessions = data.sessions.filter((s) =>
		s.providerIds.some((id) => providerIds.includes(id))
	);
	const studentIds = new Set(sessions.flatMap((s) => s.studentIds));
	const sessionStudents = choice.includeCaseload
		? []
		: data.students.filter((s) => studentIds.has(s.id));
	const needed = new Set([
		...schedules.flatMap((s) => usedPropertyIds(s.audience)),
		...sessionStudents.flatMap((s) => Object.keys(s.values))
	]);
	const file: TransferFile = {
		app: 'service-scheduler',
		version: 1,
		properties: data.properties.filter((p) => choice.includeCaseload || needed.has(p.id))
	};
	if (choice.includeCaseload) file.students = data.students.map(toFileStudent);
	if (schedules.length) file.schedules = schedules;
	if (providers.length) {
		const nameOf = new Map(data.students.map((s) => [s.id, s.name]));
		file.providers = providers;
		file.sessions = sessions.map(({ id: _, studentIds, providerIds: ids, ...rest }) => ({
			...rest,
			providerIds: ids.filter((id) => providerIds.includes(id)),
			studentNames: studentIds.flatMap((id) => nameOf.get(id) ?? [])
		}));
		if (sessionStudents.length) file.sessionStudents = sessionStudents.map(toFileStudent);
	}
	return clone(file);
}

export class TransferError extends Error {}

export function parseTransferFile(text: string): TransferFile {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		throw new TransferError('This file isn’t valid JSON.');
	}
	const f = raw as Partial<TransferFile>;
	if (!f || f.app !== 'service-scheduler')
		throw new TransferError('This isn’t a Service Scheduler file.');
	if (f.version !== 1) throw new TransferError(`Unsupported file version: ${String(f.version)}.`);
	if (!Array.isArray(f.properties) || f.properties.some((p) => !p?.id || !p.name || !p.type))
		throw new TransferError('The file’s Properties are malformed.');
	if (f.students && !f.students.every((s) => typeof s?.name === 'string' && s.values))
		throw new TransferError('The file’s Students are malformed.');
	if (f.schedules && !f.schedules.every((s) => s?.id && Array.isArray(s.windows) && s.audience))
		throw new TransferError('The file’s Schedules are malformed.');
	if (f.providers && !f.providers.every((p) => p?.id && typeof p.name === 'string'))
		throw new TransferError('The file’s Providers are malformed.');
	if (
		f.sessions &&
		!f.sessions.every((s) => Array.isArray(s?.providerIds) && Array.isArray(s.studentNames))
	)
		throw new TransferError('The file’s Sessions are malformed.');
	if (f.sessionStudents && !f.sessionStudents.every((s) => typeof s?.name === 'string' && s.values))
		throw new TransferError('The file’s Students are malformed.');
	return {
		...f,
		properties: migrateProperties(f.properties),
		...(f.schedules ? { schedules: migrateSchedules(f.schedules) } : {})
	} as TransferFile;
}

export interface ImportPlan {
	/** File Property id → existing Property id, or null if it will be created. */
	propertyMatches: { property: Property; existingId: string | null }[];
	students: { name: string; exists: boolean }[];
	schedules: { id: string; name: string; color: string; protected: boolean; exists: boolean }[];
	/** existingSessions counts the Sessions an import would replace. */
	providers: {
		id: string;
		name: string;
		color: string;
		icon: string;
		sessions: number;
		existingId: string | null;
		existingSessions: number;
	}[];
}

function findProperty(existing: Property[], p: Property): Property | undefined {
	return existing.find((e) => e.type === p.type && normalizeText(e.name) === normalizeText(p.name));
}

export function planImport(data: AppData, file: TransferFile): ImportPlan {
	const names = new Set(data.students.map((s) => normalizeText(s.name)));
	const scheduleNames = new Set(data.schedules.map((s) => normalizeText(s.name)));
	return {
		propertyMatches: file.properties.map((p) => ({
			property: p,
			existingId: findProperty(data.properties, p)?.id ?? null
		})),
		students: (file.students ?? []).map((s) => ({
			name: s.name,
			exists: names.has(normalizeText(s.name))
		})),
		schedules: (file.schedules ?? []).map((s) => ({
			id: s.id,
			name: s.name,
			color: s.color,
			protected: s.protected,
			exists: scheduleNames.has(normalizeText(s.name))
		})),
		providers: (file.providers ?? []).map((p) => {
			const existing = findProviderByName(data.providers, p.name);
			return {
				id: p.id,
				name: p.name,
				color: p.color,
				icon: p.icon,
				sessions: (file.sessions ?? []).filter((s) => s.providerIds.includes(p.id)).length,
				existingId: existing?.id ?? null,
				existingSessions: existing ? sessionsOf(existing.id, data.sessions).length : 0
			};
		})
	};
}

/**
 * Merge a file into the app's data. Students are matched by Name and updated;
 * chosen Schedules are always added as new Schedules. A chosen Provider is
 * matched by name (or added), and the file's Sessions replace their week.
 */
export function applyImport(
	data: AppData,
	file: TransferFile,
	choice: ExportChoice,
	newId: () => string
): void {
	const schedules = (file.schedules ?? []).filter((s) => choice.scheduleIds.includes(s.id));
	const providers = (file.providers ?? []).filter((p) => choice.providerIds?.includes(p.id));
	const sessions = (file.sessions ?? []).filter((s) =>
		s.providerIds.some((id) => providers.some((p) => p.id === id))
	);
	const sessionNames = new Set(sessions.flatMap((s) => s.studentNames.map(normalizeText)));
	const sessionStudents = [...(file.students ?? []), ...(file.sessionStudents ?? [])].filter((s) =>
		sessionNames.has(normalizeText(s.name))
	);
	const needed = new Set([
		...schedules.flatMap((s) => usedPropertyIds(s.audience)),
		...sessionStudents.flatMap((s) => Object.keys(s.values))
	]);
	const idMap = new Map<string, string>([[NAME_PROPERTY_ID, NAME_PROPERTY_ID]]);

	for (const p of file.properties) {
		if (!choice.includeCaseload && !needed.has(p.id)) continue;
		const match = findProperty(data.properties, p);
		if (match) {
			idMap.set(p.id, match.id);
			match.options = [...match.options, ...p.options].reduce(withOption, [] as string[]);
		} else {
			const id = newId();
			data.properties.push({
				...newProperty(id, p.name, p.type, p.icon),
				options: [...p.options],
				showInSessions: p.showInSessions
			});
			idMap.set(p.id, id);
		}
	}

	const findStudent = (name: string): Student | undefined =>
		data.students.find((s) => normalizeText(s.name) === normalizeText(name));
	const mapValues = (incoming: FileStudent) => {
		const values: Record<string, PropertyValue> = {};
		for (const [fileId, v] of Object.entries(incoming.values)) {
			const id = idMap.get(fileId);
			if (id) values[id] = Array.isArray(v) ? [...v] : v;
		}
		dropEmptyValues([{ values }]);
		return values;
	};
	const addStudent = (incoming: FileStudent) =>
		data.students.push({ id: newId(), name: incoming.name.trim(), values: mapValues(incoming) });

	if (choice.includeCaseload) {
		for (const incoming of file.students ?? []) {
			if (!incoming.name.trim()) continue;
			const existing = findStudent(incoming.name);
			if (existing) Object.assign(existing.values, mapValues(incoming));
			else addStudent(incoming);
		}
	}
	// A Session's Students join the Caseload if they're missing; existing ones are left as they are.
	for (const incoming of sessionStudents)
		if (incoming.name.trim() && !findStudent(incoming.name)) addStudent(incoming);

	for (const s of schedules) {
		const audience: Audience = {
			kind: s.audience.kind,
			conditions: s.audience.conditions
				.filter((c) => idMap.has(c.propertyId))
				.map((c) => ({ ...clone(c), propertyId: idMap.get(c.propertyId)! }))
		};
		data.schedules.push({
			id: newId(),
			name: s.name,
			color: s.color,
			protected: s.protected,
			audience,
			windows: s.windows.map((w) => ({ ...w, id: newId() }))
		});
	}

	const providerMap = new Map<string, string>();
	for (const p of providers) {
		let target = findProviderByName(data.providers, p.name);
		if (!target) {
			target = { ...newProvider(newId(), p.name, data.providers), color: p.color, icon: p.icon };
			data.providers.push(target);
		}
		providerMap.set(p.id, target.id);
	}
	// Replace each chosen Provider's week. A Session they shared with someone
	// else stays, without them; one only they served goes.
	const replaced = new Set(providerMap.values());
	data.sessions = data.sessions.flatMap((s) => {
		if (!s.providerIds.some((id) => replaced.has(id))) return [s];
		const providerIds = s.providerIds.filter((id) => !replaced.has(id));
		return providerIds.length ? [{ ...s, providerIds }] : [];
	});
	for (const s of sessions) {
		const { studentNames, providerIds, ...rest } = clone(s);
		data.sessions.push({
			...rest,
			id: newId(),
			providerIds: providerIds.flatMap((id) => providerMap.get(id) ?? []),
			studentIds: studentNames.flatMap((name) => findStudent(name)?.id ?? [])
		});
	}
	ensureOptions(data);
}
