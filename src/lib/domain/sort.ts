import { normalizeText, textValues } from './audience';
import { NAME_PROPERTY_ID, type Property, type Student } from './types';

export type SortDir = 'asc' | 'desc';

/** Which column the Caseload is sorted by: Name or a Property's id. */
export interface CaseloadSort {
	by: string;
	dir: SortDir;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareLists(a: number[], b: number[]): number {
	for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
	return a.length - b.length;
}

/**
 * The Caseload in one column's order. Names and Text sort alphabetically, with
 * numbers in number order ("Room 9" before "Room 10"); Select and Multi-select
 * sort by Option order, so Grade runs K, 1st, 2nd…; Checkboxes put checked
 * first. Students with no value go last either way, and ties keep their order.
 */
export function sortStudents(
	students: Student[],
	properties: Property[],
	sort: CaseloadSort | null
): Student[] {
	if (!sort) return students;
	const property = properties.find((p) => p.id === sort.by);
	if (sort.by !== NAME_PROPERTY_ID && !property) return students;
	const sign = sort.dir === 'asc' ? 1 : -1;

	if (property?.type === 'checkbox') {
		const rank = (s: Student) => (s.values[property.id] === true ? 0 : 1);
		return [...students].sort((a, b) => sign * (rank(a) - rank(b)));
	}

	const ranks = property?.type === 'select' || property?.type === 'multiSelect';
	const keys = property ? property.options.map(normalizeText) : [];
	const rank = (v: string) => {
		const i = keys.indexOf(normalizeText(v));
		return i < 0 ? keys.length : i;
	};
	const valuesOf = (s: Student) => textValues(s, property?.id ?? NAME_PROPERTY_ID);
	return [...students].sort((a, b) => {
		const [va, vb] = [valuesOf(a), valuesOf(b)];
		if (!va.length || !vb.length) return Number(!va.length) - Number(!vb.length);
		const order = ranks
			? compareLists(
					va.map(rank).sort((x, y) => x - y),
					vb.map(rank).sort((x, y) => x - y)
				)
			: collator.compare(va[0], vb[0]);
		return sign * order;
	});
}
