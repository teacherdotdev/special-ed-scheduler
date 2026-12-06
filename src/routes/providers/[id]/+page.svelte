<script lang="ts">
	import { page } from '$app/state';
	import {
		CalendarCheck,
		CircleCheck,
		Clock,
		LayoutGrid,
		Timer,
		UserMinus,
		UserPlus
	} from '@lucide/svelte';
	import { formatDays, formatRange } from '$lib/domain/time';
	import {
		minutesStatus,
		MINUTES_TIP,
		parseMinutes,
		type MinutesStatus
	} from '$lib/domain/minutes';
	import { PALETTE } from '$lib/domain/palette';
	import { PROVIDER_ICONS, sessionsOf } from '$lib/domain/providers';
	import type { Student } from '$lib/domain/types';
	import AssignDialog from '$lib/components/AssignDialog.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Popover from '$lib/components/Popover.svelte';
	import PropertyIcon from '$lib/components/PropertyIcon.svelte';
	import StudentTable, { type ExtraColumn } from '$lib/components/StudentTable.svelte';
	import UndoButtons from '$lib/components/UndoButtons.svelte';
	import { planFor } from '$lib/state/planFor';
	import { store } from '$lib/state/store.svelte';

	const data = $derived(store.data);
	const provider = $derived(data.providers.find((p) => p.id === page.params.id));
	const isMe = $derived(provider?.id === data.meId);

	/** Their Caseload, in the order they were Assigned. */
	const caseload = $derived.by(() => {
		if (!provider) return [];
		const byId = new Map(data.students.map((s) => [s.id, s]));
		return provider.assigned.flatMap((id) => byId.get(id) ?? []);
	});

	const statuses = $derived.by(() => {
		const p = provider;
		if (!p) return new Map<string, MinutesStatus>();
		return new Map(caseload.map((s) => [s.id, minutesStatus(p, s.id, data.sessions)]));
	});
	const status = (s: Student) => statuses.get(s.id);
	const scheduledCount = $derived(
		[...statuses.values()].filter((st) => st.scheduledStudent).length
	);

	const per = $derived(provider?.minutesPeriod === 'month' ? 'month' : 'week');
	const unit = $derived(per === 'month' ? 'min/mo' : 'min/wk');

	let assigning = $state(false);
	let unassigning = $state<Student | null>(null);
	let styling = $state(false);
	let nameError = $state('');

	function rename(input: HTMLInputElement) {
		if (!provider) return;
		if (store.renameProvider(provider.id, input.value)) {
			nameError = '';
			return;
		}
		nameError = input.value.trim() ? 'There’s already a Provider with that name.' : '';
		input.value = provider.name;
	}

	function setMinutes(s: Student, input: HTMLInputElement) {
		if (!provider) return;
		const n = parseMinutes(input.value);
		if (n === 'invalid') {
			input.value = String(provider.requiredMinutes[s.id] ?? '');
			return;
		}
		store.setRequiredMinutes(provider.id, s.id, n);
		input.value = n === undefined ? '' : String(n);
	}

	function statusText(st: MinutesStatus | undefined): string {
		if (!st) return '';
		if (st.full && st.over) return `Over by ${st.scheduled - (st.required ?? 0)}`;
		if (st.full) return 'Fully Scheduled';
		if (st.marked) return 'Marked Scheduled';
		if (st.required === undefined) return st.scheduled ? 'No Required Minutes' : 'Not started';
		return `${st.required - st.scheduled} to go`;
	}

	/** Unscheduled first, so what's left to do sorts to the top. */
	const statusRank = (st: MinutesStatus | undefined) =>
		!st ? 4 : !st.scheduledStudent ? (st.required === undefined ? 1 : 0) : st.over ? 3 : 2;

	const extraColumns: ExtraColumn[] = $derived([
		{
			key: 'required',
			label: 'Required',
			icon: Timer,
			cell: requiredCell,
			header: requiredHeader,
			text: (s) => String(provider?.requiredMinutes[s.id] ?? ''),
			csvHeader: `${provider?.name ?? ''} minutes (per ${per})`,
			sortValue: (s) => provider?.requiredMinutes[s.id],
			width: 130
		},
		{
			key: 'scheduled',
			label: 'Scheduled',
			icon: Clock,
			cell: scheduledCell,
			text: (s) => String(status(s)?.scheduled ?? 0),
			csvHeader: `Scheduled (min per ${per})`,
			sortValue: (s) => status(s)?.scheduled,
			width: 130
		},
		{
			key: 'status',
			label: 'Status',
			icon: CircleCheck,
			cell: statusCell,
			text: (s) => statusText(status(s)),
			sortValue: (s) => statusRank(status(s)),
			width: 160
		},
		{
			key: 'marked',
			label: 'Marked Scheduled',
			icon: CalendarCheck,
			cell: markedCell,
			text: (s) => (status(s)?.marked ? 'Yes' : ''),
			sortValue: (s) => (status(s)?.marked ? 0 : 1),
			width: 150
		}
	]);

	/** Sessions of theirs a Student is in, which stay if the Student is Unassigned. */
	const sessionsWith = (s: Student) =>
		provider
			? sessionsOf(provider.id, data.sessions).filter((x) => x.studentIds.includes(s.id))
			: [];
