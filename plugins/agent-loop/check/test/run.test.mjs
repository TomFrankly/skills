import { strict as assert } from 'node:assert'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { check } from '../src/run.mjs'
import { runsGitStash } from '../../hooks/no-git-stash.mjs'

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url))
const CLI = here('../bin/agent-check.mjs')
const EDIT_HOOK = here('../../hooks/check-edit.mjs')
const STASH_HOOK = here('../../hooks/no-git-stash.mjs')

function repo() {
	const root = mkdtempSync(join(tmpdir(), 'agent-check-'))
	const git = (...args) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: root, stdio: 'pipe' })
	mkdirSync(join(root, 'src'))
	return { root, git, write: (rel, text) => writeFileSync(join(root, rel), text) }
}
const long = '// The module.\nexport const a = 1\n// one\n// two\n// three\n// four\nexport const b = 2\n'

describe('a run over a repo', () => {
	const { root, git, write } = repo()
	after(() => rmSync(root, { recursive: true, force: true }))
	write('src/old.ts', '// Fixes #3.\nexport const a = 1\n' + long)
	write('src/sizes.ts', "el.style.width = '12px'\n")
	mkdirSync(join(root, 'node_modules'))
	write('node_modules/x.js', '// #4\n')
	git('init', '-q')
	git('add', '-A')
	git('commit', '-qm', 'start')

	it('over the whole tree, fails on errors and leaves the change-only warnings out', () => {
		const r = check(root)
		assert.deepEqual(r.errors.map((f) => `${f.file}:${f.line} ${f.lint}`), ['src/old.ts:1 comment-history'])
		assert.deepEqual(r.warnings, [])
		assert.equal(r.ok, false)
	})

	it('with --changed, reports only what is new, in changed and new files', () => {
		const clean = check(root, { changed: 'HEAD' })
		assert.equal(clean.files, 0)
		assert.equal(clean.ok, true)
		write('src/old.ts', '// moved down\n// Fixes #3.\nexport const a = 1\n// see #5\n' + long)
		write('src/new.ts', long + "const w = '20px'\n")
		const r = check(root, { changed: 'HEAD' })
		assert.deepEqual(r.errors.map((f) => `${f.file}:${f.line} ${f.lint}`), ['src/old.ts:4 comment-history'])
		assert.deepEqual(r.warnings.map((f) => `${f.file}:${f.line} ${f.lint}`), ['src/new.ts:3 long-comment', 'src/new.ts:8 css-size-in-js'])
	})

	it('the CLI exits 1 on an error and prints annotations', () => {
		const run = spawnSync(process.execPath, [CLI, '--changed', 'HEAD', '--annotate'], { cwd: root, encoding: 'utf8' })
		assert.equal(run.status, 1)
		assert.match(run.stdout, /::error file=src\/old\.ts,line=4,title=comment-history::/)
		assert.match(run.stdout, /::warning file=src\/new\.ts,line=8,title=css-size-in-js::/)
	})

	it('the edit hook hands the agent what its edit added, warnings as advice, and is silent otherwise', () => {
		const run = (file) => spawnSync(process.execPath, [EDIT_HOOK], { input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: file } }), encoding: 'utf8' })
		const edited = run(join(root, 'src/old.ts'))
		assert.equal(edited.status, 2)
		assert.match(edited.stderr, /src\/old\.ts:4 {2}comment-history/)
		assert.doesNotMatch(edited.stderr, /old\.ts:2/)
		const advice = run(join(root, 'src/new.ts'))
		assert.equal(advice.status, 0)
		assert.match(JSON.parse(advice.stdout).hookSpecificOutput.additionalContext, /warn {2}long-comment/)
		write('README.md', '# #6\n')
		assert.deepEqual([run(join(root, 'README.md')).status, run(join(root, 'README.md')).stdout], [0, ''])
		assert.deepEqual([run('/nowhere/at/all.ts').status, run('/nowhere/at/all.ts').stderr], [0, ''])
		assert.equal(check(root, { files: [join(root, 'src/new.ts')], changed: 'HEAD' }).files, 1)
	})
})

