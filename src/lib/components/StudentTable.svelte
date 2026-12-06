<!--
	A table of Students, one per row: the Roster, or a Provider's Caseload.
	Name comes first, then the Properties and any columns of the page's own, in
	the table's saved view (hidden columns and order, ADR 0010). Properties are
	edited here as on a spreadsheet, and what's shown can be saved as CSV.
-->
<script lang="ts" module>
	import type { Component, Snippet } from 'svelte';
	import type { Student } from '$lib/domain/types';

	/** A column of the page's own, after the Properties, e.g. Providers or Required Minutes. */
	export interface ExtraColumn {
		key: string;
		label: string;
		icon: Component<{ size?: number }>;
		/** The cell's contents. */
		cell: Snippet<[Student]>;
		/** The header's contents, inside its menu button; the label when omitted. */
		header?: Snippet;
		/** Controls beside the header, outside its button, e.g. an info tip. */
		headerAside?: Snippet;
		/** The column's value as CSV text. */
		text: (s: Student) => string;
		/** The CSV header; the label when omitted. */
		csvHeader?: string;
		/** A value to sort by, if the column sorts; undefined sorts last. */
		sortValue?: (s: Student) => number | string | undefined;
		width?: number;
	}
</script>

<script lang="ts">
	import { onGridKeydown } from '$lib/components/cellGrid';
	import { tick } from 'svelte';
	import {
		CalendarDays,
		CheckSquare,
		ChevronDown,
		ChevronUp,
		CircleChevronDown,
		Columns3,
		FileDown,
		GripVertical,
		ListChecks,
		Plus,
		Type
	} from '@lucide/svelte';
	import {
		audienceMembers,
		audienceUsesProperty,
		normalizeText,
		removePropertyFromAudience,
		textValues
	} from '$lib/domain/audience';
	import { clone } from '$lib/domain/clone';
	import { csvFileName, toCsv, valueText } from '$lib/domain/csv';
	import { deleteOption } from '$lib/domain/options';
	import { sortStudents, type CaseloadSort, type SortDir } from '$lib/domain/sort';
	import { NAME_PROPERTY_ID, type Property, type PropertyType } from '$lib/domain/types';
	import {
		columnsInView,
		dropSlot,
		neighbourOf,
		placementForSlot,
		withHidden,
		withMoved,
		withPlacedBeside
	} from '$lib/domain/views';
	import { downloadText } from '$lib/components/download';
	import HeaderMenu from '$lib/components/HeaderMenu.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Popover from '$lib/components/Popover.svelte';
	import PropertyIcon from '$lib/components/PropertyIcon.svelte';
	import MultiSelectCell from '$lib/components/MultiSelectCell.svelte';
	import SelectCell from '$lib/components/SelectCell.svelte';
	import { tableUi } from '$lib/state/persisted.svelte';
	import { store } from '$lib/state/store.svelte';

	let {
		viewKey,
		csvName,
		students,
		extraColumns = [],
		onadd,
		rowAction,
		newLabel = 'New Student'
	}: {
		/** Whose view and sort this is: `roster`, or a Provider's id. */
		viewKey: string;
		/** Names the CSV file, e.g. "Roster" or "Ms. Sammy caseload". */
		csvName: string;
		students: Student[];
		extraColumns?: ExtraColumn[];
		/** Adds a Student by Name, returning their id, or null if the Name is taken. */
		onadd: (name: string) => string | null;
		/** The button at the end of each row, e.g. Delete or Unassign. */
		rowAction: Snippet<[Student]>;
		newLabel?: string;
	} = $props();

	const data = $derived(store.data);
	const view = $derived(data.views[viewKey]);
	const extraByKey = $derived(new Map(extraColumns.map((c) => [c.key, c])));
	const propertyByKey = $derived(new Map(data.properties.map((p) => [p.id, p])));
	const allKeys = $derived([
		...data.properties.map((p) => p.id),
		...extraColumns.map((c) => c.key)
	]);
	const columns = $derived(columnsInView(allKeys, view));
	const shown = $derived(columns.filter((c) => !c.hidden).map((c) => c.key));
	const hiddenCount = $derived(columns.length - shown.length);

	const labelOf = (key: string) =>
		propertyByKey.get(key)?.name ?? extraByKey.get(key)?.label ?? key;

	// Sorting

	const sort = $derived(tableUi.sorts[viewKey] ?? null);

	function sorted(list: Student[], by: CaseloadSort | null): Student[] {
		const extra = by ? extraByKey.get(by.by) : undefined;
		if (!by || !extra?.sortValue) return sortStudents(list, data.properties, by);
		const value = extra.sortValue;
		const sign = by.dir === 'asc' ? 1 : -1;
		const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
		return [...list].sort((a, b) => {
			const [va, vb] = [value(a), value(b)];
			if (va === undefined || vb === undefined)
				return Number(va === undefined) - Number(vb === undefined);
			const order =
				typeof va === 'number' && typeof vb === 'number'
					? va - vb
					: collator.compare(String(va), String(vb));
			return sign * order;
		});
	}

	const rows = $derived(sorted(students, sort));

	/** Sorts by a column, or (with null) goes back to the order Students were added in. */
	function setSort(by: string, dir: SortDir | null) {
		tableUi.sorts[viewKey] = dir ? { by, dir } : null;
	}

	const sortedBy = (by: string): SortDir | null => (sort?.by === by ? sort.dir : null);

	// The view

	let choosingColumns = $state(false);
	let dragging = $state<string | null>(null);

	const hide = (key: string, hidden: boolean) =>
		store.setView(viewKey, withHidden(allKeys, view, key, hidden));
	const move = (key: string, to: number) =>
		store.setView(viewKey, withMoved(allKeys, view, key, to));

	/** Moves a column past the shown column beside it, from its header menu. */
	function moveBeside(key: string, side: 'left' | 'right') {
		const next = neighbourOf(allKeys, view, key, side);
		if (next) store.setView(viewKey, withPlacedBeside(allKeys, view, key, next, side));
	}

	const canMove = (key: string) => ({
		left: neighbourOf(allKeys, view, key, 'left') !== null,
		right: neighbourOf(allKeys, view, key, 'right') !== null
	});

	// Dragging a header to move its column, as in Notion. A plain click still
	// opens the header's menu: a drag starts only once the pointer has moved.

	const DRAG_THRESHOLD = 5;
	let wrap: HTMLDivElement | undefined = $state();
	let headerDrag = $state<{
		key: string;
		pointerId: number;
		startX: number;
		startY: number;
		active: boolean;
	} | null>(null);
	/** Where the drop line is drawn, in the table's scrolled coordinates, and how tall. */
	let dropLine = $state<{ x: number; height: number } | null>(null);
	/** The drop the pointer is over, if it would move the column. */
	let dropAt: { beside: string; side: 'left' | 'right' } | null = null;
	/** Set when a drag ends, so the click that follows doesn't open the header's menu. */
	let swallowClick = false;

	function onHeaderPointerDown(e: PointerEvent) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		const th = (e.target as HTMLElement).closest<HTMLElement>('th[data-col]');
		if (!th || (e.target as HTMLElement).closest('.aside')) return;
		headerDrag = {
			key: th.dataset.col!,
			pointerId: e.pointerId,
			startX: e.clientX,
			startY: e.clientY,
			active: false
		};
	}

	function onHeaderPointerMove(e: PointerEvent) {
		const d = headerDrag;
		if (!d || e.pointerId !== d.pointerId) return;
		if (!d.active) {
			if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
			d.active = true;
			openHeader = null;
		}
		const ths = [...(wrap?.querySelectorAll<HTMLElement>('thead th[data-col]') ?? [])];
		const edges = ths.map((th) => th.getBoundingClientRect());
		const slot = dropSlot(edges, e.clientX);
		dropAt = placementForSlot(shown, d.key, slot);
		if (!dropAt || !wrap) {
			dropLine = null;
			return;
		}
		const edge = slot < edges.length ? edges[slot].left : edges[edges.length - 1].right;
		const box = wrap.getBoundingClientRect();
		dropLine = {
			x: edge - box.left - wrap.clientLeft + wrap.scrollLeft,
			height: wrap.querySelector('table')?.offsetHeight ?? 0
		};
	}

	function endHeaderDrag(e: PointerEvent, drop: boolean) {
		const d = headerDrag;
		if (!d || e.pointerId !== d.pointerId) return;
		if (d.active) {
			if (drop && dropAt)
				store.setView(viewKey, withPlacedBeside(allKeys, view, d.key, dropAt.beside, dropAt.side));
			swallowClick = true;
			setTimeout(() => (swallowClick = false));
		} else if (drop && e.pointerType === 'touch') {
			// A tap opens the menu here rather than waiting for its click, which a
			// touch screen can drop after a swipe on a header; any click that does
			// follow is ignored.
			openHeader = openHeader === d.key ? null : d.key;
			swallowClick = true;
			setTimeout(() => (swallowClick = false), 400);
		}
		headerDrag = null;
		dropLine = null;
		dropAt = null;
	}

	function cancelHeaderDrag() {
		headerDrag = null;
		dropLine = null;
		dropAt = null;
	}

	/** Adds a Property beside a column in this table, then opens its menu to name it. */
	function insertBeside(beside: string, side: 'left' | 'right', type: PropertyType) {
		const p = store.addProperty(type, {
			viewKey,
			view: (id) =>
				withPlacedBeside(
					[...data.properties.map((x) => x.id), id, ...extraColumns.map((c) => c.key)],
					view,
					id,
					beside,
					side
				)
		});
		openHeader = p.id;
	}

	// CSV

	function exportCsv() {
		const header = ['Name', ...shown.map((k) => extraByKey.get(k)?.csvHeader ?? labelOf(k))];
		const body = rows.map((s) => [
			s.name,
			...shown.map((k) => {
				const p = propertyByKey.get(k);
				return p ? valueText(p, s.values[p.id]) : (extraByKey.get(k)?.text(s) ?? '');
			})
		]);
		downloadText(csvFileName(csvName), toCsv([header, ...body]), 'text/csv;charset=utf-8');
	}

	// Editing

	/** A new row being typed; it becomes a Student once it has a unique Name. */
	let draft = $state<{ name: string; error: string } | null>(null);
	let draftInput: HTMLInputElement | undefined = $state();
	let nameErrors = $state<Record<string, string>>({});
	let addingColumn = $state(false);
	let openHeader = $state<string | null>(null);
	let deletingProperty = $state<Property | null>(null);
	let deletingOption = $state<{ property: Property; option: string } | null>(null);

	async function startDraft() {
		draft = { name: '', error: '' };
		await tick();
		draftInput?.focus();
	}

	/**
	 * Enter saves and starts the next row, so a whole list can be typed in a
	 * row. Tab saves and moves on to the new Student's first column, as in a
	 * spreadsheet.
	 */
	async function commitDraft(then: 'next' | 'right' | null) {
		if (!draft) return;
		const name = draft.name.trim();
		if (!name) {
			draft = null;
			return;
		}
		const id = onadd(name);
		if (!id) {
			draft.error = `A Student named “${name}” already exists.`;
			return;
		}
		draft = null;
		if (then === 'next') await startDraft();
		if (then === 'right') {
			await tick();
			document
				.querySelector<HTMLElement>(`tr[data-student="${id}"] td:nth-child(2) :is(button, input)`)
				?.focus();
		}
	}

	function rename(student: Student, input: HTMLInputElement) {
		if (store.renameStudent(student.id, input.value)) {
			delete nameErrors[student.id];
			return;
		}
		nameErrors[student.id] = input.value.trim()
			? `“${input.value.trim()}” is already taken.`
			: 'A Name is required.';
		input.value = student.name;
	}

	function addColumn(type: Property['type']) {
		const p = store.addProperty(type);
		addingColumn = false;
		openHeader = p.id;
	}

	function impactOn(after: (typeof data)['schedules']) {
		return data.schedules
			.map((s) => {
				const a = after.find((x) => x.id === s.id)!;
				return {
					id: s.id,
					name: s.name,
					before: audienceMembers(data.students, s.audience).length,
					after: audienceMembers(data.students, a.audience).length,
					changed: JSON.stringify(a.audience) !== JSON.stringify(s.audience),
					noAudience: a.audience.kind === 'conditions' && a.audience.conditions.length === 0
				};
			})
			.filter((x) => x.changed);
	}

	const propertyImpact = $derived.by(() => {
		const p = deletingProperty;
		if (!p) return null;
		return {
			valueCount: data.students.filter((s) => s.values[p.id] !== undefined).length,
			schedules: impactOn(
				data.schedules
					.filter((s) => audienceUsesProperty(s.audience, p.id))
					.map((s) => ({ ...s, audience: removePropertyFromAudience(s.audience, p.id) }))
					.concat(data.schedules.filter((s) => !audienceUsesProperty(s.audience, p.id)))
			)
		};
	});

	const optionImpact = $derived.by(() => {
		if (!deletingOption) return null;
		const { property, option } = deletingOption;
		const copy = clone(data);
		deleteOption(copy, property.id, option);
		return {
			valueCount: data.students.filter((s) =>
				textValues(s, property.id).some((v) => normalizeText(v) === normalizeText(option))
			).length,
			schedules: impactOn(copy.schedules)
		};
	});
