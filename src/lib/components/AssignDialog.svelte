<!--
	Puts Roster Students on a Provider's Caseload (ADR 0010): pick them by
	searching, or narrow the list with Conditions ("Services has any of
	Speech") and Assign everyone matching. Matching is a one-time choice, not a
	rule: Students who match later aren't added.
-->
<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { hasValues, matchesCondition, normalizeText, textValues } from '$lib/domain/audience';
	import { hasOptions, inOptionOrder } from '$lib/domain/options';
	import type { Condition, Provider } from '$lib/domain/types';
	import { store } from '$lib/state/store.svelte';
	import ConditionsEditor from './ConditionsEditor.svelte';
	import Modal from './Modal.svelte';
	import PropertyIcon from './PropertyIcon.svelte';

	let { provider, onclose }: { provider: Provider; onclose: () => void } = $props();

	let query = $state('');
	let conditions = $state<Condition[]>([]);
	const chosen = new SvelteSet<string>();

	const onCaseload = $derived(new Set(provider.assigned));
	/** Roster Students not yet on the Caseload. */
	const candidates = $derived(store.data.students.filter((s) => !onCaseload.has(s.id)));
	const matching = $derived(
		candidates.filter(
			(s) =>
				normalizeText(s.name).includes(normalizeText(query)) &&
				// A Condition with no values picked yet doesn't narrow anything.
				conditions.every((c) => (hasValues(c) && c.values.length === 0) || matchesCondition(s, c))
		)
	);
	const allChosen = $derived(matching.length > 0 && matching.every((s) => chosen.has(s.id)));

	function toggleAll() {
		if (allChosen) for (const s of matching) chosen.delete(s.id);
		else for (const s of matching) chosen.add(s.id);
	}

	function confirm() {
		// Keep Roster order, so the Caseload reads the same way.
		const ids = candidates.filter((s) => chosen.has(s.id)).map((s) => s.id);
		if (ids.length) store.assignStudents(provider.id, ids);
		onclose();
	}
</script>

<Modal
	title="Assign Students to {provider.name}"
	confirmLabel={chosen.size
		? `Assign ${chosen.size} Student${chosen.size === 1 ? '' : 's'}`
		: 'Assign'}
	disabled={chosen.size === 0}
	width={560}
	oncancel={onclose}
	onconfirm={confirm}
>
	{#if candidates.length === 0}
		<p class="muted">
			{store.data.students.length === 0
				? 'There’s nobody on the Roster yet. Add Students there, or add them straight to this Caseload.'
				: `Everyone on the Roster is already on ${provider.name}’s Caseload.`}
		</p>
	{:else}
		<div class="search">
			<Search size={15} />
			<input placeholder="Search the Roster" aria-label="Search the Roster" bind:value={query} />
		</div>
		<div class="match">
			<span class="muted">Everyone matching</span>
			<ConditionsEditor addLabel="Condition" {conditions} onchange={(c) => (conditions = c)} />
		</div>

		<div class="list-head">
			<label>
				<input
					type="checkbox"
					checked={allChosen}
					disabled={!matching.length}
					onchange={toggleAll}
				/>
				{conditions.length || query
					? `All ${matching.length} matching`
					: `All ${matching.length} not on the Caseload`}
			</label>
			{#if chosen.size}<span class="muted">{chosen.size} chosen</span>{/if}
		</div>
		<ul class="list">
			{#each matching as s (s.id)}
				<li>
					<label>
						<input
							type="checkbox"
							checked={chosen.has(s.id)}
							onchange={() => (chosen.has(s.id) ? chosen.delete(s.id) : chosen.add(s.id))}
						/>
						<span class="name">{s.name}</span>
						<span class="props">
							{#each store.data.properties.filter((p) => hasOptions(p.type) && textValues(s, p.id).length) as p (p.id)}
								<span class="prop" title={p.name}>
									<PropertyIcon name={p.icon} size={12} />{inOptionOrder(
										textValues(s, p.id),
										p.options
									).join(', ')}
								</span>
							{/each}
						</span>
					</label>
				</li>
			{:else}
				<li class="none muted">No Students match.</li>
			{/each}
		</ul>
		<p class="muted note">
			This Assigns the Students chosen now. Students who match later aren’t added on their own.
		</p>
	{/if}
</Modal>

<style>
	.search {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 1px solid var(--line);
		border-radius: 7px;
		padding: 0 8px;
		color: var(--muted);
		background: white;
	}
	.search input {
		border: none;
		outline: none;
		flex: 1;
		padding: 7px 0;
	}
	.match {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 10px 0;
		font-size: 13px;
	}
	.list-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 13px;
		padding: 4px 2px;
		border-bottom: 1px solid var(--line);
	}
	.list-head label {
		display: flex;
		align-items: center;
		gap: 6px;
		cursor: pointer;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 300px;
		overflow: auto;
	}
	.list li label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 4px;
		border-radius: 5px;
		cursor: pointer;
		font-size: 14px;
	}
	.list li label:hover {
		background: var(--surface-2);
	}
	.name {
		flex: none;
	}
	.props {
		display: flex;
		gap: 8px;
		margin-left: auto;
		min-width: 0;
		overflow: hidden;
	}
	.prop {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 12px;
		color: var(--muted);
		white-space: nowrap;
	}
	.none {
		padding: 10px 4px;
		font-size: 13px;
	}
	.note {
		font-size: 12px;
		margin: 8px 0 0;
	}
</style>
