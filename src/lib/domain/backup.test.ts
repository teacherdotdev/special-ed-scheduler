import { describe, expect, it } from 'vitest';
import { buildBackup, isBackup, parseBackup } from './backup';
import { newProperty } from './options';
import type { AppData } from './types';

const data: AppData = {
	properties: [{ ...newProperty('p1', 'Grade', 'select'), options: ['K'] }],
	students: [{ id: 's1', name: 'Ava', values: { p1: 'K' } }],
	schedules: [
		{
			id: 'r',
			name: 'Recess',
			audience: { kind: 'everyone', conditions: [] },
			windows: [],
			folderId: 'f'
		}
	],
	folders: [{ id: 'f', name: 'Specials', color: '#30a46c', parentId: null }],
	sessions: [
		{
			id: 'x1',
			startDay: 0,
			endDay: 0,
			start: 540,
			end: 570,
			studentIds: ['s1'],
			providerIds: [],
			title: '',
			notes: 'Articulation'
		}
	],
	providers: [
		{
			id: 'p',
			name: 'Elliot',
			color: '#d34247',
			icon: 'user',
			minutesPeriod: 'month',
			assigned: ['s1'],
			requiredMinutes: { s1: 120 },
			markedScheduled: ['s1']
		}
	],
	meId: 'p',
	views: { roster: { order: ['p1'], hidden: ['providers'] } }
};

describe('backup', () => {
	it('puts every Student on every Caseload in a backup from before Caseloads', () => {
		const old = JSON.parse(JSON.stringify(buildBackup(data)));
		delete old.data.providers[0].assigned;
		delete old.data.views;
		const parsed = parseBackup(old);
		expect(parsed.providers[0]).toMatchObject({ assigned: ['s1'], requiredMinutes: { s1: 120 } });
		expect(parsed.views).toEqual({});
	});

	it('round-trips everything, Sessions and ids included', () => {
		const file = JSON.parse(JSON.stringify(buildBackup(data)));
		expect(isBackup(file)).toBe(true);
		expect(parseBackup(file)).toEqual(data);
	});

	it('gives an older backup no Providers and nobody named', () => {
		const old = JSON.parse(JSON.stringify(buildBackup(data)));
		delete old.data.providers;
		delete old.data.meId;
		for (const s of old.data.sessions) delete s.providerIds;
		const parsed = parseBackup(old);
		expect(parsed.providers).toEqual([]);
		expect(parsed.meId).toBeNull();
		expect(parsed.sessions[0].providerIds).toEqual([]);
	});

	it('gives an older backup no Folders, with every Schedule at the top level', () => {
		const old = JSON.parse(JSON.stringify(buildBackup(data)));
		delete old.data.folders;
		for (const s of old.data.schedules) delete s.folderId;
		const parsed = parseBackup(old);
		expect(parsed.folders).toEqual([]);
		expect(parsed.schedules[0].folderId).toBeNull();
	});

	it('rejects transfer files and incomplete backups', () => {
		expect(() => parseBackup({ app: 'service-scheduler', version: 1, properties: [] })).toThrow();
		expect(() =>
			parseBackup({ app: 'service-scheduler', kind: 'backup', version: 1, data: { students: [] } })
		).toThrow('missing');
	});
});
