import { goto } from '$app/navigation';
import { plannerUi } from './persisted.svelte';
import { store } from './store.svelte';

/** Opens the Planner for a Provider, listing just their Caseload with nobody selected (ADR 0010). */
export function planFor(providerId: string) {
	plannerUi.planningFor = providerId === store.data.meId ? '' : providerId;
	plannerUi.selected = [];
	plannerUi.sessionIds = [];
	plannerUi.showAll = false;
	plannerUi.tab = 'unscheduled';
	goto('/planner');
}
