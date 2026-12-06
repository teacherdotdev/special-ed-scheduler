import { describe, expect, it } from 'vitest';
import {
	canMoveFolder,
	countInside,
	folderContents,
	folderPath,
	moveItems,
	nextFolderColor,
	removeFolder,
	repairFolders,
	schedulesInside
} from './folders';
import { PALETTE } from './palette';
import type { AppData, Folder, Schedule } from './types';

const folder = (id: string, parentId: string | null, name = id): Folder => ({
	id,
	name,
	color: PALETTE[0],
	parentId
});
const schedule = (id: string, folderId: string | null, name = id): Schedule => ({
	id,
	name,
	audience: { kind: 'everyone', conditions: [] },
	windows: [],
	folderId
});

/** specials > grade4 > lunch4; plus a top-level "recess" Folder and Schedules here and there. */
function sample(): AppData {
	return {
		properties: [],
		students: [
			{ id: 'a', name: 'Ava', values: {} },
			{ id: 'b', name: 'Ben', values: {} }
		],
		sessions: [],
		providers: [],
		meId: null,
		views: {},
		folders: [
			folder('specials', null, 'Specials'),
			folder('grade4', 'specials', '4th grade'),
			folder('lunch4', 'grade4', 'Lunch'),
			folder('recess', null, 'Recess')
		],
		schedules: [
			schedule('top', null, 'Bell times'),
			schedule('art', 'specials', 'Art'),
			schedule('pe', 'grade4', 'PE'),
			schedule('lunch', 'lunch4', 'Lunch A'),
			schedule('am', 'recess', 'AM recess')
		]
	};
}

describe('folderPath', () => {
	it('lists the Folders from the top level down to the one given', () => {
		expect(folderPath(sample().folders, 'lunch4').map((f) => f.id)).toEqual([
			'specials',
			'grade4',
			'lunch4'
		]);
	});
	it('is empty for the top level or a missing Folder', () => {
		expect(folderPath(sample().folders, null)).toEqual([]);
		expect(folderPath(sample().folders, 'gone')).toEqual([]);
	});
});

describe('folderContents', () => {
	it('lists Folders then Schedules directly inside, each by name', () => {
		const data = sample();
		data.folders.push(folder('aaa', null, 'after school'));
		data.schedules.push(schedule('z', null, 'Arrival'));
		const top = folderContents(data, null);
		expect(top.folders.map((f) => f.name)).toEqual(['after school', 'Recess', 'Specials']);
		expect(top.schedules.map((s) => s.name)).toEqual(['Arrival', 'Bell times']);
	});
	it('sorts numbers in names by value', () => {
		const data = sample();
		data.schedules = [schedule('x', null, 'Grade 10'), schedule('y', null, 'Grade 9')];
		expect(folderContents(data, null).schedules.map((s) => s.name)).toEqual([
			'Grade 9',
			'Grade 10'
		]);
	});
	it('treats a Schedule without a Folder as top level', () => {
		const data = sample();
		delete data.schedules[0].folderId;
		expect(folderContents(data, null).schedules.map((s) => s.id)).toEqual(['top']);
	});
});

describe('schedulesInside and countInside', () => {
	it('reaches Schedules in every nested Folder', () => {
		expect(
			schedulesInside(sample(), 'specials')
				.map((s) => s.id)
				.sort()
		).toEqual(['art', 'lunch', 'pe']);
	});
	it('counts nested Folders, Schedules and the Students they apply to', () => {
		expect(countInside(sample(), 'specials')).toEqual({ folders: 2, schedules: 3, students: 2 });
		expect(countInside(sample(), 'lunch4')).toEqual({ folders: 0, schedules: 1, students: 2 });
	});
});

describe('removeFolder', () => {
	it('removes the Folder, the Folders inside it and their Schedules', () => {
		const data = sample();
		removeFolder(data, 'grade4');
		expect(data.folders.map((f) => f.id)).toEqual(['specials', 'recess']);
		expect(data.schedules.map((s) => s.id)).toEqual(['top', 'art', 'am']);
	});
});

describe('canMoveFolder', () => {
	it('allows moving to the top level or an unrelated Folder', () => {
		const { folders } = sample();
		expect(canMoveFolder(folders, 'grade4', null)).toBe(true);
		expect(canMoveFolder(folders, 'grade4', 'recess')).toBe(true);
	});
	it('refuses moving a Folder into itself or a Folder inside it', () => {
		const { folders } = sample();
		expect(canMoveFolder(folders, 'specials', 'specials')).toBe(false);
		expect(canMoveFolder(folders, 'specials', 'lunch4')).toBe(false);
	});
	it('refuses a missing target', () => {
		expect(canMoveFolder(sample().folders, 'grade4', 'gone')).toBe(false);
	});
});

describe('moveItems', () => {
	it('moves Schedules and Folders into the target', () => {
		const data = sample();
		moveItems(data, { scheduleIds: ['top'], folderIds: ['grade4'] }, 'recess');
		expect(data.schedules.find((s) => s.id === 'top')!.folderId).toBe('recess');
		expect(data.folders.find((f) => f.id === 'grade4')!.parentId).toBe('recess');
	});
	it('moves to the top level', () => {
		const data = sample();
		moveItems(data, { scheduleIds: ['lunch'], folderIds: [] }, null);
		expect(data.schedules.find((s) => s.id === 'lunch')!.folderId).toBeNull();
	});
	it('skips a Folder that would end up inside itself', () => {
		const data = sample();
		moveItems(data, { scheduleIds: ['top'], folderIds: ['specials'] }, 'grade4');
		expect(data.folders.find((f) => f.id === 'specials')!.parentId).toBeNull();
		expect(data.schedules.find((s) => s.id === 'top')!.folderId).toBe('grade4');
	});
	it('does nothing when the target is missing', () => {
		const data = sample();
		moveItems(data, { scheduleIds: ['top'], folderIds: [] }, 'gone');
		expect(data.schedules.find((s) => s.id === 'top')!.folderId).toBeNull();
	});
});

describe('repairFolders', () => {
	it('gives older data no Folders and puts every Schedule at the top level', () => {
		const data = sample() as Partial<AppData> as AppData;
		delete (data as Partial<AppData>).folders;
		for (const s of data.schedules) delete s.folderId;
		repairFolders(data);
		expect(data.folders).toEqual([]);
		expect(data.schedules.every((s) => s.folderId === null)).toBe(true);
	});
	it('moves things whose Folder is gone up to the top level', () => {
		const data = sample();
		data.folders = data.folders.filter((f) => f.id !== 'grade4');
		repairFolders(data);
		expect(data.folders.find((f) => f.id === 'lunch4')!.parentId).toBeNull();
		expect(data.schedules.find((s) => s.id === 'pe')!.folderId).toBeNull();
	});
	it('breaks a cycle by moving one of its Folders to the top level', () => {
		const data = sample();
		data.folders.find((f) => f.id === 'specials')!.parentId = 'lunch4';
		repairFolders(data);
		expect(folderPath(data.folders, 'lunch4').length).toBeGreaterThan(0);
		expect(data.folders.some((f) => f.parentId === null && f.id !== 'recess')).toBe(true);
	});
});

describe('nextFolderColor', () => {
	it('picks the first palette color no Folder uses yet', () => {
		expect(nextFolderColor([])).toBe(PALETTE[0]);
		expect(nextFolderColor([folder('x', null)])).toBe(PALETTE[1]);
	});
});
