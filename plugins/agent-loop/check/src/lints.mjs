// The process lints: rules about how code is written that hold in any repo, whatever its stack.
import { historyComments, longComments } from './comments.mjs'
import { OUTSIDE_DEFAULTS } from './outside.mjs'
import { cssSizesInJs } from './sizes.mjs'

/**
 * `level`: an error fails a run; a warning reports only.
 * `diff`: reported only for what a change adds (`--changed`), never over the whole tree.
 * `ok`: the comment that marks a real exception, with its reason: always `<id>-ok`.
 * `paths`: judges where a file is, not its text, and only a file the change adds.
 * `setup`: for a lint that is off until a repo turns it on, how to.
 */
export const LINTS = [
	{
		id: 'comment-history',
		level: 'error',
		ok: 'comment-history-ok',
		title: 'Code says what is true, not how it got there',
		why: "A comment or test name that cites an issue, a PR or the old wrong value tells the story of a mistake. It goes stale, and the next reader has to work out what is true now. The story belongs in the issue, the PR and the commit message, where `git blame` leads from any line.",
		fix: "State the invariant, not the mistake: drop the issue or PR number and the old wrong value from the comment or test name, and keep the one-line why. Another project's issue (an upstream bug the code works around) is linked in full. A real exception (quoting an outside spec's numbering) takes a `comment-history-ok: <reason>` comment.",
		// css-size-in-js-ok: the example is CSS quoted as text, not a size the script sets
		bad: { file: 'heading.css', text: "/* Fixes #32: the heading was 12px too tall and covered the next row, so it's 28px, not 40. */\n.heading {\n\theight: 28px;\n}" },
		good: { file: 'heading.css', text: '/* One row tall, so it never covers the row below. */\n.heading {\n\theight: var(--row-h);\n}' },
	},
	{
		id: 'long-comment',
		level: 'warn',
		diff: true,
		ok: 'long-comment-ok',
		title: 'A comment is one line of why',
		why: 'A long comment usually restates the code or tells its history, and it drifts out of date when the code changes. A test or a name keeps the same knowledge true.',
		fix: "Say the non-obvious why in a line; don't restate the code or tell its story. A longer block is for a module's or an API's doc (the comment that opens the file, or a `/**` block). A real exception takes `long-comment-ok: <reason>` in the comment.",
		bad: { file: 'list.ts', text: "import { rowHeight } from './rows'\n\n// The heading used to sit over the first row when the list scrolled.\n// We tried z-index first, but the hover fill still bled through.\n// Then we measured the row, which was slow on long lists.\n// Now the heading takes the row's height, which fixes it.\nexport const headingHeight = rowHeight" },
		good: { file: 'list.ts', text: "import { rowHeight } from './rows'\n\n// One row tall, so it never covers the row below.\nexport const headingHeight = rowHeight" },
	},
	{
		id: 'css-size-in-js',
		level: 'warn',
		diff: true,
		ok: 'css-size-in-js-ok',
		title: 'Sizes live in CSS, not in script',
		why: 'A px size in script is a second source of truth for the layout. When the CSS changes, the script still uses the old number.',
		fix: "Don't write a px size into a script string: read it from the layout (getBoundingClientRect, getComputedStyle) or a custom property, or set a class and size it in CSS. A real exception takes a `css-size-in-js-ok: <reason>` comment.",
		bad: { file: 'peek.ts', text: "export function openPeek(pane: HTMLElement) {\n\tpane.style.width = '360px'\n}" },
		good: { file: 'peek.ts', text: "export function openPeek(pane: HTMLElement) {\n\tpane.classList.add('peek-open')\n}" },
	},
	{
		id: 'outside-repo',
		level: 'error',
		diff: true,
		paths: true,
		ok: 'outside-repo-ok',
		title: 'Design galleries and planning files live outside the repo',
		why: "A gallery or a plan is working material for one decision. In the repo it ships to everyone who clones it, goes stale once the decision is made, and in a public repo publishes drafts nobody meant to publish. A .gitignore line doesn't stop a forced add.",
		fix: "Move the file out of the repo, to the place the finding names, and make the next one there. If it is the product's own (a doc the repo ships, a source folder that happens to be named design), add its path to `allow` in agent-check.json, or put `outside-repo-ok: <reason>` in the file's first lines.",
		setup: 'Off until the repo turns it on in agent-check.json at its top:\n\n{ "outside-repo": true }\n\nOr, with any of these settings:\n\n{ "outside-repo": { "where": "the sibling folder <repo>-design", "add": ["mockups/"], "remove": ["/TODO.md"], "allow": ["/docs/"] } }\n\n`where` is printed with each finding. Patterns read as .gitignore\'s do, without regard to case. The defaults:\n' + OUTSIDE_DEFAULTS.join('  '),
		bad: { file: 'design/menu-gallery/index.html', text: '<!doctype html>\n<title>Menu options</title>' },
		good: { file: '../my-app-design/menu-gallery/index.html', text: '<!doctype html>\n<title>Menu options</title>' },
	},
]

export const lintById = new Map(LINTS.map((lint) => [lint.id, lint]))

/** Every finding in one file's text (the `paths` lints aside): `{ line, lint, what }`. `repo` (`owner/name`) lets comment-history catch the repo's own issue links. */
export function lintText(rel, text, { repo } = {}) {
	const tag = (lint, found) => found.map((f) => ({ line: f.line, lint, what: f.what }))
	return [
		...tag('comment-history', historyComments(rel, text, { repo })),
		...tag('long-comment', longComments(rel, text)),
		...tag('css-size-in-js', cssSizesInJs(rel, text)),
	].sort((a, b) => a.line - b.line)
}
