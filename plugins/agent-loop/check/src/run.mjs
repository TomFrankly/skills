// Runs the process lints over a git repo: the whole tree, some files, or only what changed since a revision.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { LINTS, lintById, lintText } from './lints.mjs'
import { keptOutside, outsideRepo, readConfig } from './outside.mjs'

export { LINTS, lintById }

/** The files the lints read. */
const SOURCE = /\.(?:[cm]?[tj]sx?|svelte|vue|html|css|scss)$/
/** Code nobody here writes by hand: installed, built, generated or vendored. */
const NOT_OURS = /(?:^|\/)(?:node_modules|dist|build|vendor|generated|\.svelte-kit|\.next|coverage)\/|\.min\.|\.d\.ts$/

export const inScope = (rel) => SOURCE.test(rel) && !NOT_OURS.test(rel)

const git = (cwd, args) => execFileSync('git', args, { cwd, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
const toRel = (root, path) => relative(root, existsSync(path) ? realpathSync(path) : path).split('\\').join('/')
const nulList = (out) => out.split('\0').filter(Boolean)

/** The top of the git repo holding `dir`. Throws outside one. */
export const repoRoot = (dir) => realpathSync(git(dir, ['rev-parse', '--show-toplevel']).trim())

/** `owner/name` from the origin remote when it is on GitHub, else undefined. */
export function githubRepo(root) {
	try {
		return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(git(root, ['remote', 'get-url', 'origin']).trim())?.[1]
	} catch {
		return undefined
	}
}

/** Tracked and untracked (not ignored) files the lints read. */
function listFiles(root) {
	const tracked = nulList(git(root, ['ls-files', '-z']))
	const untracked = nulList(git(root, ['ls-files', '--others', '--exclude-standard', '-z']))
	return [...new Set([...tracked, ...untracked])].filter((rel) => inScope(rel) && existsSync(join(root, rel)))
}

/** The files changed since `ref` (committed, staged, unstaged and untracked), and each one's text at `ref`; `only` limits git to those paths. */
function changedSince(root, ref, only) {
	const paths = only ? ['--', ...only] : []
	if (only && !only.length) return { rels: [], before: new Map() }
	const tracked = nulList(git(root, ['diff', '--name-only', '-z', '--no-renames', ref, ...paths]))
	const untracked = nulList(git(root, ['ls-files', '--others', '--exclude-standard', '-z', ...paths]))
	const rels = [...new Set([...tracked, ...untracked])].filter((rel) => inScope(rel) && existsSync(join(root, rel)))
	const before = new Map()
	for (const rel of rels) {
		try {
			before.set(rel, git(root, ['show', `${ref}:${rel}`]))
		} catch {
			// New since then: everything in it is new.
		}
	}
	return { rels, before }
}

/** How much of an added file is read for its `outside-repo-ok` note. */
const HEAD_CHARS = 2000

/**
 * The `outside-repo` findings: each file the change since `ref` adds (new, copied, untracked, or
 * moved in from a path the rule doesn't cover) where the repo's settings say none belongs.
 */
function addedOutside(root, ref, config, only) {
	if (only && !only.length) return []
	const paths = only ? ['--', ...only] : []
	const status = nulList(git(root, ['diff', '--name-status', '-z', '-M', ref, ...paths]))
	const rels = nulList(git(root, ['ls-files', '--others', '--exclude-standard', '-z', ...paths]))
	for (let i = 0; i < status.length; i++) {
		const kind = status[i][0]
		if (kind === 'R' || kind === 'C') {
			const [from, to] = [status[++i], status[++i]]
			if (kind === 'C' || !keptOutside(from, config)) rels.push(to)
		} else if (kind === 'A') rels.push(status[++i])
		else i++
	}
	const findings = []
	for (const rel of [...new Set(rels)].sort()) {
		if (!keptOutside(rel, config) || !existsSync(join(root, rel))) continue
		const head = readFileSync(join(root, rel), 'utf8').slice(0, HEAD_CHARS)
		for (const f of outsideRepo(rel, head, config)) findings.push({ file: rel, ...f, lint: 'outside-repo', level: lintById.get('outside-repo').level })
	}
	return findings
}

function lintTexts(texts, options) {
	const findings = []
	for (const [rel, text] of texts) for (const f of lintText(rel, text, options)) findings.push({ file: rel, ...f, level: lintById.get(f.lint).level })
	return findings
}

/** What `now` has that `before` didn't, matched by file, lint and text, so a line that only moved isn't new. */
function added(before, now) {
	const seen = new Map()
	const key = (f) => `${f.file}|${f.lint}|${f.what}`
	for (const f of before) seen.set(key(f), (seen.get(key(f)) ?? 0) + 1)
	return now.filter((f) => {
		const left = seen.get(key(f))
		if (!left) return true
		seen.set(key(f), left - 1)
		return false
	})
}

/**
 * Check the repo holding `dir`.
 *   changed: report only what is new since this revision (and the `diff` lints with it).
 *   files: only these paths.
 */
export function check(dir, { changed, files } = {}) {
	const root = repoRoot(dir)
	const options = { repo: githubRepo(root) }
	const named = files ? files.map((p) => toRel(root, isAbsolute(p) ? p : resolve(dir, p))) : null
	const subset = named ? named.filter(inScope) : null
	const diff = changed ? changedSince(root, changed, subset) : null
	const pool = diff ? diff.rels : listFiles(root)
	const rels = subset ? pool.filter((rel) => subset.includes(rel)) : pool
	const texts = new Map(rels.map((rel) => [rel, readFileSync(join(root, rel), 'utf8')]))
	let findings = lintTexts(texts, options)
	if (diff) findings = added(lintTexts(new Map([...diff.before].filter(([rel]) => texts.has(rel))), options), findings)
	else findings = findings.filter((f) => !lintById.get(f.lint).diff)
	const outside = diff ? readConfig(root).outside : null
	if (outside) findings.push(...addedOutside(root, changed, outside, named))
	const errors = findings.filter((f) => f.level === 'error')
	const warnings = findings.filter((f) => f.level === 'warn')
	return { root, mode: diff ? `new since ${changed}` : subset ? 'the files named' : 'the whole tree', files: rels.length, errors, warnings, ok: !errors.length }
}
