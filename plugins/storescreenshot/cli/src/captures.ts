import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { resolveBranch, resolveProjectId } from './project.js';
import { toScreenshot } from './screenshots.js';
import { findWorkspace, requireDir, writeWorkspace } from './workspace.js';

interface CapturesReplaced {
  projectId: string;
  branchId: string;
  locale: string | null;
  capturesReplaced: number;
  branchesUpdated: string[];
  studioUrl: string;
  captureWarning?: string;
  next: string;
}

interface CaptureArgument {
  index: number | undefined;
  path: string;
}

const INDEXED_ARGUMENT = /^(\d+)=(.+)$/;

const USAGE = `Pass the new captures as <index>=<file>, where the index of the first screenshot is 0:
  ${CLI_COMMAND} captures --project <id> 1=<file> 2=<file> 7=<file>
To replace every capture at once, pass every file with no index, in gallery order.`;

function parseCapture(argument: string): CaptureArgument {
  const match = INDEXED_ARGUMENT.exec(argument);

  if (!match?.[1] || !match[2]) {
    return { index: undefined, path: resolve(argument) };
  }

  return { index: Number(match[1]), path: resolve(match[2]) };
}

function readIndexes(captures: CaptureArgument[]): number[] | undefined {
  const indexes = captures.flatMap(({ index }) => (index === undefined ? [] : [index]));

  if (indexes.length === 0) {
    return undefined;
  }

  if (indexes.length !== captures.length) {
    fail(`Give an index to every capture, or to none.\n${USAGE}`);
  }

  return indexes;
}

async function updateLocalCaptures(
  dir: string | undefined,
  projectId: string,
  captures: CaptureArgument[],
): Promise<void> {
  if (!dir) {
    return;
  }

  const folder = requireDir(dir);
  const workspace = await findWorkspace(folder);

  if (workspace?.projectId !== projectId) {
    return;
  }

  captures.forEach(({ index, path }, order) => {
    workspace.screenshots[index ?? order] = path;
  });

  await writeWorkspace(folder, workspace);
}

export async function captures(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      project: { type: 'string' },
      dir: { type: 'string' },
      locale: { type: 'string' },
      branch: { type: 'string' },
    },
  });

  if (positionals.length === 0) {
    fail(USAGE);
  }

  const projectId = await resolveProjectId({ project: values.project, dir: values.dir });
  const branch = resolveBranch({ locale: values.locale, branch: values.branch });
  const files = positionals.map(parseCapture);
  const screenshotIndexes = readIndexes(files);
  const screenshots = await Promise.all(files.map(({ path }) => toScreenshot(path)));

  console.log(`Sending ${screenshots.length} capture(s) to project ${projectId}...`);

  const response = await request<CapturesReplaced>(`/api/v1/projects/${projectId}/captures`, {
    method: 'PUT',
    body: JSON.stringify({ screenshots, screenshotIndexes, ...branch }),
  });

  const { status, body } = response;

  if (status !== 200 || body.capturesReplaced === undefined || !body.branchId) {
    failRefused(response);
  }

  const language = body.locale ? ` (${body.locale})` : '';

  console.log(
    `${body.capturesReplaced} of ${screenshots.length} capture(s) replaced on branch ${body.branchId}${language} of project ${projectId}.`,
  );

  const followers = (body.branchesUpdated ?? []).filter((id) => id !== body.branchId);

  if (followers.length > 0) {
    console.log(`These branches showed the same captures and were updated too: ${followers.join(', ')}.`);
  }

  if (!body.locale && !branch.branchId) {
    await updateLocalCaptures(values.dir, projectId, files);
  }

  if (body.captureWarning) {
    console.log(`Warning: ${body.captureWarning}`);
  }

  if (body.next) {
    console.log(body.next);
  }

  console.log(`Studio link: ${body.studioUrl}`);
}
