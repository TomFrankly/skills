#!/usr/bin/env node
/**
 * agent-check: the process lints, over any git repo. No install, no dependencies.
 *
 *   agent-check [dir]                    the whole tree (errors only: the diff lints need a change)
 *   agent-check --changed [rev]          only what is new since rev (default HEAD), with warnings
 *   agent-check --files a.ts b.svelte    only these files
 *   agent-check --annotate               also print GitHub Actions annotations
 *   agent-check --json                   the report as JSON
 *   agent-check lints                    list the lints
 *   agent-check explain <lint>           a lint's rule, why, fix and example
 *   agent-check doctor [dir]             how far the repo is wired into the shared setup
 *   agent-check private [dir]            for a public repo: no private word or personal detail in
 *       [--commits <range>|all]          its files, the commit messages in range,
 *       [--event <file>] [--no-files]    or a GitHub event's issue, PR or comment text.
 *                                        Words come from PRIVATE_TERMS or $HOME/.config/skills/private-terms.txt.
 *
 * A repo's settings are in agent-check.json at its top. `"outside-repo": true` there turns on the
 * lint that keeps design galleries and planning files out of the repo: agent-check explain outside-repo.
 *
 * Exits 0 when nothing fails, 1 when something does, 2 when called wrongly.
 */
import { LINTS, check, lintById, repoRoot } from '../src/run.mjs'
import { doctor } from '../src/doctor.mjs'

const args = process.argv.slice(2)
const usage = (msg) => {
	console.error(`agent-check: ${msg}\nRun with --help for usage.`)
	process.exit(2)
}

if (args.includes('--help') || args.includes('-h')) {
	const { readFileSync } = await import('node:fs')
	console.log(/\/\*\*([\s\S]*?)\*\//.exec(readFileSync(new URL(import.meta.url), 'utf8'))[1].replace(/^ \* ?/gm, '').trim())
	process.exit(0)
}

if (args[0] === 'lints') {
	for (const l of LINTS) console.log(`${l.id.padEnd(16)} ${l.level === 'warn' ? 'warning' : 'error  '}${l.diff ? ' (changes only)' : '               '}  ${l.title}${l.setup ? ' (off until agent-check.json turns it on)' : ''}`)
	process.exit(0)
}

if (args[0] === 'explain') {
	const lint = lintById.get(args[1])
	if (!lint) usage(`no lint named ${JSON.stringify(args[1])}; agent-check lints lists them`)
	const indent = (text) => text.replace(/^/gm, '    ')
	console.log(`${lint.id}: ${lint.title}\n\nWhy\n${indent(lint.why)}\n\nWhat to do\n${indent(lint.fix)}${lint.setup ? `\n\nTurn it on\n${indent(lint.setup)}` : ''}\n\nInstead of (${lint.bad.file})\n${indent(lint.bad.text)}\n\nWrite${lint.good.file === lint.bad.file ? '' : ` (${lint.good.file})`}\n${indent(lint.good.text)}`)
	process.exit(0)
}

if (args[0] === 'doctor') {
	const rest = args.slice(1)
	const unknown = rest.find((a) => a.startsWith('--') && a !== '--offline')
	if (unknown) usage(`unknown option ${unknown}`)
	let results
	try {
		results = doctor(repoRoot(rest.find((a) => !a.startsWith('--')) ?? '.'), { online: !rest.includes('--offline') })
	} catch (e) {
		usage(String(e.message ?? e).split('\n')[0])
	}
	for (const r of results) console.log(`${r.ok === true ? '✓' : r.ok === 'note' ? '!' : '✗'} ${r.what}${r.ok === true ? '' : `\n    ${r.fix}`}`)
	process.exit(results.some((r) => r.ok === false) ? 1 : 0)
}

if (args[0] === 'private') {
	const { privateTerms, scanFiles, scanCommits, scanEvent } = await import('../src/private.mjs')
	const { readFileSync } = await import('node:fs')
	let where = '.', commits = null, event = null, files = true
	const rest = args.slice(1)
	for (let i = 0; i < rest.length; i++) {
		if (rest[i] === '--commits') commits = rest[++i] ?? usage('--commits needs a range or all')
		else if (rest[i] === '--event') event = rest[++i] ?? usage('--event needs a file')
		else if (rest[i] === '--no-files') files = false
		else if (rest[i].startsWith('--')) usage(`unknown option ${rest[i]}`)
		else where = rest[i]
	}
	const terms = privateTerms()
	if (!terms.length) console.log('agent-check private: no private words set (PRIVATE_TERMS or $HOME/.config/skills/private-terms.txt); checking personal details only.')
	let found
	try {
		found = event ? scanEvent(JSON.parse(readFileSync(event, 'utf8')), terms) : []
		if (files || commits) {
			const root = repoRoot(where)
			if (files) found.push(...scanFiles(root, terms))
			if (commits) found.push(...scanCommits(root, commits, terms))
		}
	} catch (e) {
		usage(String(e.message ?? e).split('\n')[0])
	}
	for (const f of found) console.log(`${f.where}: ${f.what}`)
	console.log(`agent-check private: ${found.length ? `${found.length} found` : 'nothing found'}.`)
	process.exit(found.length ? 1 : 0)
}

const opts = {}
let dir = '.'
const flags = new Set()
for (let i = 0; i < args.length; i++) {
	const a = args[i]
	if (a === '--changed') opts.changed = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : 'HEAD'
	else if (a === '--files') {
		opts.files = []
		while (args[i + 1] && !args[i + 1].startsWith('--')) opts.files.push(args[++i])
	} else if (a === '--annotate' || a === '--json') flags.add(a)
	else if (a.startsWith('--')) usage(`unknown option ${a}`)
	else dir = a
}

let report
try {
	report = check(dir, opts)
} catch (e) {
	usage(String(e.message ?? e).split('\n')[0])
}

if (flags.has('--json')) console.log(JSON.stringify(report, null, '\t'))
else {
	const found = [...report.errors, ...report.warnings].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
	let file = null
	for (const f of found) {
		if (f.file !== file) console.log(`\n${(file = f.file)}`)
		console.log(`  ${String(f.line).padStart(5)}  ${f.level === 'warn' ? 'warn  ' : ''}${f.lint}  ${f.what}`)
	}
	const lints = [...new Set(found.map((f) => f.lint))]
	if (lints.length) console.log(`\nWhat to do\n${lints.map((id) => `  ${id}: ${lintById.get(id).fix}`).join('\n')}\n  The rule in full: agent-check explain <lint>`)
	const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
	console.log(`\nagent-check: ${report.mode}, ${n(report.files, 'file')}: ${n(report.errors.length, 'error')}, ${n(report.warnings.length, 'warning')}.`)
}
if (flags.has('--annotate'))
	for (const f of [...report.errors, ...report.warnings]) console.log(`::${f.level === 'warn' ? 'warning' : 'error'} file=${f.file},line=${f.line},title=${f.lint}::${f.what.replace(/[\r\n%]/g, ' ')}. ${lintById.get(f.lint).fix.replace(/[\r\n%]/g, ' ')}`)
process.exit(report.ok ? 0 : 1)
