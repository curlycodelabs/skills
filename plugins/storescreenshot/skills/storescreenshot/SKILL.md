---
name: storescreenshot
description: Capture the user's iOS or Android app in the simulator and design its App Store screenshots on StoreScreenshot, by writing the copy and drawing each backdrop. Use when the user asks for App Store screenshots, store screenshots, marketing screenshots of their app, or runs /storescreenshot.
---

# StoreScreenshot

The full guide lives at https://storescreenshot.app/setup.md, so every agent follows the same steps and the guide stays current without a plugin update.

1. Run `curl -fsSL https://storescreenshot.app/setup.md` and read the whole output. Do not use a fetch tool that summarizes the page: every step matters.
2. Follow it from the top, step by step. The StoreScreenshot commands run through `npx -y --min-release-age=0 @curlystudio/storescreenshot@latest`.
3. The design steps of the guide (writing the brief and drawing the frames) need Claude Sonnet or Claude Opus. If this session runs on Claude Haiku, do those steps in a subagent started with the model set to `sonnet`, give it the folder of the run and the design steps of the guide, and pass that model as `--model` to the `start` command.
4. If the page cannot be reached, tell the user StoreScreenshot looks unreachable and offer to try again in a moment.
