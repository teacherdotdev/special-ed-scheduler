/** The character a keypress types, or null for shortcuts and keys like Tab or Enter. */
export function typedChar(e: KeyboardEvent): string | null {
	if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return null;
	return e.key.length === 1 ? e.key : null;
}
