<script lang="ts" module>
	import { sessionsOf } from '$lib/domain/providers';
	import type { AppData, Provider, Student } from '$lib/domain/types';

	/** Their Sessions with a Provider, which stay if the Student comes off that Provider's Caseload. */
	export const sessionsWith = (data: AppData, provider: Provider, student: Student) =>
		sessionsOf(provider.id, data.sessions).filter((x) => x.studentIds.includes(student.id));

	/**
	 * Whether taking a Student off a Caseload loses anything worth a warning:
	 * Required Minutes, Marked Scheduled, or Sessions they're still in.
	 */
	export const unassignLoses = (data: AppData, provider: Provider, student: Student) =>
		provider.requiredMinutes[student.id] !== undefined ||
		provider.markedScheduled.includes(student.id) ||
		sessionsWith(data, provider, student).length > 0;
</script>

<script lang="ts">
	import { formatDays, formatRange } from '$lib/domain/time';
	import Modal from './Modal.svelte';
	import { store } from '$lib/state/store.svelte';

	interface Props {
		provider: Provider;
		student: Student;
		onclose: () => void;
	}

	let { provider: p, student: s, onclose }: Props = $props();

	const data = $derived(store.data);
	const isMe = $derived(p.id === data.meId);
	const unit = $derived(p.minutesPeriod === 'month' ? 'min/mo' : 'min/wk');
	const sessions = $derived(sessionsWith(data, p, s));
	const minutes = $derived(p.requiredMinutes[s.id]);
	const marked = $derived(p.markedScheduled.includes(s.id));
</script>

<Modal
	title="Take {s.name} off {isMe ? 'your' : `${p.name}’s`} Caseload?"
	confirmLabel="Take off Caseload"
	danger
	oncancel={onclose}
	onconfirm={() => {
		store.unassignStudents(p.id, [s.id]);
		onclose();
	}}
>
	<p>
		{[
			`${s.name} stays on the Roster.`,
			minutes
				? `Their ${minutes} ${unit} of Required Minutes${marked ? ' and Marked Scheduled' : ''} with ${p.name} will be cleared.`
				: marked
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
			Editing {sessions.length === 1 ? 'that Session' : 'one of those Sessions'} while {s.name} is in
			it puts them back on the Caseload.
		</p>
	{/if}
	<p class="muted">You can undo this.</p>
</Modal>

<style>
	.impact {
		padding-left: 18px;
	}
</style>
