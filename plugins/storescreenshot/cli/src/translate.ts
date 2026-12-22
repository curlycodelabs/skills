import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { resolveProjectId } from './project.js';

interface TranslatedText {
  frameIndex: number;
  source: string;
  content: string;
  maxCharacters: number;
  isTooLong: boolean;
}

interface Translated {
  projectId: string;
  branchId: string;
  locale: string;
  branchCreated: boolean;
  studioUrl: string;
  texts?: TranslatedText[];
}

function describeText({ frameIndex, source, content, maxCharacters, isTooLong }: TranslatedText): string {
  const warning = isTooLong ? `  TOO LONG, ${maxCharacters} characters at most` : '';

  return `  frame ${frameIndex}: ${JSON.stringify(source)} -> ${JSON.stringify(content)}${warning}`;
}

export async function translate(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      project: { type: 'string' },
      dir: { type: 'string' },
      locale: { type: 'string' },
    },
  });

  if (!values.locale) {
    fail('Pass --locale, the language to translate the project into, for example en or fr.');
  }

  const projectId = await resolveProjectId({ project: values.project, dir: values.dir });

  console.log(`Translating the texts of project ${projectId}...`);

  const response = await request<Translated>(`/api/v1/projects/${projectId}/translations`, {
    method: 'POST',
    body: JSON.stringify({ locale: values.locale }),
  });

  const { status, body } = response;

  if (status !== 201 || !body.branchId) {
    failRefused(response);
  }

  console.log(
    body.branchCreated
      ? `The ${body.locale} branch is ready (${body.branchId}), with the texts translated.`
      : `The project already has its ${body.locale} branch (${body.branchId}). Its texts were not changed.`,
  );
  if (body.texts?.length) {
    console.log(body.texts.map(describeText).join('\n'));
    console.log(
      `Read each text as a native speaker of ${body.locale} would. To fix one that is too long or sounds translated: ${CLI_COMMAND} texts --project ${projectId} --locale ${body.locale} --file <file>, change its content, then ${CLI_COMMAND} texts --file <file> --send`,
    );
  }

  console.log(
    `It still shows the captures of the original. Retake them with the app in that language, then run: ${CLI_COMMAND} captures --project ${projectId} --locale ${body.locale} <files in gallery order>`,
  );
  console.log(`Studio link: ${body.studioUrl}`);
}
