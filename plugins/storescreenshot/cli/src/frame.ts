import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import {
  LOCKED_FRAME_NOTE,
  framePaths,
  readWorkspace,
  removeFrameFiles,
  requireDir,
} from './workspace.js';

interface FrameAccepted {
  frameIndex: number;
  version: number;
  isRedraw: boolean;
  isFallback: boolean;
  framesReady: number;
  framesTotal: number;
  rejection: string;
  warning: string;
  isLocked: boolean;
  languageBranches: { branchId: string; locale: string | null }[];
}

async function readSvg(path: string, layer: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    fail(`Could not read the ${layer} layer at ${path}. Write the SVG there first.`);
  }
}

async function readOptionalSvg(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

interface FrameLayers {
  back: string;
  side: string | undefined;
}

async function readLayers(
  dir: string,
  frameIndex: number,
  given: { back: string | undefined; side: string | undefined },
): Promise<FrameLayers> {
  const paths = framePaths(dir, frameIndex);
  const newBack = given.back ? await readSvg(resolve(given.back), 'BACK') : await readOptionalSvg(paths.back);
  const newSide = given.side ? await readSvg(resolve(given.side), 'SIDE') : await readOptionalSvg(paths.side);

  if (newBack === undefined && newSide === undefined) {
    fail(`Nothing to send for frame ${frameIndex}. Write the BACK layer to ${paths.back} first.`);
  }

  // On a redraw, a layer the agent left alone keeps its current drawing.
  const back = newBack ?? (await readSvg(paths.currentBack, 'BACK'));
  const side = newSide ?? (await readOptionalSvg(paths.currentSide));

  return { back, side };
}

function parseFrameIndex(value: string | undefined): number {
  const frameIndex = Number(value);

  if (value === undefined || !Number.isInteger(frameIndex) || frameIndex < 0) {
    fail(`Pass the index of the frame, starting at 0: ${CLI_COMMAND} frame 0 --dir <folder>`);
  }

  return frameIndex;
}

export async function frame(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      back: { type: 'string' },
      side: { type: 'string' },
      note: { type: 'string' },
    },
  });

  const dir = requireDir(values.dir);
  const frameIndex = parseFrameIndex(positionals[0]);
  const workspace = await readWorkspace(dir);
  const { back, side } = await readLayers(dir, frameIndex, {
    back: values.back,
    side: values.side,
  });

  const response = await request<FrameAccepted>(
    `/api/v1/projects/${workspace.projectId}/frames/${frameIndex}`,
    { method: 'PUT', body: JSON.stringify({ back, side, note: values.note }) },
  );

  const { status, body } = response;

  if (status === 422) {
    const attempts =
      body.attemptsLeft === undefined
        ? ''
        : `\n${body.attemptsLeft} attempt(s) left before the server places a flat backdrop on this frame.`;

    fail(
      `The drawing of frame ${frameIndex} was refused: ${body.error ?? 'no details'}\nFix the SVG and run the same command again.${attempts}`,
    );
  }

  if (status !== 200 || body.framesReady === undefined || body.framesTotal === undefined) {
    failRefused(response);
  }

  const outcome = body.isRedraw ? 'has a new version' : 'is ready';

  console.log(`Frame ${frameIndex} ${outcome} (version ${body.version}).`);

  if (body.isLocked) {
    await removeFrameFiles(dir, frameIndex);
    console.log(LOCKED_FRAME_NOTE);
  }

  if (body.warning) {
    console.log(`Warning: ${body.warning}`);
  }

  if (body.isFallback && body.rejection) {
    console.log(`Reason of the last refusal: ${body.rejection}`);
  }

  const languages = (body.languageBranches ?? []).map(({ branchId, locale }) => locale ?? branchId);

  if (languages.length > 0) {
    const { projectId } = workspace;
    const screenshotIndex = workspace.frames?.[frameIndex]?.screenshotIndex ?? frameIndex;

    console.log(
      `Frame ${frameIndex} was also added to these languages, with the texts and the capture of the original: ${languages.join(', ')}.`,
    );
    console.log(
      `For each of them, write its texts in that language: run "${CLI_COMMAND} texts --project ${projectId} --locale <code> --file <file>", change the content of the texts of frame ${frameIndex}, then run the same command with --send. When the app is translated, send the capture retaken in that language: ${CLI_COMMAND} captures --project ${projectId} --locale <code> ${screenshotIndex}=<file>`,
    );
  }

  console.log(
    `${body.framesReady} of ${body.framesTotal} frames ${body.framesReady === 1 ? 'is' : 'are'} ready.`,
  );

  if (body.framesReady === body.framesTotal) {
    console.log(`Every frame is ready. Give the user the studio link: ${workspace.studioUrl}`);
    return;
  }

  console.log(
    `Next: draw and send the next frame that is not ready. "${CLI_COMMAND} status --dir ${dir}" lists them.`,
  );
}
