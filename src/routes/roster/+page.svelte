<script lang="ts">
	import { ChevronDown, Contact, FileDown, FileUp, Sheet, Trash2 } from '@lucide/svelte';
	import { sessionsFor } from '$lib/domain/freeTime';
	import { meFirst } from '$lib/domain/providers';
	import type { Student } from '$lib/domain/types';
	import ExportDialog from '$lib/components/ExportDialog.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Popover from '$lib/components/Popover.svelte';
	import PropertyIcon from '$lib/components/PropertyIcon.svelte';
	import StudentTable, { type ExtraColumn } from '$lib/components/StudentTable.svelte';
	import UndoButtons from '$lib/components/UndoButtons.svelte';
	import { importer } from '$lib/state/importer.svelte';
	import { store } from '$lib/state/store.svelte';

	const data = $derived(store.data);

	let deletingStudent = $state<Student | null>(null);
	let exporting = $state(false);
	let importing = $state(false);

	/** The Providers whose Caseload a Student is on, Me first (ADR 0010). */
	const providersOf = (s: Student) =>
		meFirst(data.providers, data.meId).filter((p) => p.assigned.includes(s.id));

	const extraColumns: ExtraColumn[] = [
		{
			key: 'providers',
			label: 'Providers',
			icon: Contact,
			cell: providersCell,
			text: (s) =>
				providersOf(s)
					.map((p) => p.name)
					.join(', '),
			sortValue: (s) =>
				providersOf(s)
					.map((p) => p.name)
					.join(', ') || undefined,
			width: 200
		}
	];
</script>

{#snippet providersCell(s: Student)}
	{@const providers = providersOf(s)}
	<div class="badges" title={providers.length ? undefined : 'Not on any Provider’s Caseload'}>
		{#each providers as p (p.id)}
			<a class="badge" href="/providers/{p.id}" style:--c={p.color} title="{p.name}’s Caseload">
				<PropertyIcon name={p.icon} size={11} />
				{p.name}
			</a>
		{:else}
			<span class="none">None</span>
		{/each}
	</div>
{/snippet}

{#snippet deleteButton(s: Student)}
	<button
		class="icon row-action"
		title="Delete Student"
		aria-label="Delete {s.name}"
		onclick={() => (deletingStudent = s)}
	>
		<Trash2 size={15} />
	</button>
{/snippet}

<div class="page">
	<div class="page-head">
		<div>
			<h1>Roster</h1>
			<p class="muted">
				{data.students.length} Student{data.students.length === 1 ? '' : 's'} · Every Student, whichever
				Providers serve them. Properties decide which Schedules apply to each Student.
			</p>
		</div>
		<div class="head-actions">
			<UndoButtons />
			<Popover bind:open={importing} align="right" minWidth={240}>
				{#snippet trigger({ toggle })}
					<button class="export" onclick={toggle}>
						<FileUp size={16} /> Import <ChevronDown size={14} />
					</button>
				{/snippet}
				{#snippet children({ close })}
					<button
						class="pick"
						onclick={() => {
							close();
							importer.pick('spreadsheet');
						}}
					>
						<Sheet size={14} /> Spreadsheet (CSV or Excel)
					</button>
					<button
						class="pick"
						onclick={() => {
							close();
							importer.pick();
						}}
					>
						<FileUp size={14} /> Special Ed Scheduler file
					</button>
				{/snippet}
			</Popover>
			<button
				class="export"
				disabled={data.students.length === 0}
				onclick={() => (exporting = true)}
			>
				<FileDown size={16} /> Export
			</button>
		</div>
	</div>

	<StudentTable
		viewKey="roster"
		csvName="Roster"
		students={data.students}
		{extraColumns}
		onadd={(name) => store.addStudent(name)}
		rowAction={deleteButton}
	/>
</div>

{#if deletingStudent}
	{@const s = deletingStudent}
	{@const count = sessionsFor(s.id, data.sessions).length}
	{@const caseloads = providersOf(s).length}
	<Modal
		title="Delete {s.name}?"
		confirmLabel="Delete Student"
		danger
		oncancel={() => (deletingStudent = null)}
		onconfirm={() => {
			store.deleteStudent(s.id);
			deletingStudent = null;
		}}
	>
		{#if count}
			<p>
				{s.name} will be removed from {count} Session{count === 1 ? '' : 's'}. The Sessions
				themselves are kept.
			</p>
		{:else}
			<p>{s.name} isn’t in any Sessions.</p>
		{/if}
		{#if caseloads}
			<p>
				They’ll also come off {caseloads} Provider{caseloads === 1 ? '’s' : 's’'} Caseload{caseloads ===
				1
					? ''
					: 's'}, with their Required Minutes.
			</p>
		{/if}
	</Modal>
{/if}

{#if exporting}
	<ExportDialog
		initial={{ includeCaseload: true, scheduleIds: [] }}
		onclose={() => (exporting = false)}
	/>
{/if}

<style>
	.head-actions {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.export {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.page-head p {
		margin: 4px 0 0;
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		border: none;
		background: none;
		padding: 7px 8px;
		border-radius: 5px;
		text-align: left;
	}
	.pick:hover {
		background: var(--surface-2);
	}
	.row-action {
		opacity: 0;
		color: var(--muted);
	}
	.row-action:focus-visible {
		opacity: 1;
	}
	/* One line, scrolling sideways like a Multi-select cell, so rows keep the cells' height. */
	.badges {
		display: flex;
		align-items: center;
		gap: 4px;
		height: 36px;
		box-sizing: border-box;
		padding: 0 8px;
		white-space: nowrap;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.badge {
		flex: none;
	}
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 1px 8px 1px 6px;
		border-radius: 999px;
		font-size: 12px;
		color: var(--text);
		text-decoration: none;
		background: color-mix(in srgb, var(--c) 16%, white);
		border: 1px solid color-mix(in srgb, var(--c) 45%, white);
		white-space: nowrap;
	}
	.badge:hover {
		background: color-mix(in srgb, var(--c) 26%, white);
	}
	.none {
		font-size: 12px;
		color: var(--muted);
	}
</style>
