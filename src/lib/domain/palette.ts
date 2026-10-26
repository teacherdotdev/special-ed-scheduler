import type { ScheduleKind, Tier } from './types';

/**
 * Provider colors, each a solid Session fill that white or dark text reads on
 * at WCAG AA contrast (4.5:1).
 */
export const PALETTE = [
	'#d34247',
	'#f76b15',
	'#e2a336',
	'#30a46c',
	'#12a594',
	'#00a2c7',
	'#0090ff',
	'#6e56cf',
	'#ab4aba',
	'#d23775',
	'#8fb31d',
	'#5b6b82'
] as const;

/** Busy time is drawn in red stripes at 45°, a shade darker for each further Busy Student. */
export const BUSY_COLOR = '#d34247';

/** Non-preferred time is drawn in amber stripes at 135°, so it reads apart from Busy even in grey. */
export const NON_PREFERRED_COLOR = '#e2a336';

/** Protected Time is drawn in this blue, dashed, wherever it appears. */
export const PROTECTED_COLOR = '#0090ff';

export const tierColor = (tier: Tier) => (tier === 'busy' ? BUSY_COLOR : NON_PREFERRED_COLOR);

/** A Schedule's own color, for its card and swatch: red, amber, or blue for Protected Time. */
export const scheduleColor = (s: { kind: ScheduleKind }) =>
	s.kind === 'protected' ? PROTECTED_COLOR : tierColor(s.kind);

function stripes(color: string, angle: number, strong: number, weak: number) {
	return `repeating-linear-gradient(${angle}deg, color-mix(in srgb, ${color} ${strong}%, white) 0 6px, color-mix(in srgb, ${color} ${weak}%, white) 6px 12px)`;
}

/** Red stripes for Busy time, a shade darker for each further Busy Student (count from 1). */
export function busyFill(count = 1): string {
	const strong = Math.min(34 + (count - 1) * 16, 82);
	return stripes(BUSY_COLOR, 45, strong, Math.round(strong * 0.55));
}

/** Amber stripes for Non-preferred time, a shade darker for each further Student. */
export function nonPreferredFill(count = 1): string {
	const strong = Math.min(44 + (count - 1) * 16, 88);
	return stripes(NON_PREFERRED_COLOR, 135, strong, Math.round(strong * 0.45));
}

export const tierFill = (tier: Tier) => (tier === 'busy' ? busyFill() : nonPreferredFill());

export const DARK_TEXT = '#1f2328';

function luminance(hex: string): number {
	const n = parseInt(hex.slice(1, 7), 16);
	const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** Dark or white text, whichever contrasts more with a solid fill of this color. */
export function textOn(hex: string): string {
	return contrast(hex, '#ffffff') >= contrast(hex, DARK_TEXT) ? '#ffffff' : DARK_TEXT;
}

export function nextColor(used: string[]): string {
	return PALETTE.find((c) => !used.includes(c)) ?? PALETTE[used.length % PALETTE.length];
}

/** Colors retired, for being too close to each other or too low in contrast, and what replaced them. */
export const RETIRED_COLORS: Record<string, string> = {
	'#978365': '#8fb31d',
	'#7c7c75': '#5b6b82',
	'#e5484d': '#d34247',
	'#e93d82': '#d23775'
};
