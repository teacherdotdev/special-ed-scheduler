import type { CaseloadSort } from '$lib/domain/sort';
import type { Condition, Tier } from '$lib/domain/types';
import type { Tool } from '$lib/components/TimeGrid.svelte';
import type { View } from '$lib/domain/viewport';

/**
 * A bit of per-page editor state (selection, filters, tool) that survives
 * navigation and refreshes. Separate from app data and not part of undo.
 */
class Persisted<T extends object> {
	value: T;

	constructor(key: string, initial: T) {
		let stored: Partial<T> = {};
		try {
			stored = JSON.parse(localStorage.getItem(key) ?? '{}');
		} catch {
			// Unreadable: use the defaults.
		}
		this.value = $state({ ...initial, ...stored });
		$effect.root(() => {
			$effect(() => {
				const json = JSON.stringify($state.snapshot(this.value));
				try {
					localStorage.setItem(key, json);
				} catch {
					// Storage full or blocked; the state still works for this visit.
				}
			});
		});
	}
}

export const plannerUi = new Persisted('service-scheduler:v1:ui:planner', {
	selected: [] as string[],
	filters: [] as Condition[],
	query: '',
	tool: 'draw' as Tool,
	sessionIds: [] as string[],
	/** A Provider's id, 'everyone', or '' for Me. */
	planningFor: '',
	/** Which of the Provider's Students the list shows (ADR 0008). */
	tab: 'unscheduled' as 'unscheduled' | 'scheduled',
	/** Whether the list shows the whole Roster, not just the Provider's Caseload (ADR 0010). */
	showAll: false,
	/** Students go by their initials across the Planner, Printout and Calendar File. */
	showInitials: false,
	/** Whether the selected Students' Normal Blocks are drawn, for context (ADR 0012). */
	showNormal: true,
	/** The Printout last printed: the week on one page, or the week then each day in full. */
	printMode: 'condensed' as 'condensed' | 'full',
	/** The Planner's zoom and scroll, kept across refreshes and page changes. */
	view: null as View | null
}).value;

/**
 * The column each table of Students is sorted by, if any: `roster`, or a
 * Provider's id for their Caseload. It only changes the view, never the data.
 */
export const tableUi = new Persisted('service-scheduler:v1:ui:caseload', {
	sorts: {} as Record<string, CaseloadSort | null>
}).value;

export const editorUi = new Persisted('service-scheduler:v1:ui:editor', {
	tool: 'draw' as Tool,
	/** What each Schedule's new Windows are drawn as, by Schedule id. */
	drawAs: {} as Record<string, { tier: Tier; color: string }>,
	/** Other Schedules shown faded behind each Schedule's Windows, by Schedule id. */
	showing: {} as Record<string, string[]>,
	/** The editor's zoom and scroll, shared by every Schedule. */
	view: null as View | null
}).value;

/**
 * Getting started: whether this browser has been through the welcome tour,
 * whether the Planner has been opened with something to plan, whether the
 * checklist is showing, and any items ticked or unticked by hand (which win
 * over the automatic ticks). A browser that already has Students or
 * Schedules counts as welcomed.
 */
export const onboarding = new Persisted('service-scheduler:v1:onboarding', {
	welcomed: false,
	visitedPlanner: false,
	showChecklist: true,
	checked: {} as Record<string, boolean>
}).value;
