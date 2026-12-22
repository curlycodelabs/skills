import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type ApiResponse, CLI_COMMAND, fail, failRefused, request } from './api.js';

export const STORES = ['app-store', 'google-play'] as const;

export type Store = (typeof STORES)[number];

export const STORE_LABELS: Record<Store, string> = {
  'app-store': 'App Store Connect',
  'google-play': 'Google Play',
};

interface UploadLocale {
  storeLocale: string;
  branchLocale: string | null;
  status: string;
  screenshotCount: number;
  replacedCount: number;
  previewUrls: string[];
  reason: string | null;
}

export interface StoreUpload {
  uploadId: string;
  status: string;
  store: Store;
  app: { id: string; name: string; bundleId: string };
  version: string | null;
  mode: 'replace' | 'append';
  reviewNote: string;
  expiresAt: string;
  error: string | null;
  languageNote?: string | null;
  locales: UploadLocale[];
  skipped: { storeLocale: string; reason: string }[];
}

const POLL_INTERVAL_MS = 3000;

const POLL_LIMIT_MS = 15 * 60 * 1000;

const PROGRESS_INTERVAL_MS = 15 * 1000;

const FINISHED = ['done', 'partial', 'failed', 'expired'];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function requireUpload(response: ApiResponse<StoreUpload>): StoreUpload {
  const { status, body } = response;

  if (status >= 300 || !body.uploadId) {
    failRefused(response);
  }

  return body as StoreUpload;
}

async function fetchUpload(uploadId: string): Promise<StoreUpload> {
  return requireUpload(await request<StoreUpload>(`/api/v1/store-uploads/${uploadId}`));
}

export async function waitWhile(upload: StoreUpload, statuses: string[]): Promise<StoreUpload> {
  const startedAt = Date.now();
  let lastProgressAt = startedAt;
  let current = upload;

  while (statuses.includes(current.status)) {
    if (Date.now() - startedAt > POLL_LIMIT_MS) {
      fail(
        `Still ${current.status} after 15 minutes. Follow it later with: ${CLI_COMMAND} ship --status ${current.uploadId}`,
      );
    }

    if (Date.now() - lastProgressAt >= PROGRESS_INTERVAL_MS) {
      lastProgressAt = Date.now();
      console.log(`Still ${current.status}, ${Math.round((lastProgressAt - startedAt) / 1000)} s so far...`);
    }

    await wait(POLL_INTERVAL_MS);
    current = await fetchUpload(current.uploadId);
  }

  return current;
}

export async function waitUntilFinished(upload: StoreUpload): Promise<StoreUpload> {
  const startedAt = Date.now();
  let current = upload;
  let lastLine = '';

  while (!FINISHED.includes(current.status)) {
    if (Date.now() - startedAt > POLL_LIMIT_MS) {
      fail(
        `Still sending after 15 minutes. Follow it later with: ${CLI_COMMAND} ship --status ${current.uploadId}`,
      );
    }

    const line = current.locales.map(({ storeLocale, status }) => `${storeLocale} ${status}`).join(', ');

    if (line !== lastLine) {
      console.log(line);
      lastLine = line;
    }

    await wait(POLL_INTERVAL_MS);
    current = await fetchUpload(current.uploadId);
  }

  return current;
}

export function previewFolder(dir: string | undefined, upload: StoreUpload): string {
  const parent = dir ?? join(tmpdir(), 'storescreenshot-ship');

  return join(parent, `ship-${upload.store}-${upload.uploadId.slice(0, 8)}`);
}

export async function downloadPreviews(folder: string, upload: StoreUpload): Promise<void> {
  await mkdir(folder, { recursive: true });

  for (const locale of upload.locales) {
    for (const [index, url] of locale.previewUrls.entries()) {
      const response = await fetch(url);

      if (!response.ok) {
        fail(`Could not download the preview ${url} (${response.status}).`);
      }

      const file = join(folder, `${locale.storeLocale}-${index + 1}.png`);

      await writeFile(file, Buffer.from(await response.arrayBuffer()));
    }
  }
}

function describeExpiry(expiresAt: string): string {
  const date = new Date(expiresAt);

  if (Number.isNaN(date.getTime())) {
    return `The preview expires at ${expiresAt}.`;
  }

  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const minutes = Math.max(0, Math.round((date.getTime() - Date.now()) / 60000));

  return `The preview expires at ${time} on this machine's clock, in ${minutes} minutes. After that, run the same ship command again for a new one.`;
}

export function printPlan(upload: StoreUpload, folder: string): void {
  const storeLabel = STORE_LABELS[upload.store];
  const version = upload.version ? ` version ${upload.version}` : '';

  console.log(`${storeLabel}: ${upload.app.name} (${upload.app.bundleId})${version}`);
  console.log(`Mode: ${upload.mode === 'replace' ? 'replace the current screenshots' : 'add after the current screenshots'}`);

  for (const locale of upload.locales) {
    const replaced = locale.replacedCount > 0 ? `, replaces ${locale.replacedCount}` : '';
    const from = locale.branchLocale ? ` (from the ${locale.branchLocale} branch)` : '';

    console.log(`  ${locale.storeLocale}: ${locale.screenshotCount} screenshots${replaced}${from}`);
  }

  for (const skip of upload.skipped) {
    console.log(`  ${skip.storeLocale}: skipped, ${skip.reason}`);
  }

  if (upload.languageNote) {
    console.log(`Note: ${upload.languageNote}`);
  }

  console.log(`Preview images: ${folder}`);
  console.log(upload.reviewNote);
  console.log(describeExpiry(upload.expiresAt));
  console.log(
    `Show the user these images and this plan, ask "Send these to ${storeLabel}?", and only after their yes run: ${CLI_COMMAND} ship --confirm ${upload.uploadId}`,
  );
}

export function printResult(upload: StoreUpload): void {
  const storeLabel = STORE_LABELS[upload.store];

  for (const locale of upload.locales) {
    const reason = locale.reason ? `: ${locale.reason}` : '';

    console.log(`  ${locale.storeLocale}: ${locale.status}${reason}`);
  }

  if (upload.status === 'done') {
    console.log(`Every language is on ${storeLabel}. ${upload.reviewNote}`);
    return;
  }

  if (upload.status === 'expired') {
    fail(`The preview expired. Run the ship command again and show the new preview before sending.`);
  }

  if (upload.error) {
    console.log(upload.error);
  }

  fail(
    `Some languages did not reach ${storeLabel}. To send only those again, run: ${CLI_COMMAND} ship --retry ${upload.uploadId}`,
  );
}
