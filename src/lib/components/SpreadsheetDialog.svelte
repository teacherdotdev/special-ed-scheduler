<script lang="ts">
	import {
		CheckSquare,
		CircleChevronDown,
		ListChecks,
		Square,
		Type,
		TriangleAlert
	} from '@lucide/svelte';
	import {
		columnReport,
		DELIMITERS,
		guessMapping,
		planSpreadsheet,
		type ColumnSetup,
		type Destination,
		type Mapping,
		type Table
	} from '$lib/domain/spreadsheet';
	import { meFirst, providerLabel } from '$lib/domain/providers';
	import type { PropertyType, PropertyValue } from '$lib/domain/types';
	import type { SheetTable } from '$lib/state/spreadsheetFile';
	import { store } from '$lib/state/store.svelte';
	import Modal from './Modal.svelte';
	import PropertyIcon from './PropertyIcon.svelte';

	let {
		sheets,
		filename,
		onclose
	}: { sheets: SheetTable[]; filename: string; onclose: () => void } = $props();

	const TYPES: { type: PropertyType; label: string; icon: typeof Type }[] = [
		{ type: 'freeText', label: 'Text', icon: Type },
		{ type: 'select', label: 'Select', icon: CircleChevronDown },
		{ type: 'multiSelect', label: 'Multi-select', icon: ListChecks },
		{ type: 'checkbox', label: 'Checkbox', icon: CheckSquare }
	];
	const typeLabel = (t: PropertyType) => TYPES.find((x) => x.type === t)!.label;
	const NAME_KINDS = ['name', 'firstName', 'lastName'];

	const properties = $derived(store.data.properties);

	// svelte-ignore state_referenced_locally
	let sheetIndex = $state(
		Math.max(
			0,
			sheets.findIndex((s) => s.table)
		)
	);
	const table = $derived<Table>(sheets[sheetIndex].table ?? { headers: [], rows: [] });

	// Guessed against the data as it was when the file was opened, then edited here.
	// svelte-ignore state_referenced_locally
	let mapping = $state<Mapping>(
		guessMapping(table, store.data.properties, store.data.providers, store.data.meId)
	);
	let selected = $state(0);

	function pickSheet(i: number) {
		sheetIndex = i;
		mapping = guessMapping(table, store.data.properties, store.data.providers, store.data.meId);
		selected = 0;
	}

	const plan = $derived(planSpreadsheet(store.data, table, mapping));
	const reports = $derived(
		mapping.columns.map((c, i) => columnReport(table, i, c, properties, plan.rows))
	);
	const column = $derived<ColumnSetup | undefined>(mapping.columns[selected]);
	const report = $derived(reports[selected]);

	const providers = $derived(meFirst(store.data.providers, store.data.meId));
	const providerOf = (d: Destination) =>
		d.kind === 'minutes' ? providers.find((p) => p.id === d.providerId) : undefined;
	const periodOf = (d: Destination) => providerOf(d)?.minutesPeriod ?? 'week';

	const propertyOf = (d: Destination) =>
		d.kind === 'property' ? properties.find((p) => p.id === d.propertyId) : undefined;

	const destinationKey = (d: Destination) =>
		d.kind === 'property'
			? `p:${d.propertyId}`
			: d.kind === 'minutes'
				? `m:${d.providerId}`
				: d.kind;

	function describe(c: ColumnSetup): string {
		const d = c.destination;
		if (d.kind === 'skip') return 'Skipped';
		if (d.kind === 'name') return 'Name';
		if (d.kind === 'firstName') return 'Name (first)';
		if (d.kind === 'lastName') return 'Name (last)';
		if (d.kind === 'new') return `New: ${d.name || 'unnamed'} · ${typeLabel(c.conversion.type)}`;
		if (d.kind === 'minutes') {
			const p = providerOf(d);
			return p ? `Minutes for ${p.name} · per ${periodOf(d)}` : 'Skipped';
		}
		const p = propertyOf(d);
		return p ? `${p.name} · ${typeLabel(p.type)}` : 'Skipped';
	}

	/**
	 * Choosing Name or a Property frees it from any other column that had it;
	 * any number of columns can be skipped or new.
	 */
	function setDestination(key: string) {
		const c = mapping.columns[selected];
		const clash = (d: Destination) =>
			(key !== 'skip' && key !== 'new' && destinationKey(d) === key) ||
			(key === 'name' && NAME_KINDS.includes(d.kind)) ||
			((key === 'firstName' || key === 'lastName') && d.kind === 'name');
		mapping.columns.forEach((other, i) => {
			if (i !== selected && clash(other.destination)) other.destination = { kind: 'skip' };
		});
		if (key.startsWith('p:')) {
			const propertyId = key.slice(2);
			c.destination = { kind: 'property', propertyId };
			c.conversion.type = properties.find((p) => p.id === propertyId)!.type;
		} else if (key.startsWith('m:')) {
			c.destination = { kind: 'minutes', providerId: key.slice(2) };
		} else if (key === 'new') {
			c.destination = { kind: 'new', name: table.headers[selected] };
			c.conversion.type = c.suggested;
		} else c.destination = { kind: key } as Destination;
	}

	const isCustomDelimiter = (d: string) => !DELIMITERS.some((x) => x.value === d);
	const splitList = (text: string) =>
		text
			.split(',')
			.map((v) => v.trim())
			.filter(Boolean);

	const usesFirstLast = $derived(
		mapping.columns.some(
			(c) => c.destination.kind === 'firstName' || c.destination.kind === 'lastName'
		)
	);
	const totalMisfits = (i: number) => reports[i]?.misfits.reduce((n, m) => n + m.count, 0) ?? 0;

	function importNow() {
		store.importSpreadsheet($state.snapshot(table), $state.snapshot(mapping));
		onclose();
	}

	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
