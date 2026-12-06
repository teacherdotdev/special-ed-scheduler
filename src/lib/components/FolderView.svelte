<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		ChevronDown,
		Ellipsis,
		FileDown,
		FileUp,
		Folder as FolderIcon,
		FolderInput,
		FolderPlus,
		Pencil,
		Plus,
		Trash2,
		TriangleAlert,
		CalendarRange
	} from '@lucide/svelte';
	import { downloadJson } from '$lib/components/download';
	import { focusOnMount } from '$lib/components/focus';
	import Modal from '$lib/components/Modal.svelte';
	import MoveDialog from '$lib/components/MoveDialog.svelte';
	import Popover from '$lib/components/Popover.svelte';
	import ColorPicker from '$lib/components/ColorPicker.svelte';
	import ScheduleThumbnail from '$lib/components/ScheduleThumbnail.svelte';
	import {
		audienceMembers,
		describeAudience,
		duplicateProperties,
		hasNoAudience
	} from '$lib/domain/audience';
	import { countInside, folderContents, folderHref, schedulesInside } from '$lib/domain/folders';
	import { PALETTE, windowColors } from '$lib/domain/palette';
	import { buildExport } from '$lib/domain/transfer';
	import type { Folder, Schedule } from '$lib/domain/types';
	import { importer } from '$lib/state/importer.svelte';
	import { store } from '$lib/state/store.svelte';
	import { endDrag, folderDrag, folderDrop, startDrag, type DragItem } from './folderDrag.svelte';

	/** The Schedules page for one Folder, or for the top level when `folderId` is null (ADR 0009). */
	let { folderId }: { folderId: string | null } = $props();

	const data = $derived(store.data);
	const folder = $derived(folderId ? data.folders.find((f) => f.id === folderId) : undefined);
	const contents = $derived(folderContents(data, folderId));
	/** Every Schedule this page's Export all covers: all of them at the top level. */
	const exportable = $derived(folderId ? schedulesInside(data, folderId) : data.schedules);

	// Imports land in the Folder open here.
	$effect(() => {
		importer.folderId = folderId;
		return () => (importer.folderId = null);
	});

	/** Which card's quick-action menu is open, by id. */
	let menuFor = $state<string | null>(null);
	let newOpen = $state(false);
	let renaming = $state<string | null>(null);
	let moving = $state<{ item: DragItem; name: string } | null>(null);
	let deleting = $state<Schedule | null>(null);
	let deletingFolder = $state<Folder | null>(null);

	const today = () => new Date().toISOString().slice(0, 10);
	const slug = (name: string, fallback: string) =>
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || fallback;
	const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

	function exportSchedules(list: Schedule[], filename: string) {
		const scheduleIds = list.map((s) => s.id);
		downloadJson(filename, buildExport(store.data, { includeCaseload: false, scheduleIds }));
	}

	function newSchedule() {
		goto(`/schedules/${store.createSchedule(folderId)}`);
	}

	function newFolder() {
		renaming = store.createFolder(folderId);
	}

	function rename(id: string, value: string) {
		const name = value.trim();
		if (name) store.updateFolder(id, (f) => (f.name = name));
		renaming = null;
	}

	function folderSummary(f: Folder) {
		const inner = folderContents(data, f.id).folders.length;
		const all = schedulesInside(data, f.id).length;
		const parts = [plural(all, 'Schedule')];
		if (inner) parts.unshift(plural(inner, 'Folder'));
		return parts.join(' · ');
	}

	const dragging = (id: string) => folderDrag.item?.id === id;
</script>

