<script lang="ts">
	import { page } from '$app/state';
	import FolderView from '$lib/components/FolderView.svelte';
	import { store } from '$lib/state/store.svelte';

	const id = $derived(page.params.id ?? '');
	const exists = $derived(store.data.folders.some((f) => f.id === id));
</script>

{#if exists}
	{#key id}
		<FolderView folderId={id} />
	{/key}
{:else}
	<div class="page">
		<p>This Folder doesn’t exist. <a href="/schedules">Back to Schedules</a></p>
	</div>
{/if}
