import { parseArgs } from 'node:util';

import { fail, request } from './api.js';
import { resolveProjectId } from './project.js';
import {
  type Store,
  type StoreUpload,
  STORES,
  downloadPreviews,
  previewFolder,
  printPlan,
  printResult,
  requireUpload,
  waitUntilFinished,
  waitWhile,
} from './store-upload.js';

interface PreviewOptions {
  projectId: string;
  store: Store;
  bundleId: string | undefined;
  packageName: string | undefined;
  mode: string | undefined;
  locales: string[] | undefined;
  language: string | undefined;
  dir: string | undefined;
}

interface Account {
  stores?: { store: Store; lastError: string | null }[];
}

async function connectedStores(): Promise<Store[]> {
  const { body } = await request<Account>('/api/v1/me');
  const stores = (body.stores ?? []).map(({ store }) => store);

  if (stores.length === 0) {
    fail(
      'No store is connected to this StoreScreenshot account. Connect one with the connect command, from the path of the key file, or let the user do it in Settings, Stores, in the browser. Never read the key file or ask for its content.',
    );
  }

  return STORES.filter((store) => stores.includes(store));
}

async function parseStores(value: string | undefined): Promise<Store[]> {
  if (value === 'all') {
    return connectedStores();
  }

  const store = STORES.find((name) => name === value);

  if (!store) {
    fail('Pass --store app-store, google-play, or all.');
  }

  return [store];
}

async function showPlan(upload: StoreUpload, dir: string | undefined): Promise<void> {
  const folder = previewFolder(dir, upload);

  await downloadPreviews(folder, upload);
  printPlan(upload, folder);
}

async function previewStore(options: PreviewOptions): Promise<void> {
  const { projectId, store, bundleId, packageName, mode, locales, language, dir } = options;

  console.log(`Rendering the screenshots for ${store}. Each language takes about a minute...`);

  const created = requireUpload(
    await request<StoreUpload>(`/api/v1/projects/${projectId}/store-uploads`, {
      method: 'POST',
      body: JSON.stringify({
        store,
        bundleId: store === 'app-store' ? bundleId : undefined,
        packageName: store === 'google-play' ? packageName : undefined,
        mode,
        locales,
        language,
        source: 'cli',
      }),
    }),
  );

  const upload = await waitWhile(created, ['rendering']);

  if (upload.status !== 'previewed') {
    fail(
      `The preview failed and nothing reached the store. ${upload.error ?? ''} Fix it, then run the ship command again for a new preview.`,
    );
  }

  await showPlan(upload, dir);
}

async function sendUpload(uploadId: string, path: 'send' | 'retry'): Promise<void> {
  const sent = requireUpload(
    await request<StoreUpload>(`/api/v1/store-uploads/${uploadId}/${path}?source=cli`, {
      method: 'POST',
    }),
  );

  console.log(`Sending ${sent.app.name} to ${sent.store}...`);

  const upload = await waitWhile(sent, ['rendering']);

  printResult(await waitUntilFinished(upload));
}

async function followUpload(uploadId: string, dir: string | undefined): Promise<void> {
  const current = requireUpload(await request<StoreUpload>(`/api/v1/store-uploads/${uploadId}`));
  const upload = await waitWhile(current, ['rendering']);

  if (upload.status === 'previewed') {
    console.log('Nothing was sent yet: this upload is a preview that waits for the yes of the user.');
    await showPlan(upload, dir);
    return;
  }

  printResult(await waitUntilFinished(upload));
}

export async function ship(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      store: { type: 'string' },
      'bundle-id': { type: 'string' },
      'package-name': { type: 'string' },
      mode: { type: 'string' },
      locales: { type: 'string' },
      language: { type: 'string' },
      dir: { type: 'string' },
      project: { type: 'string' },
      confirm: { type: 'string' },
      retry: { type: 'string' },
      status: { type: 'string' },
    },
  });

  if (values.confirm) {
    await sendUpload(values.confirm, 'send');
    return;
  }

  if (values.retry) {
    await sendUpload(values.retry, 'retry');
    return;
  }

  if (values.status) {
    await followUpload(values.status, values.dir);
    return;
  }

  if (values.mode && values.mode !== 'replace' && values.mode !== 'append') {
    fail('Pass --mode replace or append.');
  }

  const stores = await parseStores(values.store);
  const projectId = await resolveProjectId({ project: values.project, dir: values.dir });
  const locales = values.locales?.split(',').map((code) => code.trim()).filter(Boolean);

  for (const store of stores) {
    await previewStore({
      projectId,
      store,
      bundleId: values['bundle-id'],
      packageName: values['package-name'],
      mode: values.mode,
      locales,
      language: values.language,
      dir: values.dir,
    });
  }
}
