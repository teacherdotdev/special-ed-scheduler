import {
	NAME_PROPERTY_ID,
	type Audience,
	type Condition,
	type Property,
	type Student,
	type ValuesCondition
} from './types';

/** Text values match ignoring case and surrounding whitespace. */
export function normalizeText(value: string): string {
	return value.trim().toLowerCase();
}

/** A Student's Name, Select Option, Multi-select Options or Text, leaving out blanks. */
export function textValues(student: Student, propertyId: string): string[] {
	if (propertyId === NAME_PROPERTY_ID) return [student.name];
	const v = student.values[propertyId];
	const values = typeof v === 'string' ? [v] : Array.isArray(v) ? v : [];
	return values.filter((x) => x.trim() !== '');
}

export function hasValues(condition: Condition): condition is ValuesCondition {
	return condition.op === 'anyOf' || condition.op === 'allOf';
}

export function matchesCondition(student: Student, condition: Condition): boolean {
	if (condition.op === 'anyOf') {
		const wanted = new Set(condition.values.map(normalizeText));
		return textValues(student, condition.propertyId).some((v) => wanted.has(normalizeText(v)));
	}
	if (condition.op === 'allOf') {
		const has = new Set(textValues(student, condition.propertyId).map(normalizeText));
		return condition.values.length > 0 && condition.values.every((v) => has.has(normalizeText(v)));
	}
	const checked = student.values[condition.propertyId] === true;
	return condition.op === 'checked' ? checked : !checked;
}

/** An Audience with no Conditions matches no one; only Everyone matches everyone. */
export function matchesAudience(student: Student, audience: Audience): boolean {
	if (audience.kind === 'everyone') return true;
	if (audience.conditions.length === 0) return false;
	return audience.conditions.every((c) => matchesCondition(student, c));
}

export function audienceMembers(students: Student[], audience: Audience): Student[] {
	return students.filter((s) => matchesAudience(s, audience));
}

export function hasNoAudience(audience: Audience): boolean {
	return audience.kind === 'conditions' && audience.conditions.length === 0;
}

export function removePropertyFromAudience(audience: Audience, propertyId: string): Audience {
	return {
		...audience,
		conditions: audience.conditions.filter((c) => c.propertyId !== propertyId)
	};
}

export function audienceUsesProperty(audience: Audience, propertyId: string): boolean {
	return audience.conditions.some((c) => c.propertyId === propertyId);
}

export function propertyName(propertyId: string, properties: Property[]): string {
	if (propertyId === NAME_PROPERTY_ID) return 'Name';
	return properties.find((p) => p.id === propertyId)?.name ?? 'Unknown';
}

/** "Grade is 4th or 5th", "Services has Speech and OT", "EL is checked". */
export function describeCondition(condition: Condition, properties: Property[]): string {
	const name = propertyName(condition.propertyId, properties);
	if (!hasValues(condition)) return `${name} is ${condition.op}`;
	const multi = properties.find((p) => p.id === condition.propertyId)?.type === 'multiSelect';
	const verb = multi ? 'has' : 'is';
	if (condition.values.length === 0) return `${name} ${verb} …`;
	return `${name} ${verb} ${condition.values.join(condition.op === 'allOf' ? ' and ' : ' or ')}`;
}

export function describeAudience(audience: Audience, properties: Property[]): string {
	if (audience.kind === 'everyone') return 'Everyone';
	if (audience.conditions.length === 0) return 'No Audience';
	return audience.conditions.map((c) => describeCondition(c, properties)).join(' and ');
}

/**
 * Properties with more than one Condition, which older Audiences may have: they
 * must all match, which is rarely what was meant (e.g. Grade is 4th and Grade is 5th).
 */
export function duplicateProperties(audience: Audience): string[] {
	const counts = new Map<string, number>();
	for (const c of audience.conditions)
		counts.set(c.propertyId, (counts.get(c.propertyId) ?? 0) + 1);
	return [...counts].filter(([, n]) => n > 1).map(([id]) => id);
}

/**
 * Combine a Property's Conditions into one, where the first of them was. Values
 * are pooled into "is any of", since that's what two such Conditions usually
 * meant; but Multi-select Conditions that each want one value (or all of theirs)
 * become the "has all of" they already were. A Checkbox keeps its first Condition.
 */
export function mergeConditions(
	conditions: Condition[],
	propertyId: string,
	properties: Property[]
): Condition[] {
	const same = conditions.filter((c) => c.propertyId === propertyId);
	const first = same[0];
	if (!first) return conditions;
	let merged: Condition = first;
	if (hasValues(first)) {
		const listed = same.filter(hasValues);
		const values = listed
			.flatMap((c) => c.values)
			.reduce<string[]>((acc, v) => {
				return acc.some((x) => normalizeText(x) === normalizeText(v)) ? acc : [...acc, v];
			}, []);
		const multi = properties.find((p) => p.id === propertyId)?.type === 'multiSelect';
		const allOf = multi && listed.every((c) => c.op === 'allOf' || c.values.length === 1);
		merged = { propertyId, op: allOf ? 'allOf' : 'anyOf', values };
	}
	return conditions.flatMap((c) =>
		c === first ? [merged] : c.propertyId === propertyId ? [] : [c]
	);
}
