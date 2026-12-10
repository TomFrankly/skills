// What must never reach a public repo, its commits, or its issue and PR text: private words, and
// personal paths, hosts, addresses and tokens. A finding names where it is, never what it matched,
// because CI logs on a public repo are public too.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Personal details, by kind. Add a pattern when a new kind turns up. */
export const PERSONAL = [
	[/\/Users\/[a-z]/i, 'a macOS home path'],
	[/\/home\/[a-z]/i, 'a Linux home path'],
	[/~\/(?:Documents|Desktop|Downloads|Library|\.config)\//, "a path into someone's home folder"],
	[/\.ts\.net\b/, 'a Tailscale host name'],
	[/\b[\w.+-]+@(?!example\.|users\.noreply\.github\.com\b|anthropic\.com\b)(?:[\w-]+\.)+[a-z]{2,}\b/i, 'an email address'],
	[/\b(?:ghp_|gho_|github_pat_|sk-ant-|sk-|xox[bp]-|AKIA)(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{16,}/, 'a token'],
]

/**
 * The private words, one regex each: from PRIVATE_TERMS (a CI secret), else the file PRIVATE_TERMS_FILE
 * names, else $HOME/.config/skills/private-terms.txt. One term per line or comma-separated; # for comments.
 */
export function privateTerms(env = process.env) {
	let raw = env.PRIVATE_TERMS ?? ''
	const file = env.PRIVATE_TERMS_FILE || join(homedir(), '.config/skills/private-terms.txt')
	if (!raw && existsSync(file)) raw = readFileSync(file, 'utf8')
	const terms = raw.split(/[\n,]/).map((t) => t.trim()).filter((t) => t && !t.startsWith('#'))
	return terms.map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'))
}

/** Each line of `text` that leaks something: `{ line, what }`. */
export function scanText(text, terms) {
	const found = []
	text.split('\n').forEach((line, i) => {
		for (const [re, what] of PERSONAL) if (re.test(line)) found.push({ line: i + 1, what })
		if (terms.some((re) => re.test(line))) found.push({ line: i + 1, what: 'a private word' })
	})
	return found
}

const git = (cwd, args) => execFileSync('git', args, { cwd, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
const BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|mp4|mov|webm|m4a|mp3|wav|woff2?|ttf|otf|pdf|zip|gz)$/i
/** Lock files list registry URLs and hashes, not anything a person wrote. */
const SKIP = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/

/**
 * Files where a private word is meant to be, listed in the repo's `.private-ok`, one path per line
 * with a `# reason`: a license's or a manifest's author, say. Personal details are still checked there.
 */
export function privateOk(root) {
	const file = join(root, '.private-ok')
	if (!existsSync(file)) return new Set()
	return new Set(readFileSync(file, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean))
}

/** Every tracked text file in the repo at `root`. */
export function scanFiles(root, terms) {
	const out = []
	const ok = privateOk(root)
	for (const rel of git(root, ['ls-files', '-z']).split('\0').filter(Boolean)) {
		if (BINARY.test(rel) || SKIP.test(rel) || !existsSync(join(root, rel))) continue
		const text = readFileSync(join(root, rel), 'utf8')
		if (text.includes('\0')) continue
		for (const f of scanText(text, ok.has(rel) ? [] : terms)) out.push({ where: `${rel}:${f.line}`, what: f.what })
	}
	return out
}

/** Each commit message in `range` (`all` for the whole history, or `base..head`). */
export function scanCommits(root, range, terms) {
	const out = []
	const log = git(root, ['log', '--format=%H%x00%B%x01', ...(range === 'all' ? [] : [range])])
	for (const entry of log.split('\x01')) {
		const [sha, body] = entry.replace(/^\n/, '').split('\0')
		if (!sha || body == null) continue
		for (const f of scanText(body, terms)) out.push({ where: `commit ${sha.slice(0, 12)} message line ${f.line}`, what: f.what })
	}
	return out
}

/** The text a GitHub event carries: an issue's or PR's title and body, a comment, a review. */
export function scanEvent(event, terms) {
	const parts = [
		['issue title', event.issue?.title],
		['issue body', event.issue?.body],
		['pull request title', event.pull_request?.title],
		['pull request body', event.pull_request?.body],
		['comment', event.comment?.body],
		['review', event.review?.body],
	]
	const number = event.issue?.number ?? event.pull_request?.number
	const out = []
	for (const [what, text] of parts)
		if (text) for (const f of scanText(text, terms)) out.push({ where: `#${number} ${what} line ${f.line}`, what: f.what })
	return out
}
