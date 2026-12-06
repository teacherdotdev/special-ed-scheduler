import { isBackup, parseBackup } from '$lib/domain/backup';
import { protectedScheduleNames } from '$lib/domain/migrate';
import { parseTransferFile, TransferError, type TransferFile } from '$lib/domain/transfer';
import type { AppData } from '$lib/domain/types';
import {
	isSpreadsheet,
	readSpreadsheet,
	SPREADSHEET_ACCEPT,
	type SheetTable
} from './spreadsheetFile';

/**
 * The one import flow, started from the Caseload, Schedules or Settings page
 * or by dropping a file anywhere. A transfer file is reviewed and merged in;
 * a backup replaces everything once confirmed; a Spreadsheet has its columns
 * matched before its Students are added. The layout shows the dialogs.
 */
class Importer {
	/** `dropped` names the file's Protected Time Schedules, which no longer exist (ADR 0007). */
	pending = $state<{ file: TransferFile; filename: string; dropped: string[] } | null>(null);
	restoring = $state<{ data: AppData; filename: string; dropped: string[] } | null>(null);
	spreadsheet = $state<{ sheets: SheetTable[]; filename: string } | null>(null);
	error = $state<string | null>(null);
	/** The Folder open on the Schedules page, where imported Schedules land; null elsewhere. */
	folderId = $state<string | null>(null);

	async open(f: File | undefined) {
		if (!f) return;
		try {
			if (isSpreadsheet(f)) {
				const sheets = await readSpreadsheet(f);
				if (sheets.every((s) => !s.table))
					throw new TransferError('This Spreadsheet has no rows to import.');
				this.spreadsheet = { sheets, filename: f.name };
				return;
			}
			const text = await f.text();
			let raw: unknown;
			try {
				raw = JSON.parse(text);
			} catch {
				throw new TransferError('This file isn’t valid JSON.');
			}
			const r = raw as { schedules?: unknown; data?: { schedules?: unknown } } | null;
			if (isBackup(raw))
				this.restoring = {
					data: parseBackup(raw),
					filename: f.name,
					dropped: protectedScheduleNames(r?.data?.schedules)
				};
			else
				this.pending = {
					file: parseTransferFile(text),
					filename: f.name,
					dropped: protectedScheduleNames(r?.schedules)
				};
		} catch (e) {
			this.error = e instanceof TransferError ? e.message : 'This file couldn’t be read.';
		}
	}

	pick(kind: 'file' | 'spreadsheet' = 'file') {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = kind === 'spreadsheet' ? SPREADSHEET_ACCEPT : '.json,application/json';
		input.onchange = () => this.open(input.files?.[0]);
		input.click();
	}
}

export const importer = new Importer();
