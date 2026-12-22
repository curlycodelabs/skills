import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { BRIEF_FILE, requireDir } from './workspace.js';

const BRIEF_RULES_FILE = 'brief-rules.md';

export async function rules(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      dir: { type: 'string' },
      screenshots: { type: 'string' },
      language: { type: 'string' },
      device: { type: 'string', default: 'phone' },
    },
  });

  const dir = requireDir(values.dir);
  const { screenshots, language, device } = values;

  if (!screenshots) {
    fail('Pass --screenshots, the number of screenshots of the set.');
  }

  const query = new URLSearchParams({
    screenshots,
    format: device,
    ...(language ? { language } : {}),
  });
  const response = await request<{ instructions: string }>(`/api/v1/brief-rules?${query.toString()}`);
  const { status, body } = response;

  if (status !== 200 || !body.instructions) {
    failRefused(response);
  }

  const path = join(dir, BRIEF_RULES_FILE);
  const draft = join(dir, BRIEF_FILE);
  const lines = [
    '# Rules of the brief, before the captures exist',
    '',
    `Write a first version of the brief to ${draft} from the code, the screens of the plan, and the app description you wrote. Leave every callout out: its box is measured on the capture. Do not send it yet.`,
    '',
    `Once the captures are taken and the project is created with "${CLI_COMMAND} start", look at every capture, correct the draft where it does not match what they show, add the callouts, and send it. The instructions that "start" writes are these ones, with your description added. Only the style shortlist is drawn again: keep the one below.`,
    '',
    '---',
    '',
    body.instructions,
    '',
  ];

  await mkdir(dir, { recursive: true });
  await writeFile(path, lines.join('\n'));

  console.log(`Rules written to ${path}. Read them, then write the draft to ${draft}. Send nothing before the captures are taken.`);
}
