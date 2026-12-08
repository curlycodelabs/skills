import { parseArgs } from 'node:util';

import { TOKEN_HELP, fail, request } from './api.js';
import { readDescription, toScreenshot } from './screenshots.js';

interface ProjectCreated {
  creditsSpent: number;
  studioUrl: string;
}

interface NotEnoughCredits {
  creditsNeeded: number;
  creditsAvailable: number;
  pricingUrl: string;
}

// The flow before agents designed the screenshots. It stays until every StoreScreenshot server asks for "start".
export async function send(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'app-name': { type: 'string' },
      'description-file': { type: 'string' },
      description: { type: 'string' },
    },
  });

  const appName = values['app-name'];

  if (!appName) {
    fail('Missing --app-name.');
  }

  const prompt = await readDescription({
    file: values['description-file'],
    text: values.description,
  });

  if (positionals.length === 0) {
    fail('Pass the screenshot files to send, in gallery order.');
  }

  const screenshots = await Promise.all(positionals.map(toScreenshot));

  console.log(`Sending ${screenshots.length} screenshots for ${appName}...`);

  const { status, body } = await request<ProjectCreated & NotEnoughCredits>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify({ appName, prompt, screenshots, source: 'cli' }),
  });

  if (status === 201) {
    console.log(`Project created. ${body.creditsSpent} credits spent.`);
    console.log(`Open it: ${body.studioUrl}`);
    console.log('The screenshots appear frame by frame over the next minutes.');
    return;
  }

  if (status === 401) {
    fail(`The token was refused.\n${TOKEN_HELP}`);
  }

  if (status === 402) {
    fail(
      `Not enough screenshot credits: ${body.creditsNeeded} needed, ${body.creditsAvailable} left.\n` +
        `Buy credits at ${body.pricingUrl}, then run the same command again. Your captures are saved.`,
    );
  }

  fail(`StoreScreenshot refused the request (${status}): ${body.error ?? 'no details'}`);
}
