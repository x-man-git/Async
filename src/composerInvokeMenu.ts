import type { SkillInvokeMenuItem } from './composerSkillInvocations';
import { filterSkillInvokeMenuItems } from './composerSkillInvocations';
import type { SlashMenuRowItem } from './composerSlashCommands';

/** Combined caret menu row for `/` (skills + slash commands). */
export type ComposerInvokeMenuItem =
	| {
			kind: 'skill';
			id: string;
			/** Display query fragment after `./` for highlight matching. */
			matchText: string;
			description: string;
			skill: SkillInvokeMenuItem;
	  }
	| {
			kind: 'command';
			id: string;
			matchText: string;
			description: string;
			command: SlashMenuRowItem;
	  };

/**
 * Build the combined `/` menu: skills first (same priority as the old dual-menu
 * keyboard preference), then slash commands. Both lists are filtered by `query`.
 */
export function buildCombinedSlashInvokeItems(
	skills: SkillInvokeMenuItem[],
	slashItems: SlashMenuRowItem[],
	query: string
): ComposerInvokeMenuItem[] {
	const skillRows: ComposerInvokeMenuItem[] = filterSkillInvokeMenuItems(skills, query).map((skill) => ({
		kind: 'skill',
		id: `skill:${skill.id}`,
		matchText: skill.slug,
		description: skill.description || skill.name,
		skill,
	}));
	const commandRows: ComposerInvokeMenuItem[] = slashItems.map((command) => ({
		kind: 'command',
		id: `cmd:${command.id}`,
		matchText: command.name,
		description: command.description,
		command,
	}));
	return [...skillRows, ...commandRows];
}
