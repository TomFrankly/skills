# Skills

Claude Code skills from [Thomas Frank](https://github.com/TomFrankly), shared as a plugin
marketplace.

## Install

In Claude Code:

```
/plugin marketplace add TomFrankly/skills
/plugin install design-gallery@tomfrankly
```

`/plugin marketplace update tomfrankly` picks up new versions.

## Plugins

| Plugin | What it does |
|---|---|
| [design-gallery](plugins/design-gallery/skills/design-gallery/SKILL.md) | Turns an open design decision into one web page you pick from: every option as a live control, and numbered presets side by side in your product's look. |

## Contributing

Issues and pull requests are welcome. Each skill lives in `plugins/<plugin>/skills/<skill>/SKILL.md`,
and every plugin is listed in `.claude-plugin/marketplace.json`. `node scripts/check.mjs` must pass:
it checks the manifests and that no skill contains a personal path, host, email address or a
word on the maintainer's private list.

## License

MIT
