#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

import { me } from './account.js';
import { API_URL, CLI_COMMAND, IS_DEFAULT_API_URL, SETUP_GUIDE_URL, fail } from './api.js';
import { brief } from './brief.js';
import { captures } from './captures.js';
import { connect } from './connect.js';
import { frame } from './frame.js';
import { addFrame, removeFrame } from './frames.js';
import { listing } from './listing.js';
import { login } from './login.js';
import { preview } from './preview.js';
import { rules } from './rules.js';
import { send } from './send.js';
import { ship } from './ship.js';
import { start } from './start.js';
import { status } from './status.js';
import { texts } from './texts.js';
import { translate } from './translate.js';

async function readVersion(): Promise<string> {
  const packageJson: { version: string } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  );

  return packageJson.version;
}

async function version(): Promise<void> {
  console.log(await readVersion());
}

const COMMANDS = new Map<string, (argv: string[]) => Promise<void>>([
  ['login', (argv) => login(argv)],
  ['me', () => me()],
  ['listing', (argv) => listing(argv)],
  ['rules', (argv) => rules(argv)],
  ['start', (argv) => start(argv)],
  ['brief', (argv) => brief(argv)],
  ['preview', (argv) => preview(argv)],
  ['frame', (argv) => frame(argv)],
  ['status', (argv) => status(argv)],
  ['captures', (argv) => captures(argv)],
  ['texts', (argv) => texts(argv)],
  ['translate', (argv) => translate(argv)],
  ['add-frame', (argv) => addFrame(argv)],
  ['remove-frame', (argv) => removeFrame(argv)],
  ['send', (argv) => send(argv)],
  ['connect', (argv) => connect(argv)],
  ['ship', (argv) => ship(argv)],
  ['--version', () => version()],
]);

const USAGE = `Usage: ${CLI_COMMAND} <command>

  login [--token-stdin]     Connect your StoreScreenshot account
  me                        Show the account and its license
  listing --store app-store|google-play --bundle-id <id> | --package-name <id>
                            Read the store listing: whether it exists and its languages
  rules --dir <folder> --screenshots <count> [--language <code>] [--device phone|tablet]
                            Write the rules of the brief in the folder, to draft it before the captures exist
  start --dir <folder> --app-name <name> --description-file <file> [--language <code>] --agent <agent> --model <model> <screenshots...>
                            Create the project and write the brief instructions in the folder
  brief --dir <folder>      Send <folder>/brief.json and write the instructions of each frame
  preview <index> --dir <folder>
                            Render the drawing of a frame under its device, to look at it before sending, and say whether it would be accepted
  frame <index> --dir <folder> [--note <text>]
                            Send <folder>/frame-<index>-back.svg (and -side.svg) as the drawing of a frame
  status --dir <folder> [--project <id>]
                            Show what is left to draw, or load an existing project into the folder
  captures --project <id> [--locale <code>] <index>=<file>...
                            Replace captures of an existing project, on its original branch or a language branch
  texts --project <id> [--locale <code>] --file <file> [--send]
                            Write the texts of a branch to a JSON file, or send that file back with --send
  translate --locale <code> --dir <folder> | --project <id>
                            Add a language to a project, with its texts translated
  add-frame --dir <folder> --capture <file> --headline <text> [--subhead <text>] --illustration <text>
                            Add a frame at the end of an existing project, then draw it like any other frame
  remove-frame <index> --dir <folder> | --project <id>
                            Remove a frame from an existing project, in every language
  connect --key-file <path> [--issuer-id <id>] [--key-id <id>]
                            Connect App Store Connect (.p8) or Google Play (.json) from the key file, without showing it
  ship --store app-store|google-play|all [--bundle-id <id>] [--package-name <id>] [--mode replace|append] [--locales <codes>] [--language <code>] --dir <folder> | --project <id>
                            Render the screenshots for a store, download the preview, and print the plan to show the user
  ship --confirm <uploadId>  Send a previewed upload to the store, after the user said yes, and follow it
  ship --retry <uploadId>    Send again only the languages that failed
  ship --status <uploadId>   Follow an upload that is still sending

Full guide for coding agents: ${SETUP_GUIDE_URL}`;

const [command, ...rest] = process.argv.slice(2);

if (!IS_DEFAULT_API_URL && command !== '--version') {
  console.error(`Using ${API_URL} (set by STORESCREENSHOT_API_URL).`);
}

const run = command === undefined ? undefined : COMMANDS.get(command);

if (!run && command !== undefined && !command.startsWith('-')) {
  fail(`${USAGE}

Unknown command "${command}" in version ${await readVersion()}. When the guide names it, this version is too old: run the command exactly as the guide writes it, with --min-release-age=0.`);
}

if (!run) {
  fail(USAGE);
}

try {
  await run(rest);
} catch (error) {
  fail(`The command failed: ${error instanceof Error ? error.message : String(error)}`);
}
