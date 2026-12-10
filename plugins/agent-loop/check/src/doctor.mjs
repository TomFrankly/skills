// How far a repo is wired into the shared setup: what setup-repo adds, and whether each piece is current.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PLUGIN_JSON = new URL('../../.claude-plugin/plugin.json', import.meta.url)

/** Whether git ignores a path, so it would never reach anyone else. */
function ignored(root, rel) {
	try {
		execFileSync('git', ['check-ignore', '-q', rel], { cwd: root, stdio: 'ignore' })
		return true
	} catch {
		return false
	}
}
/** A ref that never moves on its own: a full commit hash or a release tag (`agent-loop-v0.1.0`, `v2.1.0`). */
const PINNED_REF = /^(?:[0-9a-f]{40}|[0-9a-f]{64}|(?:[\w.-]+-)?v\d+\.\d+\.\d+)$/
/** An exact version, or an npm alias to one (`npm:@scope/pkg@1.2.3`). */
const EXACT = /^(?:npm:(?:@[\w.-]+\/)?[\w.-]+@)?\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/
const read = (root, rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null)

/** The plugin's own GitHub `owner/repo`, from its manifest. */
export function pluginHome() {
	const { name, repository } = JSON.parse(readFileSync(PLUGIN_JSON, 'utf8'))
	return { name, repo: /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(repository)?.[1] }
}

/** The commit the plugin repo's default branch is at, or null offline. */
function latestCommit(repo) {
	try {
		return execFileSync('git', ['ls-remote', `https://github.com/${repo}.git`, 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).toString().split(/\s/)[0] || null
	} catch {
		return null
	}
}

/** The plugin's newest release tag (`<name>-v<version>`), or null offline or with none. */
function latestTag(repo, name) {
	try {
		const out = execFileSync('git', ['ls-remote', '--tags', '--refs', `https://github.com/${repo}.git`, `${name}-v*`], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).toString()
		const version = (tag) => tag.slice(name.length + 2).split('.').map(Number)
		const tags = [...out.matchAll(/refs\/tags\/(\S+)/g)].map((m) => m[1]).filter((t) => /^\d+\.\d+\.\d+$/.test(t.slice(name.length + 2)))
		return tags.sort((a, b) => { const [x, y] = [version(a), version(b)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] }).at(-1) ?? null
	} catch {
		return null
	}
}

/** Each check: `{ ok: true | false | 'note', what, fix }`. `ok: false` is missing; 'note' is worth a look but fine. */
export function doctor(root, { online = true } = {}) {
	const { name, repo } = pluginHome()
	const results = []
	const add = (ok, what, fix) => results.push({ ok, what, fix })

	const agents = read(root, 'AGENTS.md')
	add(!!agents && agents.includes(name), 'AGENTS.md points to the shared rules', `Write a short AGENTS.md that names the ${name} rules and lists only this repo's own (setup-repo has the template).`)
	const claude = read(root, 'CLAUDE.md')
	add(!!claude && /@AGENTS\.md/.test(claude), 'CLAUDE.md imports AGENTS.md', 'Add a CLAUDE.md whose first line is `@AGENTS.md`.')

	let settings = null
	try {
		settings = JSON.parse(read(root, '.claude/settings.json') ?? 'null')
	} catch {
		// Unreadable settings count as missing.
	}
	const enabled = Object.entries(settings?.enabledPlugins ?? {}).some(([id, on]) => on && id.startsWith(`${name}@`))
	add(enabled && !ignored(root, '.claude/settings.json'), `.claude/settings.json turns on the ${name} plugin, and is committed`, `Add the marketplace under extraKnownMarketplaces and "${name}@<marketplace>": true under enabledPlugins, so anyone who opens the repo in Claude Code gets the hooks. If .gitignore has \`.claude/\`, make it \`.claude/*\` and \`!.claude/settings.json\`.`)

	const source = Object.values(settings?.extraKnownMarketplaces ?? {}).map((m) => m?.source).find((src) => src?.repo?.toLowerCase() === repo.toLowerCase())
	add(PINNED_REF.test(source?.ref ?? ''), `The ${repo} marketplace is pinned to a release tag or commit`, `Give its source in .claude/settings.json a "ref": the plugin's release tag (${name}-v<version>), so the hooks run reviewed code, never the tip of the default branch.`)
	if (source?.ref && online) {
		const newest = latestTag(repo, name)
		if (newest && newest !== source.ref) add('note', `The marketplace is pinned to ${source.ref}; ${newest} is out`, `Set its "ref" in .claude/settings.json to ${newest}.`)
	}

	const workflows = existsSync(join(root, '.github/workflows')) ? readdirSync(join(root, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f)) : []
	const uses = new RegExp(`uses:\\s*${repo.replace('.', '\\.')}/plugins/${name}@([0-9a-f]+)`, 'i')
	const pinned = workflows.map((f) => uses.exec(read(root, `.github/workflows/${f}`))?.[1]).find(Boolean)
	add(!!pinned && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(pinned), `CI runs the ${name} action, pinned by commit`, `Add a job step \`uses: ${repo}/plugins/${name}@<commit> # main\` to the pull request workflow (setup-repo has the step).`)
	if (pinned && online) {
		const latest = latestCommit(repo)
		if (latest && latest !== pinned) add('note', `The action is pinned to ${pinned.slice(0, 7)}; ${repo} is at ${latest.slice(0, 7)}`, 'Renovate opens the bump; or update the pin by hand.')
	}

	/** A workflow's lines without its comments, so a note about `npm ci` isn't an install. */
	const code = (f) => read(root, `.github/workflows/${f}`).replace(/(^|\s)#.*$/gm, '$1')
	const npmCi = workflows.filter((f) => /\bnpm ci\b(?![^\n]*--ignore-scripts)/.test(code(f)))
	if (workflows.some((f) => /\bnpm ci\b/.test(code(f))))
		add(!npmCi.length, 'CI installs with npm ci --ignore-scripts', `Add --ignore-scripts to npm ci in ${npmCi.join(', ')}, so a dependency's install script never runs in CI; run any script the build needs by name.`)

	const pkg = read(root, 'package.json')
	if (pkg) {
		let loose = []
		try {
			const { dependencies = {}, devDependencies = {}, optionalDependencies = {} } = JSON.parse(pkg)
			loose = Object.entries({ ...dependencies, ...devDependencies, ...optionalDependencies }).filter(([, v]) => !EXACT.test(v)).map(([k]) => k)
		} catch {
			loose = ['(package.json is not valid JSON)']
		}
		add(!loose.length, 'Dependencies are pinned to exact versions', `Pin ${loose.slice(0, 5).join(', ')}${loose.length > 5 ? ` and ${loose.length - 5} more` : ''} to the version in the lock file; Renovate bumps them.`)
	}

	const renovate = read(root, 'renovate.json') ?? read(root, '.github/renovate.json')
	add(!!renovate && /pinGitHubActionDigests/.test(renovate), 'Renovate keeps action pins current', 'Add renovate.json with "helpers:pinGitHubActionDigests" (setup-repo has the file).')

	const own = ['.github/pull_request_template.md', '.github/ISSUE_TEMPLATE'].filter((rel) => existsSync(join(root, rel)))
	if (own.length) add('note', `${own.join(' and ')} override the shared defaults`, 'Keep them only for what is specific to this repo; otherwise delete them and the shared ones apply.')
	return results
}