describe('outside-repo over a repo', () => {
	const { root, git, write } = repo()
	after(() => rmSync(root, { recursive: true, force: true }))
	const found = () => check(root, { changed: 'HEAD' }).errors.map((f) => `${f.file}:${f.line} ${f.lint}`)
	const turnOn = (value) => write('agent-check.json', JSON.stringify({ 'outside-repo': value }))
	for (const dir of ['design/old-gallery', 'design/menu-gallery', 'docs/menu-gallery', 'mockups']) mkdirSync(join(root, dir), { recursive: true })
	write('src/a.ts', 'export const a = 1\n')
	write('design/old-gallery/index.html', '<title>Old</title>\n')
	git('init', '-q')
	git('add', '-A')
	git('commit', '-qm', 'start')

	it('passes a repo that has not turned it on, whatever the change adds', () => {
		write('design/menu-gallery/index.html', '<title>Menu</title>\n')
		write('PLAN.md', '# Plan\n')
		assert.deepEqual(found(), [])
		write('agent-check.json', '{}')
		assert.deepEqual(found(), [])
	})

	it('fails each gallery or planning file the change adds, untracked, staged or committed', () => {
		turnOn(true)
		assert.deepEqual(found(), ['PLAN.md:1 outside-repo', 'design/menu-gallery/index.html:1 outside-repo'])
		git('add', '-A')
		assert.deepEqual(found(), ['PLAN.md:1 outside-repo', 'design/menu-gallery/index.html:1 outside-repo'])
		git('commit', '-qm', 'add a gallery')
		assert.deepEqual(check(root, { changed: 'HEAD^' }).errors.map((f) => f.file), ['PLAN.md', 'design/menu-gallery/index.html'])
		assert.deepEqual(found(), [])
	})

	it('passes a gallery the base already tracks when it is edited, or moved within what the rule covers', () => {
		write('design/old-gallery/index.html', '<title>Old, edited</title>\n')
		assert.deepEqual(found(), [])
		git('checkout', '-q', 'design/old-gallery/index.html')
		git('mv', 'design/old-gallery', 'design/older-gallery')
		assert.deepEqual(found(), [])
		git('mv', 'src/a.ts', 'design/a.ts')
		assert.deepEqual(found(), ['design/a.ts:1 outside-repo'])
		git('reset', '-q', '--hard', 'HEAD')
	})

	it('leaves the whole tree alone, so the rule can be turned on before a cleanup', () => {
		const r = check(root)
		assert.deepEqual(r.errors, [])
		assert.equal(r.ok, true)
	})

	it('passes an allowed path and a file with outside-repo-ok, and reads added patterns', () => {
		turnOn({ allow: ['/docs/'], add: ['mockups/'], where: 'the sibling folder my-app-design' })
		write('docs/menu-gallery/index.html', '<title>The docs site\'s own gallery</title>\n')
		write('NOTES.md', "<!-- outside-repo-ok: the product's release notes -->\n# Notes\n")
		write('mockups/menu.png', 'png')
		assert.deepEqual(found(), ['mockups/menu.png:1 outside-repo'])
	})

	it('the CLI exits 1, names the file and where such files live, and annotates it', () => {
		const run = spawnSync(process.execPath, [CLI, '--changed', 'HEAD', '--annotate'], { cwd: root, encoding: 'utf8' })
		assert.equal(run.status, 1)
		assert.match(run.stdout, /\nmockups\/menu\.png\n\s+1 {2}outside-repo {2}a design gallery or planning file \(mockups\/\) added to the repo; these live outside it: the sibling folder my-app-design/)
		assert.match(run.stdout, /::error file=mockups\/menu\.png,line=1,title=outside-repo::/)
	})

	it('the edit hook blocks the write that adds one', () => {
		const run = spawnSync(process.execPath, [EDIT_HOOK], { input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(root, 'mockups/menu.png') } }), encoding: 'utf8' })
		assert.equal(run.status, 2)
		assert.match(run.stderr, /mockups\/menu\.png:1 {2}outside-repo/)
		assert.doesNotMatch(run.stderr, /NOTES\.md/)
	})

	it('the CLI exits 2 on settings it cannot read', () => {
		turnOn({ patterns: ['mockups/'] })
		const run = spawnSync(process.execPath, [CLI, '--changed', 'HEAD'], { cwd: root, encoding: 'utf8' })
		assert.equal(run.status, 2)
		assert.match(run.stderr, /agent-check\.json: "outside-repo" has no setting "patterns"/)
	})
})

