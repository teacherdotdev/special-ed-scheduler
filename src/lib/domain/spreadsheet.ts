import { assign } from './providers';
import { normalizeText } from './audience';
import { parseMinutes } from './minutes';
import { findOption, hasOptions, inOptionOrder, newProperty, withOption } from './options';
import type { AppData, Property, PropertyType, PropertyValue, Provider } from './types';

/**
 * A Spreadsheet's sheet once read: its header row and the rows below it, every
 * row as wide as the headers. Cells are text however the file stored them.
 */
export interface Table {
	headers: string[];
	rows: string[][];
}

/** Reads CSV per RFC 4180, also accepting semicolon- and tab-separated files. */
export function parseCsv(text: string): string[][] {
	text = text.replace(/^﻿/, '');
	const sep = sniffSeparator(text);
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quoted) {
			if (ch === '"' && text[i + 1] === '"') {
				cell += '"';
				i++;
			} else if (ch === '"') quoted = false;
			else cell += ch;
		} else if (ch === '"' && cell === '') quoted = true;
		else if (ch === sep) {
			row.push(cell);
			cell = '';
		} else if (ch === '\r' || ch === '\n') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = '';
		} else cell += ch;
	}
	if (cell !== '' || row.length) {
		row.push(cell);
		rows.push(row);
	}
	return rows;
}

/** The separator used most in the first line, outside quotes; comma when there's a tie. */
function sniffSeparator(text: string): string {
	const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
	let quoted = false;
	for (const ch of text) {
		if (ch === '"') quoted = !quoted;
		else if (!quoted && (ch === '\n' || ch === '\r')) break;
		else if (!quoted && ch in counts) counts[ch]++;
	}
	return Object.entries(counts).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

const isBlankRow = (row: string[]) => row.every((c) => c.trim() === '');

/** The first non-empty row is the headers; empty rows are dropped. */
export function toTable(rows: string[][]): Table | null {
	const filled = rows.filter((r) => !isBlankRow(r));
	if (!filled.length) return null;
	const width = Math.max(...filled.map((r) => r.length));
	const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
	const [head, ...body] = filled;
	return {
		headers: pad(head).map((h, i) => h.trim() || `Column ${i + 1}`),
		rows: body.map(pad)
	};
}

// Guessing

export const DELIMITERS = [
	{ label: 'Comma', value: ',' },
	{ label: 'Semicolon', value: ';' },
	{ label: 'Slash', value: '/' },
	{ label: 'Pipe', value: '|' },
	{ label: 'Line break', value: '\n' }
];

const YES = ['yes', 'y', 'true', '1', 'x', '✓', '✔', 'checked'];
const NO = ['no', 'n', 'false', '0', 'unchecked'];

/** How a column's cells become values once its type is chosen. */
export interface Conversion {
	type: PropertyType;
	/** Splits a Multi-select cell into Options. */
	delimiter: string;
	/** Checkbox cells that count as checked or unchecked, ignoring case. */
	checked: string[];
	unchecked: string[];
}

const nonBlank = (values: string[]) => values.map((v) => v.trim()).filter(Boolean);

const distinct = (values: string[]) => values.reduce(withOption, [] as string[]);

function splitCell(value: string, delimiter: string): string[] {
	const parts = delimiter === '\n' ? value.split(/\r\n|\r|\n/) : value.split(delimiter);
	return distinct(nonBlank(parts));
}

/** Settings worth starting from for every type, so switching types keeps a good guess. */
export function guessSettings(values: string[]): Omit<Conversion, 'type'> {
	values = nonBlank(values);
	const inCells = (d: string) =>
		values.filter((v) => (d === '\n' ? /\r|\n/.test(v) : v.includes(d))).length;
	const delimiter = DELIMITERS.map((d) => d.value).reduce((a, b) =>
		inCells(b) > inCells(a) ? b : a
	);

	const kinds = distinct(values);
	let checked = kinds.filter((v) => YES.includes(normalizeText(v)));
	let unchecked = kinds.filter((v) => NO.includes(normalizeText(v)));
	// Two values, one of them a yes or a no: the other must be its opposite.
	if (kinds.length === 2 && checked.length + unchecked.length === 1) {
		const other = kinds.find((v) => !checked.includes(v) && !unchecked.includes(v))!;
		if (checked.length) unchecked = [other];
		else checked = [other];
	}
	return {
		delimiter,
		checked: checked.length ? checked : ['Yes', 'Y', 'True', 'X'],
		unchecked: unchecked.length ? unchecked : ['No', 'N', 'False']
	};
}

/** Text unless the values look like yes/no, lists of repeated Options, or a few repeated values. */
export function guessType(values: string[]): PropertyType {
	values = nonBlank(values);
	if (!values.length) return 'freeText';
	const yesNo = values.filter((v) => [...YES, ...NO].includes(normalizeText(v))).length;
	if (yesNo / values.length >= 0.8) return 'checkbox';

	const { delimiter } = guessSettings(values);
	const parts = values.flatMap((v) => splitCell(v, delimiter));
	if (parts.length > values.length && distinct(parts).length / parts.length <= 0.6)
		return 'multiSelect';

	const kinds = distinct(values).length;
	if (kinds / values.length <= 0.6 && kinds <= 50) return 'select';
	return 'freeText';
}

export type Destination =
	| { kind: 'skip' }
	| { kind: 'name' }
	| { kind: 'firstName' }
	| { kind: 'lastName' }
	| { kind: 'property'; propertyId: string }
	| { kind: 'new'; name: string }
	/** A Provider's Required Minutes, read in that Provider's period (ADR 0008). */
	| { kind: 'minutes'; providerId: string };

export interface ColumnSetup {
	destination: Destination;
	/** The type the data looks like, shown as Suggested. */
	suggested: PropertyType;
	/** For a column matched to a Property, its type is that Property's. */
	conversion: Conversion;
}

export interface Mapping {
	columns: ColumnSetup[];
	/** How First and Last columns join into a Name. */
	nameOrder: 'firstLast' | 'lastFirst';
}

/** A header to match on: no case, spacing or punctuation, and no unit in brackets after it. */
const simplify = (header: string) =>
	normalizeText(header.replace(/\s*\([^)]*\)\s*$/, '')).replace(/[\s_.-]+/g, ' ');
