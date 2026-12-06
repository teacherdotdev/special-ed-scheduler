<script lang="ts">
	import { planImport, type TransferFile } from '$lib/domain/transfer';
	import { importer } from '$lib/state/importer.svelte';
	import { store } from '$lib/state/store.svelte';
	import DroppedProtectedTime from './DroppedProtectedTime.svelte';
	import Modal from './Modal.svelte';

	let {
		file,
		filename,
		dropped = [],
		onclose
	}: { file: TransferFile; filename: string; dropped?: string[]; onclose: () => void } = $props();

	// Planned once against the data as it was when the file was dropped.
	// svelte-ignore state_referenced_locally
	const plan = planImport(store.data, file);
	const hasCaseload = plan.students.length > 0;

	let includeCaseload = $state(hasCaseload);
	// Schedules whose name is already taken start unchecked, to avoid accidental duplicates.
	let scheduleIds = $state(plan.schedules.filter((s) => !s.exists).map((s) => s.id));
	// Re-importing a Provider's week is how it's kept up to date, so they all start checked.
	let providerIds = $state(plan.providers.map((p) => p.id));

	const newStudents = plan.students.filter((s) => !s.exists).length;
	const newProperties = plan.propertyMatches.filter((m) => m.existingId === null);

	const toggled = (ids: string[], id: string) =>
		ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

	function importNow() {
		store.importFile(file, {
			includeCaseload,
			scheduleIds,
			providerIds,
			folderId: importer.folderId
		});
		onclose();
	}
</script>

<Modal
	title="Import {filename}"
	confirmLabel="Import"
	disabled={!includeCaseload && scheduleIds.length === 0 && providerIds.length === 0}
	oncancel={onclose}
	onconfirm={importNow}
>
	{#if hasCaseload}
		<label class="row strong">
			<input type="checkbox" bind:checked={includeCaseload} />
			Roster
			<span class="muted">
				{plan.students.length} Students · {newStudents} new{#if plan.students.length > newStudents},
					{plan.students.length - newStudents} already on your Roster (their values will be updated){/if}
			</span>
		</label>
	{/if}

	{#if includeCaseload && plan.minutes.length}
		<p class="muted note minutes">
			With the Caseloads and Required Minutes of {plan.minutes
				.map((m) => `${m.provider}${m.exists ? '' : ' (new Provider)'}`)
				.join(', ')}. Students are matched by Name and added to any Caseload already here.
		</p>
	{/if}

	{#if plan.schedules.length}
		{@const into = store.data.folders.find((f) => f.id === importer.folderId)}
		<div class="row strong">Schedules{into ? `, into “${into.name}”` : ''}</div>
		<div class="list">
			{#each plan.schedules as s (s.id)}
				<label class="row">
					<input
						type="checkbox"
						checked={scheduleIds.includes(s.id)}
						onchange={() => (scheduleIds = toggled(scheduleIds, s.id))}
					/>
					<span class="swatch" style:background={s.colors[0] ?? 'var(--line)'}></span>
					{s.name}
					{#if s.exists}<span class="exists">already exists; adds a copy</span>{/if}
				</label>
			{/each}
		</div>
	{/if}

	{#if dropped.length}
		<DroppedProtectedTime names={dropped} verb="will be left out" />
	{/if}

	{#if plan.providers.length}
		<div class="row strong">Providers’ weeks</div>
		<div class="list">
			{#each plan.providers as p (p.id)}
				<label class="row">
					<input
						type="checkbox"
						checked={providerIds.includes(p.id)}
						onchange={() => (providerIds = toggled(providerIds, p.id))}
					/>
					<span class="swatch round" style:background={p.color}></span>
					{p.name}{p.existingId && p.existingId === store.data.meId ? ' (you)' : ''}
					<span class="muted count">{plural(p.sessions, 'Session')}</span>
					{#if p.existingSessions}
						<span class="exists">replaces their {plural(p.existingSessions, 'Session')}</span>
					{:else if !p.existingId}
						<span class="muted count">new Provider</span>
					{/if}
				</label>
			{/each}
		</div>
		<p class="muted note">
			Students in these Sessions who aren’t on your Roster yet will be added. You can undo the
			import.
		</p>
	{/if}

	{#if newProperties.length}
		<p class="muted note">
			New Properties will be added if needed: {newProperties
				.map((m) => m.property.name)
				.join(', ')}. Others are matched to your Properties by name.
		</p>
	{/if}
</Modal>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 0;
	}
	.strong {
		font-weight: 600;
	}
	.strong .muted {
		font-weight: 400;
		font-size: 12px;
	}
	.list {
		max-height: 260px;
		overflow: auto;
		padding-left: 24px;
	}
	.swatch {
		width: 11px;
		height: 11px;
		border-radius: 3px;
		flex: none;
	}
	.swatch.round {
		border-radius: 999px;
	}
	.count {
		font-size: 12px;
	}
	.exists {
		font-size: 12px;
		color: #9a5b00;
	}
	.note {
		font-size: 12px;
		margin-bottom: 0;
	}
	.note.minutes {
		margin: 0 0 8px 24px;
	}
</style>
