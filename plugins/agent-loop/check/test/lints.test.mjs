import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { comments, historyComments, longComments, LONG_COMMENT_LINES } from '../src/comments.mjs'
import { cssSizesInJs } from '../src/sizes.mjs'
import { LINTS, lintText } from '../src/lints.mjs'

const history = (rel, text, repo) => historyComments(rel, text, { repo }).map((f) => `${f.line} ${f.what}`)
const sizes = (rel, text) => cssSizesInJs(rel, text).map((f) => `${f.line} ${f.what}`)

describe('comment-history', () => {
	it('flags an issue or PR number in a comment, in every kind of file the lints read', () => {
		assert.deepEqual(history('src/a.ts', '// Keeps the heading off the row below (#32).\nconst a = 1'), ['1 "#32" in a comment'])
		assert.deepEqual(history('src/a.ts', 'const a = 1\n/**\n * Fixes issue 12: the menu closed.\n */'), ['3 "issue 12" in a comment'])
		assert.deepEqual(history('src/A.svelte', '<script>\n\t// PR 33\n</script>\n<!-- #7 -->\n<style>\n\t/* #8 */\n</style>'), ['2 "PR 33" in a comment', '4 "#7" in a comment', '6 "#8" in a comment'])
		assert.deepEqual(history('src/a.scss', '// see #9\n.a { b: c; }'), ['1 "#9" in a comment'])
		assert.deepEqual(history('src/A.tsx', '// #10\nexport const A = () => <div />'), ['1 "#10" in a comment'])
		assert.deepEqual(history('src/A.vue', '<script setup>\n// #11\n</script>'), ['2 "#11" in a comment'])
	})
	it("flags links and owner/name#N to the repo's own issues, not another project's", () => {
		const text = '// github.com/o/r/pull/40\n// o/r#41\n// Works around sveltejs/svelte#1234 (github.com/sveltejs/svelte/issues/99)'
		assert.deepEqual(history('src/a.ts', text, 'o/r'), ['1 "github.com/o/r/pull/40" in a comment', '2 "o/r#41" in a comment'])
		assert.deepEqual(history('src/a.ts', text), [])
	})
	it('reads a 3- or 4-digit #N as a color unless it reads as an issue', () => {
		assert.deepEqual(history('src/a.css', '/* Border #123, fill #1234, dark #242424 */\n.a {}'), [])
		assert.deepEqual(history('src/a.ts', '// Fixes #123, see #1234 and (#456).'), ['1 "#123", "#1234", "#456" in a comment'])
	})
	it('passes numbering that is not an issue', () => {
		assert.deepEqual(history('src/a.ts', '// Step #2: measure. The #1 cause of jank. WCAG SC #1.4.3. https://example.com/page#12'), [])
	})
	it('flags the old behavior, and "…, not N" only beside a history cue', () => {
		assert.deepEqual(history('src/a.ts', '// The pill sits flush (it used to be indented).'), ['1 "used to be" in a comment'])
		assert.deepEqual(history('src/a.css', '/* The gap was too wide: 10px, not 12. */\n.a {}'), ['1 ", not 12" in a comment'])
		assert.deepEqual(history('src/a.ts', '// A 1-based index, not 0.\n// Zero-based (not 1-based).\n// A non-text indicator (3:1), not 12:1 text.'), [])
		assert.deepEqual(history('src/a.ts', '/**\n * An undo step costs what changed, so 200 steps hold each line about once, not 200 times.\n */'), [])
		assert.deepEqual(history('src/a.ts', '// The gap was 10px, not 12\nconst gap = 10'), ['1 ", not 12" in a comment'])
		assert.deepEqual(history('src/a.ts', '// The gap was 12px, not 14px wide.\nconst gap = 12'), ['1 ", not 14px" in a comment'])
		assert.deepEqual(history('src/a.ts', '// The delay was 200ms, not 300ms by default\nconst d = 200'), ['1 ", not 300ms" in a comment'])
	})
	it('flags an issue number in a test name, in tests only', () => {
		assert.deepEqual(history('src/a.test.ts', "it('keeps the heading off the row (#32)', () => {})"), ['1 "#32" in a test name'])
		assert.deepEqual(history('src/a.ts', "const label = 'Issue #32'"), [])
		assert.deepEqual(history('src/a.test.ts', "const cases = [\n\t['test(\"Order #1234\")', 'true'],\n]"), [])
	})
	it('passes strings, regexes and history-ok', () => {
		assert.deepEqual(history('src/a.ts', "// Checked by shape, not `instanceof`.\nconst s = '// #12'\nconst r = /#12/"), [])
		assert.deepEqual(history('src/a.ts', '// history-ok: quotes the spec, whose section is #4\n// Section #4 of the spec.'), [])
	})
	it('fails a run over the whole tree', () => {
		const lint = LINTS.find((l) => l.id === 'comment-history')
		assert.equal(lint.level, 'error')
		assert.ok(!lint.diff)
	})
})