const NAME = ['name', 'student', 'student name', 'full name', 'student full name'];
const FIRST = ['first', 'first name', 'firstname', 'given name', 'student first name'];
const LAST = ['last', 'last name', 'lastname', 'surname', 'family name', 'student last name'];
const MINUTES = ['minutes', 'required minutes', 'service minutes', 'iep minutes', 'min'];

export function columnValues(table: Table, column: number, rows?: number[]): string[] {
	return (rows ?? table.rows.map((_, i) => i)).map((i) => table.rows[i][column]);
}

/**
 * Columns start matched to Name (or First and Last), or to the Property with
 * their header's name; the rest start skipped. Each gets a guessed type.
 */
export function guessMapping(
	table: Table,
	properties: Property[],
	providers: Pick<Provider, 'id' | 'name'>[] = [],
	meId: string | null = null
): Mapping {
	const headers = table.headers.map(simplify);
	// "Minutes" is Me's; "Ana minutes" or "Minutes Ana" is Ana's.
	const minutesFor = (h: string) =>
		(MINUTES.includes(h) ? providers.find((p) => p.id === meId) : undefined) ??
		providers.find((p) =>
			[`${simplify(p.name)} minutes`, `minutes ${simplify(p.name)}`].includes(h)
		);
	const nameAt = headers.findIndex((h) => NAME.includes(h));
	const used = new Set<string>();
	const columns = headers.map((h, i): ColumnSetup => {
		const values = columnValues(table, i);
		const suggested = guessType(values);
		const conversion = { type: suggested, ...guessSettings(values) };
		const setup = (destination: Destination) => ({ destination, suggested, conversion });

		if (i === nameAt) return setup({ kind: 'name' });
		if (nameAt < 0 && FIRST.includes(h)) return setup({ kind: 'firstName' });
		if (nameAt < 0 && LAST.includes(h)) return setup({ kind: 'lastName' });
		const provider = minutesFor(h);
		if (provider && !used.has(provider.id)) {
			used.add(provider.id);
			return setup({ kind: 'minutes', providerId: provider.id });
		}
		const match = properties.find((p) => !used.has(p.id) && normalizeText(p.name) === h);
		if (match) {
			used.add(match.id);
			conversion.type = match.type;
			return setup({ kind: 'property', propertyId: match.id });
		}
		return setup({ kind: 'skip' });
	});
	return { columns, nameOrder: 'firstLast' };
}

// Converting

