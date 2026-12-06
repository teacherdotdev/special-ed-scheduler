<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronDown } from '@lucide/svelte';
	import { PALETTE } from '$lib/domain/palette';
	import Popover from './Popover.svelte';

	/**
	 * A swatch that opens the palette; `value` is null when several colors are mixed.
	 * Pass children to open it from them instead, e.g. a Folder's own icon.
	 */
	let {
		value,
		label,
		onpick,
		children: face
	}: {
		value: string | null;
		label: string;
		onpick: (color: string) => void;
		children?: Snippet;
	} = $props();

	let open = $state(false);
</script>

<Popover bind:open minWidth={0}>
	{#snippet trigger({ toggle })}
		<button
			class="trigger"
			class:bare={face}
			aria-label={label}
			title={label}
			aria-haspopup="true"
			onclick={toggle}
		>
			{#if face}{@render face()}{:else}
				<span class="chip" class:mixed={!value} style:background={value ?? undefined}></span>
				<ChevronDown size={12} />
			{/if}
		</button>
	{/snippet}
	{#snippet children({ close })}
		<div class="grid" role="group" aria-label={label}>
			{#each PALETTE as c (c)}
				<button
					class="swatch"
					class:on={c === value}
					style:background={c}
					aria-label="Color {c}"
					aria-pressed={c === value}
					onclick={() => {
						onpick(c);
						close();
					}}
				></button>
			{/each}
		</div>
	{/snippet}
</Popover>

<style>
	.trigger {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 4px 6px;
	}
	.trigger.bare {
		padding: 4px;
		border: none;
		background: none;
		border-radius: 6px;
	}
	.trigger.bare:hover {
		background: var(--surface-2);
	}
	.chip {
		width: 16px;
		height: 16px;
		border-radius: 4px;
		display: block;
	}
	.chip.mixed {
		background: conic-gradient(#d34247, #e2a336, #30a46c, #0090ff, #6e56cf, #d34247);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(6, 22px);
		gap: 6px;
		padding: 8px;
	}
	.swatch {
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 5px;
	}
	.swatch:hover,
	.swatch.on {
		outline: 2px solid #1f2328;
		outline-offset: 1px;
	}
</style>
