<script lang="ts">
	import { windowColors } from '$lib/domain/palette';
	import { providerLabel } from '$lib/domain/providers';
	import { buildExport, type ExportChoice } from '$lib/domain/transfer';
	import { store } from '$lib/state/store.svelte';
	import { downloadJson } from './download';
	import Modal from './Modal.svelte';

	let { initial, onclose }: { initial: ExportChoice; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	let includeCaseload = $state(initial.includeCaseload);
	// svelte-ignore state_referenced_locally
	let scheduleIds = $state([...initial.scheduleIds]);
	// svelte-ignore state_referenced_locally
	let providerIds = $state([...(initial.providerIds ?? [])]);

	const data = $derived(store.data);
	const allSelected = $derived(
		data.schedules.length > 0 && data.schedules.every((s) => scheduleIds.includes(s.id))
	);
	const allProviders = $derived(
		data.providers.length > 0 && data.providers.every((p) => providerIds.includes(p.id))
	);

	const toggled = (ids: string[], id: string) =>
		ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];

	function filename() {
		const parts = [
			includeCaseload && 'caseload',
			scheduleIds.length && 'schedules',
			providerIds.length && 'providers'
		].filter(Boolean);
		const what =
			parts.length > 1 ? `${parts.slice(0, -1).join('-')}-and-${parts.at(-1)}` : parts[0];
		return `${what}-${new Date().toISOString().slice(0, 10)}.json`;
	}

	function exportNow() {
		downloadJson(
			filename(),
			buildExport(store.data, { includeCaseload, scheduleIds, providerIds })
		);
		onclose();
	}
</script>

<Modal
	title="Export"
	confirmLabel="Download file"
	disabled={!includeCaseload && scheduleIds.length === 0 && providerIds.length === 0}
	oncancel={onclose}
	onconfirm={exportNow}
>
	<p class="muted">
		Send the file to teammates so they can import it instead of re-entering everything. Sessions are
		included only for the Providers you choose.
	</p>

	<label class="row strong">
		<input type="checkbox" bind:checked={includeCaseload} />
		Caseload
		<span class="muted">
			{data.students.length} Students, {data.properties.length} Properties
		</span>
	</label>

	<div class="group">
		<label class="row strong">
			<input
				type="checkbox"
				checked={allSelected}
				disabled={data.schedules.length === 0}
				onchange={() => (scheduleIds = allSelected ? [] : data.schedules.map((s) => s.id))}
			/>
			Schedules
			<span class="muted">{scheduleIds.length} of {data.schedules.length}</span>
		</label>
		<div class="list">
			{#each data.schedules as s (s.id)}
				<label class="row">
					<input
						type="checkbox"
						checked={scheduleIds.includes(s.id)}
						onchange={() => (scheduleIds = toggled(scheduleIds, s.id))}
					/>
					<span class="swatch" style:background={windowColors(s.windows)[0] ?? 'var(--line)'}
					></span>
					{s.name}
				</label>
			{/each}
		</div>
	</div>

	<div class="group">
		<label class="row strong">
			<input
				type="checkbox"
				checked={allProviders}
				disabled={data.providers.length === 0}
				onchange={() => (providerIds = allProviders ? [] : data.providers.map((p) => p.id))}
			/>
			Providers’ weeks
			<span class="muted">{providerIds.length} of {data.providers.length}</span>
		</label>
		<div class="list">
			{#each data.providers as p (p.id)}
				<label class="row">
					<input
						type="checkbox"
						checked={providerIds.includes(p.id)}
						onchange={() => (providerIds = toggled(providerIds, p.id))}
					/>
					<span class="swatch round" style:background={p.color}></span>
					{providerLabel(p, data.meId)}
				</label>
			{/each}
		</div>
	</div>

	{#if !includeCaseload && (scheduleIds.length || providerIds.length)}
		<p class="muted note">
			{#if scheduleIds.length}
				Properties the chosen Schedules’ Audiences use are included, so they keep matching the right
				Students after import.
			{/if}
			{#if providerIds.length}
				The Students in the chosen Providers’ Sessions are included, so teammates who don’t have
				them yet get them too.
			{/if}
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
	.group {
		margin-top: 6px;
	}
	.list {
		max-height: 240px;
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
	.note {
		font-size: 12px;
		margin-bottom: 0;
	}
</style>