/** A cell's value under a Conversion. Blank cells are unset; a misfit is a Checkbox cell that's neither. */
export function convertCell(
	raw: string,
	conversion: Conversion
): { value?: PropertyValue; misfit?: true } {
	const text = raw.trim();
	if (!text) return {};
	const key = normalizeText(text);
	switch (conversion.type) {
		case 'multiSelect': {
			const parts = splitCell(text, conversion.delimiter);
			return parts.length ? { value: parts } : {};
		}
		case 'checkbox':
			if (conversion.checked.some((v) => normalizeText(v) === key)) return { value: true };
			if (conversion.unchecked.some((v) => normalizeText(v) === key)) return { value: false };
			return { misfit: true };
		default:
			return { value: text };
	}
}

/** The type a column's values will take: a matched Property's own, or the one chosen. */
function typeOf(setup: ColumnSetup, properties: Property[]): PropertyType {
	const d = setup.destination;
	if (d.kind === 'property')
		return properties.find((p) => p.id === d.propertyId)?.type ?? setup.conversion.type;
	return setup.conversion.type;
}

export interface ColumnReport {
	/** A few distinct cells and what they become. */
	samples: { raw: string; value?: PropertyValue; misfit: boolean }[];
	/** Options this column would add to its Property. */
	newOptions: string[];
	/** Cells that don't fit, by value. */
	misfits: { value: string; count: number }[];
}

export function columnReport(
	table: Table,
	column: number,
	setup: ColumnSetup,
	properties: Property[],
	rows?: number[]
): ColumnReport {
	const conversion = { ...setup.conversion, type: typeOf(setup, properties) };
	const cells = nonBlank(columnValues(table, column, rows));
	if (setup.destination.kind === 'minutes') {
		const misfits = new Map<string, number>();
		for (const raw of cells)
			if (parseMinutes(raw) === 'invalid') misfits.set(raw, (misfits.get(raw) ?? 0) + 1);
		return {
			samples: [...new Set(cells)].slice(0, 5).map((raw) => {
				const n = parseMinutes(raw);
				return n === 'invalid'
					? { raw, misfit: true }
					: { raw, value: n === undefined ? undefined : String(n), misfit: false };
			}),
			newOptions: [],
			misfits: [...misfits].map(([value, count]) => ({ value, count }))
		};
	}
	const samples = [...new Set(cells)].slice(0, 5).map((raw) => {
		const { value, misfit } = convertCell(raw, conversion);
		return { raw, value, misfit: !!misfit };
	});

	const d = setup.destination;
	const existing =
		d.kind === 'property' ? (properties.find((p) => p.id === d.propertyId)?.options ?? []) : [];
	let newOptions: string[] = [];
	const misfits = new Map<string, number>();
	for (const raw of cells) {
		const { value, misfit } = convertCell(raw, conversion);
		if (misfit) misfits.set(raw, (misfits.get(raw) ?? 0) + 1);
		if (!hasOptions(conversion.type) || value === undefined) continue;
		for (const v of Array.isArray(value) ? value : [value as string])
			if (!findOption(existing, v)) newOptions = withOption(newOptions, v);
	}
	return {
		samples,
		newOptions,
		misfits: [...misfits].map(([value, count]) => ({ value, count }))
	};
}

// Planning and applying

export interface SpreadsheetPlan {
	/** The Students to add, by Name, in file order. */
	students: { name: string; row: number }[];
	/** Indexes of the rows that will be added. */
	rows: number[];
	skipped: { existing: number; blankName: number; duplicate: number };
	/** What stops the Import; empty when it can go ahead. */
	problems: string[];
}

function nameOf(table: Table, mapping: Mapping, row: number): string {
	const cell = (kind: Destination['kind']) => {
		const i = mapping.columns.findIndex((c) => c.destination.kind === kind);
		return i < 0 ? '' : table.rows[row][i].trim();
	};
	const full = cell('name');
	if (mapping.columns.some((c) => c.destination.kind === 'name')) return full;
	const [first, last] = [cell('firstName'), cell('lastName')];
	if (!first || !last) return first || last;
	return mapping.nameOrder === 'lastFirst' ? `${last}, ${first}` : `${first} ${last}`;
}

