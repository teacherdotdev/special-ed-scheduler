import { textValues } from './audience';
import { NAME_PROPERTY_ID, type Property, type Student } from './types';

export type SortDir = 'asc' | 'desc';

/** Which column the Caseload is sorted by: Name or a Property's id. */
export interface CaseloadSort {
	by: string;
	dir: SortDir;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Two lists of values compared item by item, A to Z, a shorter list first on a tie. */
function compareLists(a: string[], b: string[]): number {
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const order = collator.compare(a[i], b[i]);
		if (order) return order;
	}
	return a.length - b.length;
}

/**
 * The Caseload in one column's order. Names and Text sort alphabetically, with
 * numbers in number order ("Room 9" before "Room 10"). Select and Multi-select
 * sort alphabetically too, not in Option order (which is only the order Options
 * were made), so Grade runs 1st, 2nd… K. Checkboxes put checked first. Students with no value go last either way, and ties keep their order.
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

	// A Multi-select's own Options are put A to Z first, so its first one leads.
	const valuesOf = (s: Student) =>
		[...textValues(s, property?.id ?? NAME_PROPERTY_ID)].sort(collator.compare);
	return [...students].sort((a, b) => {
		const [va, vb] = [valuesOf(a), valuesOf(b)];
		if (!va.length || !vb.length) return Number(!va.length) - Number(!vb.length);
		return sign * compareLists(va, vb);
	});
}
