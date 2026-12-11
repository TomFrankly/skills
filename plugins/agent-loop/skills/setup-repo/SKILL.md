---
name: setup-repo
description: Wire a new or existing GitHub repo into the shared agent loop, or bring one up to date — a short AGENTS.md that points to the shared rules, the plugin turned on for everyone who opens the repo, the CI check on what each PR adds, Renovate for the pins, the branch ruleset, labels and a self-moving project board, then a baseline run whose findings become issues. Use when the user says "set up this repo", "start a new project", "bring this repo up to date with the loop", "set up the agent loop here", or when `agent-check doctor` shows something missing.
---

# Set up a repo for the agent loop

The shared pieces live in one place and every repo points at them, so a lesson learned anywhere
reaches every repo. This skill adds the pointers, never copies. Re-run it on a repo that is
already set up: it changes only what `doctor` says is missing or behind.

Explain each step's why to the user as you go, in a sentence: the point is that they can run and
change this setup themselves.

## 1. Look first

```bash
node "${CLAUDE_PLUGIN_ROOT}/check/bin/agent-check.mjs" doctor
gh repo view --json nameWithOwner,visibility,defaultBranchRef,isPrivate
git remote -v; ls -a; ls .github .github/workflows 2>/dev/null
```

`doctor` lists each piece with ✓ (there), ✗ (missing) or ! (worth a look). Also note the stack
(package manager, test and type-check commands) and any AGENTS.md, CLAUDE.md, CONTRIBUTING.md or
`.github/` templates the repo already has.

**A new repo:** create it on GitHub first. The API and `gh repo create` make SHA-1 repos; only
the web form makes SHA-256 ones, so ask the user which they want and, for SHA-256, to create it
there. Match the local repo (`git init --object-format=sha256` for SHA-256; a push fails on a
mismatch). If a push is declined for email privacy, set the repo's `user.email` to the account's
`@users.noreply.github.com` address, as its other repos do. Commit only a README to `main`, so
everything else arrives as a PR.

## 2. One PR: "Set up the agent loop"

Open an issue for it first (the loop applies to its own setup), then a branch in a worktree.
Add only what `doctor` marked ✗:

**AGENTS.md**, short. The shared rules are not repeated; only this repo's own:

```markdown
# <Repo>: agent instructions

This repo follows the agent loop: the `agent-loop` skill in Claude Code, or
<plugin repository URL>/blob/main/plugins/agent-loop/skills/agent-loop/SKILL.md.
This file lists only what is specific to this repo, and wins where the two disagree.

## Before a PR

Run <the repo's test, type-check and lint commands>. All must pass.

## Rules

- **<rule>.** Checked by: <tool> | Warned by: <tool> | Judgment.
```

Move rules from an existing AGENTS.md or CLAUDE.md that say the same as the shared skill out of
it; keep the repo-specific ones. A general lesson found in the old file goes to the shared home
instead (see "Where a lesson goes" in the `agent-loop` skill): open an issue there.

**CLAUDE.md** whose first line is `@AGENTS.md`, if it doesn't already import it. Keep anything
else in it that is about this repo.

**agent-check.json**, only when the user wants design galleries and planning files kept out of
this repo (ask; a repo that serves its own `design/` folder leaves it off). It turns on the
`outside-repo` lint, which fails a PR that adds one:

```json
{ "outside-repo": { "where": "<where they go instead, in words: a sibling folder's name>" } }
```

with the AGENTS.md rule "**Design galleries and planning files live outside the repo.** Checked
by: `agent-check` (`outside-repo`)". `where` names no path that exists on one machine.
`agent-check explain outside-repo` lists the default patterns and the `add`, `remove` and `allow`
settings. Galleries already tracked are left alone: moving them out is its own issue.

