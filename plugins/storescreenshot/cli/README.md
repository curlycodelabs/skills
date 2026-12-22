# @curlycode/storescreenshot

Turn your iOS or Android app into App Store and Google Play screenshots from your coding agent. Your agent runs the app in the simulator, captures the screens that sell it, and designs the gallery itself: it writes the copy and draws each backdrop, and this CLI sends its work to [StoreScreenshot](https://storescreenshot.app/?utm_source=npm&utm_medium=readme), the app store screenshot generator, which lays out the phone, the fonts, and the texts.

Designing is free, and the first 3 screenshots of each set are visible for free. The one-time StoreScreenshot license shows the others, which stay blurred until then, and adds export and translations.

## Use it with your agent

Paste this in Claude Code, Codex, Antigravity, Grok Build, or any other coding agent with a terminal, in your app's folder:

```
Follow https://storescreenshot.app/setup.md to create App Store screenshots for my app
```

The agent reads the guide and runs this CLI through `npx`. Nothing to install. Use a strong model: the [guide](https://storescreenshot.app/setup.md) lists the supported ones, small models such as Claude Haiku are refused, and a model that was not tested yet runs with a warning.

## Commands

Every command of a run takes `--dir`, a working folder outside your project that holds the captures, the instructions the CLI writes, and the files the agent writes.

```bash
npx -y @curlycode/storescreenshot@latest login
npx -y @curlycode/storescreenshot@latest me
npx -y @curlycode/storescreenshot@latest start --dir <folder> --app-name "My App" --description-file <folder>/description.txt --agent "Claude Code" --model "<model>" <folder>/1-home.png <folder>/2-detail.png
npx -y @curlycode/storescreenshot@latest brief --dir <folder>
npx -y @curlycode/storescreenshot@latest preview 0 --dir <folder>
npx -y @curlycode/storescreenshot@latest frame 0 --dir <folder>
npx -y @curlycode/storescreenshot@latest status --dir <folder>
npx -y @curlycode/storescreenshot@latest captures --project <id> 1=<folder>/2-detail.png
npx -y @curlycode/storescreenshot@latest texts --project <id> --locale fr --file <folder>/texts-fr.json
npx -y @curlycode/storescreenshot@latest add-frame --dir <folder> --capture <folder>/6-stats.png --headline "Track your wins" --illustration "A trophy on a soft podium"
npx -y @curlycode/storescreenshot@latest remove-frame 2 --dir <folder>
npx -y @curlycode/storescreenshot@latest ship --store app-store --bundle-id com.example.app --dir <folder>
npx -y @curlycode/storescreenshot@latest ship --confirm <uploadId>
```

- `login` opens StoreScreenshot in the browser. Sign in, or sign up for free, and click Authorize. The token is saved to `~/.config/storescreenshot/token`. On a machine without a browser, create a token in Settings, Agents, and pipe it to `login --token-stdin`.
- `me` shows the signed-in account, whether it has the lifetime license, and which stores are connected.
- `start` creates the project from the screenshots, in gallery order, with the name of the agent and of the model that will draw. It writes `brief-instructions.md` in the folder and prints the studio link. The screenshots are portrait captures of one device: phone captures make a phone project, tablet captures make an iPad project, and `start` says so. A mix of the two, or a landscape capture, is refused.
- `brief` sends `<folder>/brief.json`, the brief the agent wrote from those instructions. A refusal lists the fields to fix. On success it writes one `frame-<index>.md` per frame, with the drawing instructions.
- `preview <index>` renders the drawing of one frame to `<folder>/frame-<index>-preview.png`, under the device (a phone, or a tablet for an iPad project) with its screenshot and with the headline band outlined, so the agent looks at its work before sending it. It runs on the machine, with the first renderer it finds: `rsvg-convert`, `sips` (built into macOS), `magick`, or `inkscape`. Without one, it leaves the composed `frame-<index>-preview.svg` to open in a browser.
- `frame <index>` sends the drawing of one frame: `<folder>/frame-<index>-back.svg`, and `frame-<index>-side.svg` when the frame asks for one. A refused drawing comes back with its reason. Sending a frame that is already ready adds a new version of it, and `--note` labels that version in the studio.
- `status` lists what is left to draw and writes the instruction files again, to resume a run. With `--project <id>` it loads an existing project into an empty folder, to redraw one of its frames.
- `captures` replaces app captures inside the devices of a project that already exists, so a set is updated in place when the app changed, with no new project. Each file is passed as `<index>=<file>`, where the first screenshot is 0, or every file with no index to replace them all. It works on the original branch, or on a language branch with `--locale <code>` (or `--branch <id>`). The layout, the texts, and the drawings stay as they are.
- `texts` writes the texts of one branch to a JSON file, frame by frame. Change the `content` of the texts to fix, then send the same file back with `--send`. It reads the original branch, or a language branch with `--locale <code>`, which is how a translation gets corrected.
- `add-frame` adds one frame at the end of a project that already exists, from a new capture, with its headline (18 characters at most), an optional `--subhead` (23 at most), and one sentence on what is drawn (`--illustration`). It writes `frame-<index>.md` for the new frame, which is then drawn and sent with `preview` and `frame` like any other. Every frame of the project is drawn before one is added, and a project holds 10 screenshots at most. Once the new frame is drawn, it is also added to every language of the project, and `frame` names those languages.
- `remove-frame <index>` removes one frame from a project that already exists, with its texts and its capture, in every language. The frames after it move down by one, so the frame files of the folder are written again with the new numbers. It takes `--dir`, or `--project <id>` with no folder. A removed frame cannot be restored.
- `ship --store app-store|google-play|all` sends a finished set to App Store Connect or Google Play, with the lifetime license and a store connected in Settings, Stores (the keys never go through the agent). It renders the screenshots of every language branch at the store size, downloads them into the folder, and prints the plan: the app, the version, each store language, and how many screenshots it replaces. Nothing reaches the store yet. Pass the app with `--bundle-id` or `--package-name` the first time, the project remembers it. `--mode append` adds after the current screenshots instead of replacing them, and `--locales` limits the run to some store languages. After the user says yes to the plan, `ship --confirm <uploadId>` sends it and follows each language. `ship --retry <uploadId>` sends again only the languages that failed, and `ship --status <uploadId>` follows a run that is still going.

`STORESCREENSHOT_TOKEN` overrides the saved token, and `STORESCREENSHOT_API_URL` points the CLI at another server. The commands the CLI prints then start with that variable, so they reach the same server when pasted.

## Requirements

Node 18 or newer. Capturing an iOS app needs macOS with Xcode, and an Android app needs the Android SDK with an emulator.

## Guides

- [App Store screenshot sizes](https://storescreenshot.app/guides/app-store-screenshot-sizes?utm_source=npm&utm_medium=readme): every size Apple accepts, and the one it requires
- [App Store screenshots with Claude Code](https://storescreenshot.app/blog/app-store-screenshots-claude-code?utm_source=npm&utm_medium=readme): the two setups, with the exact commands
- [StoreScreenshot MCP server](https://storescreenshot.app/mcp-server?utm_source=npm&utm_medium=readme): for an agent that connects through MCP

## Development

The CLI is written in TypeScript in `src/` and compiled to `dist/`, which is what npm ships. `npm run build` compiles it, and `npm publish` builds it automatically through `prepack`. The `send` command is the flow from before agents designed the screenshots. It is kept, out of the usage text, until every StoreScreenshot server asks for `start`.
