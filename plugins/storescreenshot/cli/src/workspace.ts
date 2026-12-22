import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

import { API_URL, CLI_COMMAND, fail } from './api.js';

interface Zone {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Canvas {
  width: number;
  height: number;
}

export interface FrameLayout {
  canvas?: Canvas;
  phone?: Zone;
  textBand: { top: number; bottom: number };
  headline: string;
  subhead?: string;
  textColor: string;
  text?: { align: string; left: number; right: number };
  callout?: Zone & { crop: { x: number; y: number; width: number; height: number } };
}

export interface StoredFrame extends FrameLayout {
  screenshotIndex: number;
}

export interface Workspace {
  apiUrl: string;
  projectId: string;
  studioUrl: string;
  screenshots: string[];
  frames?: Record<string, StoredFrame>;
}

export interface BriefRequest {
  instructions: string;
  screenshotUrls: string[];
}

export interface FrameInstructions {
  frameIndex: number;
  status: string;
  screenshotIndex: number;
  drawings: number;
  screenshotUrl?: string;
  layers: string[];
  instructions: string | null;
  layout?: FrameLayout;
  current?: { backSvgUrl: string; sideSvgUrl?: string };
  isLocked?: boolean;
  calloutNote?: string;
}

const WORKSPACE_FILE = 'project.json';

export const BRIEF_INSTRUCTIONS_FILE = 'brief-instructions.md';

export const BRIEF_FILE = 'brief.json';

export function requireDir(dir: string | undefined): string {
  if (!dir) {
    fail('Missing --dir, the folder of this run (the capture folder).');
  }

  return resolve(dir);
}

export function framePaths(dir: string, frameIndex: number) {
  return {
    instructions: join(dir, `frame-${frameIndex}.md`),
    back: join(dir, `frame-${frameIndex}-back.svg`),
    side: join(dir, `frame-${frameIndex}-side.svg`),
    currentBack: join(dir, `frame-${frameIndex}-current-back.svg`),
    currentSide: join(dir, `frame-${frameIndex}-current-side.svg`),
    previewSvg: join(dir, `frame-${frameIndex}-preview.svg`),
    preview: join(dir, `frame-${frameIndex}-preview.png`),
  };
}

export const LOCKED_FRAME_NOTE =
  'It is locked on the free plan: the user sees it blurred in the studio until they buy the lifetime license, and it cannot be drawn again until then. Its local files were deleted, so do not try to recover or rebuild its drawing.';

export async function removeFrameFiles(dir: string, frameIndex: number): Promise<void> {
  await Promise.all(
    Object.values(framePaths(dir, frameIndex)).map((path) => rm(path, { force: true })),
  );
}

export async function findWorkspace(dir: string): Promise<Workspace | undefined> {
  try {
    return JSON.parse(await readFile(join(dir, WORKSPACE_FILE), 'utf8'));
  } catch {
    return undefined;
  }
}

export async function readWorkspace(dir: string): Promise<Workspace> {
  const workspace = await findWorkspace(dir);

  if (!workspace) {
    fail(
      `No StoreScreenshot run in ${dir}. Start one with "${CLI_COMMAND} start", or load an existing project with "${CLI_COMMAND} status --project <id> --dir ${dir}".`,
    );
  }

  if (workspace.apiUrl !== API_URL) {
    fail(`This run was started on ${workspace.apiUrl}, but the command now targets ${API_URL}.`);
  }

  return workspace;
}

export async function writeWorkspace(dir: string, workspace: Workspace): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, WORKSPACE_FILE), `${JSON.stringify(workspace, null, 2)}\n`);
}

