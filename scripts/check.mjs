#!/usr/bin/env node
// Checks the marketplace before it ships: every listed plugin exists and its manifest agrees, and
// every skill has a name and description. Run: node scripts/check.mjs. Exits 1 on any problem.
// What may not ship at all (private words, personal details) is agent-check private, run by CI.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const problems = []
const fail = (file, msg) => problems.push(`${relative(root, file)}: ${msg}`)
const json = (file) => {
	try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { fail(file, `not valid JSON (${e.message})`) }
}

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
	}
}
const listed = new Set((market?.plugins ?? []).map((p) => p.source.replace(/^\.\//, '')))
for (const name of readdirSync(join(root, 'plugins')))
	if (!listed.has(`plugins/${name}`)) fail(join(root, 'plugins', name), 'is not listed in marketplace.json')

if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s).`); process.exit(1) }
console.log(`OK: ${market.plugins.length} plugin(s) checked.`)
