<script lang="ts">
	import { ArrowLeftToLine, ArrowRightToLine, Search, UserX } from '@lucide/svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { untrack } from 'svelte';
	import { hasValues, matchesCondition, normalizeText, textValues } from '$lib/domain/audience';
	import { minutesStatus, type MinutesStatus } from '$lib/domain/minutes';
	import { hasOptions, inOptionOrder } from '$lib/domain/options';
	import type { Condition, Provider } from '$lib/domain/types';
	import { store } from '$lib/state/store.svelte';
	import ConditionsEditor from './ConditionsEditor.svelte';
	import PropertyIcon from './PropertyIcon.svelte';

	type Tab = 'unscheduled' | 'scheduled';

	let {
		selected = $bindable(),
		query = $bindable(),
		filters = $bindable(),
		tab = $bindable(),
		showAll = $bindable(),
		provider,
		names
	}: {
		selected: string[];
		query: string;
		filters: Condition[];
		tab: Tab;
		/** Whether to list the whole Roster rather than only the Provider's Caseload. */
		showAll: boolean;
		/** The Provider planned for; none when planning for Everyone, which has no tabs or minutes. */
		provider: Provider | undefined;
		/** What each Student goes by here: their Name, or initials. */
		names: Map<string, string>;
	} = $props();

	let anchor = $state<string | null>(null);

	const roster = $derived(store.data.students);
	const byId = $derived(new Map(roster.map((s) => [s.id, s])));
	/** Planning for a Provider lists their Caseload, unless asked for everyone (ADR 0010). */
	const onCaseload = $derived(new Set(provider?.assigned ?? []));
	const students = $derived(
		provider && !showAll ? roster.filter((s) => onCaseload.has(s.id)) : roster
	);
	const offCaseload = $derived(provider ? roster.length - onCaseload.size : 0);
	const matching = $derived(
		students.filter(
			(s) =>
				(normalizeText(s.name).includes(normalizeText(query)) ||
					normalizeText(names.get(s.id) ?? '').includes(normalizeText(query))) &&
				// A filter with no values picked yet doesn't narrow anything.
				filters.every((c) => (hasValues(c) && c.values.length === 0) || matchesCondition(s, c))
		)
	);

	const statusOf = $derived.by(() => {
		const p = provider;
		if (!p) return new Map<string, MinutesStatus>();
		const sessions = store.data.sessions;
		return new Map(students.map((s) => [s.id, minutesStatus(p, s.id, sessions)]));
	});
	const tabOf = (id: string): Tab =>
		statusOf.get(id)?.scheduledStudent ? 'scheduled' : 'unscheduled';

	/**
	 * Selected Students stay in the tab they were selected in, even once they
	 * become Fully Scheduled, until they're deselected or the tab changes.
	 */
	const held = new SvelteSet<string>();
	// Every change brings a fresh Provider object, so only a different Provider counts.
	const providerId = $derived(provider?.id);
	$effect.pre(() => {
		void tab;
		void providerId;
		untrack(() => held.clear());
	});
	$effect.pre(() => {
		const current = tab;
		const ids = selected;
		const tabs = new Map(ids.map((id) => [id, tabOf(id)]));
		untrack(() => {
			for (const id of [...held]) if (!ids.includes(id)) held.delete(id);
			for (const id of ids) if (tabs.get(id) === current) held.add(id);
		});
	});

	const counts = $derived({
		unscheduled: matching.filter((s) => tabOf(s.id) === 'unscheduled').length,
		scheduled: matching.filter((s) => tabOf(s.id) === 'scheduled').length
	});
	const visible = $derived(
		provider ? matching.filter((s) => tabOf(s.id) === tab || held.has(s.id)) : matching
	);

	// Forget selections of Students that were deleted.
	$effect(() => {
		const live = selected.filter((id) => byId.has(id));
		if (live.length !== selected.length) selected = live;
	});

	function range(toId: string): string[] {
		const ids = visible.map((s) => s.id);
		const a = anchor ? ids.indexOf(anchor) : -1;
		const b = ids.indexOf(toId);
		if (a === -1) return [toId];
		return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
	}

	function toggle(id: string) {
		selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
	}

	/** A row behaves like its checkbox: a click toggles, Shift-click adds the range. */
	function onRowClick(e: MouseEvent, id: string) {
		if (e.shiftKey) selected = [...new Set([...selected, ...range(id)])];
		else {
			toggle(id);
			anchor = id;
		}
	}

	function onCheckbox(e: MouseEvent, id: string) {
		e.stopPropagation();
		if (e.shiftKey) {
			e.preventDefault();
			selected = [...new Set([...selected, ...range(id)])];
		} else {
			toggle(id);
			anchor = id;
		}
	}

	/** Moving is on purpose, so the Students leave this tab even if selected. */
	function mark(ids: string[], marked: boolean) {
		if (!provider || !ids.length) return;
		for (const id of ids) held.delete(id);
		store.setMarkedScheduled(provider.id, ids, marked);
	}

	const allVisibleSelected = $derived(
		visible.length > 0 && visible.every((s) => selected.includes(s.id))
	);

	function counterTitle(st: MinutesStatus, name: string): string {
		const per = `min a ${st.period}`;
		if (st.required === undefined)
			return `${name} has ${st.scheduled} ${per} of Sessions with ${provider?.name}, and no Required Minutes`;
		const weekly = st.period === 'month' ? ` (${st.scheduled / 4} min a week)` : '';
		const state = st.over
			? ', more than required'
			: st.full
				? ': Fully Scheduled'
				: `: ${st.required - st.scheduled} to go`;
		return `${st.scheduled}${weekly} of ${st.required} ${per} scheduled${state}`;
	}
