# Skills

Claude Code skills from [Thomas Frank](https://github.com/TomFrankly), shared as a plugin
marketplace.

## Install

In Claude Code:

```
/plugin marketplace add TomFrankly/skills
/plugin install design-gallery@tomfrankly
/plugin install agent-loop@tomfrankly
```

`/plugin marketplace update tomfrankly` picks up new versions.

## Plugins

| Plugin | What it does |
|---|---|
| [design-gallery](plugins/design-gallery/skills/design-gallery/SKILL.md) | Turns an open design decision into one web page you pick from: every option as a live control, and numbered presets side by side in your product's look. |
| [agent-loop](plugins/agent-loop/README.md) | The issue → PR → review → merge loop for agents, in every repo: the rules as a skill, hooks that catch mistakes as they're written, a CI check on what each PR adds, and `setup-repo` to wire a new or existing repo in. |

## Contributing

Issues and pull requests are welcome. Each skill lives in `plugins/<plugin>/skills/<skill>/SKILL.md`,
and every plugin is listed in `.claude-plugin/marketplace.json`. `node scripts/check.mjs` and `node --test` must pass. The check script
checks the manifests and that no skill contains a personal path, host, email address or a
word on the maintainer's private list.

## License

MIT
