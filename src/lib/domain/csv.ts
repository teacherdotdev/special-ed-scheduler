import type { Property, PropertyValue } from './types';

/** One cell as RFC 4180 CSV: quoted when it holds a comma, quote or line break. */
const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/** Rows as CSV text, with CRLF line ends so spreadsheet programs open it cleanly. */
export function toCsv(rows: string[][]): string {
	return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/**
 * A Student's value as the Spreadsheet import reads it back: Multi-select
 * Options joined with ", ", a checked Checkbox as "Yes", anything unset blank.
 */
export function valueText(property: Property, value: PropertyValue | undefined): string {
	if (value === undefined) return '';
	if (property.type === 'checkbox') return value === true ? 'Yes' : '';
	if (Array.isArray(value)) return value.join(', ');
	return String(value);
}

/** A file name from a table's name and the day, e.g. `ms-sammy-caseload-2026-12-06.csv`. */
export function csvFileName(name: string, now = new Date()): string {
	const slug = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
	const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
	return `${slug || 'students'}-${day}.csv`;
}
