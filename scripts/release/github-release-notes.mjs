import { readFileSync } from 'node:fs';
import { getChangelogEntry } from './release-changelog.mjs';

const version = process.env.GITHUB_REF_NAME.replace(/^v/u, '');
const { notes } = getChangelogEntry(readFileSync('CHANGELOG.md', 'utf8'), version);
process.stdout.write(notes);
