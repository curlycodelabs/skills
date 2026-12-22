import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { API_URL, CLI_COMMAND, fail, failRefused, request } from './api.js';
import { readDescription, toScreenshot } from './screenshots.js';
import {
  type BriefRequest,
  BRIEF_FILE,
  findWorkspace,
  requireDir,
  writeBriefInstructions,
} from './workspace.js';

interface ProjectStarted {
  projectId: string;
  format?: string;
  studioUrl: string;
  language?: string | null;
  agent: { modelStatus: string; warning?: string; captureWarning?: string; brief: BriefRequest };
}

export async function start(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: 'string' },
      'app-name': { type: 'string' },
      'description-file': { type: 'string' },
      description: { type: 'string' },
      agent: { type: 'string' },
      model: { type: 'string' },
      language: { type: 'string' },
    },
  });

  const dir = requireDir(values.dir);
  const appName = values['app-name'];
  const { agent, model, language } = values;

  if (!appName) {
    fail('Missing --app-name.');
  }

  if (!agent || !model) {
    fail(
      'Missing --agent or --model. Pass the name of your coding agent (for example "Claude Code") and the exact model that will draw the screenshots.',
    );
  }

  if (positionals.length === 0) {
    fail('Pass the screenshot files, in gallery order.');
  }

  const existing = await findWorkspace(dir);

  if (existing) {
    fail(
      `${dir} already holds the run of project ${existing.projectId}. Carry on with "${CLI_COMMAND} status --dir ${dir}", or use an empty folder for a new project.`,
    );
  }

  const prompt = await readDescription({
    file: values['description-file'],
    text: values.description,
  });
  const screenshots = await Promise.all(positionals.map(toScreenshot));

  console.log(`Creating the project of ${appName} from ${screenshots.length} screenshots...`);

  const response = await request<ProjectStarted>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify({ appName, prompt, screenshots, source: 'cli', agent, model, language }),
  });

  const { status, body } = response;
  const { projectId, format, studioUrl, agent: run } = body;

  if (status !== 201 || !projectId || !studioUrl) {
    failRefused(response);
  }

  if (!run) {
    console.log(`Project created on ${API_URL}, which designs it on its own server.`);
    console.log(`Open it: ${studioUrl}`);
    return;
  }

  const workspace = {
    apiUrl: API_URL,
    projectId,
    studioUrl,
    screenshots: positionals.map((path) => resolve(path)),
  };

  const instructions = await writeBriefInstructions(dir, workspace, run.brief);

  console.log(`Project ${projectId} created. Nothing is drawn yet: you design it.`);
  console.log(`Studio link: ${studioUrl}`);

  if (body.language) {
    console.log(`Language of the original: ${body.language}. Write every text of the brief in it.`);
  }

  if (format === 'tablet') {
    console.log(
      'The captures are tablet captures, so this is an iPad project: every frame is a 3:4 canvas around a tablet, and the set exports for the App Store only, at 2064 x 2752.',
    );
  }

  if (run.warning) {
    console.log(`Warning: ${run.warning}`);
  }

  if (run.captureWarning) {
    console.log(`Warning: ${run.captureWarning}`);
  }

  console.log(
    `Next: read ${instructions}, look at every screenshot, write the brief to ${resolve(dir, BRIEF_FILE)}, then run: ${CLI_COMMAND} brief --dir ${dir}`,
  );
}
