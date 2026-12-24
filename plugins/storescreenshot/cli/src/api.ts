import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface ApiError {
  error?: string;
  problems?: string[];
  attemptsLeft?: number;
}

export interface ApiResponse<T> {
  status: number;
  body: Partial<T> & ApiError;
}

interface RequestOptions {
  method?: string;
  body?: string;
}

const DEFAULT_API_URL = 'https://storescreenshot.app';

export const API_URL = (process.env.STORESCREENSHOT_API_URL || DEFAULT_API_URL).replace(
  /\/$/,
  '',
);

export const IS_DEFAULT_API_URL = API_URL === DEFAULT_API_URL;

function tokenFileName(): string {
  if (IS_DEFAULT_API_URL) {
    return 'token';
  }

  return `token-${new URL(API_URL).host.replace(/[^a-z0-9.-]/gi, '_')}`;
}

export const TOKEN_FILE = join(homedir(), '.config', 'storescreenshot', tokenFileName());

// npm can be set to hold back recent releases (min-release-age). An older CLI does not know every command of the live guide, so the printed commands lift that delay, for this package only.
const NPX_COMMAND = 'npx -y --min-release-age=0 @curlystudio/storescreenshot@latest';

// On another server, the printed commands carry the variable, so they work when pasted as they are.
export const CLI_COMMAND = IS_DEFAULT_API_URL
  ? NPX_COMMAND
  : `STORESCREENSHOT_API_URL=${API_URL} ${NPX_COMMAND}`;

export const SETUP_GUIDE_URL = 'https://storescreenshot.app/setup.md';

export const TOKEN_HELP = `Connect your StoreScreenshot account once with:
  ${CLI_COMMAND} login`;

async function readSavedToken(): Promise<string | undefined> {
  try {
    return (await readFile(TOKEN_FILE, 'utf8')).trim() || undefined;
  } catch {
    return undefined;
  }
}

const TOKEN = process.env.STORESCREENSHOT_TOKEN || (await readSavedToken());

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function unreachable(error: unknown): never {
  const reason = error instanceof Error ? error.message : String(error);

  fail(`Could not reach ${API_URL}: ${reason}\nRun the same command again to retry.`);
}

function parseBody<T>(text: string): Partial<T> & ApiError {
  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text) ?? {};
  } catch {
    const body: ApiError = { error: text.slice(0, 200) };

    return body as Partial<T> & ApiError;
  }
}

async function parseResponse<T>(response: Response): Promise<ApiResponse<T>> {
  return { status: response.status, body: parseBody<T>(await response.text()) };
}

export async function request<T>(path: string, init: RequestOptions = {}): Promise<ApiResponse<T>> {
  if (!TOKEN) {
    fail(`Not connected to StoreScreenshot yet.\n${TOKEN_HELP}`);
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    });

    return await parseResponse<T>(response);
  } catch (error) {
    unreachable(error);
  }
}

// For a step the command can do without: no answer means no token, no network, or a server that is too slow.
export async function tryRequest<T>(
  path: string,
  init: RequestOptions,
  timeoutMs: number,
): Promise<ApiResponse<T> | undefined> {
  if (!TOKEN) {
    return undefined;
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    });

    return await parseResponse<T>(response);
  } catch {
    return undefined;
  }
}

export async function postJson<T>(path: string, payload: unknown): Promise<ApiResponse<T>> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    return await parseResponse<T>(response);
  } catch (error) {
    unreachable(error);
  }
}

export function failRefused({ status, body }: ApiResponse<unknown>): never {
  if (status === 401) {
    fail(`The token was refused.\n${TOKEN_HELP}`);
  }

  fail(`StoreScreenshot refused the request (${status}): ${body.error ?? 'no details'}`);
}
