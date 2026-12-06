import { audienceMembers } from './audience';
import { nextColor } from './palette';
import type { AppData, Folder, Schedule } from './types';

/**
 * Folders organise Schedules on the Schedules page (ADR 0009). They nest to any
 * depth and never change what a Schedule means. A Schedule without a `folderId`
 * (or with null) is at the top level.
 */

const byName = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

const folderOf = (s: Schedule) => s.folderId ?? null;

/** The Folders from the top level down to `id`, for breadcrumbs. Empty for the top level. */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
	const byId = new Map(folders.map((f) => [f.id, f]));
	const path: Folder[] = [];
	const seen = new Set<string>();
	let current = id ? byId.get(id) : undefined;
	while (current && !seen.has(current.id)) {
		seen.add(current.id);
		path.unshift(current);
		current = current.parentId ? byId.get(current.parentId) : undefined;
	}
	return path;
}

/** `id` and every Folder nested inside it. */
export function folderAndDescendants(folders: Folder[], id: string): Set<string> {
	const ids = new Set([id]);
	let grew = true;
	while (grew) {
		grew = false;
		for (const f of folders)
			if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
				ids.add(f.id);
				grew = true;
			}
	}
	return ids;
}

/** What sits directly in a Folder (or the top level): Folders, then Schedules, each by name. */
export function folderContents(
	data: Pick<AppData, 'folders' | 'schedules'>,
	folderId: string | null
): { folders: Folder[]; schedules: Schedule[] } {
	return {
		folders: data.folders.filter((f) => f.parentId === folderId).sort(byName),
		schedules: data.schedules.filter((s) => folderOf(s) === folderId).sort(byName)
	};
}

/** Every Schedule in a Folder or any Folder inside it. */
export function schedulesInside(
	data: Pick<AppData, 'folders' | 'schedules'>,
	folderId: string
): Schedule[] {
	const ids = folderAndDescendants(data.folders, folderId);
	return data.schedules.filter((s) => {
		const f = folderOf(s);
		return f !== null && ids.has(f);
	});
}

/** What deleting a Folder would take with it, for the warning. */
export function countInside(data: AppData, folderId: string) {
	const schedules = schedulesInside(data, folderId);
	const students = new Set(
		schedules.flatMap((s) => audienceMembers(data.students, s.audience).map((m) => m.id))
	);
	return {
		folders: folderAndDescendants(data.folders, folderId).size - 1,
		schedules: schedules.length,
		students: students.size
	};
}

/** Deletes a Folder with every Folder and Schedule inside it. */
export function removeFolder(data: AppData, folderId: string): void {
	const ids = folderAndDescendants(data.folders, folderId);
	data.folders = data.folders.filter((f) => !ids.has(f.id));
	data.schedules = data.schedules.filter((s) => {
		const f = folderOf(s);
		return f === null || !ids.has(f);
	});
}

/** A Folder can go to the top level or any existing Folder that isn't itself or inside it. */
export function canMoveFolder(folders: Folder[], folderId: string, target: string | null): boolean {
	if (target === null) return true;
	if (!folders.some((f) => f.id === target)) return false;
	return !folderAndDescendants(folders, folderId).has(target);
}

/** Moves Schedules and Folders into `target`, skipping any Folder that would end up inside itself. */
export function moveItems(
	data: AppData,
	items: { scheduleIds: string[]; folderIds: string[] },
	target: string | null
): void {
	if (target !== null && !data.folders.some((f) => f.id === target)) return;
	for (const s of data.schedules) if (items.scheduleIds.includes(s.id)) s.folderId = target;
	for (const id of items.folderIds) {
		if (!canMoveFolder(data.folders, id, target)) continue;
		const f = data.folders.find((f) => f.id === id);
		if (f) f.parentId = target;
	}
}

/**
 * Brings saved Folders into shape: older data has none, and anything whose
 * Folder is gone, or that sits in a loop of Folders, moves to the top level.
 */
export function repairFolders(data: AppData): void {
	data.folders = Array.isArray(data.folders) ? data.folders : [];
	const ids = new Set(data.folders.map((f) => f.id));
	for (const f of data.folders) if (!f.parentId || !ids.has(f.parentId)) f.parentId = null;
	for (const f of data.folders) {
		// Walking up from a Folder in a loop comes back to it; lift it out.
		let up = f.parentId;
		const seen = new Set([f.id]);
		while (up !== null && !seen.has(up)) {
			seen.add(up);
			up = data.folders.find((p) => p.id === up)?.parentId ?? null;
		}
		if (up !== null) f.parentId = null;
	}
	for (const s of data.schedules) {
		const f = s.folderId;
		s.folderId = f && ids.has(f) ? f : null;
	}
}

export function nextFolderColor(folders: Folder[]): string {
	return nextColor(folders.map((f) => f.color));
}

/** The Schedules page for a Folder, or the top level. */
export const folderHref = (id: string | null) =>
	id ? `/schedules/folder/${encodeURIComponent(id)}` : '/schedules';
