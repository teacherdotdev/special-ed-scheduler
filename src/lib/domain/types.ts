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

/**
 * A Block's Kind (ADR 0012). Busy: its Students can't be seen then.
 * Non-preferred: they could be, but would rather not. Normal: shown for
 * context only; its time stays Free Time.
 */
export type Tier = 'busy' | 'nonPreferred' | 'normal';

/** The Kinds that take time away from Free Time: every Kind but Normal. */
export type BlockingTier = Exclude<Tier, 'normal'>;

/** A Window marks its time Busy or Non-preferred, in its own color, under an optional Label. */
export interface Window extends Span {
	tier: Tier;
	color: string;
	/** Empty when the Window goes by its Schedule's name. */
	label: string;
}

export interface Schedule {
	id: string;
	name: string;
	audience: Audience;
	windows: Window[];
	/** The Folder it sits in on the Schedules page; null or missing at the top level (ADR 0009). */
	folderId?: string | null;
}

/** A named, colored place on the Schedules page holding Schedules and other Folders (ADR 0009). */
export interface Folder {
	id: string;
	name: string;
	color: string;
	/** null at the top level. */
	parentId: string | null;
}

/** A service professional who serves Students in Sessions. */
export interface Provider {
	id: string;
	name: string;
	color: string;
	/** Name of the icon shown with the Provider, from the curated set. */
	icon: string;
	/** Whether their Required Minutes are entered per week or per month (ADR 0008). */
	minutesPeriod: MinutesPeriod;
	/** Their Caseload: the Students Assigned to them, by id (ADR 0010). */
	assigned: string[];
	/** Each Assigned Student's Required Minutes, as entered (in `minutesPeriod`), by Student id. */
	requiredMinutes: Record<string, number>;
	/** The Assigned Students this Provider has Marked Scheduled, by id. */
	markedScheduled: string[];
}

/** A month counts as 4 weeks, since the Template Week repeats. */
export type MinutesPeriod = 'week' | 'month';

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
	/** Folders on the Schedules page; organisation only. */
	folders: Folder[];
	sessions: Session[];
	providers: Provider[];
	/** The Provider the person using the tool identifies as; unset until they give their name. */
	meId: string | null;
	/** Each table's hidden and ordered columns: `roster`, or a Provider's id for their Caseload. */
	views: Record<string, TableView>;
}

/**
 * Which columns a table hides, and the order it shows them in, by column key:
 * a Property's id, or one of the table's own columns (e.g. `providers`,
 * `required`). Name is always first and never hidden, so it isn't listed.
 */
export interface TableView {
	order: string[];
	hidden: string[];
}
