import { describe, expect, it } from 'vitest';
import { stripIndent } from '@morev/utils';
import { getChangelogEntry } from './release-changelog.mjs';

describe('Release notes', () => {
	it('Keeps Markdown examples and identifies only the Unreleased heading for replacement', () => {
		const notes = stripIndent(`
			### Features

			* Add an option.

			~~~md
			## Example
			~~~
		`).trim();
		const markdown = `# Changelog\n\n## Unreleased\n\n${notes}\n\n## [1.0.0](url)\n\nPrevious release.`;
		const entry = getChangelogEntry(markdown);

		expect(entry.notes).toBe(notes);
		expect(markdown.slice(entry.start, entry.end)).toBe('## Unreleased');
	});

	it('Selects the exact tagged version even when newer entries precede it', () => {
		const markdown = stripIndent(`
			## Unreleased
			Upcoming.

			## [1.1.0](url) (2026-12-01)
			Stable.

			## [1.1.0-rc.1](url) (2026-11-30)
			Preview.
		`);

		expect(getChangelogEntry(markdown, '1.1.0').notes).toBe('Stable.');
		expect(getChangelogEntry(markdown, '1.1.0-rc.1').notes).toBe('Preview.');
		expect(() => getChangelogEntry(markdown, '1.1.1')).toThrow('1.1.1');
	});

	it.each([
		['missing', '## [1.0.0](url)\n\nPrevious release.'],
		['duplicate', '## Unreleased\n\nFirst.\n\n## Unreleased\n\nSecond.'],
		['empty', '## Unreleased\n\n## [1.0.0](url)\n\nPrevious release.'],
		['placeholder-only', '## Unreleased\n\n### Features\n\n<!-- Add notes here -->'],
	])('Rejects a %s Unreleased section', (_, markdown) => {
		expect(() => getChangelogEntry(markdown)).toThrow('Unreleased');
	});
});
