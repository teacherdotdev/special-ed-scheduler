<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ChevronDown, Eye, Trash2, TriangleAlert } from '@lucide/svelte';
	import {
		audienceMembers,
		duplicateProperties,
		hasNoAudience,
		mergeConditions,
		propertyName
	} from '$lib/domain/audience';
	import { folderHref } from '$lib/domain/folders';
	import { nextColor, windowColors } from '$lib/domain/palette';
	import { applySpanAction, eraseFromSpans, replaceSpan } from '$lib/domain/spans';
	import type { Day, Tier, Window } from '$lib/domain/types';
	import BlockPanel from '$lib/components/BlockPanel.svelte';
	import ConditionsEditor from '$lib/components/ConditionsEditor.svelte';
	import FloatingPanel from '$lib/components/FloatingPanel.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import GridToolbar from '$lib/components/GridToolbar.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Popover from '$lib/components/Popover.svelte';
	import { KIND_NAMES, windowName } from '$lib/domain/freeTime';
	import { coversDay } from '$lib/domain/spans';
	import TimeGrid, {
		type GridRect,
		type MenuAction,
		type OverlayBlock,
		type RectChange
	} from '$lib/components/TimeGrid.svelte';
	import { handleGridKeys } from '$lib/components/shortcuts';
	import { editorUi } from '$lib/state/persisted.svelte';
	import { newId, store } from '$lib/state/store.svelte';

	const schedule = $derived(store.data.schedules.find((s) => s.id === page.params.id));
	const members = $derived(schedule ? audienceMembers(store.data.students, schedule.audience) : []);

	let selectedIds = $state<string[]>([]);
	/**
	 * Whether the selection is finished, so the Block panel can open: not while
	 * a marquee is still being dragged or the right-click menu is up.
	 */
	let settled = $state(false);
	/** A Block whose Label the panel should put the cursor in, e.g. one just drawn. */
	let focusLabelFor = $state<string | null>(null);

	function select(ids: string[], isSettled = true) {
		selectedIds = ids;
		settled = isSettled;
	}

	/** The panel shows the finished selection, beside its first Block. */
	const panelIds = $derived(
		settled ? selectedIds.filter((id) => schedule?.windows.some((w) => w.id === id)) : []
	);
	let confirmingDelete = $state(false);
	let grid: ReturnType<typeof TimeGrid> | undefined = $state();

	/** Each Window in its own color and tier, under its Label. */
	const items = $derived(
		(schedule?.windows ?? []).map((w) => ({
			...w,
			title: w.label || undefined
		}))
	);

	/** Other Schedules shown faded behind this one's Windows, for reference while drawing. */
	const others = $derived(store.data.schedules.filter((s) => s.id !== schedule?.id));
	const showingIds = $derived(
		(schedule ? (editorUi.showing[schedule.id] ?? []) : []).filter((id) =>
			others.some((o) => o.id === id)
		)
	);
	let showingOpen = $state(false);

	function toggleShowing(id: string) {
		if (!schedule) return;
		editorUi.showing[schedule.id] = showingIds.includes(id)
			? showingIds.filter((x) => x !== id)
			: [...showingIds, id];
	}

	const shownSchedules = $derived(others.filter((o) => showingIds.includes(o.id)));
	const overlay = $derived<OverlayBlock[]>(
		shownSchedules.flatMap((o) =>
			o.windows.map((w) => ({
				key: `${o.id}-${w.id}`,
				startDay: w.startDay,
				endDay: w.endDay,
				start: w.start,
				end: w.end,
				color: w.color,
				tier: w.tier,
				name: w.label.trim() ? `${w.label.trim()} · ${o.name}` : o.name || 'Untitled schedule'
			}))
		)
	);

	/** Hovering empty grid names the other Schedules' Windows there. */
	function overlayTooltip(day: Day, minute: number): string[] | null {
		const lines = shownSchedules.flatMap((o) =>
			o.windows
				.filter((w) => coversDay(w, day) && w.start <= minute && minute < w.end)
				.map(
					(w) => `${windowName(w, o)}${w.label.trim() ? ` (${o.name})` : ''}: ${KIND_NAMES[w.tier]}`
				)
		);
		return lines.length ? lines : null;
	}

	/**
	 * What new Blocks are drawn as: the Kind and color last picked in this
	 * Schedule. A Schedule starts on Busy, in its most-used color or else one no
	 * other Schedule uses.
	 */
	const drawAs = $derived.by(() => {
		if (!schedule) return { tier: 'busy' as Tier, color: nextColor([]) };
		const saved = editorUi.drawAs[schedule.id];
		if (saved) return saved;
		const own = windowColors(schedule.windows)[0];
		const others = store.data.schedules
			.filter((s) => s.id !== schedule.id)
			.flatMap((s) => windowColors(s.windows));
		return { tier: 'busy' as Tier, color: own ?? nextColor(others) };
	});

	function setDrawAs(patch: Partial<{ tier: Tier; color: string }>) {
		if (schedule) editorUi.drawAs[schedule.id] = { ...drawAs, ...patch };
	}

	/** A Kind or color picked in the panel is what the next Block is drawn as, too. */
	function updateWindows(ids: string[], patch: Partial<Window>) {
		setWindows(schedule!.windows.map((w) => (ids.includes(w.id) ? { ...w, ...patch } : w)));
		if (patch.tier || patch.color)
			setDrawAs({
				...(patch.tier ? { tier: patch.tier } : {}),
				...(patch.color ? { color: patch.color } : {})
			});
	}

	function setWindows(windows: Window[]) {
		if (schedule) store.setWindows(schedule.id, windows);
	}

	function oncreate(rect: GridRect) {
		const id = newId();
		// Pin the starting color, so drawing in it doesn't make another one "unused".
		if (!editorUi.drawAs[schedule!.id]) setDrawAs({});
		setWindows([...schedule!.windows, { id, ...rect, ...drawAs, label: '' }]);
		select([id]);
		focusLabelFor = id;
	}

	function onduplicate(copies: RectChange[]) {
		const byId = new Map(schedule!.windows.map((w) => [w.id, w]));
		const added = copies.map((c) => {
			const source = byId.get(c.id);
			return {
				tier: source?.tier ?? drawAs.tier,
				color: source?.color ?? drawAs.color,
				label: source?.label ?? '',
				...c.rect,
				id: newId()
			};
		});
		setWindows([...schedule!.windows, ...added]);
		select(added.map((w) => w.id));
	}

	function onchange(changes: RectChange[]) {
		const byId = new Map(changes.map((c) => [c.id, c.rect]));
		setWindows(schedule!.windows.map((w) => (byId.has(w.id) ? { ...w, ...byId.get(w.id)! } : w)));
	}

	function onerase(rect: GridRect) {
		setWindows(eraseFromSpans(schedule!.windows, rect, newId));
	}

	function onmenu(action: MenuAction, id: string, day: Day) {
		const w = schedule!.windows.find((w) => w.id === id);
		if (!w) return;
		setWindows(replaceSpan(schedule!.windows, id, applySpanAction(action, w, day, newId)));
	}

	function ondelete(ids: string[]) {
		setWindows(schedule!.windows.filter((w) => !ids.includes(w.id)));
		select([]);
	}

	/** The merged Window keeps the first one's id, so it stays selected. */
	function onmerge(ids: string[], rect: GridRect) {
		const keep = ids[0];
		setWindows(
			schedule!.windows
				.filter((w) => w.id === keep || !ids.includes(w.id))
				.map((w) => (w.id === keep ? { ...w, ...rect } : w))
		);
		select([keep]);
	}

	function setEveryone(everyone: boolean) {
		store.updateSchedule(schedule!.id, (s) => {
			s.audience.kind = everyone ? 'everyone' : 'conditions';
		});
	}
