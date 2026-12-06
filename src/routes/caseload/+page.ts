import { redirect } from '@sveltejs/kit';

/** The Roster was called the Caseload, so old bookmarks still land on it (ADR 0011). */
export function load() {
	redirect(308, '/roster');
}
