<!--
	A column header that opens one menu, as in Notion: for a Property, its name,
	icon, type and Show in Sessions, then sorting, hiding and moving the column in
	this table, inserting a Property beside it, and deleting it. Each part shows
	only where it applies, e.g. Name can be sorted but not hidden.
-->
<script lang="ts">
	import { flushSync, tick, type Snippet } from 'svelte';
	import {
		ArrowDown,
		ArrowLeft,
		ArrowLeftToLine,
		ArrowRight,
		ArrowRightToLine,
		ArrowUp,
		CalendarDays,
		CheckSquare,
		ChevronLeft,
		ChevronRight,
		CircleChevronDown,
		EyeOff,
		ListChecks,
		Trash2,
		Type,
		X
	} from '@lucide/svelte';
	import type { Property, PropertyType } from '$lib/domain/types';
	import type { SortDir } from '$lib/domain/sort';
	import Popover from './Popover.svelte';
	import PropertyIcon, { ICON_NAMES } from './PropertyIcon.svelte';

	type Side = 'left' | 'right';

	interface Props {
		open?: boolean;
		/** The column's name, for labels. */
		label: string;
		/** What the header shows: icon and name, or a page's own header. No buttons: it sits inside one. */
		content: Snippet;
		/** Controls beside the header, outside its button, e.g. an info tip. */
		aside?: Snippet;
		/** Set for a Property column, which can be renamed, restyled and deleted here. */
		property?: Property;
		/** How the table is sorted by this column, if it is. */
		sorted: SortDir | null;
		/** Omitted when the column can't be sorted. */
		onsort?: (dir: SortDir | null) => void;
		/** Omitted when the column can't be hidden (Name). */
		onhide?: () => void;
		/** Omitted when the column can't move; a side is null when there's nowhere to go. */
		onmove?: (side: Side) => void;
		canMove?: Record<Side, boolean>;
		/** Sides a Property can be inserted on; Name only allows right. */
		insertSides: Side[];
		oninsert: (side: Side, type: PropertyType) => void;
		onrename?: (name: string) => void;
		onicon?: (icon: string) => void;
		onshowinsessions?: (shown: boolean) => void;
		ondelete?: () => void;
	}

	let {
		open = $bindable(false),
		label,
		content,
		aside,
		property,
		sorted,
		onsort,
		onhide,
		onmove,
		canMove = { left: false, right: false },
		insertSides,
		oninsert,
		onrename,
		onicon,
		onshowinsessions,
		ondelete
	}: Props = $props();

	let headerButton: HTMLButtonElement | undefined = $state();
	let menu: HTMLDivElement | undefined = $state();
	let choosingIcon = $state(false);
	let inserting = $state<Side | null>(null);

	const TYPES: { type: PropertyType; label: string; icon: typeof Type }[] = [
		{ type: 'select', label: 'Select', icon: CircleChevronDown },
		{ type: 'multiSelect', label: 'Multi-select', icon: ListChecks },
		{ type: 'checkbox', label: 'Checkbox', icon: CheckSquare },
		{ type: 'freeText', label: 'Text', icon: Type }
	];

	const typeLine = (p: Property) =>
		p.type === 'checkbox'
			? 'Checkbox'
			: p.type === 'freeText'
				? 'Text'
				: `${p.type === 'select' ? 'Select' : 'Multi-select'} · ${p.options.length} Option${p.options.length === 1 ? '' : 's'}`;

	/** Everything in the menu the arrow keys step through, in order. */
	const items = () =>
		[...(menu?.querySelectorAll<HTMLElement>('[data-item]') ?? [])].filter(
			(el) => !(el as HTMLButtonElement).disabled
		);

	/** A Property's menu starts on its name, as in Notion; otherwise on the first item. */
	async function focusFirst() {
		await tick();
		const first = menu?.querySelector<HTMLInputElement>('input.name') ?? items()[0];
		first?.focus();
		if (first instanceof HTMLInputElement) first.select();
	}

	$effect(() => {
		if (open) {
			focusFirst();
		} else {
			choosingIcon = false;
			inserting = null;
		}
	});

	/** Close, and put focus back on the header so the keyboard carries on from there. */
	function finish() {
		if (menu?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
		flushSync(() => (open = false));
		headerButton?.focus();
	}

	/** Runs a menu action, closing first so the header gets focus back. */
	function act(fn: () => void) {
		finish();
		fn();
	}

	async function openInsert(side: Side) {
		inserting = side;
		await focusFirst();
	}

	async function back() {
		const side = inserting;
		inserting = null;
		await tick();
		menu?.querySelector<HTMLElement>(`[data-insert="${side}"]`)?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		const list = items();
		const i = list.indexOf(document.activeElement as HTMLElement);
		const inText =
			document.activeElement instanceof HTMLInputElement &&
			document.activeElement.type !== 'checkbox';
		if (e.key === 'Escape') {
			e.stopPropagation();
			if (inserting) back();
			else finish();
		} else if (e.key === 'Tab') {
			finish();
		} else if (e.key === 'ArrowDown') {
			list[(i + 1) % list.length]?.focus();
		} else if (e.key === 'ArrowUp') {
			list[(i - 1 + list.length) % list.length]?.focus();
		} else if (e.key === 'Home' && !inText) {
			list[0]?.focus();
		} else if (e.key === 'End' && !inText) {
			list.at(-1)?.focus();
		} else if (e.key === 'ArrowRight' && !inText) {
			const side = (document.activeElement as HTMLElement | null)?.dataset.insert as
				Side | undefined;
			if (side) openInsert(side);
			else return;
		} else if (e.key === 'ArrowLeft' && !inText && inserting) {
			back();
		} else if (e.key === 'Enter' && inText) {
			finish();
		} else return;
		e.preventDefault();
	}
</script>

<div class="header-row">
	<Popover bind:open block minWidth={260}>
		{#snippet trigger({ toggle })}
			<button
				class="header-btn"
				bind:this={headerButton}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label="{label} column{sorted
					? `, sorted ${sorted === 'asc' ? 'A to Z' : 'Z to A'}`
					: ''}. Open column menu"
				onclick={toggle}
			>
				{@render content()}
				{#if sorted}
					<span class="sorted" aria-hidden="true">
						{#if sorted === 'asc'}<ArrowUp size={13} />{:else}<ArrowDown size={13} />{/if}
					</span>
				{/if}
			</button>
		{/snippet}
		{#snippet children()}
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div class="menu" role="menu" aria-label="{label} column" bind:this={menu} {onkeydown}>
				{#if inserting}
					<button class="item back" role="menuitem" data-item onclick={back}>
						<ChevronLeft size={14} /> Insert {inserting}
					</button>
					<div class="sep"></div>
					{#each TYPES as t (t.type)}
						{@const side = inserting}
						<button
							class="item"
							role="menuitem"
							data-item
							onclick={() => act(() => oninsert(side, t.type))}
						>
							<t.icon size={14} />
							{t.label}
						</button>
					{/each}
				{:else}
					{#if property}
						<div class="name-row">
							<button
								class="icon-btn"
								data-item
								aria-label="Change {property.name}’s icon"
								aria-expanded={choosingIcon}
								title="Icon"
								onclick={() => (choosingIcon = !choosingIcon)}
							>
								<PropertyIcon name={property.icon} size={15} />
							</button>
							<input
								class="name"
								data-item
								aria-label="Property name"
								value={property.name}
								onchange={(e) => onrename?.(e.currentTarget.value)}
							/>
						</div>
						{#if choosingIcon}
							<div class="icon-grid" role="group" aria-label="Icons">
								{#each ICON_NAMES as icon (icon)}
									<button
										class="icon-choice"
										class:active={property.icon === icon}
										aria-label="Icon {icon}"
										aria-pressed={property.icon === icon}
										title={icon}
										onclick={() => onicon?.(icon)}
									>
										<PropertyIcon name={icon} size={15} />
									</button>
								{/each}
							</div>
						{/if}
						<div class="type muted" title="A Property’s type is fixed once it’s added">
							{typeLine(property)}
						</div>
						<button
							class="item"
							role="menuitemcheckbox"
							aria-checked={property.showInSessions}
							data-item
							title="Show each Student’s {property.name} beside their Name in the Planner, Printout and Calendar File"
							onclick={() => onshowinsessions?.(!property.showInSessions)}
						>
							<CalendarDays size={14} /> Show in Sessions
							<span class="switch" class:on={property.showInSessions} aria-hidden="true"></span>
						</button>
						<div class="sep"></div>
					{/if}
					{#if onsort}
						<button
							class="item"
							role="menuitemradio"
							aria-checked={sorted === 'asc'}
							data-item
							onclick={() => act(() => onsort('asc'))}
						>
							<ArrowUp size={14} /> Sort A → Z
						</button>
						<button
							class="item"
							role="menuitemradio"
							aria-checked={sorted === 'desc'}
							data-item
							onclick={() => act(() => onsort('desc'))}
						>
							<ArrowDown size={14} /> Sort Z → A
						</button>
						{#if sorted}
							<button
								class="item"
								role="menuitem"
								data-item
								onclick={() => act(() => onsort(null))}
							>
								<X size={14} /> Stop sorting
							</button>
						{/if}
						<div class="sep"></div>
					{/if}
					{#if onhide}
						<button class="item" role="menuitem" data-item onclick={() => act(onhide)}>
							<EyeOff size={14} /> Hide in this table
						</button>
					{/if}
					{#if onmove}
						<button
							class="item"
							role="menuitem"
							data-item
							disabled={!canMove.left}
							onclick={() => act(() => onmove('left'))}
						>
							<ArrowLeft size={14} /> Move left
						</button>
						<button
							class="item"
							role="menuitem"
							data-item
							disabled={!canMove.right}
							onclick={() => act(() => onmove('right'))}
						>
							<ArrowRight size={14} /> Move right
						</button>
					{/if}
					{#if onhide || onmove}<div class="sep"></div>{/if}
					{#each insertSides as side (side)}
						<button
							class="item"
							role="menuitem"
							aria-haspopup="menu"
							data-item
							data-insert={side}
							onclick={() => openInsert(side)}
						>
							{#if side === 'left'}<ArrowLeftToLine size={14} />{:else}<ArrowRightToLine
									size={14}
								/>{/if}
							Insert {side}
							<ChevronRight size={14} class="more" />
						</button>
					{/each}
					{#if ondelete}
						<div class="sep"></div>
						<button class="item danger" role="menuitem" data-item onclick={() => act(ondelete)}>
							<Trash2 size={14} /> Delete Property
						</button>
					{/if}
				{/if}
			</div>
		{/snippet}
	</Popover>
	{#if aside}<span class="aside">{@render aside()}</span>{/if}
</div>

<style>
	.header-row {
		display: flex;
		align-items: center;
		height: 100%;
	}
	.header-row > :global(.popover-anchor) {
		flex: 1;
		min-width: 0;
	}
	.aside {
		display: inline-flex;
		padding-right: 6px;
	}
	.header-btn {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		height: 100%;
		min-height: 36px;
		border: none;
		border-radius: 0;
		background: transparent;
		padding: 0 10px;
		font: inherit;
		color: var(--muted);
		text-align: left;
	}
	.header-btn:hover {
		background: var(--surface-2);
	}
	.header-btn:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.sorted {
		display: inline-flex;
		margin-left: auto;
		color: var(--accent);
	}
	.menu {
		display: flex;
		flex-direction: column;
		gap: 1px;
		outline: none;
	}
	.name-row {
		display: flex;
		gap: 6px;
		padding: 2px 2px 6px;
	}
	.icon-btn {
		display: grid;
		place-items: center;
		width: 32px;
		flex: none;
		padding: 0;
	}
	.name {
		flex: 1;
		min-width: 0;
	}
	.icon-grid {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		gap: 2px;
		padding: 2px 2px 6px;
	}
	.icon-choice {
		display: grid;
		place-items: center;
		padding: 5px;
		border: 1px solid transparent;
		background: none;
		border-radius: 5px;
	}
	.icon-choice:hover {
		background: var(--surface-2);
	}
	.icon-choice.active {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.type {
		font-size: 12px;
		padding: 2px 8px 6px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		border: none;
		background: none;
		padding: 7px 8px;
		border-radius: 5px;
		font-size: 13px;
		text-align: left;
		color: inherit;
	}
	.item:hover:not(:disabled),
	.item:focus-visible {
		background: var(--surface-2);
		outline: none;
	}
	.item:disabled {
		color: var(--muted);
		opacity: 0.6;
	}
	.item :global(.more) {
		margin-left: auto;
		color: var(--muted);
	}
	.item.back {
		font-weight: 600;
	}
	.item.danger {
		color: var(--danger);
	}
	.switch {
		position: relative;
		margin-left: auto;
		width: 26px;
		height: 15px;
		border-radius: 999px;
		background: var(--line-strong);
		flex: none;
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: white;
		transition: transform 0.12s;
	}
	.switch.on {
		background: var(--accent);
	}
	.switch.on::after {
		transform: translateX(11px);
	}
	.sep {
		height: 1px;
		background: var(--line);
		margin: 4px 2px;
	}
</style>
