/** A cell's own control: a text box, checkbox, or Option picker. Row buttons don't count. */
const CONTROL = 'input, button.cell';

function textInput(el: Element): HTMLInputElement | null {
	return el instanceof HTMLInputElement && el.type !== 'checkbox' ? el : null;
}

/** Whether the caret is at the start (or end) of a text box, or all of it is selected. */
function atEdge(input: HTMLInputElement, end: boolean) {
	const { selectionStart: a, selectionEnd: b, value } = input;
	if (a === 0 && b === value.length) return true;
	return end ? a === value.length : a === 0 && b === 0;
}

function controlAt(tr: HTMLTableRowElement, col: number, dRow: number): HTMLElement | null {
	const section = tr.parentElement as HTMLTableSectionElement;
	const td = section.rows[tr.sectionRowIndex + dRow]?.cells[col];
	return td?.querySelector<HTMLElement>(CONTROL) ?? null;
}

function focusControl(el: HTMLElement) {
	el.focus();
	textInput(el)?.select();
}

/**
 * Spreadsheet keys for a table of cells, as in Google Sheets: the arrows move
 * between cells (in a text box, Left and Right only once the caret reaches its
 * edge), Enter saves a text box and moves down (Shift+Enter up), and Enter
 * ticks a checkbox. Keys a cell or its open dropdown already handled are left alone.
 */
export function onGridKeydown(e: KeyboardEvent) {
	const el = e.target as HTMLElement;
	if (e.defaultPrevented || e.isComposing || el.closest('.popover')) return;
	const td = el.closest('td');
	const tr = td?.parentElement;
	if (!td || !(tr instanceof HTMLTableRowElement)) return;
	const input = textInput(el);

	let dRow = 0;
	let dCol = 0;
	if (e.key === 'ArrowUp') dRow = -1;
	else if (e.key === 'ArrowDown') dRow = 1;
	else if (e.key === 'ArrowLeft' && (!input || atEdge(input, false))) dCol = -1;
	else if (e.key === 'ArrowRight' && (!input || atEdge(input, true))) dCol = 1;
	else if (e.key === 'Enter' && el instanceof HTMLInputElement && !input) {
		e.preventDefault();
		el.click();
		return;
	} else if (e.key === 'Enter' && input) dRow = e.shiftKey ? -1 : 1;
	else return;

	e.preventDefault();
	const next = controlAt(tr, td.cellIndex + dCol, dRow);
	if (next) focusControl(next);
	else if (input && e.key === 'Enter') {
		// Nowhere to go: save, and stay on the cell.
		input.blur();
		focusControl(input);
	}
}
