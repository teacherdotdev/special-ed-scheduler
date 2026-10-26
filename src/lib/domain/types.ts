/** Minutes since midnight. */
export type Minute = number;

/** 0 = Monday … 4 = Friday. */
export type Day = 0 | 1 | 2 | 3 | 4;

/** Text is stored as 'freeText': older data used 'text' for what is now Select (ADR-0004). */
export type PropertyType = 'select' | 'multiSelect' | 'checkbox' | 'freeText';

export interface Property {
	id: string;
	name: string;
	type: PropertyType;
	/** A Select or Multi-select Property's Options, kept even when no Student uses them. Empty for Checkboxes and Text. */
	options: string[];
	/** Name of the icon shown with the Property, from the curated set. */
	icon: string;
	/** Whether each Student's value shows beside their Name wherever Sessions are shown. */
	showInSessions: boolean;
}

/** A Select's Option, a Multi-select's Options (never empty), a Checkbox's state, or Text. */
export type PropertyValue = string | string[] | boolean;

export interface Student {
	id: string;
	name: string;
	/** Keyed by Property id. A missing key means the value is unset. */
	values: Record<string, PropertyValue>;
}

/** Sentinel property id for Conditions on a Student's Name. */
export const NAME_PROPERTY_ID = '__name__';

/**
 * "Is any of" the values, or (for a Multi-select only) "has all of" them; or a
 * Checkbox being checked or unchecked.
 */
export type Condition =
	| { propertyId: string; op: 'anyOf' | 'allOf'; values: string[] }
	| { propertyId: string; op: 'checked' | 'unchecked' };

/** A Condition that lists values, as opposed to a Checkbox one. */
export type ValuesCondition = Extract<Condition, { values: string[] }>;

/**
 * Everyone, or Students matching all Conditions. The Conditions are kept while
 * Everyone is chosen, so switching back doesn't lose them.
 */
export interface Audience {
	kind: 'everyone' | 'conditions';
	conditions: Condition[];
}

/**
 * A time range repeated across a contiguous run of Linked Days
 * (startDay..endDay inclusive). Both Windows and Sessions are Spans.
 */
export interface Span {
	id: string;
	startDay: Day;
	endDay: Day;
	start: Minute;
	end: Minute;
}

/** Busy: its Students can't be seen then. Non-preferred: they could be, but would rather not. */
export type Tier = 'busy' | 'nonPreferred';

/** Protected Time keeps its marked time free for its own Students over every other Schedule. */
export type ScheduleKind = Tier | 'protected';

export type Window = Span;

export interface Schedule {
	id: string;
	name: string;
	color: string;
	/** What its marked time means for its Students; every Window in it is of this kind. */
	kind: ScheduleKind;
	audience: Audience;
	windows: Window[];
}

/** A service professional who serves Students in Sessions. */
export interface Provider {
	id: string;
	name: string;
	color: string;
	/** Name of the icon shown with the Provider, from the curated set. */
	icon: string;
}

export interface Session extends Span {
	title: string;
	notes: string;
	studentIds: string[];
	/** Empty when nobody is serving it, e.g. after its Provider was removed. */
	providerIds: string[];
}

export interface AppData {
	properties: Property[];
	students: Student[];
	schedules: Schedule[];
	sessions: Session[];
	providers: Provider[];
	/** The Provider the person using the tool identifies as; unset until they give their name. */
	meId: string | null;
}
