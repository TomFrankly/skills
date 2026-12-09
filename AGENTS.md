# Skills repo: agent instructions

A Claude Code plugin marketplace. Each plugin is a folder in `plugins/` with a
`.claude-plugin/plugin.json` and one or more `skills/<name>/SKILL.md`, listed in
`.claude-plugin/marketplace.json`.

Each rule says how it's enforced: **Checked by** a tool that fails CI, or **Judgment**.

- **Skills are general.** No personal paths, hosts, email addresses, the maintainer's name or
  private project names; write "the user". Checked by: `node scripts/check.mjs`. Generic patterns
  live in the script; private words live only in the `PRIVATE_TERMS` secret and the maintainer's
  local list, never in this repo.
- **Never write a private word in this repo**, not even in a check, a test or a commit message.
  Judgment.
- **Manifests agree.** Every plugin folder is listed in marketplace.json with the same name, and
  has a version. Checked by: `node scripts/check.mjs`; also run `claude plugin validate .` locally.
- **Bump a plugin's `version`** in its plugin.json whenever its skills change, so installs update.
  Judgment.
- **A skill says what to do, not where it came from.** No history of which project it was first
  built for. Judgment.
- **Plugin code has tests** (`node:test`, no dependencies). Checked by: `node --test` in CI.
- **US spelling, plain writing.** Judgment.
- **Changes come as PRs; agents never merge.** Checked by: the `main` ruleset for direct pushes;
  merging is judgment.
