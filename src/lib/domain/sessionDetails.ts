import { textValues } from './audience';
import { inOptionOrder } from './options';
import type { Property, Session, Student } from './types';

/** One Student as Sessions show them: their Name, then their values for the Properties shown in Sessions. */
export interface StudentLine {
	name: string;
	details: string[];
}

/**
 * A Student's values for the Properties shown in Sessions, in Caseload order.
 * A Select shows its Option and Text its text; a Multi-select shows its Options in Option order,
 * joined; a Checkbox shows its name when checked. Unset
 * values are left out.
 */
export function studentDetails(student: Student, properties: Property[]): string[] {
	const out: string[] = [];
	for (const p of properties) {
		if (!p.showInSessions) continue;
		const v = student.values[p.id];
		if (p.type === 'checkbox') {
			if (v === true) out.push(p.name);
		} else if (p.type === 'select' || p.type === 'freeText') {
			if (typeof v === 'string' && v.trim()) out.push(v);
		} else if (p.type === 'multiSelect') {
			const options = textValues(student, p.id);
			if (options.length) out.push(inOptionOrder(options, p.options).join(', '));
		}
	}
	return out;
}

/**
 * A Session's Students, one line each, skipping any no longer on the Caseload.
 * `nameOf` gives what each goes by, e.g. their initials; their Name otherwise.
 */
export function studentLines(
	session: Session,
	students: Student[],
	properties: Property[],
	nameOf?: Map<string, string>
): StudentLine[] {
	const byId = new Map(students.map((s) => [s.id, s]));
	return session.studentIds
		.map((id) => byId.get(id))
		.filter((s) => !!s)
		.map((s) => ({ name: nameOf?.get(s.id) ?? s.name, details: studentDetails(s, properties) }));
}

/** "Ava Lopez · 4th · EL" */
export const formatStudentLine = (line: StudentLine) => [line.name, ...line.details].join(' · ');
