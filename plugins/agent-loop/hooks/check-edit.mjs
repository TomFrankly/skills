#!/usr/bin/env node
/**
 * Claude Code PostToolUse hook: after an Edit or Write, tell the agent what the edit added to the
 * file (findings it didn't have at HEAD). Errors block; warnings advise. Silent when there is
 * nothing new, when the file isn't one the lints read, or when anything goes wrong: a hook must
 * never get in the way.
 *
 * Exit 2 with the findings on stderr is how a hook hands text back to the agent.
 */
import { dirname, resolve } from 'node:path'
import { check, lintById } from '../check/src/run.mjs'

let input = ''
process.stdin.on('data', (chunk) => (input += chunk))
process.stdin.on('end', () => {
	try {
		const file = JSON.parse(input)?.tool_input?.file_path
		if (!file) return
		const r = check(dirname(resolve(file)), { files: [resolve(file)], changed: 'HEAD' })
		const found = [...r.errors, ...r.warnings]
		if (!found.length) return
		const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
		const text = [
			`agent-check: this edit added ${n(r.errors.length, 'error')} and ${n(r.warnings.length, 'warning')}.`,
			...found.map((f) => `  ${f.file}:${f.line}  ${f.level === 'warn' ? 'warn  ' : ''}${f.lint}  ${f.what}`),
			...[...new Set(found.map((f) => f.lint))].map((id) => `  ${id}: ${lintById.get(id).fix}`),
		].join('\n')
		if (r.errors.length) {
			console.error(text)
			process.exitCode = 2
		} else console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } }))
	} catch {
		// Not a git repo, a file outside it, bad input: say nothing.
	}
})
