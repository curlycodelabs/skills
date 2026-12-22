import { readFile, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CLI_COMMAND, fail, failRefused, request } from './api.js';
import { STORE_LABELS, STORES } from './store-upload.js';

interface Connected {
  store: string;
  account: string;
}

const MAX_KEY_FILE_BYTES = 20_000;

const KEY_FILE_NAME = /_([A-Z0-9]{10})(?=[ .(]|$)/;

async function readKeyFile(path: string): Promise<string> {
  try {
    const { size } = await stat(path);

    if (size > MAX_KEY_FILE_BYTES) {
      fail(`${path} is too large to be a store key.`);
    }

    return await readFile(path, 'utf8');
  } catch {
    fail(`Could not read ${path}.`);
  }
}

interface AppStoreOptions {
  keyId: string | undefined;
  issuerId: string | undefined;
}

function appStorePayload(path: string, privateKey: string, options: AppStoreOptions) {
  const keyId = options.keyId ?? KEY_FILE_NAME.exec(basename(path))?.[1];

  if (!keyId) {
    fail(
      'Pass --key-id, the 10 characters Apple shows next to the key. The file name no longer holds it (AuthKey_XXXXXXXXXX.p8).',
    );
  }

  return {
    store: 'app-store',
    keyKind: options.issuerId ? 'team' : 'individual',
    keyId,
    issuerId: options.issuerId ?? null,
    privateKey,
  };
}

// Prints the outcome only. The content of the key file never reaches the output, where an agent would read it.
export async function connect(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      store: { type: 'string' },
      'key-file': { type: 'string' },
      'key-id': { type: 'string' },
      'issuer-id': { type: 'string' },
    },
  });

  const keyFile = values['key-file'];

  if (!keyFile) {
    fail('Pass --key-file, the path of the .p8 key (App Store) or of the service account JSON (Google Play).');
  }

  const path = resolve(keyFile);
  const store = STORES.find((name) => name === (values.store ?? (path.endsWith('.json') ? 'google-play' : 'app-store')));

  if (!store) {
    fail('Pass --store app-store or google-play.');
  }

  const content = await readKeyFile(path);
  const issuerId = values['issuer-id']?.trim();
  const payload =
    store === 'app-store'
      ? appStorePayload(path, content, { keyId: values['key-id']?.trim(), issuerId })
      : { store, serviceAccountJson: content };

  const response = await request<Connected>('/api/v1/store-connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (response.status !== 201) {
    if (store === 'app-store' && !issuerId && response.status === 422) {
      console.error(
        'No --issuer-id was passed, so the key was tried as an individual key. A team key also needs the Issuer ID, shown above the list of keys on https://appstoreconnect.apple.com/access/integrations/api.',
      );
    }

    failRefused(response);
  }

  console.log(`${STORE_LABELS[store]} is connected (${response.body.account}). StoreScreenshot keeps the key encrypted.`);

  if (store === 'google-play') {
    console.log(
      `The service account can only reach the apps it was invited to: in Play Console, Users and permissions, ${response.body.account} needs "Manage store presence".`,
    );
  }

  console.log(`Next: run "${CLI_COMMAND} ship --store ${store}" again.`);
}
