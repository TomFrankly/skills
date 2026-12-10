// A CSS size written into script, a magic number CSS should own: the `css-size-in-js` lint.

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length
const blank = (s) => s.replace(/[^\n]/g, ' ')
const STRING = /\/\*[\s\S]*?\*\/|(?<![:\w])\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g
/** A non-zero px length written out, not one worked out (`${delta}px`) or a fallback in var(). */
const PX = /(?<![\w.$}-])(?<!var\([^)]*)[1-9][\d.]*px\b|(?<![\w.$}-])0?\.\d+px\b/
/** Tests, and code that writes CSS: generated tokens and the build that writes them. */
const EXEMPT = /\.(?:test|spec)\.|(?:^|\/)(?:tests?|e2e|fixtures?|__tests__|__fixtures__|generated|build)\//
/** `css-size-in-js-ok: <reason>`, or the short `size-ok`. */
const SIZE_OK = /(?:css-size-in-js|size)-ok:\s*\S/

/** Each px length in a script's strings, in .ts/.js and a Svelte file's <script>. */
export function cssSizesInJs(rel, text) {
	if (EXEMPT.test(rel) || /\.d\.ts$/.test(rel)) return []
	let code = ''
	if (/\.(?:[cm]?[tj]sx?)$/.test(rel)) code = text
	else if (/\.(?:svelte|vue)$/.test(rel)) code = text.replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)|[\s\S]/g, (m, open, body) => (body == null ? blank(m) : blank(open) + body + blank('</script>')))
	else return []
	const lines = text.split('\n')
	const found = []
	for (const m of code.matchAll(STRING)) {
		if (m[0].startsWith('/')) continue
		// A Tailwind arbitrary value (`p-[3px]`) is already CSS, in a class.
		const px = PX.exec(m[0].replace(/\$\{[^}]*\}|\[[^\]\s]*\]/g, blank))
		if (!px) continue
		const line = lineAt(text, m.index + px.index)
		if ([0, 1, 2, 3].some((back) => SIZE_OK.test(lines[line - 1 - back] ?? ''))) continue
		found.push({ line, what: `${px[0]} in ${m[0].slice(0, 60)}` })
	}
	return found
}
