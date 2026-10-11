<script lang="ts">
	import { Info } from '@lucide/svelte';

	/** An info icon that explains something on hover or keyboard focus. */
	let { label, text }: { label: string; text: string } = $props();
	const id = $props.id();
</script>

<span class="tip">
	<button type="button" class="icon" aria-label={label} aria-describedby={id}>
		<Info size={14} />
	</button>
	<span class="bubble" role="tooltip" {id}>{text}</span>
</span>

<style>
	.tip {
		position: relative;
		display: inline-flex;
	}
	.icon {
		display: inline-flex;
		border: none;
		background: none;
		padding: 2px;
		color: var(--muted);
		border-radius: 50%;
	}
	.icon:hover,
	.icon:focus-visible {
		color: var(--text);
	}
	.bubble {
		position: absolute;
		top: calc(100% + 6px);
		left: 50%;
		transform: translateX(-50%);
		width: 230px;
		padding: 8px 10px;
		border-radius: 6px;
		background: #273142;
		color: white;
		font-size: 12px;
		font-weight: 400;
		line-height: 1.4;
		text-transform: none;
		letter-spacing: normal;
		box-shadow: 0 4px 12px rgb(0 0 0 / 0.18);
		z-index: 20;
		visibility: hidden;
		opacity: 0;
		transition: opacity 0.12s;
		pointer-events: none;
	}
	.tip:hover .bubble,
	.icon:focus-visible + .bubble {
		visibility: visible;
		opacity: 1;
	}
</style>
