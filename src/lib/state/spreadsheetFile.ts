import { parseCsv, toTable, type Table } from '$lib/domain/spreadsheet';
import { TransferError } from '$lib/domain/transfer';

/** One sheet of a Spreadsheet; a CSV has just one. Null when the sheet is empty. */
export interface SheetTable {
	name: string;
	table: Table | null;
}

export const SPREADSHEET_ACCEPT =
	'.csv,.tsv,.xlsx,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function isSpreadsheet(f: File): boolean {
	return /\.(csv|tsv|xlsx|xls)$/i.test(f.name);
}

/** How an Excel cell reads as text: dates as YYYY-MM-DD, everything else as written. */
function cellText(cell: unknown): string {
	if (cell === null || cell === undefined) return '';
	if (cell instanceof Date) return cell.toISOString().slice(0, 10);
	return String(cell);
}

/** Reads a CSV or Excel file in the browser; nothing leaves it (ADR-0001). */
export async function readSpreadsheet(f: File): Promise<SheetTable[]> {
	if (/\.xls$/i.test(f.name))
		throw new TransferError('Older .xls files can’t be read. Save it as .xlsx or CSV first.');
	if (/\.xlsx$/i.test(f.name)) {
		// Loaded only when needed, so the app stays small for everyone else.
		const { default: readXlsxFile } = await import('read-excel-file/browser');
		let sheets;
		try {
			sheets = await readXlsxFile(f);
		} catch {
			throw new TransferError('This Excel file couldn’t be read.');
		}
		return sheets.map((s) => ({
			name: s.sheet,
			table: toTable(s.data.map((row) => row.map(cellText)))
		}));
	}
	return [{ name: f.name, table: toTable(parseCsv(await f.text())) }];
}
