// Code says what is true, not how it got there: the comment-history and long-comment lints.

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length
const blank = (s) => s.replace(/[^\n]/g, ' ')

/** A comment, a string or a regex literal, in source order, so quotes inside a comment don't count. */
const CODE = /\/\*[\s\S]*?\*\/|(?<![:\w])\/\/[^\n]*|(?<=(?:^|[=(,:!&|?{};[]|\breturn)\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g

/** Each comment in a stretch of script or CSS: `{ at, text }`, offsets into the whole file. */
function scanCode(code, at, css) {
	const out = []
	const re = css ? /\/\*[\s\S]*?\*\//g : CODE
	for (const m of code.matchAll(re)) if (m[0].startsWith('/*') || m[0].startsWith('//')) out.push({ at: at + m.index, text: m[0] })
	return out
}

/** Every comment as `{ line, lines, text, top }`: `lines` with words, `top` if it opens the file; adjacent `//` lines are one block. */
export function comments(rel, text) {
	let raw = []
	if (/\.css$/.test(rel)) raw = scanCode(text, 0, true)
	else if (/\.(?:svelte|vue|html)$/.test(rel)) {
		let markup = text
		for (const tag of ['script', 'style'])
			markup = markup.replace(new RegExp(`(<${tag}[^>]*>)([\\s\\S]*?)(</${tag}>)`, 'g'), (m, open, body, _close, at) => {
				raw.push(...scanCode(body, at + open.length, tag === 'style'))
				return blank(m)
			})
		for (const m of markup.matchAll(/<!--[\s\S]*?-->/g)) raw.push({ at: m.index, text: m[0] })
	} else if (/\.(?:[cm]?[tj]sx?|scss)$/.test(rel)) raw = scanCode(text, 0, false)
	raw.sort((a, b) => a.at - b.at)
	const blocks = []
	for (const c of raw) {
		const line = lineAt(text, c.at)
		const lines = c.text.split('\n').length
		const last = blocks.at(-1)
		const alone = text.slice(text.lastIndexOf('\n', c.at - 1) + 1, c.at).trim() === ''
		if (last && c.text.startsWith('//') && last.text.startsWith('//') && last.alone && alone && last.line + last.span === line) {
			last.span += 1
			last.text += '\n' + c.text
		} else blocks.push({ line, span: lines, text: c.text, alone, top: !text.slice(0, c.at).trim() })
	}
	return blocks.map(({ line, text, top }) => ({ line, lines: text.split('\n').filter((l) => /\w/.test(l)).length, text, top }))
}

/** A bare `#N`: not a URL fragment, a selector, a version or a section number (`#1.4.3`). */
const HASH_NUMBER = /(?<![\w&#/])#(\d+)(?![\w-]|\.\d)/g
/** Words that make `#N` a count or a place in a list ("Step #2", "the #1 cause", "SC #1.4.3"). */
const ORDINAL_BEFORE = /\b(?:step|steps|the|no|number|rank|item|page|line|option|rule|sc|wcag|level|round|part|phase)\s*$/i
/** Words that make a 3- or 4-digit `#N` an issue rather than a color. */
const ISSUE_BEFORE = /(?:\b(?:issues?|prs?|pull|fix(?:es|ed)?|close[sd]?|resolve[sd]?|see|in|from|per)\s*|\(\s*)$/i
const ISSUE_WORD = /\b(?:[Ii]ssue|PR|[Pp]ull request)s?\s+#?\d+\b|\bGH-\d+\b/g
/** A link to an issue or PR, or `owner/repo#N`: flagged when it is the checked repo's own. */
const LINK = /\bgithub\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/\d+|(?<![\w/])([\w.-]+\/[\w.-]+)#\d+\b/g
/** A history cue: "…, not N" is a correction only beside one of these. */
const HISTORY_CUE = /\b(?:was|were|used to|previously|formerly|fix(?:e[sd])?|changed|regress\w*|bug)\b/i
/** "…, not N" keeps an old value; "not N times" is a count, not a correction. */
const NOT_NUMBER = /[,(;—–]\s*not\s+(?:the\s+)?\d+(?:\.\d+)?(?:px|rem|em|ms|s|%|:1)?(?![\w-]|\.\d)(?!\s+times\b)/gi
const OLD_BEHAVIOR = /\b(?:used to be|was previously|formerly)\b/gi

/** Every reference to an issue or PR in `said`, and every old value kept beside the new one. */
function historyHits(said, repo) {
	const hits = []
	for (const m of said.matchAll(HASH_NUMBER)) {
		const before = said.slice(0, m.index)
		const digits = m[1]
		if (ORDINAL_BEFORE.test(before) || digits.startsWith('0') || digits.length > 5) continue
		if (digits.length >= 3 && digits.length <= 4 && !ISSUE_BEFORE.test(before)) continue
		hits.push(m)
	}
	hits.push(...said.matchAll(ISSUE_WORD), ...said.matchAll(OLD_BEHAVIOR))
	for (const m of said.matchAll(LINK)) if (repo && (m[1] ?? m[2]).toLowerCase() === repo.toLowerCase()) hits.push(m)
	if (HISTORY_CUE.test(said)) hits.push(...said.matchAll(NOT_NUMBER))
	return hits.sort((a, b) => a.index - b.index)
}
/** `comment-history-ok: <reason>`, or the short `history-ok`. */
const HISTORY_OK = /(?:comment-)?history-ok:\s*\S/
const TEST_FILE = /\.(?:test|spec)\.(?:svelte\.)?[cm]?[tj]sx?$/
const TEST_NAME = /^[\t ]*(?:it|test|describe)(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gm

const escaped = (lines, line) => [0, 1, 2, 3].some((back) => HISTORY_OK.test(lines[line - 1 - back] ?? ''))

/**
 * A comment or a test name that cites an issue or PR, or keeps the old wrong value.
 * `repo` (`owner/name`) also flags links and `owner/name#N` that point at the repo itself.
 */
export function historyComments(rel, text, { repo } = {}) {
	const lines = text.split('\n')
	const found = []
	const look = (line, said) => {
		if (HISTORY_OK.test(said)) return
		const kind = said.startsWith('/') || said.startsWith('<!--') ? 'comment' : 'test name'
		const byLine = new Map()
		for (const hit of historyHits(said, repo)) {
			const at = line + said.slice(0, hit.index).split('\n').length - 1
			if (!escaped(lines, at)) byLine.set(at, [...(byLine.get(at) ?? []), `"${hit[0].trim()}"`])
		}
		for (const [at, hits] of byLine) found.push({ line: at, what: `${hits.join(', ')} in a ${kind}` })
	}
	for (const c of comments(rel, text)) look(c.line, c.text)
	if (TEST_FILE.test(rel)) for (const m of text.matchAll(TEST_NAME)) look(lineAt(text, m.index), m[2])
	return found.sort((a, b) => a.line - b.line)
}

/** A comment with more lines of text than this is reported. */
export const LONG_COMMENT_LINES = 3
const LONG_OK = /long-comment-ok:\s*\S/
/** Its first words, not its length, name it, so `--changed` skips an old comment that was only edited. */
const firstWords = (text) => (/\w[^\n]*/.exec(text)?.[0] ?? '').replace(/\s*(?:\*\/|-->)\s*$/, '').slice(0, 40)

/** A module's or an API's doc: the comment that opens the file, or a `/**` block. */
const isDoc = (c) => c.top || c.text.startsWith('/**')

/** A comment block that runs past LONG_COMMENT_LINES lines. */
export function longComments(rel, text) {
	return comments(rel, text)
		.filter((c) => c.lines > LONG_COMMENT_LINES && !LONG_OK.test(c.text) && !isDoc(c))
		.map((c) => ({ line: c.line, what: `long comment: "${firstWords(c.text)}"` }))
}
