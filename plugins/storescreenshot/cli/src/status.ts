import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { API_URL, CLI_COMMAND, failRefused, request } from './api.js';
import {
  type BriefRequest,
  type FrameInstructions,
  type Workspace,
  BRIEF_FILE,
  describeFrames,
  findWorkspace,
  readWorkspace,
  requireDir,
  writeBriefInstructions,
  writeFrameInstructions,
} from './workspace.js';

interface FramesState {
  step: 'brief' | 'frames' | 'done';
  brief: BriefRequest;
  frames: FrameInstructions[];
}

async function resolveWorkspace(dir: string, projectId: string | undefined): Promise<Workspace> {
  const existing = await findWorkspace(dir);

  if (!projectId || existing?.projectId === projectId) {
    return readWorkspace(dir);
  }

  return {
    apiUrl: API_URL,
    projectId,
    studioUrl: `${API_URL}/studio/${projectId}`,
    screenshots: [],
  };
}

export async function status(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: { dir: { type: 'string' }, project: { type: 'string' } },
  });

  const dir = requireDir(values.dir);
  const workspace = await resolveWorkspace(dir, values.project);

  const response = await request<FramesState>(`/api/v1/projects/${workspace.projectId}/frames`);
  const { body } = response;

  if (response.status !== 200 || !body.step) {
    failRefused(response);
  }

  console.log(`Project ${workspace.projectId}: ${workspace.studioUrl}`);

  if (body.step === 'brief' && body.brief) {
    const instructions = await writeBriefInstructions(dir, workspace, body.brief);

    console.log('The brief is not written yet.');
    console.log(
      `Next: read ${instructions}, look at every screenshot, write the brief to ${join(dir, BRIEF_FILE)}, then run: ${CLI_COMMAND} brief --dir ${dir}`,
    );
    return;
  }

  const frames = body.frames ?? [];

  await writeFrameInstructions(dir, workspace, frames);
  console.log(describeFrames(dir, frames).join('\n'));

  if (body.step === 'done') {
    console.log(
      'Every frame is ready. The instructions files above were written again for a redraw: each one now describes its frame as already drawn and names its current layers.',
    );
    console.log(
      `To redraw one, read its instructions file, write the new SVG layers, look at them with "${CLI_COMMAND} preview <index> --dir ${dir}", then run: ${CLI_COMMAND} frame <index> --dir ${dir} --note "<what changed>"`,
    );
    return;
  }

  console.log(
    `Next: draw each frame that is not ready from its instructions file, look at it with "${CLI_COMMAND} preview <index> --dir ${dir}", then run: ${CLI_COMMAND} frame <index> --dir ${dir}`,
  );
}