describe('css-size-in-js', () => {
	it('flags a px size written into a script string', () => {
		assert.deepEqual(sizes('src/a.ts', "el.style.height = '26px'\nconst pad = '0 8px'"), ["1 26px in '26px'", "2 8px in '0 8px'"])
		assert.deepEqual(sizes('src/A.svelte', '<script>\n\tconst h = "28px"\n</script>\n<div style="height: 28px"></div>'), ['2 28px in "28px"'])
		assert.deepEqual(sizes('src/A.tsx', "const s = { width: '40px' }"), ["1 40px in '40px'"])
	})
	it('passes worked-out sizes, zero, fallbacks, comments, Tailwind values, tests, generated CSS and size-ok', () => {
		assert.deepEqual(sizes('src/a.ts', "const a = { z: '0px', w: `${d}px`, c: `calc(${m} + ${d}px)`, r: 'var(--radius, 6px)' } // 12px"), [])
		assert.deepEqual(sizes('src/a.test.ts', "const h = '28px'"), [])
		assert.deepEqual(sizes('src/a.ts', "const c = 'rounded-[min(var(--radius-md),10px)] p-[3px]'"), [])
		assert.deepEqual(sizes('packages/tokens/generated/tokens.ts', "export const pill = '9999px'"), [])
		assert.deepEqual(sizes('src/a.ts', "// size-ok: the editor's theme takes only values\nconst h = '28px'"), [])
	})
	it('is a warning, only for what a change adds', () => {
		assert.equal(LINTS.find((l) => l.id === 'css-size-in-js').level, 'warn')
		assert.ok(LINTS.find((l) => l.id === 'css-size-in-js').diff)
	})
})

describe('long-comment', () => {
	const lines = (n, start = '// ') => Array.from({ length: n }, () => `${start}why`).join('\n')
	const block = (n) => `// The module.\nexport const a = 1\n${lines(n)}\nexport const b = 2`
	it('counts the lines of text in a block, line comments on following lines as one', () => {
		assert.deepEqual(comments('src/a.ts', '// one\n// two\nconst a = 1 // three\n// four').map((c) => `${c.line}:${c.lines}`), ['1:2', '3:1', '4:1'])
		assert.deepEqual(longComments('src/a.ts', block(LONG_COMMENT_LINES)), [])
		assert.deepEqual(longComments('src/a.ts', block(LONG_COMMENT_LINES + 1)), [{ line: 3, what: 'long comment: "why"' }])
	})
	it("leaves a module's or an API's doc alone", () => {
		assert.deepEqual(longComments('src/a.ts', `${lines(LONG_COMMENT_LINES + 1)}\nexport const a = 1\n/**\n${lines(LONG_COMMENT_LINES + 1, ' * ')}\n */\nexport const b = 2`), [])
	})
})

describe('every lint', () => {
	for (const lint of LINTS)
		it(`${lint.id}: its example is caught, and its fix passes`, () => {
			assert.ok(lintText(lint.bad.file, lint.bad.text).some((f) => f.lint === lint.id))
			assert.deepEqual(lintText(lint.good.file, lint.good.text).filter((f) => f.lint === lint.id), [])
		})
	for (const lint of LINTS)
		it(`${lint.id}: \`${lint.id}-ok: <reason>\` above a finding silences it`, () => {
			assert.equal(lint.ok, `${lint.id}-ok`)
			const lines = lint.bad.text.split('\n')
			const note = lint.bad.file.endsWith('.css') ? `/* ${lint.ok}: the test's reason */` : `// ${lint.ok}: the test's reason`
			const at = Math.min(...lintText(lint.bad.file, lint.bad.text).filter((f) => f.lint === lint.id).map((f) => f.line))
			lines.splice(at - 1, 0, note)
			assert.deepEqual(lintText(lint.bad.file, lines.join('\n')).filter((f) => f.lint === lint.id), [])
		})
})
