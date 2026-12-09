# agent-loop

The issue → PR → review → merge loop for agents, shared by every repo that uses it. A lesson
learned in one repo becomes a lint, a hook or a line in the skill here, and every repo gets it on
its next update, with nothing copied.

| Piece | What it does | When it runs |
|---|---|---|
| `agent-loop` skill | The loop's rules: invariants, no history in code, the fix ladder, where a lesson goes | When an agent starts an issue, writes or reviews a PR |
| `setup-repo` skill | Wires a new or existing repo in, or brings one up to date | When asked |
| `check/` (`agent-check`) | The process lints: `comment-history` (error), `long-comment` and `css-size-in-js` (warnings on what a change adds) | By the hook, the action, or by hand |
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

## How a repo gets updates

- **Hooks and skills**: from the plugin, which updates with the marketplace. A repo's
  `.claude/settings.json` turns it on for everyone who opens the repo.
- **CI**: the action is pinned by commit; Renovate opens the PR that moves the pin.
- **Anything else**: `doctor` shows what a repo lacks, and `setup-repo` adds it.

## Change it

Tests: `node --test` from the repo root. A new lint goes in `check/src/lints.mjs` with a `bad` and
a `good` example (a test checks that the lint catches one and passes the other), plus its own
cases in `check/test/`. Bump `version` in `.claude-plugin/plugin.json` so installs update.
