<script lang="ts">
	import { CalendarRange, Folder as FolderIcon } from '@lucide/svelte';
	import { folderContents } from '$lib/domain/folders';
	import type { Folder } from '$lib/domain/types';
	import { store } from '$lib/state/store.svelte';
	import { asItems, canDrop, type DragItem } from './folderDrag.svelte';
	import Modal from './Modal.svelte';

	/** Picks a Folder (or the top level) to move one card into, from a tree. */
	let { item, name, onclose }: { item: DragItem; name: string; onclose: () => void } = $props();

	const data = $derived(store.data);
	let target = $state<string | null | undefined>(undefined);

	/** Every Folder in tree order, with its depth. */
	const tree = $derived.by(() => {
		const rows: { folder: Folder; depth: number }[] = [];
		const walk = (parent: string | null, depth: number) => {
			for (const f of folderContents(data, parent).folders) {
				rows.push({ folder: f, depth });
				walk(f.id, depth + 1);
			}
		};
		walk(null, 1);
		return rows;
	});
</script>

<Modal
	title="Move “{name}”"
	confirmLabel="Move here"
	disabled={target === undefined}
	oncancel={onclose}
	onconfirm={() => {
		if (target === undefined) return;
		store.moveItems(asItems(item), target);
		onclose();
	}}
>
	<div class="tree" role="radiogroup" aria-label="Move to">
		<label class="row" class:off={!canDrop(data, item, null)}>
			<input
				type="radio"
				name="move-target"
				disabled={!canDrop(data, item, null)}
				checked={target === null}
				onchange={() => (target = null)}
			/>
			<CalendarRange size={16} />
			Schedules (top level)
		</label>
		{#each tree as { folder, depth } (folder.id)}
			{@const ok = canDrop(data, item, folder.id)}
			<label class="row" class:off={!ok} style:padding-left="{depth * 20 + 8}px">
				<input
					type="radio"
					name="move-target"
					disabled={!ok}
					checked={target === folder.id}
					onchange={() => (target = folder.id)}
				/>
				<FolderIcon size={16} fill={folder.color} color={folder.color} />
				{folder.name}
			</label>
		{/each}
	</div>
	{#if tree.length === 0}
		<p class="muted">There are no Folders yet. Use New › Folder to make one.</p>
	{/if}
</Modal>

<style>
	.tree {
		display: flex;
		flex-direction: column;
		max-height: 50vh;
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 4px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 5px;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	.row:hover:not(.off) {
		background: var(--surface-2);
	}
	.row.off {
		color: var(--muted);
		cursor: default;
	}
	.row :global(svg) {
		flex: none;
	}
</style>
