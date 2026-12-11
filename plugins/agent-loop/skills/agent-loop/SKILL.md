---
name: agent-loop
description: How changes get made in a repo that follows the agent loop (its AGENTS.md says so) — issue, branch, one PR per issue, evidence, review, the maintainer merges; fixes stated as invariants with no history in code; the fix ladder; where a lesson goes so every repo learns it. Use when starting work on an issue, writing or reviewing a PR, fixing a bug, or when a mistake comes up a second time.
---

# The agent loop

The shared rules for repos whose AGENTS.md points here. A repo's AGENTS.md adds only what is
specific to it, and wins where the two disagree.

## The loop

1. **An issue** says what's wrong or wanted, the **Invariant** (what must always be true once
   it's done) and **where it's enforced**. A small fix whose test or screenshot proves it can go
   straight to a PR.
2. **A branch**, named for its issue (`fix/12-menu-width`), in its own git worktree so parallel
   agents never mix changes. Never `git stash`: the stash list is shared by every worktree (the
   plugin's hook blocks it). For a before/after run use a throwaway worktree
   (`git worktree add ../scratch <base>`) or `git diff > patch` and `git apply -R patch`.
3. **One PR per issue, opened as a draft at your first push** with `Fixes #N` in its body, and
   marked ready once the repo's checks pass on your machine. CI may skip drafts, so marking it
   ready can be what starts CI: the PR is done when CI passes too. The linked draft shows the
   issue is taken, so two agents never start the same one. Tuning or cleanup you notice along the
   way gets its own issue.
   Before resolving a conflict, read the other side's PR and issue as well as your own, and keep
   what each side was for.
4. **Evidence** in the PR: test output; for anything visible, before and after screenshots from a
   check that ran the app. Motion is a looping GIF, so it plays in the PR: commit it on the PR
   branch under `.github/pr-assets/<issue>/`, link it by that commit's SHA with a `/raw/` URL, and
   delete it in the next commit. Never a branch of its own: merged branches are deleted, and
   `refs/pull/<n>/head` keeps the commit.
   The PR body answers what a reviewer would ask: how it works, why this approach, what else was
   tried and why not, and what it doesn't cover. Your conversation is gone once you finish, so the
   PR is the only record anyone can ask.
5. **CI, then one review of the finished work.** Every PR is reviewed by someone who didn't
   write it. For a large or risky PR (public API, CI, workflows, hooks, settings, dependencies,
   or more than about 150 changed lines) that is a separate reviewer agent; for the rest, the
   maintainer's agent. The author never reviews its own PR.
6. **The maintainer merges.** Agents never merge, and auto-merge stays off.

## Everything on GitHub is public

Issues, PRs, comments and project boards are as public as the code. Nothing goes there that
couldn't be committed: no secrets, personal data, private names or paths that exist on one
machine. A board holds only issues. Draft items are public and nothing reviews them, so an idea
becomes an issue.

## Bugs come with a failing test

A bug fix adds a test that fails without the fix and passes with it; the PR shows both runs.
Prefer one more case in a shared sweep or lint over a new spec file. If no test can be written,
the PR says why.

## Fixes are invariants

A fix states what must always be true and makes it true. The story of the mistake goes in the
issue, the PR and the commit message, never in the code.

- **No history in code.** No code, comment, test name or UI text names an issue or PR, the old
  value or the old behavior. Another project's issue is linked in full. Checked by:
  `comment-history`.
- **One-line comments** that say a non-obvious why. A longer block is only a module's or an API's
  doc. Warned by: `long-comment`. A comment never restates what a test or a lint keeps true: then
  the comment goes.
- **No magic numbers.** A number is named, read from its source of truth (a size from the layout
  or the CSS), or gone. Warned by: `css-size-in-js` for px in script; judgment for the rest.
- **Tests check classes, not incidents**, and the tests a PR relies on run in CI. If one doesn't,
  the PR says so and pastes the local run.
- **Working material stays out of a repo that says so.** Where a repo's `agent-check.json` turns
  on `outside-repo`, design galleries, mockups and planning files are made in the place its
  findings name, never in the repo or a worktree of it. Checked by: `outside-repo`.
- **Names grow with scope.** Single letters only in a scope a few lines long.
- **Write plainly**, in code, docs and UI text, without the patterns in Wikipedia's "Signs of AI
  writing".

`agent-check --changed` shows the lints locally; the plugin's edit hook shows them after each
edit; the CI action marks them on the PR's changed lines. `agent-check explain <lint>` gives the
rule with an example. A real exception gets a `<lint>-ok: <reason>` comment on the line; never
silence a lint any other way.

## The fix ladder

When a mistake or a review comment comes up a second time, stop fixing it by hand. Fix it at the
highest rung that works, and name the rung in the PR's **Prevention** section:

1. **The code's shape**, so the mistake can't be written: a narrower API, one component instead
   of two that drift, deleting the old way.
2. **A type** that makes the wrong thing fail to compile.
3. **A check**: a lint, a test, a hook or a CI gate.
4. **A written rule**: a line in AGENTS.md or a skill.
5. **Review**, as the last resort.

## Where a lesson goes

A lesson that isn't specific to one repo goes to the shared home, never only to one repo's
AGENTS.md: a lint or hook in this plugin, a line in this skill, or a change to the shared issue
and PR templates. Open the issue on the repo this plugin comes from (its `repository` in
`plugin.json`). Every repo then gets it on its next plugin update or action bump, with nothing
copied. Only a rule that names this repo's own code, tools or product goes in its AGENTS.md.

## Rules say how they're enforced

Each rule in an AGENTS.md ends with **Checked by** (a tool that fails CI), **Warned by** (a tool
that only reports) or **Judgment**. A warned or judged rule is a candidate for the fix ladder.

## Dependencies

Direct dependencies are pinned to exact versions, nothing installs with scripts, and new versions
arrive as Renovate PRs at least 7 days after release, merged by a person. GitHub Actions are
pinned by commit SHA. Adding a dependency is a big ask: say why in the PR.
