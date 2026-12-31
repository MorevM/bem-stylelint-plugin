import assert from 'node:assert/strict';
import stylelint from 'stylelint';

const ruleName = '@morev/bem/order';
const options = {
	code: '.card { color: red; --accent: blue; }',
	codeFilename: 'card.css',
	config: {
		plugins: ['@morev/bem-stylelint-plugin'],
		rules: { [ruleName]: true },
	},
};

const linted = await stylelint.lint({ ...options, fix: false });
const { warnings } = linted.results[0];
assert.equal(warnings.length, 1);
assert.equal(warnings[0].rule, ruleName);
assert.equal(warnings[0].text, 'Expected "--accent" to come before "color". (@morev/bem/order)');

const fixed = await stylelint.lint({ ...options, fix: true });
assert.deepEqual(fixed.results[0].warnings, []);
assert.equal(fixed.code, '.card { --accent: blue; color: red; }');

// Stylelint 16 and 17 report remaining warnings without a second lint pass.
const detached = {
	codeFilename: 'card.scss',
	config: {
		plugins: ['@morev/bem-stylelint-plugin'],
		rules: { '@morev/bem/no-detached-entities': [true, { autofix: { enabled: true } }] },
	},
};
const wrapped = await stylelint.lint({
	...detached,
	fix: true,
	code: `.card {
	&__title:hover {}
	&__title:focus {}
	&__caption {}
	&__title {}
	&--large {}
	.muted {}
	&--large:hover {}
}`,
});
const fresh = await stylelint.lint({ ...detached, code: wrapped.code });
assert.equal(wrapped.results[0].warnings.length, 1);
assert.equal(wrapped.results[0].warnings[0].line, 9);
assert.deepEqual(wrapped.results[0].warnings, fresh.results[0].warnings);
