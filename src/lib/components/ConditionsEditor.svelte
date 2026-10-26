<script lang="ts">
	import { Plus, User, X } from '@lucide/svelte';
	import { describeCondition, hasValues, normalizeText, propertyName } from '$lib/domain/audience';
	import { conditionChoices } from '$lib/domain/options';
	import { NAME_PROPERTY_ID, type Condition } from '$lib/domain/types';
	import { store } from '$lib/state/store.svelte';
	import { focusOnMount } from './focus';
	import Popover from './Popover.svelte';
	import PropertyIcon from './PropertyIcon.svelte';

	interface Props {
		conditions: Condition[];
		onchange: (conditions: Condition[]) => void;
		addLabel: string;
	}

	let { conditions, onchange, addLabel }: Props = $props();

	const MATCHES = [
		{ op: 'anyOf', label: 'has any of' },
		{ op: 'allOf', label: 'has all of' }
	] as const;

	let openIdx = $state<number | null>(null);
	let adding = $state(false);
	let search = $state('');

	const properties = $derived(store.data.properties);

	function typeOf(propertyId: string) {
		if (propertyId === NAME_PROPERTY_ID) return 'select';
		return properties.find((p) => p.id === propertyId)?.type ?? 'select';
	}

	/** An Audience has one Condition per Property, so a used Property opens its Condition instead. */
	const usedAt = $derived(new Map(conditions.map((c, i) => [c.propertyId, i])));

	function add(propertyId: string) {
		const existing = usedAt.get(propertyId);
		if (existing !== undefined) {
			adding = false;
			search = '';
			openIdx = existing;
			return;
		}
		const c: Condition =
			typeOf(propertyId) === 'checkbox'
				? { propertyId, op: 'checked' }
				: { propertyId, op: 'anyOf', values: [] };
		// Take the index first: `conditions` already includes the new one once onchange returns.
		const index = conditions.length;
		onchange([...conditions, c]);
		adding = false;
		search = '';
		openIdx = index;
	}

	function replace(i: number, c: Condition) {
		onchange(conditions.map((x, j) => (j === i ? c : x)));
	}

	function remove(i: number) {
		onchange(conditions.filter((_, j) => j !== i));
		openIdx = null;
	}

	function toggleValue(i: number, value: string) {
		const c = conditions[i];
		if (!hasValues(c)) return;
		const has = c.values.some((v) => normalizeText(v) === normalizeText(value));
		replace(i, {
			...c,
			values: has
				? c.values.filter((v) => normalizeText(v) !== normalizeText(value))
				: [...c.values, value]
		});
	}
</script>