<div class="page">
	<div class="page-head">
		<h1 class="title">
			{#if folder}
				<ColorPicker
					value={folder.color}
					label="Change {folder.name}’s color"
					onpick={(c) => store.updateFolder(folder.id, (f) => (f.color = c))}
				>
					<FolderIcon size={22} fill={folder.color} color={folder.color} />
				</ColorPicker>
				<span>{folder.name}</span>
			{:else}
				Schedules
			{/if}
		</h1>
		<div class="actions">
			<button class="new" onclick={() => importer.pick()}><FileUp size={16} /> Import</button>
			<button
				class="new"
				disabled={exportable.length === 0}
				onclick={() =>
					exportSchedules(
						exportable,
						folder
							? `${slug(folder.name, 'folder')}-schedules-${today()}.json`
							: `schedules-${today()}.json`
					)}
			>
				<FileDown size={16} /> Export all
			</button>
			<Popover align="right" minWidth={180} bind:open={newOpen}>
				{#snippet trigger({ toggle })}
					<button class="primary new" aria-haspopup="menu" onclick={toggle}>
						<Plus size={16} /> New <ChevronDown size={14} />
					</button>
				{/snippet}
				{#snippet children({ close })}
					<div class="menu" role="menu">
						<button
							role="menuitem"
							onclick={() => {
								close();
								newSchedule();
							}}
						>
							<CalendarRange size={14} /> Schedule
						</button>
						<button
							role="menuitem"
							onclick={() => {
								close();
								newFolder();
							}}
						>
							<FolderPlus size={14} /> Folder
						</button>
					</div>
				{/snippet}
			</Popover>
		</div>
	</div>

	{#if contents.folders.length === 0 && contents.schedules.length === 0}
		<div class="empty">
			{#if folder}
				<p>This Folder is empty.</p>
				<p class="muted">
					Use New to add a Schedule or a Folder here, or drag a card onto this Folder from its
					parent.
				</p>
			{:else}
				<p>No Schedules yet.</p>
				<p class="muted">
					Draw each Schedule as the time Students can’t be seen: before and after school for
					Everyone, then recess and lunch for the grades they apply to. Folders keep them tidy.
				</p>
			{/if}
		</div>
	{/if}

	{#if contents.folders.length}
		<h2 class="section">Folders</h2>
		<div class="cards folders">
			{#each contents.folders as f (f.id)}
				<div
					class="card folder"
					class:target={folderDrag.over === f.id}
					class:dragging={dragging(f.id)}
					style:--c={f.color}
					role="listitem"
					draggable={renaming !== f.id}
					ondragstart={(e) => startDrag(e, { kind: 'folder', id: f.id })}
					ondragend={endDrag}
					use:folderDrop={f.id}
				>
					<div class="top">
						<FolderIcon size={20} fill={f.color} color={f.color} />
						{#if renaming === f.id}
							<input
								class="rename"
								value={f.name}
								aria-label="Folder name"
								use:focusOnMount
								onfocus={(e) => e.currentTarget.select()}
								onblur={(e) => rename(f.id, e.currentTarget.value)}
								onkeydown={(e) => {
									if (e.key === 'Enter') e.currentTarget.blur();
									if (e.key === 'Escape') renaming = null;
								}}
							/>
						{:else}
							<a class="open" href={folderHref(f.id)} draggable="false">{f.name}</a>
						{/if}
						<div class="more">
							<Popover
								align="right"
								minWidth={200}
								bind:open={() => menuFor === f.id, (v) => (menuFor = v ? f.id : null)}
							>
								{#snippet trigger({ toggle })}
									<button
										class="icon"
										aria-label="Actions for {f.name}"
										aria-haspopup="menu"
										onclick={toggle}
									>
										<Ellipsis size={16} />
									</button>
								{/snippet}
								{#snippet children({ close })}
									<div class="menu" role="menu">
										<button
											role="menuitem"
											onclick={() => {
												renaming = f.id;
												close();
											}}
										>
											<Pencil size={14} /> Rename
										</button>
										<button
											role="menuitem"
											onclick={() => {
												moving = { item: { kind: 'folder', id: f.id }, name: f.name };
												close();
											}}
										>
											<FolderInput size={14} /> Move to…
										</button>
										<button
											role="menuitem"
											disabled={schedulesInside(data, f.id).length === 0}
											onclick={() => {
												exportSchedules(
													schedulesInside(data, f.id),
													`${slug(f.name, 'folder')}-schedules.json`
												);
												close();
											}}
										>
											<FileDown size={14} /> Export Folder
										</button>
										<div class="swatches" role="group" aria-label="Folder color">
											{#each PALETTE as c (c)}
												<button
													class="swatch"
													class:on={c === f.color}
													style:background={c}
													aria-label="Color {c}"
													aria-pressed={c === f.color}
													onclick={() => {
														store.updateFolder(f.id, (x) => (x.color = c));
														close();
													}}
												></button>
											{/each}
										</div>
										<button
											role="menuitem"
											class="danger"
											onclick={() => {
												deletingFolder = f;
												close();
											}}
										>
											<Trash2 size={14} /> Delete Folder
										</button>
									</div>
								{/snippet}
							</Popover>
						</div>
					</div>
					<div class="muted meta">{folderSummary(f)}</div>
				</div>
			{/each}
		</div>
	{/if}

	{#if contents.schedules.length}
		{#if contents.folders.length}<h2 class="section">Schedules</h2>{/if}
		<div class="cards">
			{#each contents.schedules as s (s.id)}
				{@const members = audienceMembers(data.students, s.audience).length}
				{@const warn = hasNoAudience(s.audience) || duplicateProperties(s.audience).length > 0}
				<div
					class="card"
					class:dragging={dragging(s.id)}
					style:--c={windowColors(s.windows)[0] ?? 'var(--line-strong)'}
					role="listitem"
					draggable="true"
					ondragstart={(e) => startDrag(e, { kind: 'schedule', id: s.id })}
					ondragend={endDrag}
				>
					<div class="top">
						<!-- The link covers the whole card; the menu sits above it. -->
						<a class="open" href="/schedules/{s.id}" draggable="false">{s.name}</a>
						<div class="more">
							<Popover
								align="right"
								minWidth={180}
								bind:open={() => menuFor === s.id, (v) => (menuFor = v ? s.id : null)}
							>
								{#snippet trigger({ toggle })}
									<button
										class="icon"
										aria-label="Actions for {s.name}"
										aria-haspopup="menu"
										onclick={toggle}
									>
										<Ellipsis size={16} />
									</button>
								{/snippet}
								{#snippet children({ close })}
									<div class="menu" role="menu">
										<button
											role="menuitem"
											onclick={() => {
												moving = { item: { kind: 'schedule', id: s.id }, name: s.name };
												close();
											}}
										>
											<FolderInput size={14} /> Move to…
										</button>
										<button
											role="menuitem"
											onclick={() => {
												exportSchedules([s], `${slug(s.name, 'schedule')}-schedule.json`);
												close();
											}}
										>
											<FileDown size={14} /> Export Schedule
										</button>
										<button
											role="menuitem"
											class="danger"
											onclick={() => {
												deleting = s;
												close();
											}}
										>
											<Trash2 size={14} /> Delete Schedule
										</button>
									</div>
								{/snippet}
							</Popover>
						</div>
					</div>
					<div class="audience" class:warn>
						{#if warn}<TriangleAlert size={13} />{/if}
						{describeAudience(s.audience, data.properties)}
					</div>
					<div class="bottom">
						<div class="muted meta">
							{plural(members, 'Student')} · {plural(s.windows.length, 'Window')}
						</div>
						<ScheduleThumbnail schedule={s} />
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if moving}
	<MoveDialog item={moving.item} name={moving.name} onclose={() => (moving = null)} />
{/if}

{#if deleting}
	{@const target = deleting}
	{@const count = audienceMembers(data.students, target.audience).length}
	<Modal
		title="Delete “{target.name}”?"
		confirmLabel="Delete Schedule"
		danger
		oncancel={() => (deleting = null)}
		onconfirm={() => {
			store.deleteSchedule(target.id);
			deleting = null;
		}}
	>
		<p>It currently applies to {plural(count, 'Student')}. You can undo this.</p>
	</Modal>
{/if}

{#if deletingFolder}
	{@const target = deletingFolder}
	{@const n = countInside(data, target.id)}
	<Modal
		title="Delete “{target.name}”?"
		confirmLabel="Delete Folder"
		danger
		oncancel={() => (deletingFolder = null)}
		onconfirm={() => {
			store.deleteFolder(target.id);
			deletingFolder = null;
		}}
	>
		{#if n.folders === 0 && n.schedules === 0}
			<p>It’s empty. You can undo this.</p>
		{:else}
			<p>
				Everything inside goes with it:
				{[n.folders ? plural(n.folders, 'Folder') : '', plural(n.schedules, 'Schedule')]
					.filter(Boolean)
					.join(' and ')}{n.schedules ? `, which apply to ${plural(n.students, 'Student')}` : ''}.
				Their time stops counting against those Students’ Free Time. You can undo this.
			</p>
		{/if}
	</Modal>
{/if}

<style>
	.title {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.title :global(svg) {
		flex: none;
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.new {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.section {
		font-size: 13px;
		font-weight: 600;
		color: var(--muted);
		margin: 18px 0 8px;
	}
	.section:first-of-type {
		margin-top: 4px;
	}
	.empty {
		background: white;
		border: 1px dashed var(--line);
		border-radius: 10px;
		padding: 28px;
		text-align: center;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 12px;
	}
	.cards.folders {
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	}
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
		background: white;
		border: 1px solid var(--line);
		border-left: 5px solid var(--c);
		border-radius: 10px;
		padding: 14px 16px;
		color: inherit;
		text-decoration: none;
	}
	.card.folder {
		gap: 4px;
		padding: 10px 14px;
		background: color-mix(in srgb, var(--c) 7%, white);
	}
	.card:hover {
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.07);
	}
	.card.dragging {
		opacity: 0.5;
	}
	.card.target {
		outline: 2px solid var(--c);
		outline-offset: 2px;
		background: color-mix(in srgb, var(--c) 16%, white);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.top > :global(svg) {
		flex: none;
	}
	.open {
		font-weight: 600;
		color: inherit;
		text-decoration: none;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.open::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.open:focus-visible {
		outline: none;
	}
	.card:has(.open:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.rename {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		position: relative;
		z-index: 1;
	}
	.more {
		position: relative;
		z-index: 1;
		margin: -6px -8px -6px auto;
	}
	.more .icon {
		color: var(--muted);
	}
	.menu {
		display: flex;
		flex-direction: column;
	}
	.menu button[role='menuitem'] {
		display: flex;
		align-items: center;
		gap: 8px;
		border: none;
		background: none;
		text-align: left;
		padding: 7px 10px;
		border-radius: 5px;
		font-size: 13px;
	}
	.menu button[role='menuitem']:hover:not(:disabled) {
		background: var(--surface-2);
	}
	.menu .danger {
		color: var(--danger);
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(6, 22px);
		gap: 6px;
		padding: 8px 10px;
		margin: 2px 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
	}
	.swatch {
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 5px;
	}
	.swatch:hover,
	.swatch.on {
		outline: 2px solid #1f2328;
		outline-offset: 1px;
	}
	.audience {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 13px;
	}
	.audience.warn {
		color: #9a5b00;
		font-weight: 600;
	}
	.bottom {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 10px;
		margin-top: auto;
	}
	.meta {
		white-space: nowrap;
		font-size: 12px;
	}
</style>
