import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { resolveProjectId } from './project.js';
import { toScreenshot } from './screenshots.js';
import { status } from './status.js';
import {
  type FrameInstructions,
  type Workspace,
  findWorkspace,
  framePaths,
  readWorkspace,
  removeFrameFiles,
  requireDir,
  writeFrameInstructions,
  writeWorkspace,
} from './workspace.js';

interface FrameAdded {
  frameIndex: number;
  framesTotal: number;
  frame: FrameInstructions;
  captureWarning?: string;
}

interface FrameRemoved {
  frameIndex: number;
  framesTotal: number;
  removedScreenshotIndex: number | null;
  next: string;
  studioUrl: string;
}

const ADD_USAGE = `Pass the capture of the new frame, its headline, and what is drawn on it:
  ${CLI_COMMAND} add-frame --dir <folder> --capture <file> --headline "<18 characters at most>" --subhead "<23 characters at most>" --illustration "<one sentence>"`;

function parseCallout(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const [x, y, width, height] = value.split(',').map(Number);

  if ([x, y, width, height].some((part) => part === undefined || Number.isNaN(part))) {
    fail('Pass --callout as x,y,width,height, each a fraction of the capture from 0 to 1, for example 0.06,0.31,0.88,0.17.');
  }

  return { x, y, width, height };
}

export async function addFrame(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      dir: { type: 'string' },
      capture: { type: 'string' },
      headline: { type: 'string' },
      subhead: { type: 'string' },
      illustration: { type: 'string' },
      callout: { type: 'string' },
    },
  });

  if (!values.capture || !values.headline || !values.illustration) {
    fail(ADD_USAGE);
  }

  const dir = requireDir(values.dir);
  const workspace = await readWorkspace(dir);
  const capturePath = resolve(values.capture);

  const response = await request<FrameAdded>(`/api/v1/projects/${workspace.projectId}/frames`, {
    method: 'POST',
    body: JSON.stringify({
      screenshot: await toScreenshot(capturePath),
      frame: {
        headline: values.headline,
        subhead: values.subhead,
        illustration: values.illustration,
        callout: parseCallout(values.callout),
      },
    }),
  });

  const { status: code, body } = response;

  if (code === 422 && body.problems?.length) {
    fail(
      `The frame was refused. Fix these fields and run the same command again:\n${body.problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }

  if (code !== 200 || !body.frame || body.frameIndex === undefined) {
    failRefused(response);
  }

  const { frame, frameIndex } = body;

  workspace.screenshots[frame.screenshotIndex] = capturePath;
  await writeFrameInstructions(dir, workspace, [frame]);

  console.log(
    `Frame ${frameIndex} is added at the end of project ${workspace.projectId}, which now has ${body.framesTotal} frames. It is not drawn yet, and the frames already drawn did not change.`,
  );

  if (body.captureWarning) {
    console.log(`Warning: ${body.captureWarning}`);
  }

  console.log(
    `Next: read ${framePaths(dir, frameIndex).instructions}, open the screenshot it names, write the SVG layers it asks for, look at them with "${CLI_COMMAND} preview ${frameIndex} --dir ${dir}", then run: ${CLI_COMMAND} frame ${frameIndex} --dir ${dir}`,
  );
  console.log(
    'Once it is drawn, the frame is also added to every language of the project with the texts of the original, and the answer of the frame command names those languages.',
  );
}

function parseFrameIndex(value: string | undefined): number {
  const frameIndex = Number(value);

  if (value === undefined || !Number.isInteger(frameIndex) || frameIndex < 0) {
    fail(`Pass the index of the frame to remove, starting at 0: ${CLI_COMMAND} remove-frame 2 --dir <folder>`);
  }

  return frameIndex;
}

type RemovedFrame = Pick<FrameRemoved, 'frameIndex' | 'framesTotal' | 'removedScreenshotIndex'>;

async function forgetRemovedFrame(dir: string, workspace: Workspace, removed: RemovedFrame): Promise<void> {
  const { frameIndex, framesTotal, removedScreenshotIndex } = removed;

  for (let index = frameIndex; index <= framesTotal; index++) {
    await removeFrameFiles(dir, index);
  }

  if (removedScreenshotIndex !== null) {
    workspace.screenshots.splice(removedScreenshotIndex, 1);
  }

  delete workspace.frames;
  await writeWorkspace(dir, workspace);
}

export async function removeFrame(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { dir: { type: 'string' }, project: { type: 'string' } },
  });

  const frameIndex = parseFrameIndex(positionals[0]);
  const projectId = await resolveProjectId({ project: values.project, dir: values.dir });

  const response = await request<FrameRemoved>(`/api/v1/projects/${projectId}/frames/${frameIndex}`, {
    method: 'DELETE',
  });

  const { status: code, body } = response;

  if (code !== 200 || body.framesTotal === undefined || body.removedScreenshotIndex === undefined) {
    failRefused(response);
  }

  console.log(body.next ?? `Frame ${frameIndex} is removed from project ${projectId}.`);
  console.log(`Studio link: ${body.studioUrl}`);

  const dir = values.dir ? requireDir(values.dir) : undefined;
  const workspace = dir ? await findWorkspace(dir) : undefined;

  if (!dir || workspace?.projectId !== projectId) {
    return;
  }

  await forgetRemovedFrame(dir, workspace, {
    frameIndex,
    framesTotal: body.framesTotal,
    removedScreenshotIndex: body.removedScreenshotIndex,
  });

  console.log('The frame files of this folder were written again with the new numbers:');
  await status(['--dir', dir]);
}
