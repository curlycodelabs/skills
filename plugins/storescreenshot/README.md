# StoreScreenshot skill

Turn your iOS or Android app into App Store screenshots from your coding agent. The agent opens your app in the simulator, fills it with believable demo data, captures your best screens, then designs the gallery itself on [StoreScreenshot](https://storescreenshot.app): it writes the copy and draws each backdrop, and StoreScreenshot lays out the phone, the fonts, and the texts.

## Any coding agent

Paste this in Claude Code, Codex, or Gemini CLI, in your app's folder:

```
Follow https://storescreenshot.app/setup.md to create App Store screenshots for my app
```

Nothing to install. The agent follows the guide and runs the [`@curlycode/storescreenshot` CLI](cli) through `npx`. Use a strong model: Claude Opus and Claude Sonnet are supported, and Claude Haiku is refused.

## Claude Code plugin

For a `/storescreenshot` command in Claude Code, install the plugin from the CurlyCode library:

```bash
claude plugin marketplace add curlycodelabs/skills
claude plugin install storescreenshot@curlycode
```

Then ask `Create App Store screenshots for my app with StoreScreenshot`.

## Connect your account

The first time, the agent opens a StoreScreenshot page in your browser: sign in, or sign up for free, and click **Authorize**. The token is saved on your machine for every later run. Your agent shows you the screens it plans to capture and the app description before anything is sent. Designing is free, and the first 2 screenshots of each set are visible for free. The one-time StoreScreenshot license shows the others, which stay blurred until then, and adds export and translations.

## Requirements

- For an iOS app: macOS with Xcode and an iOS simulator
- For an Android app: the Android SDK with an emulator
- Node 18 or newer

## What is in this folder

- `skills/storescreenshot/SKILL.md`: the Claude Code skill. It loads the guide from https://storescreenshot.app/setup.md, so it stays current without an update
- `cli/`: the `@curlycode/storescreenshot` npm package the agent runs
