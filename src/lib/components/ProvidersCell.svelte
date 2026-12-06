<script lang="ts">
	import { flushSync } from 'svelte';
	import { X } from '@lucide/svelte';
	import { normalizeText } from '$lib/domain/audience';
	import type { Provider } from '$lib/domain/types';
	import { typedChar } from './cellKeys';
	import { focusOnMount } from './focus';
	import Popover from './Popover.svelte';
	import PropertyIcon from './PropertyIcon.svelte';

	interface Props {
		/** Every Provider, in the order to list them (Me first). */
		providers: Provider[];
		/** The ids of the Providers whose Caseload the Student is on. */
		assigned: string[];
		onassign: (providerId: string) => void;
		/** Asks to take the Student off a Caseload; the page decides whether to confirm first. */
		onremove: (providerId: string) => void;
	}

	let { providers, assigned, onassign, onremove }: Props = $props();

	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	let cell: HTMLButtonElement | undefined = $state();

	const chosen = $derived(providers.filter((p) => assigned.includes(p.id)));
	const rows = $derived(
		providers.filter((p) => normalizeText(p.name).includes(normalizeText(query)))
	);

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

	/** Assigning stays open, so several Providers can be picked in a row; removing may need to confirm, so it closes. */
	function toggle(p: Provider) {
		if (assigned.includes(p.id)) {
			finish();
			onremove(p.id);
		} else {
			onassign(p.id);
			query = '';
			active = 0;
		}
	}

	function removeLast() {
		const last = chosen.at(-1);
		if (last) toggle(last);
	}

	/** Typing into the cell (or Alt+Down) opens it to search, like a spreadsheet; Backspace removes the last Provider. */
	function oncellkeydown(e: KeyboardEvent) {
		const char = typedChar(e);
		if (char && (char !== ' ' || open)) {
			query = open ? query + char : char;
			active = 0;
			open = true;
		} else if (e.key === 'ArrowDown' && e.altKey && !open) open = true;
		else if (e.key === 'Backspace' && !open && chosen.length) removeLast();
		else return;
		e.preventDefault();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Tab') {
			if (query.trim() && rows[active] && !assigned.includes(rows[active].id))
				onassign(rows[active].id);
			finish();
			return;
		}
		if (e.key === 'Escape') finish();
		else if (e.key === 'ArrowDown') active = Math.min(rows.length - 1, active + 1);
		else if (e.key === 'ArrowUp') active = Math.max(0, active - 1);
		else if (e.key === 'Enter' && rows[active]) toggle(rows[active]);
		else if (e.key === 'Backspace' && query === '' && chosen.length) removeLast();
		else return;
		e.preventDefault();
	}
</script>

{#snippet badge(p: Provider)}
	<span class="badge" style:--c={p.color}>
		<PropertyIcon name={p.icon} size={11} />
		{p.name}
	</span>
{/snippet}

<Popover bind:open block minWidth={240}>
	{#snippet trigger({ toggle: toggleOpen })}
		<!-- One fixed-height row; more Providers than fit scroll sideways, and the title lists them all. -->
		<button
			class="cell"
			title={chosen.length
				? chosen.map((p) => p.name).join(', ')
				: 'Not on any Provider’s Caseload'}
			bind:this={cell}
			onclick={toggleOpen}
			onkeydown={oncellkeydown}
		>
			{#each chosen as p (p.id)}{@render badge(p)}{/each}
		</button>
	{/snippet}
	{#snippet children()}
		<div class="search">
			{#each chosen as p (p.id)}
				<span class="badge" style:--c={p.color}>
					<PropertyIcon name={p.icon} size={11} />
					{p.name}
					<button class="clear" aria-label="Take off {p.name}’s Caseload" onclick={() => toggle(p)}>
						<X size={12} />
					</button>
				</span>
			{/each}
			<input
				use:focusOnMount
				placeholder={chosen.length ? '' : 'Search Providers…'}
				aria-label="Search Providers"
				bind:value={query}
				oninput={() => (active = 0)}
				{onkeydown}
			/>
		</div>
		<div class="hint">Put them on any number of Providers’ Caseloads</div>
		<div class="rows" role="listbox" aria-multiselectable="true" aria-label="Providers">
			{#each rows as p, i (p.id)}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<div
					class="row"
					class:active={i === active}
					role="option"
					tabindex="-1"
					aria-selected={assigned.includes(p.id)}
					onpointerenter={() => (active = i)}
					onclick={() => toggle(p)}
				>
					<input
						type="checkbox"
						tabindex="-1"
						checked={assigned.includes(p.id)}
						onclick={(e) => e.preventDefault()}
					/>
					{@render badge(p)}
				</div>
			{:else}
				<div class="none">
					{providers.length ? 'No Provider has that name.' : 'No Providers yet.'}
					Add Providers on the Providers page.
				</div>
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
		scrollbar-width: none;
	}
	.cell > :global(*) {
		flex: none;
	}
	.cell:hover {
		background: var(--surface-2);
	}
	/* The table rings the whole cell. */
	.cell:focus {
		outline: none;
	}
	/* The same shape as an OptionBadge, tinted with the Provider's own color. */
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 1px 7px;
		border-radius: 4px;
		font-size: 13px;
		line-height: 1.5;
		color: color-mix(in srgb, var(--c) 40%, #1f2328);
		background: color-mix(in srgb, var(--c) 18%, white);
		white-space: nowrap;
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
	.none {
		padding: 6px;
		color: var(--muted);
		font-size: 13px;
	}
</style>