</script>

{#snippet requiredHeader()}
	<span class="th-label">
		<Timer size={13} /> Required <span class="unit">{unit}</span>
	</span>
	<InfoTip label="How minutes are counted" text={MINUTES_TIP} />
{/snippet}

{#snippet requiredCell(s: Student)}
	<input
		class="cell num"
		inputmode="numeric"
		aria-label="{s.name}’s Required Minutes per {per}"
		value={provider?.requiredMinutes[s.id] ?? ''}
		onchange={(e) => setMinutes(s, e.currentTarget)}
	/>
{/snippet}

{#snippet scheduledCell(s: Student)}
	{@const st = status(s)}
	<span class="num-text" class:over={st?.over} class:full={st?.full && !st?.over}>
		{st?.scheduled ?? 0}{#if st?.required !== undefined}<span class="of">&nbsp;/ {st.required}</span
			>{/if}
	</span>
{/snippet}

{#snippet statusCell(s: Student)}
	{@const st = status(s)}
	<span
		class="status"
		class:done={st?.scheduledStudent && !st?.over}
		class:over={st?.over}
		class:todo={!st?.scheduledStudent}>{statusText(st)}</span
	>
{/snippet}

{#snippet markedCell(s: Student)}
	<label class="check" title="Needs nothing more from {provider?.name}, whatever their minutes">
		<input
			type="checkbox"
			aria-label="{s.name} is Marked Scheduled"
			checked={status(s)?.marked ?? false}
			onchange={(e) =>
				provider && store.setMarkedScheduled(provider.id, [s.id], e.currentTarget.checked)}
		/>
	</label>
{/snippet}

{#snippet unassignButton(s: Student)}
	<button
		class="icon row-action"
		title="Take off the Caseload"
		aria-label="Take {s.name} off {provider?.name}’s Caseload"
		onclick={() => (unassigning = s)}
	>
		<UserMinus size={15} />
	</button>
{/snippet}

{#if !provider}
	<div class="page">
		<h1>Provider not found</h1>
		<p class="muted">They may have been removed. <a href="/providers">See every Provider</a>.</p>
	</div>
{:else}
	{@const p = provider}
	<div class="page" style:--c={p.color}>
		<div class="page-head">
			<div class="title">
				<Popover minWidth={232} bind:open={styling}>
					{#snippet trigger({ toggle })}
						<button
							class="badge"
							aria-label="Change {p.name}’s color and icon"
							aria-haspopup="dialog"
							onclick={toggle}
						>
							<PropertyIcon name={p.icon} size={18} />
						</button>
					{/snippet}
					{#snippet children()}
						<div class="style">
							<div class="label">Color</div>
							<div class="swatches">
								{#each PALETTE as c (c)}
									<button
										class="sw"
										class:on={c === p.color}
										style:background={c}
										aria-label="Color {c}"
										onclick={() => store.updateProvider(p.id, (x) => (x.color = c))}
									></button>
								{/each}
							</div>
							<div class="label">Icon</div>
							<div class="icons">
								{#each PROVIDER_ICONS as icon (icon)}
									<button
										class="ic"
										class:on={icon === p.icon}
										aria-label="Icon {icon}"
										onclick={() => store.updateProvider(p.id, (x) => (x.icon = icon))}
									>
										<PropertyIcon name={icon} size={16} />
									</button>
								{/each}
							</div>
						</div>
					{/snippet}
				</Popover>
				<div>
					<div class="name-row">
						<input
							class="name"
							value={p.name}
							aria-label="{p.name}’s name"
							onchange={(e) => rename(e.currentTarget)}
							onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
						/>
						{#if isMe}<span class="you">You</span>{/if}
					</div>
					{#if nameError}<p class="error">{nameError}</p>{/if}
					<p class="muted sub">
						{caseload.length} Student{caseload.length === 1 ? '' : 's'} on {isMe
							? 'your'
							: `${p.name}’s`} Caseload · {scheduledCount} scheduled, {caseload.length -
							scheduledCount} still to schedule
					</p>
				</div>
			</div>
			<div class="head-actions">
				<UndoButtons />
				<button class="with-icon" onclick={() => (assigning = true)}>
					<UserPlus size={16} /> Assign Students
				</button>
				<button class="primary with-icon" onclick={() => planFor(p.id)}>
					<LayoutGrid size={16} /> Plan for {isMe ? 'me' : p.name}
				</button>
			</div>
		</div>

		<div class="period">
			<span class="muted">Required Minutes are entered</span>
			<div class="seg" role="radiogroup" aria-label="Required Minutes are entered">
				{#each ['week', 'month'] as const as period (period)}
					<button
						role="radio"
						aria-checked={p.minutesPeriod === period}
						class:active={p.minutesPeriod === period}
						onclick={() => store.setMinutesPeriod(p.id, period)}>per {period}</button
					>
				{/each}
			</div>
			<InfoTip label="How minutes are counted" text={MINUTES_TIP} />
		</div>

		{#if caseload.length === 0}
			<div class="empty">
				<p>Nobody is on {isMe ? 'your' : `${p.name}’s`} Caseload yet.</p>
				<p class="muted">
					Assign the Students {isMe ? 'you serve' : `${p.name} serves`} from the Roster, or add new ones
					below. Booking a Student into one of {isMe ? 'your' : 'their'} Sessions Assigns them too.
				</p>
				<button class="primary with-icon" onclick={() => (assigning = true)}>
					<UserPlus size={16} /> Assign Students
				</button>
			</div>
		{/if}

		<StudentTable
			viewKey={p.id}
			csvName="{p.name} caseload"
			students={caseload}
			{extraColumns}
			onadd={(name) => store.addStudent(name, p.id)}
			rowAction={unassignButton}
			newLabel="New Student on this Caseload"
		/>
	</div>

	{#if assigning}
		<AssignDialog provider={p} onclose={() => (assigning = false)} />
	{/if}

	{#if unassigning}
		{@const s = unassigning}
		{@const sessions = sessionsWith(s)}
		{@const minutes = p.requiredMinutes[s.id]}
		<Modal
			title="Take {s.name} off {isMe ? 'your' : `${p.name}’s`} Caseload?"
			confirmLabel="Take off Caseload"
			danger
			oncancel={() => (unassigning = null)}
			onconfirm={() => {
				store.unassignStudents(p.id, [s.id]);
				unassigning = null;
			}}
		>
			<p>
				{[
					`${s.name} stays on the Roster.`,
					minutes
						? `Their ${minutes} ${unit} of Required Minutes${status(s)?.marked ? ' and Marked Scheduled' : ''} with ${p.name} will be cleared.`
						: status(s)?.marked
							? `Their Marked Scheduled with ${p.name} will be cleared.`
							: ''
				].join(' ')}
			</p>
			{#if sessions.length}
				<p>
					{sessions.length === 1
						? `They’re still in a Session with ${p.name}, which stays as it is:`
						: `They’re still in ${sessions.length} Sessions with ${p.name}, which stay as they are:`}
				</p>
				<ul class="impact">
					{#each sessions as x (x.id)}
						<li>
							<strong>{x.title || 'Session'}</strong>, {formatDays(x.startDay, x.endDay)}
							{formatRange(x.start, x.end)}
						</li>
					{/each}
				</ul>
				<p class="muted">
					Editing {sessions.length === 1 ? 'that Session' : 'one of those Sessions'} while {s.name} is
					in it puts them back on the Caseload.
				</p>
			{/if}
			<p class="muted">You can undo this.</p>
		</Modal>
	{/if}
{/if}

<style>
	.title {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.badge {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: var(--c);
		color: white;
		flex: none;
	}
	.badge:hover {
		background: color-mix(in srgb, var(--c) 85%, black);
	}
	.name-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.name {
		font-size: 22px;
		font-weight: 700;
		border-color: transparent;
		background: transparent;
		padding: 2px 6px;
		margin-left: -6px;
		min-width: 0;
		width: min(420px, 60vw);
	}
	.name:hover,
	.name:focus {
		border-color: var(--line);
		background: white;
	}
	.you {
		font-size: 11px;
		font-weight: 600;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.sub {
		margin: 2px 0 0;
	}
	.error {
		margin: 2px 0 0;
		color: var(--danger);
		font-size: 12px;
	}
	.head-actions {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.with-icon {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.period {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: -6px 0 14px;
		font-size: 13px;
	}
	.seg {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 6px;
		overflow: hidden;
	}
	.seg button {
		border: none;
		border-radius: 0;
		background: white;
		padding: 5px 10px;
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
	.empty {
		background: white;
		border: 1px dashed var(--line);
		border-radius: 10px;
		padding: 22px;
		text-align: center;
		margin-bottom: 14px;
	}
	.empty p {
		margin: 0 0 6px;
	}
	.empty button {
		margin: 8px auto 0;
	}
	.th-label {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 1;
		padding: 0 4px 0 10px;
		white-space: nowrap;
	}
	.unit {
		font-size: 11px;
		font-weight: 400;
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
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.num-text {
		display: block;
		text-align: right;
		padding: 0 10px;
		font-variant-numeric: tabular-nums;
	}
	.num-text.full {
		color: #1f7a4d;
	}
	.num-text.over {
		color: #9a5b00;
	}
	.of {
		color: var(--muted);
	}
	.status {
		display: inline-block;
		margin: 0 8px;
		font-size: 12px;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		white-space: nowrap;
	}
	.status.done {
		background: #e3f5ec;
		color: #1f7a4d;
	}
	.status.over {
		background: #fff4e0;
		color: #9a5b00;
	}
	.check {
		display: flex;
		align-items: center;
		height: 36px;
		padding: 0 10px;
		cursor: pointer;
	}
	.row-action {
		opacity: 0;
		color: var(--muted);
	}
	.row-action:focus-visible {
		opacity: 1;
	}
	.impact {
		padding-left: 18px;
	}
	.style {
		padding: 6px;
	}
	.label {
		font-size: 11px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		margin: 4px 0 6px;
	}
	.swatches,
	.icons {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 6px;
		margin-bottom: 8px;
	}
	.sw {
		width: 28px;
		height: 28px;
		padding: 0;
		border-radius: 999px;
		border: 2px solid white;
		box-shadow: 0 0 0 1px var(--line);
	}
	.sw.on {
		box-shadow: 0 0 0 2px #273142;
	}
	.ic {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		padding: 0;
		border-radius: 6px;
	}
	.ic.on {
		background: var(--surface-2);
		border-color: #273142;
	}
</style>