</script>

<svelte:window
	onkeydown={(e) =>
		schedule &&
		handleGridKeys(e, {
			setTool: (t) => (editorUi.tool = t),
			deleteSelected: () => selectedIds.length && ondelete(selectedIds),
			deselect: () => select([]),
			editSelected: () => {
				if (selectedIds.length !== 1) return;
				settled = true;
				focusLabelFor = selectedIds[0];
			},
			selectAll: () => select(schedule.windows.map((w) => w.id))
		})}
	onpointerup={(e) => {
		// A Shift/⌘-click leaves the selection unsettled in the grid; once the
		// pointer is up it's finished, so the panel opens for it too.
		if (e.button === 0 && selectedIds.length) settled = true;
	}}
/>

{#snippet showOthers()}
	<Popover bind:open={showingOpen} align="right" minWidth={240}>
		{#snippet trigger({ toggle })}
			<button
				class="show-others"
				class:on={showingIds.length > 0}
				title="Show other Schedules behind this one"
				onclick={toggle}
			>
				<Eye size={14} />
				{showingIds.length ? `Showing ${showingIds.length}` : 'Show other Schedules'}
				<ChevronDown size={14} />
			</button>
		{/snippet}
		{#snippet children()}
			<div class="others">
				<p class="muted">
					Shown faded behind this Schedule, to draw around. They can’t be edited here.
				</p>
				{#each others as o (o.id)}
					<label>
						<input
							type="checkbox"
							checked={showingIds.includes(o.id)}
							onchange={() => toggleShowing(o.id)}
						/>
						<span class="dot" style:background={windowColors(o.windows)[0] ?? '#ccc'}></span>
						{o.name || 'Untitled schedule'}
					</label>
				{/each}
			</div>
		{/snippet}
	</Popover>
{/snippet}

{#if !schedule}
	<div class="page">
		<p>This Schedule doesn’t exist. <a href="/schedules">Back to Schedules</a></p>
	</div>
{:else}
	<div class="editor">
		<aside>
			<input
				class="name"
				value={schedule.name}
				aria-label="Schedule name"
				onchange={(e) =>
					store.updateSchedule(
						schedule.id,
						(s) => (s.name = e.currentTarget.value.trim() || s.name)
					)}
			/>

			<section>
				<h3>Blocks</h3>
				<p class="muted help">
					Click a Block to label it and set its Kind: Busy, Non-preferred, or Normal for context
					only.
				</p>
			</section>

			<section>
				<h3>Audience</h3>
				<label class="radio">
					<input
						type="radio"
						checked={schedule.audience.kind === 'everyone'}
						onchange={() => setEveryone(true)}
					/>
					Everyone
				</label>
				<label class="radio">
					<input
						type="radio"
						checked={schedule.audience.kind === 'conditions'}
						onchange={() => setEveryone(false)}
					/>
					Students matching…
				</label>
				{#if schedule.audience.kind === 'conditions'}
					<div class="conditions">
						<ConditionsEditor
							addLabel="Condition"
							conditions={schedule.audience.conditions}
							onchange={(conditions) =>
								store.updateSchedule(schedule.id, (s) => (s.audience.conditions = conditions))}
						/>
					</div>
					{#if hasNoAudience(schedule.audience)}
						<p class="warn">
							<TriangleAlert size={14} /> No Audience: add a Condition so this Schedule applies to someone.
						</p>
					{/if}
					{#each duplicateProperties(schedule.audience) as propertyId (propertyId)}
						{@const name = propertyName(propertyId, store.data.properties)}
						{@const count = schedule.audience.conditions.filter(
							(c) => c.propertyId === propertyId
						).length}
						<p class="warn">
							<TriangleAlert size={14} />
							<span>
								{count}
								{name} Conditions must all match, so this probably matches fewer Students than you meant.
								<button
									class="merge"
									onclick={() =>
										store.updateSchedule(
											schedule.id,
											(s) =>
												(s.audience.conditions = mergeConditions(
													s.audience.conditions,
													propertyId,
													store.data.properties
												))
										)}>Merge into one</button
								>
							</span>
						</p>
					{/each}
				{/if}
			</section>

			<section class="members">
				<h3>Applies to {members.length} Student{members.length === 1 ? '' : 's'}</h3>
				<ul>
					{#each members as m (m.id)}<li>{m.name}</li>{/each}
				</ul>
			</section>

			<button class="delete" onclick={() => (confirmingDelete = true)}
				><Trash2 size={14} /> Delete Schedule</button
			>
		</aside>

		<div class="canvas">
			<GridToolbar
				bind:tool={editorUi.tool}
				noun="Block"
				selection={{
					count: selectedIds.length,
					mergeReason: grid?.getMergeReason() ?? null,
					onmerge: () => grid?.mergeSelection(),
					onmergehover: (on) => grid?.previewMerge(on),
					ondelete: () => ondelete(selectedIds),
					onclear: () => select([])
				}}
				end={others.length ? showOthers : undefined}
			/>
			<div class="scroll">
				<TimeGrid
					bind:this={grid}
					bind:view={editorUi.view}
					{items}
					tool={editorUi.tool}
					{selectedIds}
					noun="Block"
					variant="window"
					onselect={(ids, isSettled) => select(ids, isSettled ?? true)}
					{oncreate}
					{onchange}
					{onerase}
					{onmenu}
					{onduplicate}
					{ondelete}
					{onmerge}
					{overlay}
					tooltip={overlay.length ? overlayTooltip : undefined}
				/>
			</div>
		</div>
	</div>

	{#if panelIds.length}
		<FloatingPanel anchorId={panelIds[0]} onclose={() => select([])}>
			<BlockPanel
				{schedule}
				ids={panelIds}
				focusLabel={focusLabelFor === panelIds[0]}
				onfocused={() => (focusLabelFor = null)}
				onupdate={updateWindows}
				ondelete={(ids) => ondelete(ids)}
				onclose={() => select([])}
			/>
		</FloatingPanel>
	{/if}

	{#if confirmingDelete}
		<Modal
			title="Delete “{schedule.name}”?"
			confirmLabel="Delete Schedule"
			danger
			oncancel={() => (confirmingDelete = false)}
			onconfirm={() => {
				const back = folderHref(schedule.folderId ?? null);
				store.deleteSchedule(schedule.id);
				goto(back);
			}}
		>
			<p>
				It currently applies to {members.length} Student{members.length === 1 ? '' : 's'}. You can
				undo this.
			</p>
		</Modal>
	{/if}
{/if}

<style>
	/* Exactly the window's height: the week fits it rather than scrolling the page. */
	.editor {
		display: flex;
		height: calc(100vh - var(--topbar-h));
	}
	aside {
		width: 290px;
		flex: none;
		overflow-x: hidden;
		overflow-y: auto;
		background: white;
		border-right: 1px solid var(--line);
		padding: 18px;
		display: flex;
		flex-direction: column;
		gap: 16px;
		box-sizing: border-box;
	}
	.name {
		font-size: 18px;
		font-weight: 600;
		border-color: transparent;
		padding: 4px 6px;
		margin: 0 -6px;
	}
	.name:hover {
		border-color: var(--line);
	}
	h3 {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		margin: 0 0 8px;
	}
	.help {
		font-size: 12px;
		margin: 6px 0 0;
	}
	.help :global(svg) {
		vertical-align: -2px;
	}
	.show-others {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		white-space: nowrap;
	}
	.show-others.on {
		color: var(--accent-strong);
		background: var(--accent-soft);
		border-color: transparent;
	}
	.others {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 4px;
		max-height: 320px;
		overflow: auto;
	}
	.others p {
		margin: 0 4px 6px;
		font-size: 12px;
	}
	.others label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 6px;
		border-radius: 5px;
		font-size: 13px;
		cursor: pointer;
	}
	.others label:hover {
		background: var(--surface-2);
	}
	.others .dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		flex: none;
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 0;
	}
	.conditions {
		margin: 6px 0 0 23px;
	}
	.warn {
		display: flex;
		gap: 6px;
		color: #9a5b00;
		font-size: 12px;
		margin: 8px 0 0;
	}
	.warn :global(svg) {
		flex: none;
	}
	.merge {
		display: block;
		margin-top: 4px;
		font-size: 12px;
		padding: 3px 8px;
	}
	.members ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.members li {
		background: var(--surface-2);
		border-radius: 999px;
		padding: 2px 9px;
		font-size: 12px;
	}
	.delete {
		margin-top: auto;
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--danger);
		align-self: flex-start;
	}
	.canvas {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		padding: 18px 24px;
	}
	.scroll {
		flex: 1;
		min-height: 0;
	}
</style>