</script>

<div class="table-tools">
	<Popover bind:open={choosingColumns} minWidth={260}>
		{#snippet trigger({ toggle })}
			<button class="tool" aria-haspopup="dialog" onclick={toggle}>
				<Columns3 size={15} /> Columns{#if hiddenCount}<span class="count"
						>{hiddenCount} hidden</span
					>{/if}
				<ChevronDown size={14} />
			</button>
		{/snippet}
		{#snippet children()}
			<div class="columns" role="list" aria-label="Columns">
				<div class="col-row" role="listitem">
					<span class="grip"></span>
					<input type="checkbox" checked disabled aria-label="Name is always shown" />
					<span class="col-name">Name</span>
				</div>
				{#each columns as c, i (c.key)}
					{@const extra = extraByKey.get(c.key)}
					{@const property = propertyByKey.get(c.key)}
					<div
						class="col-row"
						class:dragging={dragging === c.key}
						role="listitem"
						draggable="true"
						ondragstart={(e) => {
							dragging = c.key;
							e.dataTransfer?.setData('text/plain', c.key);
						}}
						ondragend={() => (dragging = null)}
						ondragover={(e) => e.preventDefault()}
						ondrop={(e) => {
							e.preventDefault();
							if (dragging && dragging !== c.key) move(dragging, i);
							dragging = null;
						}}
					>
						<span class="grip" aria-hidden="true"><GripVertical size={14} /></span>
						<input
							type="checkbox"
							checked={!c.hidden}
							aria-label="Show {labelOf(c.key)}"
							onchange={(e) => hide(c.key, !e.currentTarget.checked)}
						/>
						<span class="col-name">
							{#if property}<PropertyIcon
									name={property.icon}
									size={13}
								/>{:else if extra}<extra.icon size={13} />{/if}
							{labelOf(c.key)}
						</span>
						<button
							class="icon move"
							aria-label="Move {labelOf(c.key)} left"
							title="Move left"
							disabled={i === 0}
							onclick={() => move(c.key, i - 1)}><ChevronUp size={14} /></button
						>
						<button
							class="icon move"
							aria-label="Move {labelOf(c.key)} right"
							title="Move right"
							disabled={i === columns.length - 1}
							onclick={() => move(c.key, i + 1)}><ChevronDown size={14} /></button
						>
					</div>
				{/each}
			</div>
			<p class="muted hint">Hiding a column only hides it here; its values are kept.</p>
		{/snippet}
	</Popover>
	<button class="tool" disabled={rows.length === 0} onclick={exportCsv}>
		<FileDown size={15} /> Export CSV
	</button>
</div>

{#snippet nameHeader()}
	<HeaderMenu
		bind:open={
			() => openHeader === NAME_PROPERTY_ID, (v) => (openHeader = v ? NAME_PROPERTY_ID : null)
		}
		label="Name"
		content={nameContent}
		sorted={sortedBy(NAME_PROPERTY_ID)}
		onsort={(dir) => setSort(NAME_PROPERTY_ID, dir)}
		insertSides={['right']}
		oninsert={(side, type) => insertBeside(NAME_PROPERTY_ID, side, type)}
	/>
{/snippet}

{#snippet nameContent()}
	<span class="th-name">Name</span>
{/snippet}

{#snippet propertyHeader(p: Property)}
	<HeaderMenu
		bind:open={() => openHeader === p.id, (v) => (openHeader = v ? p.id : null)}
		label={p.name}
		property={p}
		sorted={sortedBy(p.id)}
		onsort={(dir) => setSort(p.id, dir)}
		onhide={() => hide(p.id, true)}
		onmove={(side) => moveBeside(p.id, side)}
		canMove={canMove(p.id)}
		insertSides={['left', 'right']}
		oninsert={(side, type) => insertBeside(p.id, side, type)}
		onrename={(name) => store.renameProperty(p.id, name)}
		onicon={(icon) => store.setPropertyIcon(p.id, icon)}
		onshowinsessions={(shown) => store.setShowInSessions(p.id, shown)}
		ondelete={() => (deletingProperty = p)}
	>
		{#snippet content()}
			<PropertyIcon name={p.icon} size={13} />
			<span class="th-name">{p.name}</span>
			{#if p.showInSessions}<span class="shown" title="Shown in Sessions"
					><CalendarDays size={12} /></span
				>{/if}
		{/snippet}
	</HeaderMenu>
{/snippet}

{#snippet extraHeader(extra: ExtraColumn)}
	<HeaderMenu
		bind:open={() => openHeader === extra.key, (v) => (openHeader = v ? extra.key : null)}
		label={extra.label}
		aside={extra.headerAside}
		sorted={sortedBy(extra.key)}
		onsort={extra.sortValue ? (dir) => setSort(extra.key, dir) : undefined}
		onhide={() => hide(extra.key, true)}
		onmove={(side) => moveBeside(extra.key, side)}
		canMove={canMove(extra.key)}
		insertSides={['left', 'right']}
		oninsert={(side, type) => insertBeside(extra.key, side, type)}
	>
		{#snippet content()}
			{#if extra.header}{@render extra.header()}{:else}<extra.icon size={13} />
				<span class="th-name">{extra.label}</span>{/if}
		{/snippet}
	</HeaderMenu>
{/snippet}

{#snippet propertyCell(s: Student, p: Property)}
	{#if p.type === 'select'}
		<SelectCell
			value={typeof s.values[p.id] === 'string' ? (s.values[p.id] as string) : undefined}
			options={p.options}
			onselect={(v) => store.setValue(s.id, p.id, v)}
			ondeleteoption={(option) => (deletingOption = { property: p, option })}
		/>
	{:else if p.type === 'multiSelect'}
		<MultiSelectCell
			values={textValues(s, p.id)}
			options={p.options}
			onchange={(v) => store.setValue(s.id, p.id, v)}
			ondeleteoption={(option) => (deletingOption = { property: p, option })}
		/>
	{:else if p.type === 'freeText'}
		<input
			class="cell"
			value={typeof s.values[p.id] === 'string' ? (s.values[p.id] as string) : ''}
			title={typeof s.values[p.id] === 'string' ? (s.values[p.id] as string) : ''}
			onchange={(e) => store.setValue(s.id, p.id, e.currentTarget.value)}
		/>
	{:else}
		<label class="check">
			<input
				type="checkbox"
				checked={s.values[p.id] === true}
				onchange={(e) => store.setValue(s.id, p.id, e.currentTarget.checked)}
			/>
		</label>
	{/if}
{/snippet}

<svelte:window
	onpointermove={onHeaderPointerMove}
	onpointerup={(e) => endHeaderDrag(e, true)}
	onpointercancel={(e) => endHeaderDrag(e, false)}
	onkeydown={(e) => {
		if (e.key === 'Escape' && headerDrag?.active) cancelHeaderDrag();
	}}
/>

<div class="table-wrap" class:dragging-header={headerDrag?.active} bind:this={wrap}>
	{#if dropLine}
		<div
			class="drop-line"
			style:left="{dropLine.x}px"
			style:height="{dropLine.height}px"
			aria-hidden="true"
		></div>
	{/if}
	<!-- Keys come from each cell's own control; the table only moves focus between them. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<table onkeydown={onGridKeydown}>
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<thead
			onpointerdown={onHeaderPointerDown}
			onclickcapture={(e) => {
				if (!swallowClick) return;
				swallowClick = false;
				e.stopPropagation();
				e.preventDefault();
			}}
		>
			<tr>
				<th class="name-col">{@render nameHeader()}</th>
				{#each shown as key (key)}
					{@const p = propertyByKey.get(key)}
					{@const extra = extraByKey.get(key)}
					{#if p}
						<th data-col={p.id} class:dragged={headerDrag?.active && headerDrag.key === p.id}>
							{@render propertyHeader(p)}
						</th>
					{:else if extra}
						<th
							class="extra-col"
							data-col={extra.key}
							class:dragged={headerDrag?.active && headerDrag.key === extra.key}
							style:width={extra.width ? `${extra.width}px` : undefined}
						>
							{@render extraHeader(extra)}
						</th>
					{/if}
				{/each}
				<th class="add-col">
					<Popover bind:open={addingColumn} align="right" block>
						{#snippet trigger({ toggle })}
							<button class="header-btn center" title="Add a Property" onclick={toggle}>
								<Plus size={16} />
							</button>
						{/snippet}
						{#snippet children()}
							<button class="pick" onclick={() => addColumn('select')}>
								<CircleChevronDown size={14} /> Select
							</button>
							<button class="pick" onclick={() => addColumn('multiSelect')}>
								<ListChecks size={14} /> Multi-select
							</button>
							<button class="pick" onclick={() => addColumn('checkbox')}>
								<CheckSquare size={14} /> Checkbox
							</button>
							<button class="pick" onclick={() => addColumn('freeText')}>
								<Type size={14} /> Text
							</button>
						{/snippet}
					</Popover>
				</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as s (s.id)}
				<tr data-student={s.id}>
					<td class="name-col">
						<input
							class="cell"
							class:invalid={nameErrors[s.id]}
							value={s.name}
							aria-label="Name"
							title={nameErrors[s.id] ?? ''}
							onchange={(e) => rename(s, e.currentTarget)}
						/>
					</td>
					{#each shown as key (key)}
						{@const p = propertyByKey.get(key)}
						{@const extra = extraByKey.get(key)}
						{#if p}
							<td>{@render propertyCell(s, p)}</td>
						{:else if extra}
							<td class="extra-col">{@render extra.cell(s)}</td>
						{/if}
					{/each}
					<td class="add-col">{@render rowAction(s)}</td>
				</tr>
			{/each}
			{#if draft}
				<tr>
					<td class="name-col">
						<input
							bind:this={draftInput}
							class="cell"
							class:invalid={draft.error}
							placeholder="Name"
							bind:value={draft.name}
							oninput={() => draft && (draft.error = '')}
							onkeydown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									commitDraft('next');
								}
								if (e.key === 'Escape') draft = null;
								if (e.key === 'Tab' && !e.shiftKey && draft?.name.trim() && shown.length) {
									e.preventDefault();
									commitDraft('right');
								}
							}}
							onblur={() => commitDraft(null)}
						/>
					</td>
					<td colspan={shown.length + 1} class="error">{draft.error}</td>
				</tr>
			{/if}
			<tr>
				<td colspan={shown.length + 2} class="new-row">
					<button class="new-btn" onclick={startDraft}><Plus size={15} /> {newLabel}</button>
				</td>
			</tr>
		</tbody>
	</table>
</div>

{#each Object.entries(nameErrors) as [, msg] (msg)}
	<p class="error">{msg}</p>
{/each}

{#if deletingProperty && propertyImpact}
	{@const p = deletingProperty}
	<Modal
		title="Delete “{p.name}”?"
		confirmLabel="Delete Property"
		danger
		typeToConfirm={p.name}
		oncancel={() => (deletingProperty = null)}
		onconfirm={() => {
			store.deleteProperty(p.id);
			deletingProperty = null;
		}}
	>
		<p>
			This removes the value from {propertyImpact.valueCount} Student{propertyImpact.valueCount ===
			1
				? ''
				: 's'} on the Roster.
		</p>
		{#if propertyImpact.schedules.length}
			<p>Conditions on “{p.name}” will be removed from these Schedules:</p>
			<ul class="impact">
				{#each propertyImpact.schedules as s (s.id)}
					<li>
						<strong>{s.name}</strong>: {s.before} → {s.after} Students
						{#if s.noAudience}<span class="warn">(left with No Audience)</span>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p>No Schedules use this Property.</p>
		{/if}
	</Modal>
{/if}

{#if deletingOption && optionImpact}
	{@const { property, option } = deletingOption}
	<Modal
		title="Delete the Option “{option}”?"
		confirmLabel="Delete Option"
		danger
		oncancel={() => (deletingOption = null)}
		onconfirm={() => {
			store.deleteOption(property.id, option);
			deletingOption = null;
		}}
	>
		<p>
			{optionImpact.valueCount} Student{optionImpact.valueCount === 1 ? '' : 's'}
			{property.type === 'multiSelect'
				? `will lose “${option}” from their ${property.name}.`
				: `will have their ${property.name} cleared.`}
		</p>
		{#if optionImpact.schedules.length}
			<p>“{option}” will be removed from these Schedules’ Conditions:</p>
			<ul class="impact">
				{#each optionImpact.schedules as s (s.id)}
					<li><strong>{s.name}</strong>: {s.before} → {s.after} Students</li>
				{/each}
			</ul>
		{/if}
	</Modal>
{/if}

<style>
	.table-tools {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-bottom: 8px;
	}
	.tool {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
	}
	.count {
		font-size: 11px;
		color: var(--muted);
		background: var(--surface-2);
		border-radius: 999px;
		padding: 1px 7px;
	}
	.columns {
		display: flex;
		flex-direction: column;
		max-height: 360px;
		overflow: auto;
	}
	.col-row {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 3px 4px;
		border-radius: 5px;
		font-size: 13px;
	}
	.col-row[draggable='true'] {
		cursor: grab;
	}
	.col-row:hover {
		background: var(--surface-2);
	}
	.col-row.dragging {
		opacity: 0.5;
	}
	.grip {
		display: inline-flex;
		width: 14px;
		color: var(--muted);
	}
	.col-name {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.icon.move {
		width: 24px;
		height: 24px;
		color: var(--muted);
	}
	.hint {
		font-size: 12px;
		margin: 6px 4px 2px;
	}
	.table-wrap {
		position: relative;
		background: white;
		border: 1px solid var(--line);
		border-radius: 10px;
		overflow: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	th,
	td {
		border-bottom: 1px solid var(--line);
		border-right: 1px solid var(--line);
		padding: 0;
		text-align: left;
		min-width: 150px;
		height: 36px;
	}
	/* Headers are drag handles: on a touch screen a swipe on one moves its column instead of scrolling. */
	th[data-col] {
		touch-action: none;
	}
	th.dragged {
		opacity: 0.45;
	}
	.dragging-header,
	.dragging-header :global(*) {
		cursor: grabbing !important;
		user-select: none;
	}
	.drop-line {
		position: absolute;
		top: 0;
		width: 3px;
		margin-left: -1.5px;
		background: var(--accent);
		border-radius: 2px;
		pointer-events: none;
		z-index: 3;
	}
	th {
		font-weight: 500;
		color: var(--muted);
		font-size: 13px;
		background: #fcfcfd;
	}
	.th-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name-col {
		min-width: 200px;
	}
	.extra-col {
		min-width: 120px;
	}
	.add-col {
		min-width: 44px;
		width: 44px;
		border-right: none;
		text-align: center;
	}
	.header-btn {
		display: flex;
		align-items: center;
		gap: 6px;
		border: none;
		background: none;
		width: 100%;
		height: 36px;
		border-radius: 0;
		color: var(--muted);
		padding: 0 10px;
	}
	.header-btn.center {
		justify-content: center;
	}
	.check {
		display: flex;
		align-items: center;
		height: 36px;
		padding: 0 10px;
		cursor: pointer;
	}
	.cell {
		border: none;
		border-radius: 0;
		width: 100%;
		box-sizing: border-box;
		height: 36px;
		background: transparent;
		padding: 0 10px;
	}
	.cell:focus {
		outline: none;
		background: white;
	}
	/* The current cell, whatever it holds, as in a spreadsheet. */
	tbody td:not(.add-col, .new-row):focus-within {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.cell.invalid {
		outline: 2px solid var(--danger);
		outline-offset: -2px;
	}
	.new-row {
		border-bottom: none;
		border-right: none;
	}
	.new-btn {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		height: 36px;
		border: none;
		border-radius: 0;
		background: none;
		color: var(--muted);
		padding: 0 10px;
		text-align: left;
	}
	tr:hover :global(.row-action) {
		opacity: 1;
	}
	.error {
		color: var(--danger);
		font-size: 13px;
		padding: 0 10px;
	}
	.shown {
		display: inline-flex;
		margin-left: auto;
		color: var(--muted);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		border: none;
		background: none;
		padding: 7px 8px;
		border-radius: 5px;
		text-align: left;
	}
	.pick:hover {
		background: var(--surface-2);
	}
	.impact {
		padding-left: 18px;
	}
	.warn {
		color: #9a5b00;
	}
</style>