function problemsWith(data: AppData, mapping: Mapping): string[] {
	const kinds = mapping.columns.map((c) => c.destination.kind);
	const problems: string[] = [];
	if (!kinds.some((k) => k === 'name' || k === 'firstName' || k === 'lastName'))
		problems.push('Choose a column for Name.');
	for (const [kind, label] of [
		['name', 'Name'],
		['firstName', 'First name'],
		['lastName', 'Last name']
	] as const)
		if (kinds.filter((k) => k === kind).length > 1)
			problems.push(`Only one column can be ${label}.`);

	const newNames = mapping.columns.flatMap((c) =>
		c.destination.kind === 'new' ? [c.destination.name.trim()] : []
	);
	if (newNames.some((n) => !n)) problems.push('Give each new Property a name.');
	for (const n of newNames)
		if (n && data.properties.some((p) => normalizeText(p.name) === normalizeText(n)))
			problems.push(`There’s already a Property called “${n}”.`);
	newNames.forEach((n, i) => {
		if (n && newNames.slice(0, i).some((m) => normalizeText(m) === normalizeText(n)))
			problems.push(`Two new Properties are called “${n}”.`);
	});

	const matched = mapping.columns.flatMap((c) =>
		c.destination.kind === 'property' ? [c.destination.propertyId] : []
	);
	for (const p of data.properties)
		if (matched.filter((id) => id === p.id).length > 1)
			problems.push(`Two columns are matched to “${p.name}”.`);
	const minutes = mapping.columns.flatMap((c) =>
		c.destination.kind === 'minutes' ? [c.destination.providerId] : []
	);
	for (const p of data.providers)
		if (minutes.filter((id) => id === p.id).length > 1)
			problems.push(`Two columns are matched to Minutes for ${p.name}.`);
	return problems;
}

/**
 * A Spreadsheet only adds Students: rows whose Name is already on the Caseload,
 * blank, or repeated further down the file (the first one wins) are skipped.
 */
export function planSpreadsheet(data: AppData, table: Table, mapping: Mapping): SpreadsheetPlan {
	const taken = new Set(data.students.map((s) => normalizeText(s.name)));
	const seen = new Set<string>();
	const plan: SpreadsheetPlan = {
		students: [],
		rows: [],
		skipped: { existing: 0, blankName: 0, duplicate: 0 },
		problems: problemsWith(data, mapping)
	};
	table.rows.forEach((_, row) => {
		const name = nameOf(table, mapping, row);
		const key = normalizeText(name);
		if (!name) plan.skipped.blankName++;
		else if (taken.has(key)) plan.skipped.existing++;
		else if (seen.has(key)) plan.skipped.duplicate++;
		else {
			seen.add(key);
			plan.students.push({ name, row });
			plan.rows.push(row);
		}
	});
	return plan;
}

/** Adds the planned Students, creating new Properties and Options as needed. Does nothing if the plan has problems. */
export function applySpreadsheet(
	data: AppData,
	table: Table,
	mapping: Mapping,
	newId: () => string
): void {
	const plan = planSpreadsheet(data, table, mapping);
	if (plan.problems.length) return;

	// Each column's Property, created first for new ones; skipped and Name columns have none.
	const targets = mapping.columns.map((c): Property | null => {
		const d = c.destination;
		if (d.kind === 'property') return data.properties.find((p) => p.id === d.propertyId) ?? null;
		if (d.kind !== 'new') return null;
		const p = newProperty(newId(), d.name.trim(), c.conversion.type);
		data.properties.push(p);
		return p;
	});

	const added = plan.students.map(({ name, row }) => {
		const values: Record<string, PropertyValue> = {};
		targets.forEach((p, i) => {
			if (!p) return;
			const conversion = { ...mapping.columns[i].conversion, type: p.type };
			const { value } = convertCell(table.rows[row][i], conversion);
			if (value === undefined || value === false) return;
			if (typeof value === 'string' && hasOptions(p.type)) {
				p.options = withOption(p.options, value);
				values[p.id] = findOption(p.options, value)!;
			} else if (Array.isArray(value)) {
				p.options = value.reduce(withOption, p.options);
				values[p.id] = value.map((v) => findOption(p.options, v)!);
			} else values[p.id] = value;
		});
		return { id: newId(), name, values };
	});

	// Required Minutes, as entered in each Provider's period. Only Students on a
	// Caseload have them, so a Student given some is Assigned (ADR 0010).
	mapping.columns.forEach((c, i) => {
		const d = c.destination;
		if (d.kind !== 'minutes') return;
		const provider = data.providers.find((p) => p.id === d.providerId);
		if (!provider) return;
		plan.students.forEach(({ row }, k) => {
			const n = parseMinutes(table.rows[row][i]);
			if (typeof n !== 'number') return;
			provider.requiredMinutes[added[k].id] = n;
			assign(provider, [added[k].id]);
		});
	});

	// Options are complete only now, so Multi-selects can be put in Option order.
	for (const s of added)
		for (const p of targets)
			if (p?.type === 'multiSelect' && Array.isArray(s.values[p.id]))
				s.values[p.id] = inOptionOrder(s.values[p.id] as string[], p.options);
	data.students.push(...added);
}
