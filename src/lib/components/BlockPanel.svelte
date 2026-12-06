<script lang="ts">
	import { Ban, CircleDashed, Trash2, TriangleAlert, X } from '@lucide/svelte';
	import { KIND_NAMES } from '$lib/domain/freeTime';
	import { PALETTE } from '$lib/domain/palette';
	import { formatDays, formatRange } from '$lib/domain/time';
	import type { Schedule, Tier, Window } from '$lib/domain/types';
	import InfoTip from './InfoTip.svelte';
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

	const KINDS: Tier[] = ['busy', 'nonPreferred', 'normal'];
	/** Radio names must be unique on the page. */
	const uid = $props.id();
	/** Busy and Non-preferred match the icons on their Blocks; Normal's dashed circle echoes its dashed edge. */
	const KIND_ICONS = { busy: Ban, nonPreferred: TriangleAlert, normal: CircleDashed };
	const KIND_TIP =
		'Busy: its Students can’t be seen then.\nNon-preferred: they could be, but would rather not, so a Session there is flagged.\nNormal: just for context, like Lunch. The time stays free and never makes a Conflict.';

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
			placeholder="Label"
			value={block.label}
			onchange={(e) => onupdate([block.id], { label: e.currentTarget.value.trim() })}
			onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		/>
		<SpanFields span={block} onchange={(patch) => onupdate([block.id], patch)} />
	{/if}

	<section>
		<h3 class="with-tip">
			Kind
			<InfoTip label="What each Kind means" text={KIND_TIP} align="start" />
		</h3>
		<div class="kinds" role="radiogroup" aria-label="Kind">
			{#each KINDS as k (k)}
				{@const Icon = KIND_ICONS[k]}
				<label class="kind" class:active={tier === k}>
					<input
						type="radio"
						name="kind-{uid}"
						checked={tier === k}
						onchange={() => onupdate(ids, { tier: k })}
					/>
					<Icon size={14} />
					{KIND_NAMES[k]}
				</label>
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
	.kinds {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.kind {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 6px;
		font-size: 13px;
		cursor: pointer;
	}
	.kind:hover {
		background: var(--surface-2);
	}
	.kind.active {
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-weight: 600;
	}
	.kind input {
		margin: 0;
	}
	.with-tip {
		display: flex;
		align-items: center;
		gap: 4px;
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