async function download(url: string, path: string): Promise<boolean> {
  try {
    const response = await fetch(url);

    if (!response.ok) {
      return false;
    }

    await writeFile(path, Buffer.from(await response.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

async function localScreenshot(
  dir: string,
  workspace: Workspace,
  index: number,
  url: string | undefined,
): Promise<string> {
  const known = workspace.screenshots[index];

  if (known) {
    return known;
  }

  if (!url) {
    return 'not available';
  }

  const path = join(dir, `screenshot-${index}${extname(new URL(url).pathname) || '.png'}`);

  if (!(await download(url, path))) {
    return url;
  }

  workspace.screenshots[index] = path;
  return path;
}

export async function writeBriefInstructions(
  dir: string,
  workspace: Workspace,
  brief: BriefRequest,
): Promise<string> {
  await mkdir(dir, { recursive: true });

  const screenshots = await Promise.all(
    brief.screenshotUrls.map((url, index) => localScreenshot(dir, workspace, index, url)),
  );

  const path = join(dir, BRIEF_INSTRUCTIONS_FILE);
  const lines = [
    '# Brief',
    '',
    'The screenshots, in gallery order. Open and look at every one of them before you write:',
    ...screenshots.map((screenshot, index) => `- screenshotIndex ${index}: ${screenshot}`),
    '',
    `Write the brief as one JSON object to ${join(dir, BRIEF_FILE)}, then send it:`,
    `${CLI_COMMAND} brief --dir ${dir}`,
    '',
    '---',
    '',
    brief.instructions,
    '',
  ];

  await writeFile(path, lines.join('\n'));
  await writeWorkspace(dir, workspace);
  return path;
}

async function describeCurrent(dir: string, frame: FrameInstructions): Promise<string[]> {
  if (!frame.current) {
    return [];
  }

  const paths = framePaths(dir, frame.frameIndex);
  const { backSvgUrl, sideSvgUrl } = frame.current;
  const back = (await download(backSvgUrl, paths.currentBack)) ? paths.currentBack : backSvgUrl;
  const lines = [
    'This frame is already drawn. Sending it again adds a new version, so change only what the user asked for. A layer you do not write again keeps its current drawing.',
    `Current BACK layer: ${back}`,
  ];

  if (sideSvgUrl) {
    const side = (await download(sideSvgUrl, paths.currentSide)) ? paths.currentSide : sideSvgUrl;

    lines.push(`Current SIDE layer: ${side}`);
  }

  return [...lines, ''];
}

async function writeFrame(
  dir: string,
  workspace: Workspace,
  frame: FrameInstructions,
): Promise<void> {
  if (frame.isLocked) {
    await removeFrameFiles(dir, frame.frameIndex);
    return;
  }

  if (!frame.instructions) {
    return;
  }

  const paths = framePaths(dir, frame.frameIndex);
  const hasSide = frame.layers.includes('side');
  const screenshot = await localScreenshot(
    dir,
    workspace,
    frame.screenshotIndex,
    frame.screenshotUrl,
  );

  const lines = [
    `# Frame ${frame.frameIndex}`,
    '',
    `Open this screenshot first. The instructions below call it "the attached image": ${screenshot}`,
    `Layers to draw: ${frame.layers.join(', ')}`,
    `Write the BACK layer to ${paths.back}`,
    ...(hasSide ? [`Write the SIDE layer to ${paths.side}`] : []),
    ...(frame.layout
      ? [
          `Look at your drawing before you send it: ${CLI_COMMAND} preview ${frame.frameIndex} --dir ${dir}`,
          `It writes ${paths.preview}, your layers under the device and the headline band. Open that image, fix what reads badly, and run it again.`,
        ]
      : []),
    `Then send the frame: ${CLI_COMMAND} frame ${frame.frameIndex} --dir ${dir}`,
    ...(frame.calloutNote ? [`Note: ${frame.calloutNote}`] : []),
    '',
    ...(await describeCurrent(dir, frame)),
    '---',
    '',
    frame.instructions,
    '',
  ];

  await writeFile(paths.instructions, lines.join('\n'));
}

export async function writeFrameInstructions(
  dir: string,
  workspace: Workspace,
  frames: FrameInstructions[],
): Promise<void> {
  await mkdir(dir, { recursive: true });

  for (const frame of frames) {
    await writeFrame(dir, workspace, frame);

    if (frame.layout) {
      workspace.frames = {
        ...workspace.frames,
        [frame.frameIndex]: { ...frame.layout, screenshotIndex: frame.screenshotIndex },
      };
    }
  }

  await writeWorkspace(dir, workspace);
}

export function describeFrames(dir: string, frames: FrameInstructions[]): string[] {
  return frames.map(({ frameIndex, status, drawings, isLocked }) => {
    if (isLocked) {
      return `  frame ${frameIndex}: ready and locked on the free plan. ${LOCKED_FRAME_NOTE}`;
    }

    const state = status === 'ready' ? `ready, ${drawings} drawing(s) sent` : status;

    return `  frame ${frameIndex}: ${state}. Instructions: ${framePaths(dir, frameIndex).instructions}`;
  });
}
