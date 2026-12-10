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

	const workflows = existsSync(join(root, '.github/workflows')) ? readdirSync(join(root, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f)) : []
	const uses = new RegExp(`uses:\\s*${repo.replace('.', '\\.')}/plugins/${name}@([0-9a-f]+)`, 'i')
	const pinned = workflows.map((f) => uses.exec(read(root, `.github/workflows/${f}`))?.[1]).find(Boolean)
	add(!!pinned && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(pinned), `CI runs the ${name} action, pinned by commit`, `Add a job step \`uses: ${repo}/plugins/${name}@<commit> # main\` to the pull request workflow (setup-repo has the step).`)
	if (pinned && online) {
		const latest = latestCommit(repo)
		if (latest && latest !== pinned) add('note', `The action is pinned to ${pinned.slice(0, 7)}; ${repo} is at ${latest.slice(0, 7)}`, 'Renovate opens the bump; or update the pin by hand.')
	}

	const renovate = read(root, 'renovate.json') ?? read(root, '.github/renovate.json')
	add(!!renovate && /pinGitHubActionDigests/.test(renovate), 'Renovate keeps action pins current', 'Add renovate.json with "helpers:pinGitHubActionDigests" (setup-repo has the file).')

	const own = ['.github/pull_request_template.md', '.github/ISSUE_TEMPLATE'].filter((rel) => existsSync(join(root, rel)))
	if (own.length) add('note', `${own.join(' and ')} override the shared defaults`, 'Keep them only for what is specific to this repo; otherwise delete them and the shared ones apply.')
	return results
}
