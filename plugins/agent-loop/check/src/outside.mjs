// Design galleries and planning files stay out of a repo that says so: the `outside-repo` lint,
// and `agent-check.json`, the file a repo turns it on in.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** A repo's settings for agent-check, at its top. */
export const CONFIG_FILE = 'agent-check.json'

/** What `"outside-repo": true` keeps out: gallery folders, the gallery shell's files, and planning documents. */
export const OUTSIDE_DEFAULTS = ['design/', '*-gallery/', 'gallery.js', 'gallery.css', '*.plan.md', '/PLAN.md', '/NOTES.md', '/TODO.md', '/plan/', '/planning/']

const KEYS = ['where', 'add', 'remove', 'allow']

/**
 * A pattern as .gitignore reads one, without regard to case: `name` at any depth, `/name` only at
 * the top, `name/` a folder and all in it, `*` within a name, `**` across folders.
 */
function matcher(pattern) {
	const top = pattern.startsWith('/')
	const folder = pattern.endsWith('/')
	const body = pattern
		.replace(/^\/|\/$/g, '')
		.split(/(\*\*\/?|\*|\?)/)
		.map((part) => (part === '*' ? '[^/]*' : part === '?' ? '[^/]' : part.startsWith('**') ? '(?:.*/)?' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
		.join('')
	return new RegExp(`^${top ? '' : '(?:.*/)?'}${body}${folder ? '/' : '(?:/|$)'}`, 'i')
}

const strings = (value, key) => {
	if (value === undefined) return []
	if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !v.trim())) throw new Error(`${CONFIG_FILE}: "outside-repo".${key} is a list of patterns`)
	return value.map((v) => v.trim())
}

/**
 * The lint's settings from the config's `outside-repo` value: `true` for the defaults, or
 * `{ where, add, remove, allow }`. Null when the repo hasn't turned it on.
 */
export function outsideConfig(value) {
	if (value === undefined || value === null || value === false) return null
	if (value !== true && (typeof value !== 'object' || Array.isArray(value))) throw new Error(`${CONFIG_FILE}: "outside-repo" is true or { where, add, remove, allow }`)
	const set = value === true ? {} : value
	const unknown = Object.keys(set).find((key) => !KEYS.includes(key))
	if (unknown) throw new Error(`${CONFIG_FILE}: "outside-repo" has no setting "${unknown}" (it takes ${KEYS.join(', ')})`)
	if (set.where !== undefined && typeof set.where !== 'string') throw new Error(`${CONFIG_FILE}: "outside-repo".where is text`)
	const remove = strings(set.remove, 'remove')
	const gone = remove.find((pattern) => !OUTSIDE_DEFAULTS.includes(pattern))
	if (gone) throw new Error(`${CONFIG_FILE}: "outside-repo".remove names "${gone}", which isn't a default (${OUTSIDE_DEFAULTS.join(', ')})`)
	const patterns = [...OUTSIDE_DEFAULTS.filter((pattern) => !remove.includes(pattern)), ...strings(set.add, 'add')]
	return {
		where: set.where?.trim() || '',
		patterns: patterns.map((pattern) => ({ pattern, re: matcher(pattern) })),
		allow: strings(set.allow, 'allow').map(matcher),
	}
}

/** The repo's `agent-check.json`, read into each lint's settings. Throws when it can't be read as one. */
export function readConfig(root) {
	const file = join(root, CONFIG_FILE)
	if (!existsSync(file)) return { outside: null }
	let json
	try {
		json = JSON.parse(readFileSync(file, 'utf8'))
	} catch (e) {
		throw new Error(`${CONFIG_FILE}: not valid JSON (${e.message})`)
	}
	if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error(`${CONFIG_FILE}: holds one object`)
	return { outside: outsideConfig(json['outside-repo']) }
}

/** The pattern that keeps `rel` out of the repo, or null: no pattern, an allowed path, or a path that leaves the repo. */
export function keptOutside(rel, config) {
	if (!config || rel.startsWith('../') || config.allow.some((re) => re.test(rel))) return null
	return config.patterns.find(({ re }) => re.test(rel))?.pattern ?? null
}

/** `outside-repo-ok: <reason>` in a file's first lines. */
const OUTSIDE_OK = /outside-repo-ok:\s*\S/
const OK_LINES = 5

/** The finding for a file a change adds at `rel`, as a list: `{ line, what }`. */
export function outsideRepo(rel, text, config) {
	const pattern = keptOutside(rel, config)
	if (!pattern || OUTSIDE_OK.test(text.split('\n', OK_LINES).join('\n'))) return []
	return [{ line: 1, what: `a design gallery or planning file (${pattern}) added to the repo; these live outside it${config.where ? `: ${config.where}` : ''}` }]
}
