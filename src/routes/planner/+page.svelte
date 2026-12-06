<script lang="ts">
	import { blockersFor, conflictLevel, normalBlocksFor, plannerLayers } from '$lib/domain/freeTime';
	import { busyFill, nonPreferredFill } from '$lib/domain/palette';
	import {
		NO_PROVIDER_COLOR,
		plannerSessions,
		providerLabel,
		resolvePlanningFor
	} from '$lib/domain/providers';
	import { applySpanAction, eraseFromSpan, replaceSpan } from '$lib/domain/spans';
	import { coversDay } from '$lib/domain/spans';
	import { DAYS, SNAP } from '$lib/domain/time';
	import type { Day, Minute, Session } from '$lib/domain/types';
	import { tick } from 'svelte';
	import { CalendarPlus, Check, ChevronDown, Printer, UsersRound } from '@lucide/svelte';
	import Popover from '$lib/components/Popover.svelte';
	import PropertyIcon from '$lib/components/PropertyIcon.svelte';
	import { downloadText } from '$lib/components/download';
	import { buildIcs, firstMonday } from '$lib/domain/ics';
	import { displayNames } from '$lib/domain/initials';
	import { studentDetails, studentLines } from '$lib/domain/sessionDetails';
	import GridToolbar from '$lib/components/GridToolbar.svelte';
	import PrintSessions from '$lib/components/PrintSessions.svelte';
	import FloatingPanel from '$lib/components/FloatingPanel.svelte';
	import SessionPanel from '$lib/components/SessionPanel.svelte';
	import StudentPicker from '$lib/components/StudentPicker.svelte';
	import TimeGrid, {
		type GridItem,
		type GridRect,
		type MenuAction,
		type OverlayBlock,
		type RectChange
	} from '$lib/components/TimeGrid.svelte';
	import { handleGridKeys } from '$lib/components/shortcuts';
	import { onboarding, plannerUi } from '$lib/state/persisted.svelte';
	import { newId, store } from '$lib/state/store.svelte';

	// Opening the Planner ticks “Start planning” off the getting-started
	// checklist, but only once there are Students and Schedules to plan with.
	if (store.data.students.length > 0 && store.data.schedules.length > 0)
		onboarding.visitedPlanner = true;

	const data = $derived(store.data);
	/** What Students go by in the Planner, Printout and Calendar File: Names, or initials. */
	const nameOf = $derived(displayNames(data.students, plannerUi.showInitials));
	const chosen = $derived(data.students.filter((s) => plannerUi.selected.includes(s.id)));

	/** How many selected Students are Busy or Non-preferred, each resolved on their own. */
	const background = $derived(DAYS.map((d) => plannerLayers(chosen, data.schedules, d)));

	const providerOf = $derived(new Map(data.providers.map((p) => [p.id, p])));
	/** The Provider whose week this is, or null for Everyone. */
	const planningFor = $derived(resolvePlanningFor(plannerUi.planningFor, data));
	const focused = $derived(planningFor ? providerOf.get(planningFor) : undefined);

	/**
	 * The Provider's whole week, plus other Sessions with a selected Student
	 * (muted). For Everyone: every Session, or those with a selected Student.
	 */
	const shown = $derived.by(() => {
		const list = plannerSessions(data.sessions, planningFor, plannerUi.selected);
		// A selected Session stays put (muted) even once it's no longer this Provider's,
		// so reassigning it in the popup doesn't make it vanish mid-edit.
		const ids = new Set(list.map((x) => x.session.id));
		const kept = data.sessions
			.filter((s) => plannerUi.sessionIds.includes(s.id) && !ids.has(s.id))
			.map((session) => ({ session, muted: true }));
		return [...list, ...kept];
	});
	const visibleSessions = $derived(shown.map((x) => x.session));
	const visibleIds = $derived(new Set(visibleSessions.map((s) => s.id)));

	/** A Session's Students in full, each with the Properties shown in Sessions. */
	const linesOf = (s: Session) => studentLines(s, data.students, data.properties, nameOf);

	// Printing: Condensed is the week on one page; Full adds a page per day with everything.
	const PRINT_MODES = [
		{ mode: 'condensed', label: 'Condensed', hint: 'The week on one page' },
		{ mode: 'full', label: 'Full', hint: 'The week, then each day in full' }
	] as const;
	let printMenu = $state(false);
	async function printAs(mode: 'condensed' | 'full') {
		plannerUi.printMode = mode;
		await tick();
		window.print();
	}

	const items = $derived<GridItem[]>(
		shown.map(({ session: s, muted }) => {
			const lines = linesOf(s);
			const providers = s.providerIds.map((id) => providerOf.get(id)).filter((p) => !!p);
			return {
				...s,
				color: providers[0]?.color ?? NO_PROVIDER_COLOR,
				icons: providers.map((p) => p.icon),
				// Untitled Sessions lead with their time; the Students follow in full.
				title: s.title || (lines.length ? undefined : 'Untitled Session'),
				// Naming the Provider whose week this is would only repeat the heading.
				subtitle:
					providers.length === 1 && providers[0].id === planningFor
						? undefined
						: providers.map((p) => p.name).join(' + ') || undefined,
				lines,
				conflict: conflictLevel(s, data) ?? undefined,
				muted
			};
		})
	);

	/** Who a new Session goes to: the Provider planned for, or Me when planning for Everyone. */
	const newSessionProviders = $derived(planningFor ? [planningFor] : data.meId ? [data.meId] : []);

	/**
	 * Whether the last selection action has finished non-additively. The popup
	 * waits for that, so Shift/⌘-clicks and marquee drags don't open it midway.
	 */
	let settled = $state(false);

	function select(ids: string[], isSettled = true) {
		plannerUi.sessionIds = ids;
		settled = isSettled;
	}

	/** The Session popup shows once a finished action leaves exactly one Session selected. */
	const openSession = $derived(
		settled && plannerUi.sessionIds.length === 1
			? data.sessions.find((s) => s.id === plannerUi.sessionIds[0])
			: undefined
	);
	let grid: ReturnType<typeof TimeGrid> | undefined = $state();

	/** Sessions only merge when they serve the same Students with the same Providers. */
	function mergeBlocker(ids: string[]): string | null {
		const key = (pick: (s: Session) => string[]) =>
			ids.map((id) => {
				const s = data.sessions.find((s) => s.id === id);
				return [...(s ? pick(s) : [])].sort().join();
			});
		const same = (keys: string[]) => keys.every((x) => x === keys[0]);
		if (!same(key((s) => s.studentIds))) return 'Only Sessions with the same Students can merge';
		if (!same(key((s) => s.providerIds))) return 'Only Sessions with the same Providers can merge';
		return null;
	}

	/** The selected Students' Normal Blocks: outlines for context, never shading (ADR 0012). */
	const normalBlocks = $derived(
		plannerUi.showNormal ? normalBlocksFor(chosen, data.schedules) : []
	);
	const overlay = $derived<OverlayBlock[]>(
		normalBlocks.map((n) => ({
			key: `${n.scheduleId}-${n.block.id}`,
			startDay: n.block.startDay,
			endDay: n.block.endDay,
			start: n.block.start,
			end: n.block.end,
			color: n.block.color,
			tier: 'normal',
			name: n.name
		}))
	);

	function tooltip(day: Day, minute: Minute): string[] | null {
		if (chosen.length === 0) return null;
		const range: [Minute, Minute] = [minute, minute + SNAP];
		const byBlocker = new Map<string, string[]>();
		const busy = new Set<string>();
		const nonPreferred = new Set<string>();
		for (const st of chosen) {
			for (const b of blockersFor(st, data, day, range)) {
				if (b.kind === 'session') continue;
				(b.level === 'busy' ? busy : nonPreferred).add(st.id);
				const label = b.level === 'busy' ? b.label : `${b.label} (Non-preferred)`;
				byBlocker.set(label, [...(byBlocker.get(label) ?? []), nameOf.get(st.id) ?? st.name]);
			}
		}
		for (const id of busy) nonPreferred.delete(id);
		const of = `of ${chosen.length}`;
		const normal = normalBlocks
			.filter((n) => coversDay(n.block, day) && n.block.start <= minute && minute < n.block.end)
			.map(
				(n) => `${n.name} (Normal): ${n.studentIds.map((id) => nameOf.get(id) ?? id).join(', ')}`
			);
		const lines = [
			...(busy.size ? [`Busy for ${busy.size} ${of}`] : []),
			...(nonPreferred.size ? [`Non-preferred for ${nonPreferred.size} ${of}`] : []),
			...[...byBlocker].map(([label, names]) => `${label}: ${names.join(', ')}`),
			...normal
		];
		return lines.length ? lines : null;
	}

	/** The Sessions shown, for Google Calendar, Outlook and the like. */
	function exportIcs() {
		const ics = buildIcs($state.snapshot(visibleSessions), nameOf, firstMonday(new Date()), {
			providerNameOf: new Map(data.providers.map((p) => [p.id, p.name])),
			detailsOf: new Map(data.students.map((s) => [s.id, studentDetails(s, data.properties)])),
			calendarName: focused ? `${focused.name}’s Sessions` : 'Sessions'
		});
		const who = focused ? `${slug(focused.name)}-` : '';
		downloadText(
			`${who}sessions-${new Date().toISOString().slice(0, 10)}.ics`,
			ics,
			'text/calendar'
		);
	}

	const slug = (name: string) =>
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || 'provider';

	function onduplicate(copies: RectChange[]) {
		select(store.duplicateSessions(copies));
	}

	function oncreate(rect: GridRect) {
		select([store.createSession(rect, [...plannerUi.selected], newSessionProviders)]);
	}

	function onchange(changes: RectChange[]) {
		store.moveSessions(changes);
	}

	function ondelete(ids: string[]) {
		store.deleteSessions(ids);
		plannerUi.sessionIds = [];
	}

	function onmerge(ids: string[], rect: GridRect) {
		select([store.mergeSessions(ids, rect)]);
	}

	function onerase(rect: GridRect) {
		store.setSessions(
			data.sessions.flatMap((s) => (visibleIds.has(s.id) ? eraseFromSpan(s, rect, newId) : [s]))
		);
	}

	function onmenu(action: MenuAction, id: string, day: Day) {
		const s = data.sessions.find((s) => s.id === id);
		if (!s) return;
		store.setSessions(replaceSpan(data.sessions, id, applySpanAction(action, s, day, newId)));
		if (action === 'delete') plannerUi.sessionIds = [];
	}