<div class="conditions">
	{#each conditions as c, i (i)}
		{@const description = describeCondition(c, properties)}
		<Popover bind:open={() => openIdx === i, (v) => (openIdx = v ? i : null)}>
			{#snippet trigger({ toggle })}
				<span class="chip" class:empty={hasValues(c) && c.values.length === 0}>
					<button
						class="label"
						onclick={() => {
							search = '';
							toggle();
						}}
					>
						{description}
					</button>
					<button
						class="x"
						aria-label="Remove {description}"
						title="Remove"
						onclick={() => remove(i)}
					>
						<X size={12} />
					</button>
				</span>
			{/snippet}
			{#snippet children()}
				{#if hasValues(c)}
					{@const values = conditionChoices(c, store.data)}
					{@const name = propertyName(c.propertyId, properties)}
					{#if typeOf(c.propertyId) === 'multiSelect'}
						<div class="match" role="radiogroup" aria-label="{name} matches">
							<span>{name}</span>
							{#each MATCHES as m (m.op)}
								<button
									role="radio"
									aria-checked={c.op === m.op}
									class:on={c.op === m.op}
									onclick={() => replace(i, { ...c, op: m.op })}>{m.label}</button
								>
							{/each}
						</div>
					{:else}
						<div class="heading">{name} is any of:</div>
					{/if}
					<input class="search" placeholder="Search values…" bind:value={search} use:focusOnMount />
					<div class="options">
						{#each values.filter((v) => normalizeText(v).includes(normalizeText(search))) as v (v)}
							<label class="option">
								<input
									type="checkbox"
									checked={c.values.some((x) => normalizeText(x) === normalizeText(v))}
									onchange={() => toggleValue(i, v)}
								/>
								{v}
							</label>
						{:else}
							<div class="none">
								{values.length === 0 ? 'This Property has no Options yet.' : 'No matches.'}
							</div>
						{/each}
					</div>
				{:else}
					<div class="options">
						<label class="option">
							<input
								type="radio"
								checked={c.op === 'checked'}
								onchange={() => replace(i, { propertyId: c.propertyId, op: 'checked' })}
							/>
							Is checked
						</label>
						<label class="option">
							<input
								type="radio"
								checked={c.op === 'unchecked'}
								onchange={() => replace(i, { propertyId: c.propertyId, op: 'unchecked' })}
							/>
							Is unchecked
						</label>
					</div>
				{/if}
				<button class="remove" onclick={() => remove(i)}><X size={14} /> Remove</button>
			{/snippet}
		</Popover>
	{/each}

	<Popover bind:open={adding}>
		{#snippet trigger({ toggle })}
			<button class="add" onclick={toggle}><Plus size={14} /> {addLabel}</button>
		{/snippet}
		{#snippet children()}
			<div class="options">
				<button
					class="pick"
					class:used={usedAt.has(NAME_PROPERTY_ID)}
					title={usedAt.has(NAME_PROPERTY_ID) ? 'Already a Condition: click to edit it' : ''}
					onclick={() => add(NAME_PROPERTY_ID)}
				>
					<User size={14} /> Name
					{#if usedAt.has(NAME_PROPERTY_ID)}<span class="in-use">In use</span>{/if}
				</button>
				{#each properties as p (p.id)}
					<button
						class="pick"
						class:used={usedAt.has(p.id)}
						title={usedAt.has(p.id) ? 'Already a Condition: click to edit it' : ''}
						onclick={() => add(p.id)}
					>
						<PropertyIcon name={p.icon} />
						{p.name}
						{#if usedAt.has(p.id)}<span class="in-use">In use</span>{/if}
					</button>
				{/each}
			</div>
		{/snippet}
	</Popover>
</div>

<style>
	.conditions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-size: 13px;
	}
	.chip.empty {
		background: #fff4e5;
		color: #9a5b00;
	}
	.chip button {
		border: none;
		background: none;
		color: inherit;
		font-size: inherit;
	}
	.chip .label {
		padding: 4px 4px 4px 10px;
		text-align: left;
	}
	.chip .x {
		display: grid;
		place-items: center;
		padding: 3px;
		margin-right: 4px;
		border-radius: 999px;
		opacity: 0.7;
	}
	.chip .x:hover {
		opacity: 1;
		background: rgb(0 0 0 / 0.08);
	}
	.heading {
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
		padding: 2px 4px 6px;
	}
	.match {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		padding: 0 0 6px;
	}
	.match span {
		font-weight: 600;
		color: var(--muted);
		margin: 0 4px;
	}
	.match button {
		font-size: 12px;
		padding: 3px 8px;
		border-radius: 999px;
	}
	.match button.on {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.pick.used {
		color: var(--muted);
	}
	.in-use {
		margin-left: auto;
		font-size: 11px;
	}
	.add {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 13px;
		color: var(--muted);
		background: none;
		border: 1px dashed var(--line);
		border-radius: 999px;
		padding: 4px 10px;
	}
	.search {
		width: 100%;
		box-sizing: border-box;
		margin-bottom: 4px;
	}
	.options {
		display: flex;
		flex-direction: column;
		max-height: 240px;
		overflow: auto;
	}
	.option,
	.pick {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 5px;
		font-size: 13px;
		cursor: pointer;
		background: none;
		border: none;
		text-align: left;
	}
	.option:hover,
	.pick:hover {
		background: var(--surface-2);
	}
	.none {
		padding: 6px 8px;
		color: var(--muted);
		font-size: 13px;
	}
	.remove {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		margin-top: 4px;
		border: none;
		border-top: 1px solid var(--line);
		border-radius: 0;
		background: none;
		padding: 8px;
		color: #c62a2f;
		font-size: 13px;
	}
</style>
