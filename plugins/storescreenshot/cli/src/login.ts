import { spawn } from 'node:child_process';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { TOKEN_FILE, TOKEN_HELP, fail, postJson } from './api.js';

interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUrlComplete: string;
  interval: number;
  expiresIn: number;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function saveToken(token: string): Promise<void> {
  await mkdir(dirname(TOKEN_FILE), { recursive: true });
  await writeFile(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
  await chmod(TOKEN_FILE, 0o600);
}

const OPEN_COMMANDS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'open',
  win32: 'explorer',
};

function openInBrowser(url: string): void {
  const command = OPEN_COMMANDS[process.platform] ?? 'xdg-open';

  try {
    // A missing opener (no xdg-open on a server) is reported as an 'error' event, not thrown.
    spawn(command, [url], { stdio: 'ignore', detached: true })
      .on('error', () => undefined)
      .unref();
  } catch {
    return;
  }
}

const sleep = (seconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

const CODE_EXPIRED = 'The code expired before it was approved. Run login again to get a new one.';

const LOGIN_FAILURES = new Map([
  ['access_denied', 'The request was denied in the browser. Run login again to retry.'],
  ['expired_token', CODE_EXPIRED],
  ['invalid_grant', 'This login request is no longer valid. Run login again.'],
]);

async function waitForApproval({
  deviceCode,
  interval,
  expiresIn,
}: Pick<DeviceCode, 'deviceCode' | 'interval' | 'expiresIn'>): Promise<string> {
  const deadline = Date.now() + expiresIn * 1000;
  let delay = interval;

  while (Date.now() < deadline) {
    await sleep(delay);
    const { status, body } = await postJson<{ token: string }>('/api/v1/cli/token', {
      deviceCode,
    });

    if (status === 200 && body.token) {
      return body.token;
    }

    if (body.error === 'slow_down') {
      delay += 5;
      continue;
    }

    if (body.error !== 'authorization_pending') {
      const known = body.error === undefined ? undefined : LOGIN_FAILURES.get(body.error);

      fail(known ?? `Login failed (${status}): ${body.error ?? 'no details'}`);
    }
  }

  fail(CODE_EXPIRED);
}

async function loginInBrowser(): Promise<void> {
  const { status, body } = await postJson<DeviceCode>('/api/v1/cli/device-code', {});
  const { deviceCode, userCode, verificationUrlComplete, interval, expiresIn } = body;

  if (
    status !== 200 ||
    deviceCode === undefined ||
    verificationUrlComplete === undefined ||
    interval === undefined ||
    expiresIn === undefined
  ) {
    fail(`Could not start the login (${status}): ${body.error ?? 'no details'}`);
  }

  console.log('To connect StoreScreenshot, open this link and click Authorize:');
  console.log(`  ${verificationUrlComplete}`);
  console.log(`Check that the page shows the code ${userCode}.`);
  console.log('New to StoreScreenshot? The same page lets you sign up for free.');
  openInBrowser(verificationUrlComplete);
  console.log('Waiting for approval...');

  const token = await waitForApproval({ deviceCode, interval, expiresIn });
  await saveToken(token);
  console.log(`Connected. Token saved to ${TOKEN_FILE}.`);
}

async function loginWithStdinToken(): Promise<void> {
  const token = await readStdin();

  if (!token.startsWith('ss_')) {
    fail(`That does not look like a StoreScreenshot token.\n${TOKEN_HELP}`);
  }

  await saveToken(token);
  console.log(`Token saved to ${TOKEN_FILE}.`);
}

export function login(argv: string[]): Promise<void> {
  if (argv.includes('--token-stdin')) {
    return loginWithStdinToken();
  }

  return loginInBrowser();
}
