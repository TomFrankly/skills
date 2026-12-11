# agent-loop

The issue → PR → review → merge loop for agents, shared by every repo that uses it. A lesson
learned in one repo becomes a lint, a hook or a line in the skill here, and every repo gets it on
its next update, with nothing copied.

| Piece | What it does | When it runs |
|---|---|---|
| `agent-loop` skill | The loop's rules: invariants, no history in code, the fix ladder, where a lesson goes | When an agent starts an issue, writes or reviews a PR |
| `setup-repo` skill | Wires a new or existing repo in, or brings one up to date | When asked |
| `check/` (`agent-check`) | The process lints: `comment-history` (error), `long-comment` and `css-size-in-js` (warnings on what a change adds), and `outside-repo` (error on a gallery or planning file a change adds, in a repo that turns it on) | By the hook, the action, or by hand |
| `hooks/check-edit.mjs` | Tells the agent what each edit added; errors block | After every Edit or Write |
| `hooks/no-git-stash.mjs` | Blocks `git stash`, whose list every worktree shares | Before every Bash command |
| `action.yml` | Runs `agent-check` on a PR's changes; errors fail, warnings mark the changed lines | In CI |

## Use it

```
/plugin marketplace add TomFrankly/skills
/plugin install agent-loop@tomfrankly
```

Then ask Claude to "set up this repo for the agent loop". Locally:

```bash
node <plugin>/check/bin/agent-check.mjs --changed       # what your uncommitted work added
node <plugin>/check/bin/agent-check.mjs --changed main  # what this branch added
node <plugin>/check/bin/agent-check.mjs explain comment-history
node <plugin>/check/bin/agent-check.mjs doctor          # what this repo is missing
```

## A repo's settings

`agent-check.json` at the top of a repo holds its settings. The one lint that is off until a repo
turns it on is `outside-repo`, which fails a change that adds a design gallery or a planning file:

```json
{ "outside-repo": true }
```

That keeps out `design/` and `*-gallery/` folders and the gallery shell's `gallery.js` and
`gallery.css` at any depth, `*.plan.md` anywhere, and `PLAN.md`, `NOTES.md`, `TODO.md`, `plan/`
and `planning/` at the top. To change that, give an object instead:

```json
{
	"outside-repo": {
		"where": "the sibling folder <repo>-design",
		"add": ["mockups/"],
		"remove": ["/TODO.md"],
		"allow": ["/docs/"]
	}
}
```

| Setting | What it does |
|---|---|
| `where` | Where such files go instead, in words. Printed with each finding. |
| `add` | More patterns to keep out. |
| `remove` | Defaults to drop, written as `agent-check explain outside-repo` lists them. |
| `allow` | Paths that pass whatever else matches. |

Patterns read as `.gitignore`'s do, without regard to case: `name` at any depth, `/name` only at
the top, `name/` a folder and all in it. Only files a change adds are reported (new, copied,
untracked, or moved in from a path the rule doesn't cover), so a repo can turn the lint on before
it moves its old galleries out. One file that belongs takes `outside-repo-ok: <reason>` in its
first lines.

## How a repo gets updates

- **Hooks and skills**: from the plugin, which updates with the marketplace. A repo's
  `.claude/settings.json` turns it on for everyone who opens the repo.
- **CI**: the action is pinned by commit; Renovate opens the PR that moves the pin.
- **Anything else**: `doctor` shows what a repo lacks, and `setup-repo` adds it.

## Change it

Tests: `node --test` from the repo root. A new lint goes in `check/src/lints.mjs` with a `bad` and
a `good` example (a test checks that the lint catches one and passes the other), plus its own
cases in `check/test/`. Bump `version` in `.claude-plugin/plugin.json` so installs update.
