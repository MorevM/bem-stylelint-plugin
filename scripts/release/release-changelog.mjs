import { readFileSync, writeFileSync } from 'node:fs';
import { formatDate } from '@morev/utils';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { Plugin } from 'release-it';

const changelogPath = 'CHANGELOG.md';

// Use Markdown positions so headings in code examples stay inside the release notes.
export function getChangelogEntry(markdown, version = 'Unreleased') {
	const { children } = fromMarkdown(markdown);
	const headings = children.filter((node) => node.type === 'heading' && node.depth === 2);
	const matches = headings.filter((heading) => {
		const [title] = heading.children;
		return (title?.type === 'link' ? title.children[0]?.value : title?.value) === version;
	});

	if (matches.length !== 1) throw new Error(`Expected exactly one "${version}" section in ${changelogPath}.`);
	const [heading] = matches;
	const next = headings[headings.indexOf(heading) + 1];
	const content = children.slice(children.indexOf(heading) + 1, next ? children.indexOf(next) : children.length);
	if (content.every((node) => node.type === 'heading' || (node.type === 'html' && node.value.startsWith('<!--')))) {
		throw new Error(`Add release notes to the "${version}" section in ${changelogPath}.`);
	}

	const { start, end } = heading.position;
	const notes = markdown.slice(end.offset, next?.position.start.offset).trim();
	return { start: start.offset, end: end.offset, notes };
}

export default class ReleaseChangelog extends Plugin {
	getChangelog(latestVersion) {
		const markdown = readFileSync(changelogPath, 'utf8');
		return getChangelogEntry(markdown, this.config.isIncrement ? 'Unreleased' : latestVersion).notes;
	}

	beforeRelease() {
		if (!this.config.isIncrement || this.config.isDryRun) return;

		const { version, latestTag, tagName } = this.config.getContext();
		const { repository } = JSON.parse(readFileSync('package.json', 'utf8'));
		const markdown = readFileSync(changelogPath, 'utf8');
		const { start, end } = getChangelogEntry(markdown);
		const url = latestTag
			? `${repository.url}/compare/${latestTag}...${tagName}`
			: `${repository.url}/releases/tag/${tagName}`;
		const heading = `## [${version}](${url}) (${formatDate('yyyy-MM-dd', new Date())})`;
		writeFileSync(changelogPath, markdown.slice(0, start) + heading + markdown.slice(end));
	}
}