</script>

<svelte:window
	onkeyup={(e) => {
		// Letting go of Shift/⌘/Ctrl finishes an additive selection.
		if (['Shift', 'Meta', 'Control'].includes(e.key)) settled = true;
	}}
	onkeydown={(e) =>
		handleGridKeys(e, {
			setTool: (t) => (plannerUi.tool = t),
			deleteSelected: () => plannerUi.sessionIds.length && ondelete(plannerUi.sessionIds),
			deselect: () => (plannerUi.sessionIds = []),
			selectAll: () =>
				select(
					visibleSessions.map((s) => s.id),
					false
				)
		})}
/>

<div class="planner no-print">
	<aside class="left">
		<label class="planning-for">
			<span>Planning for</span>
			<span class="pick">
				<span class="dot" class:all={!focused} style:background={focused?.color}>
					{#if focused}<PropertyIcon name={focused.icon} size={12} />{:else}<UsersRound
							size={14}
						/>{/if}
				</span>
				<select
					value={planningFor ?? 'everyone'}
					onchange={(e) => {
						const v = e.currentTarget.value;
						plannerUi.planningFor = v === data.meId ? '' : v;
					}}
				>
					{#each data.providers as p (p.id)}
						<option value={p.id}>{providerLabel(p, data.meId)}</option>
					{/each}
					<option value="everyone">Everyone</option>
				</select>
			</span>
		</label>
		<StudentPicker
			bind:selected={plannerUi.selected}
			bind:query={plannerUi.query}
			bind:filters={plannerUi.filters}
			bind:tab={plannerUi.tab}
			bind:showAll={plannerUi.showAll}
			provider={focused}
			names={nameOf}
		/>
		<div class="toggles">
			{#if focused}
				<label
					class="toggle"
					title="List every Student on the Roster, not just those on {focused.name}’s Caseload. Booking one of them Assigns them to {focused.name}."
				>
					<input type="checkbox" bind:checked={plannerUi.showAll} />
					Show all Students
				</label>
			{/if}
			<label
				class="toggle"
				title="Show Students by their initials here, in the Printout and in the Calendar File"
			>
				<input type="checkbox" bind:checked={plannerUi.showInitials} />
				Show initials
			</label>
		</div>
	</aside>

	<div class="center">
		<div class="center-head">
			<GridToolbar
				bind:tool={plannerUi.tool}
				noun="Session"
				selection={{
					count: plannerUi.sessionIds.length,
					mergeReason: grid?.getMergeReason() ?? null,
					onmerge: () => grid?.mergeSelection(),
					onmergehover: (on) => grid?.previewMerge(on),
					ondelete: () => ondelete(plannerUi.sessionIds),
					onclear: () => (plannerUi.sessionIds = [])
				}}
			/>
			<div class="exports">
				<button
					class="print"
					disabled={visibleSessions.length === 0}
					title="Download the Sessions shown as a calendar file, repeating weekly from this week"
					onclick={exportIcs}
				>
					<CalendarPlus size={15} /> Export .ics
				</button>
				<Popover bind:open={printMenu} align="right" minWidth={250}>
					{#snippet trigger({ toggle })}
						<button
							class="print"
							disabled={visibleSessions.length === 0}
							title="Print the Sessions shown, or save them as a PDF"
							aria-haspopup="menu"
							onclick={toggle}
						>
							<Printer size={15} /> Print <ChevronDown size={14} />
						</button>
					{/snippet}
					{#snippet children({ close })}
						<div class="print-menu" role="menu">
							{#each PRINT_MODES as m (m.mode)}
								<button
									role="menuitemradio"
									aria-checked={plannerUi.printMode === m.mode}
									onclick={() => {
										close();
										printAs(m.mode);
									}}
								>
									<span class="check"
										>{#if plannerUi.printMode === m.mode}<Check size={14} />{/if}</span
									>
									<span>
										<span class="mode">{m.label}</span>
										<span class="muted hint">{m.hint}</span>
									</span>
								</button>
							{/each}
						</div>
					{/snippet}
				</Popover>
			</div>
		</div>
		<div class="scroll">
			<TimeGrid
				bind:this={grid}
				bind:view={plannerUi.view}
				{items}
				tool={plannerUi.tool}
				selectedIds={plannerUi.sessionIds}
				noun="Session"
				variant="session"
				{background}
				{overlay}
				{tooltip}
				{mergeBlocker}
				onselect={(ids, isSettled) => select(ids, isSettled ?? true)}
				{oncreate}
				{onchange}
				{onerase}
				{onmenu}
				{onduplicate}
				{ondelete}
				{onmerge}
			/>
		</div>
		<div class="legend">
			<span class="key"><span class="sw free"></span> Common Free Time</span>
			<label class="key toggle-key" title="Show the selected Students’ Normal Blocks, for context">
				<input type="checkbox" bind:checked={plannerUi.showNormal} />
				<span class="sw normal"></span> Normal Blocks
			</label>
			<span class="key">
				<span class="sw" style:background={busyFill()}></span>
				<span class="sw" style:background={busyFill(3)}></span>
				Busy, darker the more Students are
			</span>
			<span class="key">
				<span class="sw" style:background={nonPreferredFill()}></span>
				<span class="sw" style:background={nonPreferredFill(3)}></span>
				Non-preferred, darker the more Students are
			</span>
			<span class="key">
				<span class="sw session" style:background={focused?.color ?? NO_PROVIDER_COLOR}></span>
				{focused ? `${focused.name}’s Sessions` : 'Sessions, in their Provider’s color'}
			</span>
			{#if focused && items.some((i) => i.muted)}
				<span class="key"><span class="sw session muted"></span> Other Providers’ Sessions</span>
			{/if}
		</div>
	</div>
</div>

<PrintSessions
	mode={plannerUi.printMode}
	students={data.students}
	schedules={plannerUi.showNormal ? data.schedules : []}
	{nameOf}
	sessions={visibleSessions}
	{linesOf}
	providers={data.providers}
	forProvider={focused?.name}
	forNames={chosen.map((s) => nameOf.get(s.id) ?? s.name)}
/>

{#if openSession}
	<FloatingPanel anchorId={openSession.id} onclose={() => (plannerUi.sessionIds = [])}>
		<SessionPanel session={openSession} onclose={() => (plannerUi.sessionIds = [])} />
	</FloatingPanel>
{/if}

<style>
	/* Exactly the window's height: the week fits it rather than scrolling the page. */
	.planner {
		display: grid;
		grid-template-columns: 280px minmax(0, 1fr);
		height: calc(100vh - var(--topbar-h));
	}
	aside {
		background: white;
		padding: 16px;
		box-sizing: border-box;
		max-height: calc(100vh - var(--topbar-h));
		position: sticky;
		top: var(--topbar-h);
		overflow: auto;
	}
	.left {
		border-right: 1px solid var(--line);
		display: flex;
		flex-direction: column;
	}
	.center-head {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.center-head > :global(:first-child) {
		flex: 1;
		min-width: 0;
	}
	.exports {
		display: flex;
		gap: 8px;
		flex: none;
	}
	.print {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: none;
	}
	.print-menu {
		display: flex;
		flex-direction: column;
	}
	.print-menu button {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		border: none;
		background: none;
		text-align: left;
		padding: 7px 8px;
		border-radius: 5px;
	}
	.print-menu button:hover {
		background: var(--surface-2);
	}
	.check {
		width: 14px;
		flex: none;
		padding-top: 1px;
	}
	.mode {
		display: block;
		font-size: 13px;
		font-weight: 600;
	}
	.hint {
		display: block;
		font-size: 12px;
	}
	.center {
		display: flex;
		flex-direction: column;
		padding: 18px 24px;
		min-width: 0;
		min-height: 0;
	}
	.legend {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		margin-top: 10px;
		font-size: 12px;
	}
	.key {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		width: 14px;
		height: 14px;
		border-radius: 3px;
		border: 1px solid #c9cbd1;
		box-sizing: border-box;
	}
	.sw.free {
		background: white;
		border-color: #c9cbd1;
	}
	.sw.normal {
		background: none;
		border: 1.5px dashed #8b919c;
	}
	.toggle-key {
		cursor: pointer;
	}
	.toggle-key input {
		margin: 0;
	}
	.sw.session {
		background: #8b919c;
		border: none;
	}
	.sw.session.muted {
		opacity: 0.5;
	}
	.planning-for {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 16px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line);
		font-size: 12px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 8px;
		text-transform: none;
		letter-spacing: normal;
	}
	.pick select {
		flex: 1;
		min-width: 0;
		font-size: 14px;
		font-weight: 600;
	}
	.dot {
		display: grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 24px;
		border-radius: 999px;
		color: white;
	}
	.dot.all {
		background: var(--surface-2);
		color: var(--muted);
	}
	.scroll {
		flex: 1;
		min-height: 0;
	}
	.toggles {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: auto;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		color: var(--muted);
		cursor: pointer;
	}
</style>
