#!/usr/bin/env node
// Checks the marketplace before it ships: every listed plugin exists and its manifest agrees,
// every skill has a name and description, and nothing in a plugin leaks a personal path, host or
// address. Run: node scripts/check.mjs. Exits 1 on any problem.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { homedir } from 'node:os'

const root = new URL('..', import.meta.url).pathname
const problems = []
const fail = (file, msg) => problems.push(`${relative(root, file)}: ${msg}`)
const json = (file) => {
	try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { fail(file, `not valid JSON (${e.message})`) }
}

// Personal details that must never ship in a plugin. Add a pattern when a new kind turns up.
const PERSONAL = [
	[/\/Users\/[a-z]/i, 'an absolute macOS home path'],
	[/\/home\/[a-z]/i, 'an absolute Linux home path'],
	[/~\/(Documents|Desktop|Downloads|Library|\.config)\//, 'a path into someone\'s home folder'],
	[/\.ts\.net\b/, 'a Tailscale host name'],
	[/\b[\w.+-]+@(?!example\.)(?:[\w-]+\.)+[a-z]{2,}\b/i, 'an email address'],
]

// Private words (people's names, unreleased project names) are never written in this repo, since
// the repo is public. They come from the PRIVATE_TERMS environment variable (a CI secret), or a
// file named by PRIVATE_TERMS_FILE, or ~/.config/skills/private-terms.txt: one term per line, #
// for comments. A match reports the file and line, never the term or the line's text.
function privateTerms() {
	let raw = process.env.PRIVATE_TERMS ?? ''
	const file = process.env.PRIVATE_TERMS_FILE || join(homedir(), '.config/skills/private-terms.txt')
	if (!raw && existsSync(file)) raw = readFileSync(file, 'utf8')
	const terms = raw.split(/[\n,]/).map((t) => t.trim()).filter((t) => t && !t.startsWith('#'))
	return terms.map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'))
}
const PRIVATE = privateTerms()
if (!PRIVATE.length) console.warn('No private terms set (PRIVATE_TERMS or ~/.config/skills/private-terms.txt): checking generic patterns only.')

function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name)
		return statSync(p).isDirectory() ? walk(p) : [p]
	})
}

const market = json(join(root, '.claude-plugin/marketplace.json'))
for (const entry of market?.plugins ?? []) {
	const dir = join(root, entry.source)
	const manifest = join(dir, '.claude-plugin/plugin.json')
	if (!existsSync(manifest)) { fail(dir, `listed in marketplace.json but has no .claude-plugin/plugin.json`); continue }
	const plugin = json(manifest)
	if (plugin && plugin.name !== entry.name) fail(manifest, `name "${plugin.name}" doesn't match marketplace.json's "${entry.name}"`)
	if (plugin && !/^\d+\.\d+\.\d+$/.test(plugin.version ?? '')) fail(manifest, 'needs a version like 0.1.0')

	for (const file of walk(dir)) {
		if (file.endsWith('SKILL.md')) {
			const front = readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---/)
			if (!front) fail(file, 'has no frontmatter')
			else for (const key of ['name', 'description'])
				if (!new RegExp(`^${key}: \\S`, 'm').test(front[1])) fail(file, `frontmatter needs "${key}"`)
		}
		if (file.endsWith('plugin.json')) continue
		const lines = readFileSync(file, 'utf8').split('\n')
		lines.forEach((line, i) => {
			for (const [re, what] of PERSONAL) if (re.test(line)) fail(file, `line ${i + 1} has ${what}`)
			if (PRIVATE.some((re) => re.test(line))) fail(file, `line ${i + 1} has a private term`)
		})
	}
}
const listed = new Set((market?.plugins ?? []).map((p) => p.source.replace(/^\.\//, '')))
for (const name of readdirSync(join(root, 'plugins')))
	if (!listed.has(`plugins/${name}`)) fail(join(root, 'plugins', name), 'is not listed in marketplace.json')

if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s).`); process.exit(1) }
console.log(`OK: ${market.plugins.length} plugin(s) checked, ${PRIVATE.length} private term(s).`)
