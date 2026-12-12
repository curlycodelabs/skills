import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { resolveBranch, resolveProjectId } from './project.js';

interface FrameText {
  textId: string;
  content: string;
  fontSize?: number;
}

interface FrameTexts {
  frameIndex: number;
  isLocked?: boolean;
  texts: FrameText[];
}

interface TextsFile {
  projectId: string;
  branchId: string;
  locale: string | null;
  frames: FrameTexts[];
}

interface ProjectTexts extends TextsFile {
  studioUrl: string;
}

interface TextChange {
  textId: string;
  frameIndex: number;
  previousContent: string;
  content: string;
}

interface TextsUpdated {
  branchId: string;
  locale: string | null;
  textsUpdated: number;
  texts: TextChange[];
  studioUrl: string;
  next: string;
}

function requireFile(file: string | undefined): string {
  if (!file) {
    fail(
      `Missing --file, the JSON file that holds the texts. Read them with "${CLI_COMMAND} texts --project <id> --file <file>", edit the contents, then send the same file with --send.`,
    );
  }

  return resolve(file);
}

async function readTextsFile(path: string): Promise<TextsFile> {
  let file: Partial<TextsFile>;

  try {
    file = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    fail(`Could not read the texts at ${path}: ${reason}`);
  }

  const { projectId, branchId, frames } = file;

  if (!projectId || !branchId || !Array.isArray(frames)) {
    fail(`${path} is not a texts file. Write one with "${CLI_COMMAND} texts --project <id> --file ${path}".`);
  }

  return { projectId, branchId, locale: file.locale ?? null, frames };
}

function describeFrame({ frameIndex, isLocked, texts }: FrameTexts): string[] {
  if (isLocked) {
    return [`  frame ${frameIndex}: locked on the free plan, its texts cannot be read or changed.`];
  }

  return [`  frame ${frameIndex}:`, ...texts.map(({ content }) => `    ${JSON.stringify(content)}`)];
}

async function sendTexts(path: string): Promise<void> {
  const file = await readTextsFile(path);
  const texts = file.frames.flatMap((frame) =>
    frame.texts.map(({ textId, content }) => ({ textId, content })),
  );

  if (texts.length === 0) {
    fail(`${path} holds no text to send.`);
  }

  const response = await request<TextsUpdated>(`/api/v1/projects/${file.projectId}/texts`, {
    method: 'PUT',
    body: JSON.stringify({ texts, branchId: file.branchId }),
  });

  const { status, body } = response;

  if (status !== 200 || body.textsUpdated === undefined) {
    failRefused(response);
  }

  console.log(`${body.textsUpdated} text(s) changed on branch ${file.branchId} of project ${file.projectId}.`);

  for (const change of body.texts ?? []) {
    console.log(
      `  frame ${change.frameIndex}: ${JSON.stringify(change.previousContent)} -> ${JSON.stringify(change.content)}`,
    );
  }

  if (body.next) {
    console.log(body.next);
  }

  console.log(`Studio link: ${body.studioUrl}`);
}

export async function texts(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      project: { type: 'string' },
      dir: { type: 'string' },
      locale: { type: 'string' },
      branch: { type: 'string' },
      file: { type: 'string' },
      send: { type: 'boolean' },
    },
  });

  const path = requireFile(values.file);

  if (values.send) {
    await sendTexts(path);
    return;
  }

  const projectId = await resolveProjectId({ project: values.project, dir: values.dir });
  const branch = resolveBranch({ locale: values.locale, branch: values.branch });
  const query = new URLSearchParams(branch).toString();
  const response = await request<ProjectTexts>(
    `/api/v1/projects/${projectId}/texts${query ? `?${query}` : ''}`,
  );

  const { status, body } = response;

  if (status !== 200 || !body.branchId || !body.frames) {
    failRefused(response);
  }

  const file: TextsFile = {
    projectId,
    branchId: body.branchId,
    locale: body.locale ?? null,
    frames: body.frames,
  };

  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`);

  const language = body.locale ? ` (${body.locale})` : '';

  console.log(`Texts of branch ${body.branchId}${language} of project ${projectId}:`);
  console.log(body.frames.flatMap(describeFrame).join('\n'));
  console.log(
    `They are in ${path}. Change the "content" of the texts to fix, and nothing else, then run: ${CLI_COMMAND} texts --file ${path} --send`,
  );
}