describe('doctor', () => {
	const { root, git, write } = repo()
	after(() => rmSync(root, { recursive: true, force: true }))
	git('init', '-q')
	const doctor = (...args) => spawnSync(process.execPath, [CLI, 'doctor', ...args], { cwd: root, encoding: 'utf8' })

	it('lists what a bare repo is missing, and exits 1', () => {
		const run = doctor('--offline')
		assert.equal(run.status, 1)
		assert.match(run.stdout, /✗ AGENTS\.md points to the shared rules/)
		assert.match(run.stdout, /✗ CI runs the agent-loop action, pinned by commit/)
	})

	it('passes a repo with every piece wired in', () => {
		const sha = 'a'.repeat(64)
		mkdirSync(join(root, '.claude'))
		mkdirSync(join(root, '.github/workflows'), { recursive: true })
		write('AGENTS.md', 'Follows the agent-loop skill.\n')
		write('CLAUDE.md', '@AGENTS.md\n')
		write('.claude/settings.json', JSON.stringify({ extraKnownMarketplaces: { market: { source: { source: 'github', repo: 'TomFrankly/skills', ref: 'agent-loop-v0.1.0' } } }, enabledPlugins: { 'agent-loop@market': true } }))
		write('.github/workflows/ci.yml', `# \`npm ci\` installs the lock file\nsteps:\n  - run: npm ci --ignore-scripts\n  - uses: TomFrankly/skills/plugins/agent-loop@${sha} # main\n`)
		write('package.json', JSON.stringify({ dependencies: { a: '1.2.3', '@x/ui': 'npm:@y/ui@0.1.0-main.1' } }))
		write('renovate.json', '{ "extends": ["helpers:pinGitHubActionDigests"] }')
		const run = doctor('--offline', root)
		assert.equal(run.status, 0, run.stdout)
		assert.doesNotMatch(run.stdout, /✗/)
	})

	it('fails a settings file that .gitignore keeps out of the repo', () => {
		write('.gitignore', '.claude/\n')
		assert.match(doctor('--offline').stdout, /✗ \.claude\/settings\.json turns on/)
		write('.gitignore', '.claude/*\n!.claude/settings.json\n')
		assert.equal(doctor('--offline').status, 0)
	})

	it('fails an unpinned marketplace, npm ci that runs install scripts, and version ranges', () => {
		const settings = (ref) => write('.claude/settings.json', JSON.stringify({ extraKnownMarketplaces: { market: { source: { source: 'github', repo: 'TomFrankly/skills', ...(ref && { ref }) } } }, enabledPlugins: { 'agent-loop@market': true } }))
		for (const ref of [undefined, 'main']) {
			settings(ref)
			assert.match(doctor('--offline').stdout, /✗ The TomFrankly\/skills marketplace is pinned/)
		}
		settings('agent-loop-v0.1.0')
		write('.github/workflows/ci.yml', `steps:\n  - run: npm ci\n  - uses: TomFrankly/skills/plugins/agent-loop@${'a'.repeat(64)}\n`)
		write('package.json', JSON.stringify({ dependencies: { a: '^1.2.3', b: 'npm:@y/b@next' } }))
		const out = doctor('--offline').stdout
		assert.match(out, /✗ CI installs with npm ci --ignore-scripts/)
		assert.match(out, /✗ Dependencies are pinned to exact versions[\s\S]*Pin a, b /)
	})

	it('refuses an unknown option', () => assert.equal(doctor('--nope').status, 2))
})

describe('agent-check private', () => {
	const { root, git, write } = repo()
	after(() => rmSync(root, { recursive: true, force: true }))
	const env = { ...process.env, PRIVATE_TERMS: 'Zorblax\nquux corp', PRIVATE_TERMS_FILE: '/nowhere' }
	const run = (...args) => spawnSync(process.execPath, [CLI, 'private', ...args], { cwd: root, encoding: 'utf8', env })
	write('src/a.ts', '// fine\nexport const a = 1\n')
	git('init', '-q')
	git('add', '-A')
	git('commit', '-qm', 'start')

	it('passes a clean repo', () => assert.equal(run('--commits', 'all').status, 0))

	it('names the file and line of a private word or a personal detail, never what matched', () => {
		// Built at run time, so this repo's own scan doesn't find them.
		write('src/b.ts', `// Made for zorblax\nconst p = '/${'Users'}/someone/x'\n`)
		git('add', '-A')
		const r = run()
		assert.equal(r.status, 1)
		assert.match(r.stdout, /src\/b\.ts:1: a private word/)
		assert.match(r.stdout, /src\/b\.ts:2: a macOS home path/)
		assert.doesNotMatch(r.stdout, /zorblax|someone/i)
	})

	it('skips the word check in a file .private-ok lists, not the personal-details check', () => {
		write('.private-ok', 'src/b.ts  # the test\n')
		git('add', '-A')
		const out = run().stdout
		assert.doesNotMatch(out, /src\/b\.ts:1/)
		assert.match(out, /src\/b\.ts:2: a macOS home path/)
	})

	it('reads commit messages and event text', () => {
		git('commit', '-qm', 'Ship it for Quux Corp')
		assert.match(run('--no-files', '--commits', 'HEAD^..HEAD').stdout, /commit [0-9a-f]{12} message line 1: a private word/)
		write('event.json', JSON.stringify({ issue: { number: 7, title: 'ok', body: 'line one\nfrom zorblax' }, comment: { body: `mail me${'@'}somewhere.io` } }))
		const r = run('--no-files', '--event', join(root, 'event.json'))
		assert.equal(r.status, 1)
		assert.match(r.stdout, /#7 issue body line 2: a private word/)
		assert.match(r.stdout, /#7 comment line 1: an email address/)
	})
})

describe('the git stash hook', () => {
	for (const command of ['git stash', 'git stash pop', 'git -C ../other stash list', 'npm test && git stash', 'bash -c "git stash pop"'])
		it(`blocks ${command}`, () => assert.equal(runsGitStash(command), true))
	for (const command of ['git status', 'git commit -m "never stash; use a worktree"', 'git checkout stash-notes'])
		it(`allows ${command}`, () => assert.equal(runsGitStash(command), false))
	it('exits 2 with the alternatives when it blocks', () => {
		const run = spawnSync(process.execPath, [STASH_HOOK], { input: JSON.stringify({ tool_input: { command: 'git -C . stash' } }), encoding: 'utf8' })
		assert.equal(run.status, 2)
		assert.match(run.stderr, /git worktree add \.\.\/scratch/)
	})
})
