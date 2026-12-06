<script lang="ts">
	import { flushSync } from 'svelte';
	import { typedChar } from './cellKeys';
	import { focusOnMount } from './focus';
	import { Plus, Trash2, X } from '@lucide/svelte';
	import { normalizeText } from '$lib/domain/audience';
	import { findOption, hasOption, inOptionOrder } from '$lib/domain/options';
	import OptionBadge from './OptionBadge.svelte';
	import Popover from './Popover.svelte';

	interface Props {
		values: string[];
		options: string[];
		onchange: (values: string[]) => void;
		ondeleteoption: (option: string) => void;
	}

	let { values, options, onchange, ondeleteoption }: Props = $props();

	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	let cell: HTMLButtonElement | undefined = $state();

	const chosen = $derived(inOptionOrder(values, options));
	const matches = $derived(options.filter((o) => normalizeText(o).includes(normalizeText(query))));
	const canCreate = $derived(query.trim() !== '' && !findOption(options, query));
	const rows = $derived<{ kind: 'pick' | 'create'; label: string }[]>([
		...matches.map((label) => ({ kind: 'pick' as const, label })),
		...(canCreate ? [{ kind: 'create' as const, label: query.trim() }] : [])
	]);

	$effect(() => {
		if (!open) {
			query = '';
			active = 0;
		}
	});

	/** Close and put focus back on the cell, so typing and Tab carry on from there. */
	function finish() {
		flushSync(() => (open = false));
		cell?.focus();
	}

	/** Stays open, so several Options can be picked in a row. */
	function toggle(label: string) {
		onchange(
			hasOption(values, label)
				? values.filter((v) => normalizeText(v) !== normalizeText(label))
				: [...values, label]
		);
		query = '';
		active = 0;
	}

	/** Typing into the cell (or Alt+Down) opens it to search, like a spreadsheet; Backspace removes the last Option. */
	function oncellkeydown(e: KeyboardEvent) {
		const char = typedChar(e);
		if (char && (char !== ' ' || open)) {
			// Keys typed before the search box takes focus still count.
			query = open ? query + char : char;
			active = 0;
			open = true;
		} else if (e.key === 'ArrowDown' && e.altKey && !open) open = true;
		else if (e.key === 'Backspace' && !open && chosen.length) onchange(chosen.slice(0, -1));
		else return;
		e.preventDefault();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Tab') {
			// Keep what was typed, then let Tab move on from the cell.
			if (query.trim() && rows[active]) toggle(rows[active].label);
			finish();
			return;
		}
		if (e.key === 'Escape') finish();
		else if (e.key === 'ArrowDown') active = Math.min(rows.length - 1, active + 1);
		else if (e.key === 'ArrowUp') active = Math.max(0, active - 1);
		else if (e.key === 'Enter' && rows[active]) toggle(rows[active].label);
		else if (e.key === 'Backspace' && query === '' && chosen.length) onchange(chosen.slice(0, -1));
		else return;
		e.preventDefault();
	}
</script>

<Popover bind:open block minWidth={240}>
	{#snippet trigger({ toggle: toggleOpen })}
		<!-- One fixed-height row; more Options than fit scroll sideways, and the title lists them all. -->
		<button
			class="cell"
			title={chosen.join(', ')}
			bind:this={cell}
			onclick={toggleOpen}
			onkeydown={oncellkeydown}
		>
			{#each chosen as v (v)}<OptionBadge label={v} />{/each}
		</button>
	{/snippet}
	{#snippet children()}
		<div class="search">
			{#each chosen as v (v)}
				<OptionBadge label={v}>
					<button class="clear" aria-label="Remove {v}" onclick={() => toggle(v)}>
						<X size={12} />
					</button>
				</OptionBadge>
			{/each}
			<input
				use:focusOnMount
				placeholder={chosen.length ? '' : 'Search or create an Option…'}
				bind:value={query}
				oninput={() => (active = 0)}
				{onkeydown}
			/>
		</div>
		<div class="hint">Select any number of Options or create one</div>
		<div class="rows">
			{#each rows as row, i (row.kind + row.label)}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<div
					class="row"
					class:active={i === active}
					role="option"
					tabindex="-1"
					aria-selected={row.kind === 'pick' && hasOption(values, row.label)}
					onpointerenter={() => (active = i)}
					onclick={() => toggle(row.label)}
				>
					{#if row.kind === 'create'}
						<Plus size={14} /> Create <OptionBadge label={row.label} />
					{:else}
						<input
							type="checkbox"
							tabindex="-1"
							checked={hasOption(values, row.label)}
							onclick={(e) => e.preventDefault()}
						/>
						<OptionBadge label={row.label} />
						<span class="spacer"></span>
						<button
							class="delete"
							aria-label="Delete Option {row.label}"
							title="Delete Option"
							onclick={(e) => {
								e.stopPropagation();
								open = false;
								ondeleteoption(row.label);
							}}
						>
							<Trash2 size={13} />
						</button>
					{/if}
				</div>
			{:else}
				<div class="none">No Options yet. Type to create one.</div>
			{/each}
		</div>
	{/snippet}
</Popover>

<style>
	.cell {
		display: flex;
		align-items: center;
		gap: 4px;
		width: 100%;
		height: 36px;
		border: none;
		border-radius: 0;
		background: transparent;
		padding: 0 10px;
		text-align: left;
		white-space: nowrap;
		overflow-x: auto;
		scrollbar-width: thin;
	}
	.cell > :global(*) {
		flex: none;
	}
	.cell:hover {
		background: var(--surface-2);
	}
	/* The table rings the whole cell; a second ring on the button would sit apart in a taller row. */
	.cell:focus {
		outline: none;
	}
	.search {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		border-bottom: 1px solid var(--line);
		padding: 2px 4px 8px;
		margin: -2px -2px 4px;
	}
	.search input {
		flex: 1;
		min-width: 80px;
		border: none;
		outline: none;
		padding: 4px;
	}
	.clear {
		border: none;
		background: none;
		padding: 0 0 0 2px;
		color: inherit;
		display: grid;
	}
	.hint {
		font-size: 12px;
		color: var(--muted);
		padding: 4px 6px;
	}
	.rows {
		max-height: 260px;
		overflow: auto;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px 6px;
		border-radius: 5px;
		cursor: pointer;
		font-size: 13px;
	}
	.row.active {
		background: var(--surface-2);
	}
	.row input {
		margin: 0;
		pointer-events: none;
	}
	.spacer {
		flex: 1;
	}
	.delete {
		border: none;
		background: none;
		padding: 2px;
		display: grid;
		color: var(--muted);
		opacity: 0;
	}
	.row:hover .delete {
		opacity: 1;
	}
	.delete:hover:not(:disabled) {
		color: var(--danger);
		background: none;
	}
	.none {
		padding: 6px;
		color: var(--muted);
		font-size: 13px;
	}
</style>
