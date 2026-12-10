# App Store screenshots from your coding agent

CurlyCode skills is the library of coding agent skills by [CurlyCode Labs](https://github.com/curlycodelabs). Its main skill turns your iOS or Android app into App Store and Google Play screenshots with [StoreScreenshot](https://storescreenshot.app/?utm_source=github&utm_medium=readme), the app store screenshot generator: your agent runs the app in the simulator, captures the screens that sell it, and designs the set itself.

[![App Store screenshots made by your coding agent with StoreScreenshot](https://storescreenshot.app/og.png)](https://storescreenshot.app/?utm_source=github&utm_medium=readme)

## Create your App Store screenshots

Paste this in Claude Code, Codex, Antigravity, Grok Build, or any other coding agent with a terminal, in your app's folder:

```
Follow https://storescreenshot.app/setup.md to create App Store screenshots for my app
```

Nothing to install. The agent follows the guide and runs the [`@curlycode/storescreenshot` CLI](plugins/storescreenshot/cli) through `npx`.

1. It reads your code and runs the app in the iOS simulator or the Android emulator, with believable demo data.
2. It captures your best screens and shows you its plan before anything is sent.
3. It writes the copy and draws the backdrop of each screenshot. StoreScreenshot lays out the phone, the fonts, and the texts.
4. You open the set in the browser studio, edit what you want, and export it at the exact App Store and Google Play sizes.

Designing is free, and the first 2 screenshots of each set are visible for free. The one-time StoreScreenshot license shows the others and adds export and translations. There is no subscription.

In Claude Code, the [storescreenshot plugin](plugins/storescreenshot) adds a `/storescreenshot` command. For an agent that connects through MCP, see the [StoreScreenshot MCP server](https://storescreenshot.app/mcp-server?utm_source=github&utm_medium=readme).

## Add the marketplace

In your terminal:

```bash
claude plugin marketplace add curlycodelabs/skills
```

Or inside Claude Code: `/plugin marketplace add curlycodelabs/skills`. Then install any plugin below with `claude plugin install <name>@curlycode` (or `/plugin install <name>@curlycode`, in its own message), and just ask Claude for what you need.

## Plugins

| Plugin | What it does | Install |
| --- | --- | --- |
| [storescreenshot](plugins/storescreenshot) | Captures your app in the simulator and designs its App Store screenshots on [StoreScreenshot](https://storescreenshot.app/?utm_source=github&utm_medium=readme). | `/plugin install storescreenshot@curlycode` |
| [code-principles](plugins/code-principles) | Actionable principles for writing, refactoring and debugging code, from Clean Code and The Pragmatic Programmer. | `/plugin install code-principles@curlycode` |
| [clean-architecture](plugins/clean-architecture) | Architectural principles for boundaries, dependency direction and system structure, from Clean Architecture. | `/plugin install clean-architecture@curlycode` |

## Guides on App Store screenshots

- [App Store screenshot sizes](https://storescreenshot.app/guides/app-store-screenshot-sizes?utm_source=github&utm_medium=readme): every size Apple accepts, and the one it requires
- [App Store screenshots with Claude Code](https://storescreenshot.app/blog/app-store-screenshots-claude-code?utm_source=github&utm_medium=readme): the two setups, with the exact commands
- [How to take a screenshot in the iOS Simulator](https://storescreenshot.app/blog/ios-simulator-screenshot?utm_source=github&utm_medium=readme): Device Hub, the Simulator app, and `simctl`
- [Best app store screenshot generators](https://storescreenshot.app/blog/best-app-store-screenshot-generators?utm_source=github&utm_medium=readme): eleven tools compared on price and limits

## Releases

Every plugin is versioned on its own from [conventional commits](https://www.conventionalcommits.org): on each push to `main`, the release workflow looks at the commits that changed a plugin's folder since its last tag, bumps the version in its `plugin.json`, writes its `CHANGELOG.md`, and tags it `<plugin>-v<version>`. A plugin's npm CLI in `cli/` is released the same way as `<plugin>-cli`, and published to npm. `feat` is a minor release, and `fix`, `perf`, `refactor`, `style`, `chore` and `docs` are patches, since a skill is markdown.

## License

MIT
