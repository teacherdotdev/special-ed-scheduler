import { canMoveFolder } from '$lib/domain/folders';
import type { AppData } from '$lib/domain/types';
import { store } from '$lib/state/store.svelte';

/**
 * Dragging Schedule and Folder cards onto Folders on the Schedules page.
 * `dragover` can't read the dragged data, so the item being dragged is kept
 * here while the drag lasts.
 */
export type DragItem = { kind: 'schedule' | 'folder'; id: string };

const TYPE = 'application/x-scheduler-item';

export const folderDrag = $state<{ item: DragItem | null; over: string | null }>({
	item: null,
	over: null
});

export function startDrag(e: DragEvent, item: DragItem) {
	if (!e.dataTransfer) return;
	e.dataTransfer.effectAllowed = 'move';
	e.dataTransfer.setData(TYPE, JSON.stringify(item));
	folderDrag.item = item;
}

export function endDrag() {
	folderDrag.item = null;
	folderDrag.over = null;
}

/** Whether a drag over this element carries one of our cards. */
export const isCardDrag = (e: DragEvent) =>
	!!folderDrag.item && !!e.dataTransfer?.types.includes(TYPE);

/** Turns `item` into the ids `moveItems` takes. */
export const asItems = (item: DragItem) => ({
	scheduleIds: item.kind === 'schedule' ? [item.id] : [],
	folderIds: item.kind === 'folder' ? [item.id] : []
});

/** Whether `item` can be dropped into `target`: somewhere new, and never a Folder into itself. */
export function canDrop(data: AppData, item: DragItem, target: string | null): boolean {
	if (item.kind === 'schedule') {
		const s = data.schedules.find((s) => s.id === item.id);
		return !!s && (s.folderId ?? null) !== target;
	}
	const f = data.folders.find((f) => f.id === item.id);
	return !!f && f.parentId !== target && canMoveFolder(data.folders, item.id, target);
}

/**
 * Makes an element a place to drop cards: a Folder card, or a breadcrumb.
 * `key` tells highlighted targets apart, since the top level has no id.
 */
export function folderDrop(node: HTMLElement, target: string | null) {
	let current = target;
	const key = () => current ?? '__top__';
	const ok = (e: DragEvent) => isCardDrag(e) && canDrop(store.data, folderDrag.item!, current);
	const over = (e: DragEvent) => {
		if (!ok(e)) return;
		e.preventDefault();
		e.dataTransfer!.dropEffect = 'move';
		folderDrag.over = key();
	};
	const leave = (e: DragEvent) => {
		if (!node.contains(e.relatedTarget as Node | null) && folderDrag.over === key())
			folderDrag.over = null;
	};
	const drop = (e: DragEvent) => {
		if (!ok(e)) return;
		e.preventDefault();
		store.moveItems(asItems(folderDrag.item!), current);
		endDrag();
	};
	node.addEventListener('dragenter', over);
	node.addEventListener('dragover', over);
	node.addEventListener('dragleave', leave);
	node.addEventListener('drop', drop);
	return {
		update(t: string | null) {
			current = t;
		},
		destroy() {
			node.removeEventListener('dragenter', over);
			node.removeEventListener('dragover', over);
			node.removeEventListener('dragleave', leave);
			node.removeEventListener('drop', drop);
		}
	};
}