</script>

{#snippet result(value: PropertyValue | undefined, misfit: boolean, type: PropertyType)}
	{#if misfit}
		<span class="misfit"><TriangleAlert size={13} /> doesn’t fit</span>
	{:else if value === undefined}
		<span class="muted">unset</span>
	{:else if value === true}
		<span class="check"><CheckSquare size={14} /> checked</span>
	{:else if value === false}
		<span class="check muted"><Square size={14} /> unchecked</span>
	{:else if Array.isArray(value)}
		<span class="badges"
			>{#each value as v (v)}<span class="badge">{v}</span>{/each}</span
		>
	{:else if type === 'select'}
		<span class="badge">{value}</span>
	{:else}
		{value}
	{/if}
{/snippet}

<Modal
	title="Import {filename}"
	confirmLabel="Import {plural(plan.students.length, 'Student')}"
	width={900}
	disabled={plan.problems.length > 0 || plan.students.length === 0}
	oncancel={onclose}
	onconfirm={importNow}
>
	{#if sheets.length > 1}
		<label class="sheet">
			Sheet
			<select value={sheetIndex} onchange={(e) => pickSheet(+e.currentTarget.value)}>
				{#each sheets as s, i (i)}
					<option value={i} disabled={!s.table}>{s.name}{s.table ? '' : ' (empty)'}</option>
				{/each}
			</select>
		</label>
	{/if}

	<div class="panes">
		<ul class="columns" aria-label="Columns">
			{#each table.headers as header, i (i)}
				<li>
					<button class:active={selected === i} onclick={() => (selected = i)}>
						<span class="header">{header}</span>
						<span class="dest" class:skipped={mapping.columns[i].destination.kind === 'skip'}>
							{describe(mapping.columns[i])}
							{#if totalMisfits(i) && mapping.columns[i].destination.kind !== 'skip'}
								<span class="warn-dot" title="Some values don’t fit"
									><TriangleAlert size={12} /></span
								>
							{/if}
						</span>
					</button>
				</li>
			{/each}
		</ul>

		<div class="panel">
			{#if column && report}
				{@const d = column.destination}
				{@const locked = propertyOf(d)}
				<h3>{table.headers[selected]}</h3>

				<label class="field">
					Import as
					<select value={destinationKey(d)} onchange={(e) => setDestination(e.currentTarget.value)}>
						<option value="skip">Skip this column</option>
						<optgroup label="Name">
							<option value="name">Name</option>
							<option value="firstName">First name</option>
							<option value="lastName">Last name</option>
						</optgroup>
						{#if properties.length}
							<optgroup label="Your Properties">
								{#each properties as p (p.id)}
									<option value="p:{p.id}">{p.name}</option>
								{/each}
							</optgroup>
						{/if}
						<option value="new">New Property…</option>
						{#if providers.length}
							<optgroup label="Required Minutes">
								{#each providers as p (p.id)}
									<option value="m:{p.id}">Minutes for {providerLabel(p, store.data.meId)}</option>
								{/each}
							</optgroup>
						{/if}
					</select>
				</label>

				{#if d.kind === 'minutes'}
					<p class="note">
						Read as minutes per {periodOf(d)}, as {providerOf(d)?.name} enters them{providerOf(d)
							?.minutesPeriod
							? ''
							: '. This adds their Minutes column to the Caseload'}. You can switch between per week
						and per month on the Caseload.
					</p>
				{/if}

				{#if NAME_KINDS.includes(d.kind) && usesFirstLast}
					<div class="field">
						Name order
						<div class="seg">
							<button
								class:active={mapping.nameOrder === 'firstLast'}
								onclick={() => (mapping.nameOrder = 'firstLast')}>First Last</button
							>
							<button
								class:active={mapping.nameOrder === 'lastFirst'}
								onclick={() => (mapping.nameOrder = 'lastFirst')}>Last, First</button
							>
						</div>
					</div>
				{/if}

				{#if d.kind === 'new'}
					<label class="field">
						Property name
						<input
							value={d.name}
							placeholder={table.headers[selected]}
							oninput={(e) => (column.destination = { kind: 'new', name: e.currentTarget.value })}
						/>
					</label>
				{/if}

				{#if d.kind === 'new' || locked}
					<div class="field">
						Type
						{#if locked}
							<span class="locked">
								<PropertyIcon name={locked.icon} size={13} />
								{typeLabel(locked.type)}, from {locked.name}
							</span>
						{:else}
							<div class="seg types">
								{#each TYPES as t (t.type)}
									<button
										class:active={column.conversion.type === t.type}
										onclick={() => (column.conversion.type = t.type)}
									>
										<t.icon size={13} />
										{t.label}
										{#if column.suggested === t.type}<span class="suggested">Suggested</span>{/if}
									</button>
								{/each}
							</div>
						{/if}
					</div>

					{#if column.conversion.type === 'multiSelect'}
						<div class="field">
							Split values on
							<div class="row">
								<select
									value={isCustomDelimiter(column.conversion.delimiter)
										? 'custom'
										: column.conversion.delimiter}
									onchange={(e) =>
										(column.conversion.delimiter =
											e.currentTarget.value === 'custom' ? ' & ' : e.currentTarget.value)}
								>
									{#each DELIMITERS as o (o.value)}
										<option value={o.value}>{o.label}</option>
									{/each}
									<option value="custom">Other…</option>
								</select>
								{#if isCustomDelimiter(column.conversion.delimiter)}
									<input
										class="short"
										aria-label="Delimiter"
										value={column.conversion.delimiter}
										oninput={(e) =>
											e.currentTarget.value &&
											(column.conversion.delimiter = e.currentTarget.value)}
									/>
								{/if}
							</div>
						</div>
					{/if}

					{#if column.conversion.type === 'checkbox'}
						<label class="field">
							Counts as checked (separate values with commas)
							<input
								value={column.conversion.checked.join(', ')}
								onchange={(e) => (column.conversion.checked = splitList(e.currentTarget.value))}
							/>
						</label>
						<label class="field">
							Counts as unchecked
							<input
								value={column.conversion.unchecked.join(', ')}
								onchange={(e) => (column.conversion.unchecked = splitList(e.currentTarget.value))}
							/>
						</label>
					{/if}
				{/if}

				<div class="field">
					Preview
					<table class="preview">
						<tbody>
							{#each report.samples as s (s.raw)}
								<tr>
									<td class="raw">{s.raw}</td>
									<td>
										{#if d.kind === 'skip'}
											<span class="muted">skipped</span>
										{:else if NAME_KINDS.includes(d.kind)}
											{s.raw.trim()}
										{:else if d.kind === 'minutes'}
											{#if s.misfit}
												<span class="misfit"><TriangleAlert size={13} /> doesn’t fit</span>
											{:else if s.value === undefined}
												<span class="muted">unset</span>
											{:else}
												{s.value} min/{periodOf(d)}
											{/if}
										{:else}
											{@render result(s.value, s.misfit, column.conversion.type)}
										{/if}
									</td>
								</tr>
							{:else}
								<tr><td class="muted">This column is empty.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>

				{#if d.kind === 'new' || locked || d.kind === 'minutes'}
					{#if report.newOptions.length}
						<p class="note">
							Adds {plural(report.newOptions.length, 'Option')}: {report.newOptions
								.map((o) => `“${o}”`)
								.join(', ')}
						</p>
					{/if}
					{#if report.misfits.length}
						<p class="note warn">
							<TriangleAlert size={13} />
							{plural(totalMisfits(selected), 'value')}
							{totalMisfits(selected) === 1 ? 'doesn’t' : 'don’t'} fit and will be left unset:
							{report.misfits.map((m) => `“${m.value}” (${m.count})`).join(', ')}
						</p>
					{/if}
				{/if}
			{/if}
		</div>
	</div>

	<div class="footer">
		<p class="totals">
			<strong>{plural(plan.students.length, 'new Student')}</strong>
			{#if plan.skipped.existing}· {plan.skipped.existing} already on your Caseload (skipped){/if}
			{#if plan.skipped.duplicate}· {plan.skipped.duplicate} repeated in the file (skipped){/if}
			{#if plan.skipped.blankName}· {plan.skipped.blankName} without a Name (skipped){/if}
		</p>
		{#each plan.problems as problem (problem)}
			<p class="problem">{problem}</p>
		{/each}
	</div>
</Modal>

<style>
	.sheet {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 10px;
		font-size: 13px;
	}
	.panes {
		display: grid;
		grid-template-columns: 260px 1fr;
		height: 430px;
		border: 1px solid var(--line);
		border-radius: 8px;
		overflow: hidden;
	}
	.columns {
		list-style: none;
		margin: 0;
		padding: 4px;
		overflow-y: auto;
		border-right: 1px solid var(--line);
		background: #fcfcfd;
	}
	.columns button {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		width: 100%;
		border: none;
		background: none;
		padding: 7px 9px;
		border-radius: 6px;
		text-align: left;
	}
	.columns button:hover {
		background: var(--surface-2);
	}
	.columns button.active {
		background: var(--accent-soft);
	}
	.header {
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.dest {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		color: var(--accent-strong);
		overflow-wrap: anywhere;
	}
	.dest.skipped {
		color: var(--muted);
	}
	.warn-dot {
		display: inline-flex;
		color: #9a5b00;
	}
	.panel {
		padding: 12px 16px;
		overflow-y: auto;
	}
	h3 {
		margin: 0 0 10px;
		font-size: 15px;
		overflow-wrap: anywhere;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--muted);
		margin-bottom: 12px;
	}
	.field select,
	.field input {
		color: var(--text);
	}
	.row {
		display: flex;
		gap: 8px;
	}
	.short {
		width: 80px;
	}
	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.seg button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 13px;
	}
	.seg button.active {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.suggested {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.locked {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text);
		font-size: 13px;
	}
	.preview {
		border-collapse: collapse;
		width: 100%;
		font-size: 13px;
		color: var(--text);
	}
	.preview td {
		border-bottom: 1px solid var(--line);
		padding: 5px 6px;
		vertical-align: top;
		overflow-wrap: anywhere;
	}
	.preview .raw {
		width: 45%;
		color: var(--muted);
		white-space: pre-wrap;
	}
	.badges {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.badge {
		padding: 1px 7px;
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 12px;
	}
	.check,
	.misfit {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.misfit,
	.warn {
		color: #9a5b00;
	}
	.note {
		display: flex;
		align-items: flex-start;
		gap: 5px;
		margin: 0 0 6px;
		font-size: 13px;
		overflow-wrap: anywhere;
	}
	/* Fixed, so problems coming and going don't move the dialog's buttons. */
	.footer {
		height: 64px;
		overflow-y: auto;
		margin-top: 12px;
	}
	.totals {
		margin: 0;
	}
	.problem {
		margin: 4px 0 0;
		color: var(--danger);
		font-size: 13px;
	}
</style>
