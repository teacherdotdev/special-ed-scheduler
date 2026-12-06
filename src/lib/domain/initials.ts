import { normalizeText } from './audience';
import type { Student } from './types';

interface Parts {
	first: string;
	last: string;
	/** Letters taken from each part. */
	f: number;
	l: number;
}

const label = ({ first, last, f, l }: Parts) =>
	first.charAt(0).toUpperCase() +
	first.slice(1, f) +
	last.charAt(0).toUpperCase() +
	last.slice(1, l);

/**
 * Each Student's initials, by id: "Ava Brooks" is "AB". Where two Students
 * would share initials, letters from the last name are added until they
 * differ ("ABro", "ABre"); if their last names are the same, letters from
 * the first name are ("AvB", "AdB").
 */
export function initialsOf(students: Pick<Student, 'id' | 'name'>[]): Map<string, string> {
	const parts = new Map<string, Parts>(
		students.map((s) => {
			const words = s.name.trim().split(/\s+/).filter(Boolean);
			const first = words[0] ?? '';
			const last = words.length > 1 ? words[words.length - 1] : '';
			return [s.id, { first, last, f: 1, l: 1 }];
		})
	);
	const key = (p: Parts) => normalizeText(label(p));
	for (;;) {
		const groups = new Map<string, Parts[]>();
		for (const p of parts.values()) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
		let grew = false;
		for (const group of groups.values()) {
			if (group.length < 2) continue;
			const sameLast = group.every((p) => normalizeText(p.last) === normalizeText(group[0].last));
			for (const p of group) {
				if (!sameLast && p.l < p.last.length) {
					p.l++;
					grew = true;
				} else if (p.f < p.first.length) {
					p.f++;
					grew = true;
				}
			}
		}
		if (!grew) break;
	}
	return new Map([...parts].map(([id, p]) => [id, label(p) || '?']));
}

/** The names the Planner shows: full Names, or initials when asked for. */
export function displayNames(
	students: Pick<Student, 'id' | 'name'>[],
	initials: boolean
): Map<string, string> {
	return initials ? initialsOf(students) : new Map(students.map((s) => [s.id, s.name]));
}