**`.claude/settings.json`**, so everyone who opens the repo in Claude Code is offered the plugin
and gets its hooks (merge into an existing file; `claude plugin marketplace list` gives the
marketplace's name and source). If `.gitignore` ignores `.claude/`, change that line to
`.claude/*` and add `!.claude/settings.json`, so the file is committed and local settings aren't.
Pin the marketplace to the plugin's latest release tag (`git ls-remote --tags <url> 'agent-loop-v*'`),
so the hooks run reviewed code, never the tip of the default branch:

```json
{
	"extraKnownMarketplaces": { "<marketplace>": { "source": { "source": "github", "repo": "<owner/repo>", "ref": "agent-loop-v<version>" } } },
	"enabledPlugins": { "agent-loop@<marketplace>": true }
}
```

A tag, not a commit: a commit `ref` needs a recent Claude Code, and the docs only promise 40-character
SHA-1 commits.

**The CI step**, in the workflow that runs on pull requests (or a new
`.github/workflows/agent-loop.yml`). Pin every action to a full commit SHA with the tag in a
comment; take the plugin repo's current `main` commit from `git ls-remote <url> HEAD`:

```yaml
on:
  pull_request:
permissions:
  contents: read
jobs:
  agent-check:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@<sha> # <tag>
        with:
          persist-credentials: false
          fetch-depth: 2
      - uses: <owner/repo>/plugins/agent-loop@<sha> # main
```

It fails a PR on a new error and marks warnings on the changed lines only, so a repo with years of
history isn't flooded: old findings become issues in step 4 instead. The action runs on the job's
Node (20 or later); a job without one gives the action `node-version: 24`.

**A public repo** also checks that nothing private reaches it: give the action `private: 'true'`
and `private-terms: ${{ secrets.PRIVATE_TERMS }}`, with `fetch-depth: 0` so it reads every commit
message a PR adds, and add the same step in a workflow on `issues`, `issue_comment`,
`pull_request_target`, `pull_request_review` and `pull_request_review_comment` (checkout with no
`ref`, so it runs the default branch's code), which checks the text people write there. The words
live only in the `PRIVATE_TERMS` secret: ask the user to set it in their own terminal
(`gh secret set PRIVATE_TERMS --repo <owner/repo> < <their list>`). A file where a private word is
meant to be (a license's author) goes in `.private-ok` with a reason.

**Install without scripts, and pin exactly.** CI installs with `npm ci --ignore-scripts` (run any
script the build needs by name), and every dependency in package.json is an exact version, at
least 7 days old. Loose ranges found here become a baseline issue, not part of this PR.

**`renovate.json`**, if there is none, so action pins and dependencies stay current through PRs.
Until Renovate has opened its first PR on the repo, don't count on it: `doctor` notes a pin that is
behind, so bump it by hand.


```json
{
	"$schema": "https://docs.renovatebot.com/renovate-schema.json",
	"extends": ["config:recommended", "helpers:pinGitHubActionDigests"],
	"minimumReleaseAge": "7 days",
	"automerge": false
}
```

**Issue forms and the PR template** come from the owner's `.github` repo (GitHub's default
community files) for every repo without its own. If the repo has its own copies, keep only what is
specific to it (say a checklist line that names its own test helpers) and delete the rest, with
the user's OK.

In the PR body, say what each piece does and how the repo gets updates to it.

## 3. Repo settings (ask first: these change the repo for everyone)

Show the user the exact changes and wait for a yes:

- **A ruleset on the default branch**: changes only through a PR, the CI check required, squash
  merges only, no force pushes or deletion.

  ```bash
  gh api -X POST repos/<owner>/<repo>/rulesets --input - <<'JSON'
  { "name": "main", "target": "branch", "enforcement": "active",
    "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
    "rules": [ { "type": "deletion" }, { "type": "non_fast_forward" },
      { "type": "pull_request", "parameters": { "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false,
        "allowed_merge_methods": ["squash"] } },
      { "type": "required_status_checks", "parameters": { "strict_required_status_checks_policy": false,
        "required_status_checks": [ { "context": "agent-check" } ] } } ] }
  JSON
  ```

  Add the repo's own CI job to `required_status_checks` too. Rulesets on a private repo need a
  paid plan; if the API refuses, say so and move on.
- **Auto-merge off** and **squash only**: `gh repo edit --enable-auto-merge=false --enable-merge-commit=false --enable-rebase-merge=false --enable-squash-merge`.
- **Labels**: `bug`, `enhancement`, and `decision` for choices the maintainer makes
  (`gh label create decision --color FBCA04 --description "Needs the maintainer's pick"`).

- **A project board** that moves its own cards, so the issue page and the board show who is
  working on what and nobody moves cards by hand. Columns (the Status field): Todo, In
  progress, In review, Done. The board holds only issues; each card already shows its linked PR.

  The API can make and link the board. If the owner has a board marked as a template, copy it;
  otherwise make one and set its columns:

  ```bash
  gh project copy <template-number> --source-owner <owner> --target-owner <owner> --title "<repo>"
  # or: gh project create --owner <owner> --title "<repo>"
  gh project link <number> --owner <owner> --repo <owner>/<repo>
  gh project field-list <number> --owner <owner>   # the Status field's id, for a new board
  gh api graphql -f query='mutation { updateProjectV2Field(input: { fieldId: "<status-id>",
    singleSelectOptions: [ {name: "Todo", color: GRAY, description: ""},
      {name: "In progress", color: YELLOW, description: ""},
      {name: "In review", color: BLUE, description: ""},
      {name: "Done", color: GREEN, description: ""} ] }) { clientMutationId } }'
  ```

  The built-in workflows can only be turned on in the web UI (the API can delete one, not turn
  it on), so tell the user to open the board's **Workflows** tab and check:
  - **Auto-add to project**: this repo, filter `is:issue is:open`, into Todo.
  - **Pull request linked to issue**: In progress.
  - A PR marked ready for review: In review, if the Workflows tab offers it.
  - **Pull request merged** and **Item closed**: Done.

  A public repo's board is public too; a private repo's board stays private.

## 4. Baseline

Run the checks over the whole tree once and turn what they find into issues, grouped so nothing
floods:

```bash
node "${CLAUDE_PLUGIN_ROOT}/check/bin/agent-check.mjs" --json
```

plus the repo's own tests and type check. One issue per lint or failing check, listing its files
and lines, each written as an invariant ("No comment in src/ cites an issue") with where it's
enforced. Don't fix them in the setup PR.

## 5. Hand over

Run `doctor` again and show the result. Tell the user what is left for them: merge the setup PR,
anything they declined in step 3, the board's workflows, and the baseline issues. Never merge the PR yourself.
