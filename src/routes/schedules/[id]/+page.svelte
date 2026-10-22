<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Ban, CircleAlert, ShieldCheck, Trash2, TriangleAlert } from '@lucide/svelte';
	import { audienceMembers, hasNoAudience } from '$lib/domain/audience';
	import { PROTECTED_COLOR, tierColor } from '$lib/domain/palette';
	import { applySpanAction, eraseFromSpans, replaceSpan } from '$lib/domain/spans';
	import type { Day, Tier, Window } from '$lib/domain/types';
	import ConditionsEditor from '$lib/components/ConditionsEditor.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import GridToolbar from '$lib/components/GridToolbar.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import TimeGrid, {
		type GridRect,
		type MenuAction,
		type RectChange
	} from '$lib/components/TimeGrid.svelte';
	import { handleGridKeys } from '$lib/components/shortcuts';
	import { editorUi } from '$lib/state/persisted.svelte';
	import { newId, store } from '$lib/state/store.svelte';

	const schedule = $derived(store.data.schedules.find((s) => s.id === page.params.id));
	const members = $derived(schedule ? audienceMembers(store.data.students, schedule.audience) : []);

	let selectedIds = $state<string[]>([]);
	let confirmingDelete = $state(false);
	let grid: ReturnType<typeof TimeGrid> | undefined = $state();

	const items = $derived(
		(schedule?.windows ?? []).map((w) => ({
			...w,
			color: schedule!.protected ? PROTECTED_COLOR : tierColor(w.tier),
			// Protected Time ignores tiers, so they aren't shown or offered.
			tier: schedule!.protected ? undefined : w.tier,
			dashed: schedule!.protected
		}))
	);

	/** What new Windows are drawn as, remembered for each Schedule. */
	const drawTier = $derived<Tier>((schedule && editorUi.drawTier[schedule.id]) ?? 'busy');

	function setWindows(windows: Window[]) {
		if (schedule) store.setWindows(schedule.id, windows);
	}

	function oncreate(rect: GridRect) {
		const id = newId();
		setWindows([...schedule!.windows, { id, ...rect, tier: drawTier }]);
		selectedIds = [id];
	}

	function onduplicate(copies: RectChange[]) {
		const tierOf = new Map(schedule!.windows.map((w) => [w.id, w.tier]));
		const added = copies.map((c) => ({
			...c.rect,
			id: newId(),
			tier: tierOf.get(c.id) ?? drawTier
		}));
		setWindows([...schedule!.windows, ...added]);
		selectedIds = added.map((w) => w.id);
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
		selectedIds = [];
	}

	/** The merged Window keeps the first one's id, so it stays selected. */
	function onmerge(ids: string[], rect: GridRect) {
		const keep = ids[0];
		setWindows(
			schedule!.windows
				.filter((w) => w.id === keep || !ids.includes(w.id))
				.map((w) => (w.id === keep ? { ...w, ...rect } : w))
		);
		selectedIds = [keep];
	}

	function ontier(ids: string[], tier: Tier) {
		setWindows(schedule!.windows.map((w) => (ids.includes(w.id) ? { ...w, tier } : w)));
	}

	/** Switching keeps the Windows exactly as drawn, tiers included. */
	function setProtected(on: boolean) {
		store.updateSchedule(schedule!.id, (s) => (s.protected = on));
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
			deselect: () => (selectedIds = []),
			selectAll: () => (selectedIds = schedule.windows.map((w) => w.id))
		})}
/>

{#snippet tierActions()}
	<button onclick={() => ontier(selectedIds, 'busy')}><Ban size={14} /> Busy</button>
	<button onclick={() => ontier(selectedIds, 'nonPreferred')}>
		<CircleAlert size={14} /> Non-preferred
	</button>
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
				<h3>Kind</h3>
				<div class="kind">
					<label class="switch">
						<input
							type="checkbox"
							role="switch"
							checked={schedule.protected}
							onchange={(e) => setProtected(e.currentTarget.checked)}
						/>
						<ShieldCheck size={15} /> Protected Time
					</label>
					<InfoTip
						label="What is Protected Time?"
						text="Protected Time keeps its marked time free for its own Students no matter which other Schedules cover it, like punching a hole through their Schedules. It doesn’t free the time for other Students they’re grouped with, and never frees time already taken by a Session."
					/>
				</div>
				<p class="muted help">
					{schedule.protected
						? 'The marked time stays free for these Students over every other Schedule.'
						: 'Students can’t be seen in Busy Windows, and would rather not be in Non-preferred ones. Right-click a Window to switch it.'}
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
				noun="Window"
				selection={{
					count: selectedIds.length,
					mergeReason: grid?.getMergeReason() ?? null,
					onmerge: () => grid?.mergeSelection(),
					onmergehover: (on) => grid?.previewMerge(on),
					ondelete: () => ondelete(selectedIds),
					onclear: () => (selectedIds = []),
					actions: schedule.protected ? undefined : tierActions
				}}
			>
				{#if !schedule.protected}
					<label class="draw-as">
						Draw as
						<select
							value={drawTier}
							onchange={(e) => (editorUi.drawTier[schedule.id] = e.currentTarget.value as Tier)}
						>
							<option value="busy">Busy</option>
							<option value="nonPreferred">Non-preferred</option>
						</select>
					</label>
				{/if}
			</GridToolbar>
			<div class="scroll">
				<TimeGrid
					bind:this={grid}
					{items}
					tool={editorUi.tool}
					{selectedIds}
					noun="Window"
					variant="window"
					onselect={(ids) => (selectedIds = ids)}
					{oncreate}
					{onchange}
					{onerase}
					{onmenu}
					{onduplicate}
					{ondelete}
					{onmerge}
					ontier={schedule.protected ? undefined : ontier}
				/>
			</div>
		</div>
	</div>

	{#if confirmingDelete}
		<Modal
			title="Delete “{schedule.name}”?"
			confirmLabel="Delete Schedule"
			danger
			oncancel={() => (confirmingDelete = false)}
			onconfirm={() => {
				store.deleteSchedule(schedule.id);
				goto('/schedules');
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
	.kind {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.switch {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.switch input {
		appearance: none;
		width: 28px;
		height: 16px;
		margin: 0 2px 0 0;
		border-radius: 8px;
		background: var(--line);
		position: relative;
		transition: background 0.12s;
		flex: none;
	}
	.switch input::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: white;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
		transition: transform 0.12s;
	}
	.switch input:checked {
		background: var(--accent);
	}
	.switch input:checked::after {
		transform: translateX(12px);
	}
	.help {
		font-size: 12px;
		margin: 6px 0 0;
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
	.draw-as {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		font-weight: 500;
		white-space: nowrap;
	}
	.scroll {
		flex: 1;
		min-height: 0;
	}
</style>