</script>

<div class="picker">
	{#if provider}
		<div class="tabs" role="tablist" aria-label="{provider.name}’s Students">
			{#each [['unscheduled', 'Unscheduled'], ['scheduled', 'Scheduled']] as const as [key, label] (key)}
				<button
					role="tab"
					aria-selected={tab === key}
					class:active={tab === key}
					onclick={() => (tab = key)}
				>
					{label} <span class="count">{counts[key]}</span>
				</button>
			{/each}
		</div>
	{/if}
	<div class="search">
		<Search size={15} />
		<input placeholder="Search Students" bind:value={query} />
	</div>
	<ConditionsEditor addLabel="Filter" conditions={filters} onchange={(c) => (filters = c)} />
	{#if provider}
		<label
			class="show-all"
			title="List every Student on the Roster, not just those on {provider.name}’s Caseload. Booking one of them Assigns them to {provider.name}."
		>
			<input type="checkbox" bind:checked={showAll} />
			<span
				>Show all Students{#if offCaseload > 0}<span class="muted off-count"
						>{offCaseload} not on {provider.name}’s Caseload</span
					>{/if}</span
			>
		</label>
	{/if}

	<div class="list-head">
		<label>
			<input
				type="checkbox"
				checked={allVisibleSelected}
				onchange={() => {
					const ids = visible.map((s) => s.id);
					selected = allVisibleSelected
						? selected.filter((id) => !ids.includes(id))
						: [...new Set([...selected, ...ids])];
				}}
			/>
			{visible.length} shown
		</label>
		{#if selected.length}
			<button class="clear" onclick={() => (selected = [])}>Clear {selected.length} selected</button
			>
		{/if}
	</div>

	<ul class="list">
		{#each visible as s (s.id)}
			{@const st = statusOf.get(s.id)}
			{@const name = names.get(s.id) ?? s.name}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				class:selected={selected.includes(s.id)}
				onclick={(e) => onRowClick(e, s.id)}
				role="option"
				aria-selected={selected.includes(s.id)}
			>
				<input
					type="checkbox"
					checked={selected.includes(s.id)}
					onclick={(e) => onCheckbox(e, s.id)}
				/>
				<span class="name">{name}</span>
				{#if provider && !onCaseload.has(s.id)}<span
						class="off"
						role="img"
						aria-label="Not on {provider.name}’s Caseload"
						title="Not on {provider.name}’s Caseload; booking them Assigns them"
						><UserX size={13} /></span
					>{/if}
				{#if provider && st}
					{#if st.marked}<span class="tag" title="Marked Scheduled by {provider.name}">marked</span
						>{/if}
					<span class="end">
						{#if !st.scheduledStudent || (st.marked && !st.full)}
							{@const back = st.scheduledStudent}
							{@const label = back
								? `Move ${name} back to Unscheduled`
								: `Move ${name} to Scheduled: they need nothing more from ${provider.name}`}
							<button
								class="move"
								title={label}
								aria-label={label}
								onclick={(e) => {
									e.stopPropagation();
									mark([s.id], !back);
								}}
							>
								{#if back}<ArrowLeftToLine size={14} />{:else}<ArrowRightToLine size={14} />{/if}
							</button>
						{:else}
							<span class="move-space"></span>
						{/if}
						<span
							class="counter"
							class:full={st.full && !st.over}
							class:over={st.over}
							title={counterTitle(st, name)}
						>
							{#if st.required === undefined}
								{st.scheduled} min
							{:else}
								{st.scheduled} / {st.required}
							{/if}
						</span>
					</span>
				{:else}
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
				{/if}
			</li>
		{:else}
			<li class="none muted">
				{roster.length === 0
					? 'Add Students on the Roster page first.'
					: students.length === 0
						? `Nobody is on ${provider?.name}’s Caseload yet. Assign Students on their page, or show all Students.`
						: matching.length === 0
							? 'No Students match.'
							: tab === 'unscheduled'
								? `Everyone here is scheduled for ${provider?.name}.`
								: `No Students are scheduled for ${provider?.name} yet.`}
			</li>
		{/each}
	</ul>
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
	}
	.show-all {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		font-size: 13px;
		cursor: pointer;
	}
	.off-count {
		display: block;
		font-size: 12px;
	}
	.off {
		display: inline-flex;
		flex: none;
		color: #9a5b00;
	}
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
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--line);
	}
	.tabs button {
		display: flex;
		align-items: center;
		gap: 6px;
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		background: none;
		padding: 6px 8px;
		margin-bottom: -1px;
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
	}
	.tabs button.active {
		color: var(--text);
		border-bottom-color: var(--accent);
	}
	.count {
		font-size: 11px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.tabs button.active .count {
		background: var(--accent-soft);
		color: var(--accent-strong);
	}
	.list-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 12px;
		color: var(--muted);
		padding: 0 8px;
		min-height: 24px;
	}
	.clear {
		border: none;
		background: none;
		color: var(--accent);
		font-size: 12px;
		padding: 2px 4px;
	}
	.list-head label {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		overflow: auto;
		user-select: none;
	}
	.list li > input {
		flex: none;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 8px;
		border-radius: 6px;
		cursor: pointer;
	}
	.list li:hover {
		background: var(--surface-2);
	}
	.list li.selected {
		background: var(--accent-soft);
	}
	/* Neighbouring selected rows join into one box. */
	.list li.selected:has(+ li.selected) {
		border-bottom-left-radius: 0;
		border-bottom-right-radius: 0;
	}
	.list li.selected + li.selected {
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}
	.name {
		flex: 0 1 auto;
		font-weight: 500;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tag {
		flex: none;
		font-size: 11px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		border: 1px solid var(--line);
	}
	.end {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
		flex: none;
	}
	.counter {
		font-size: 12px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.counter.full {
		color: #1f7a45;
		font-weight: 600;
	}
	.counter.over {
		color: #9a5b00;
		background: #fff3d6;
		border-radius: 4px;
		padding: 0 4px;
		font-weight: 600;
	}
	/* A ghost icon button that always keeps its space, so hovering never shifts the row. */
	.move {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 5px;
		background: none;
		color: var(--muted);
		opacity: 0;
	}
	.list li:hover .move,
	.move:focus-visible {
		opacity: 1;
	}
	.move-space {
		flex: none;
		width: 24px;
	}
	.move:hover {
		background: var(--line);
		color: var(--text);
	}
	.props {
		display: flex;
		gap: 8px;
		min-width: 0;
		margin-left: auto;
		font-size: 12px;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.prop {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.prop :global(svg) {
		flex: none;
		opacity: 0.8;
	}
	.none {
		cursor: default;
	}
</style>
