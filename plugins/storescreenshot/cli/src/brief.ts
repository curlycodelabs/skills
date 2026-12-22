import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import {
  type FrameInstructions,
  BRIEF_FILE,
  describeFrames,
  readWorkspace,
  requireDir,
  writeFrameInstructions,
} from './workspace.js';

interface BriefAccepted {
  projectName: string;
  frames: FrameInstructions[];
  notes?: string[];
}

async function readBrief(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    fail(`Could not read the brief at ${path}: ${reason}\nIt must be one JSON object, with no prose and no code fences.`);
  }
}

export async function brief(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: { dir: { type: 'string' }, file: { type: 'string' } },
  });

  const dir = requireDir(values.dir);
  const workspace = await readWorkspace(dir);
  const path = values.file ? resolve(values.file) : join(dir, BRIEF_FILE);

  const response = await request<BriefAccepted>(`/api/v1/projects/${workspace.projectId}/brief`, {
    method: 'PUT',
    body: JSON.stringify({ brief: await readBrief(path) }),
  });

  const { status, body } = response;

  if (status === 422 && body.problems?.length) {
    fail(
      `The brief was refused. Fix these fields in ${path} and run the same command again:\n${body.problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }

  if (status !== 200 || !body.frames) {
    failRefused(response);
  }

  await writeFrameInstructions(dir, workspace, body.frames);

  console.log(`Brief accepted. ${body.frames.length} frames to draw:`);
  console.log(describeFrames(dir, body.frames).join('\n'));

  if (body.notes?.length) {
    console.log(`Accepted, with a change:\n${body.notes.map((note) => `- ${note}`).join('\n')}`);
  }

  console.log(
    `Next: draw the frames one by one. For each frame, read its instructions file, open the screenshot it names, write the SVG layers it asks for, look at them with "${CLI_COMMAND} preview <index> --dir ${dir}" and fix what reads badly, then run: ${CLI_COMMAND} frame <index> --dir ${dir}`,
  );
  console.log(
    'A refused drawing comes back with its reason: fix it and send it again. After two refusals the server places a flat backdrop on that frame.',
  );
}
