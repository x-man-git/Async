import { describe, expect, it } from 'vitest';
import { buildCombinedSlashInvokeItems } from './composerInvokeMenu';
import type { SlashMenuRowItem } from './composerSlashCommands';

const skills = [
	{ id: 'xlsx', slug: 'xlsx', name: 'Spreadsheet', description: 'Excel' },
	{ id: 'pdf', slug: 'pdf', name: 'PDF', description: 'Docs' },
];

const slashRows: SlashMenuRowItem[] = [
	{
		id: 'builtin:create-skill',
		name: 'create-skill',
		label: '/create-skill',
		description: 'Create a skill',
		source: 'builtin',
		insert: { type: 'chip', chip: 'create-skill' },
	},
	{
		id: 'builtin:create-rule',
		name: 'create-rule',
		label: '/create-rule',
		description: 'Create a rule',
		source: 'builtin',
		insert: { type: 'chip', chip: 'create-rule' },
	},
];

describe('buildCombinedSlashInvokeItems', () => {
	it('orders skills before slash commands', () => {
		const items = buildCombinedSlashInvokeItems(skills, slashRows, '');
		expect(items.map((it) => it.id)).toEqual([
			'skill:xlsx',
			'skill:pdf',
			'cmd:builtin:create-skill',
			'cmd:builtin:create-rule',
		]);
		expect(items.every((it, i) => (i < 2 ? it.kind === 'skill' : it.kind === 'command'))).toBe(true);
	});

	it('filters skills by query; slash rows are pre-filtered by the caller', () => {
		const createOnly = buildCombinedSlashInvokeItems(skills, slashRows, 'create');
		expect(createOnly.map((it) => it.id)).toEqual([
			'cmd:builtin:create-skill',
			'cmd:builtin:create-rule',
		]);
		const pdfOnly = buildCombinedSlashInvokeItems(skills, [], 'pdf');
		expect(pdfOnly.map((it) => it.id)).toEqual(['skill:pdf']);
	});
});
