import { describe, expect, it } from 'vitest';
import { contrast, PALETTE, RETIRED_COLORS, textOn } from './palette';
import { NO_PROVIDER_COLOR } from './providers';

describe('textOn', () => {
	it('picks whichever text contrasts more', () => {
		expect(textOn('#6e56cf')).toBe('#ffffff');
		expect(textOn('#0090ff')).toBe('#1f2328');
		expect(textOn('#e2a336')).toBe('#1f2328');
	});

	it('reads at WCAG AA on every Provider color', () => {
		for (const c of [...PALETTE, NO_PROVIDER_COLOR])
			expect(contrast(c, textOn(c)), c).toBeGreaterThanOrEqual(4.5);
	});
});

describe('RETIRED_COLORS', () => {
	it('only points at colors still in the palette', () => {
		for (const c of Object.values(RETIRED_COLORS)) expect(PALETTE).toContain(c);
	});
});
