<script lang="ts">
	import { Trash2, X } from '@lucide/svelte';
	import { PALETTE } from '$lib/domain/palette';
	import { formatDays, formatRange } from '$lib/domain/time';
	import type { Schedule, Tier, Window } from '$lib/domain/types';
	import SpanFields from './SpanFields.svelte';

	/**
	 * A Block's details beside it on the grid, like a Session's (ADR 0012). With
	 * several Blocks selected, only what they can share: Kind, color and Delete.
	 */
	let {
		schedule,
		ids,
		focusLabel = false,
		onupdate,
		ondelete,
		onclose,
		onfocused
	}: {
		schedule: Schedule;
		ids: string[];
		/** Put the cursor in the Label, e.g. for a Block just drawn. */
		focusLabel?: boolean;
		onupdate: (ids: string[], patch: Partial<Window>) => void;
		ondelete: (ids: string[]) => void;
		onclose: () => void;
		onfocused?: () => void;
	} = $props();

	const KINDS: { tier: Tier; label: string }[] = [
		{ tier: 'busy', label: 'Busy' },
		{ tier: 'nonPreferred', label: 'Non-preferred' },
		{ tier: 'normal', label: 'Normal' }
	];

	const blocks = $derived(schedule.windows.filter((w) => ids.includes(w.id)));
	const block = $derived(blocks.length === 1 ? blocks[0] : undefined);
	/** The Kind or color every selected Block shares, if they do. */
	const shared = <K extends 'tier' | 'color'>(key: K) => {
		const values = new Set(blocks.map((b) => b[key]));
		return values.size === 1 ? [...values][0] : null;
	};
	const tier = $derived(shared('tier'));
	const color = $derived(shared('color'));

	let labelInput: HTMLInputElement | undefined = $state();
	$effect(() => {
		if (!focusLabel || !labelInput) return;
		labelInput.focus();
		labelInput.select();
		onfocused?.();
	});
</script>

<div class="panel">
	<div class="head">
		<span class="muted">
			{#if block}{formatDays(block.startDay, block.endDay)} · {formatRange(
					block.start,
					block.end
				)}{:else}{blocks.length} Blocks{/if}
		</span>
		<button class="icon" aria-label="Close" onclick={onclose}><X size={16} /></button>
	</div>

	{#if block}
		<input
			class="title"
			aria-label="Label"
			bind:this={labelInput}
			placeholder={schedule.name || 'Untitled schedule'}
			value={block.label}
			onchange={(e) => onupdate([block.id], { label: e.currentTarget.value.trim() })}
			onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		/>
		<SpanFields span={block} onchange={(patch) => onupdate([block.id], patch)} />
	{/if}

	<section>
		<h3>Kind</h3>
		<div class="seg" role="radiogroup" aria-label="Kind">
			{#each KINDS as k (k.tier)}
				<button
					role="radio"
					aria-checked={tier === k.tier}
					class:active={tier === k.tier}
					onclick={() => onupdate(ids, { tier: k.tier })}>{k.label}</button
				>
			{/each}
		</div>
	</section>

	<section>
		<h3>Color</h3>
		<div class="swatches" role="group" aria-label="Color">
			{#each PALETTE as c (c)}
				<button
					class="swatch"
					class:on={c === color}
					style:background={c}
					aria-label="Color {c}"
					aria-pressed={c === color}
					onclick={() => onupdate(ids, { color: c })}
				></button>
			{/each}
		</div>
	</section>

	<button class="delete" onclick={() => ondelete(ids)}>
		<Trash2 size={14} />
		{block ? 'Delete Block' : `Delete ${blocks.length} Blocks`}
	</button>
</div>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 13px;
	}
	.title {
		font-size: 16px;
		font-weight: 600;
	}
	h3 {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		margin: 0 0 8px;
	}
	.seg {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 6px;
		overflow: hidden;
	}
	.seg button {
		flex: 1;
		border: none;
		border-radius: 0;
		background: white;
		padding: 6px 4px;
		font-size: 13px;
		color: var(--text);
	}
	.seg button + button {
		border-left: 1px solid var(--line);
	}
	.seg button.active {
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-weight: 600;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 8px;
	}
	.swatch {
		aspect-ratio: 1;
		width: 100%;
		padding: 0;
		border: none;
		border-radius: 6px;
	}
	.swatch:hover,
	.swatch.on {
		outline: 2px solid #1f2328;
		outline-offset: 1px;
	}
	.delete {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--danger);
		align-self: flex-start;
	}
</style>
