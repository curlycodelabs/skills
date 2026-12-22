import { parseArgs } from 'node:util';

import { fail, failRefused, request } from './api.js';
import { STORE_LABELS, STORES } from './store-upload.js';

interface Language {
  storeLocale: string;
  language: string | null;
}

interface Listing {
  isConnected: boolean;
  status: 'found' | 'not_found' | 'unknown';
  source: 'connected_account' | 'public_page';
  appName: string | null;
  primaryLanguage: Language | null;
  languages: Language[];
  appLanguages: string[];
  texts: { storefronts: string[]; excerpt: string; isMainText: boolean }[];
  next: string;
}

const STATUS_LABELS: Record<Listing['status'], string> = {
  found: 'it exists',
  not_found: 'not live',
  unknown: 'the store did not answer',
};

function describeLanguage({ storeLocale, language }: Language): string {
  return language ? `${storeLocale} (--language ${language})` : `${storeLocale} (not supported)`;
}

export async function listing(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      store: { type: 'string' },
      'bundle-id': { type: 'string' },
      'package-name': { type: 'string' },
    },
  });

  const store = STORES.find((name) => name === values.store);

  if (!store) {
    fail('Pass --store app-store or google-play.');
  }

  const appId = store === 'app-store' ? values['bundle-id'] : values['package-name'];

  if (!appId) {
    fail(
      store === 'app-store'
        ? 'Pass --bundle-id, the bundle id of the release build of the iOS app.'
        : 'Pass --package-name, the application id of the release build of the Android app.',
    );
  }

  const query = new URLSearchParams({ store, appId });
  const response = await request<Listing>(`/api/v1/store-listing?${query.toString()}`);
  const { status, body } = response;

  if (status !== 200 || !body.status) {
    failRefused(response);
  }

  const name = body.appName ? ` ${body.appName}` : '';
  const source =
    body.source === 'connected_account'
      ? `read from the connected ${STORE_LABELS[store]} account`
      : 'read from the public page, with no key';

  console.log(`${store}:${name} ${appId}, ${STATUS_LABELS[body.status]} (${source}).`);

  if (body.primaryLanguage) {
    console.log(`Primary language: ${describeLanguage(body.primaryLanguage)}`);
  }

  if (body.languages?.length) {
    console.log(`Languages of the listing: ${body.languages.map(describeLanguage).join(', ')}`);
  }

  if (body.appLanguages?.length) {
    console.log(`Languages the app ships, not the ones of the listing: ${body.appLanguages.join(', ')}`);
  }

  for (const { storefronts, excerpt, isMainText } of body.texts ?? []) {
    const label = isMainText ? 'Very likely the primary language' : 'Also shown';

    console.log(`${label}, in ${storefronts.join(', ')}: "${excerpt}"`);
  }

  if (body.next) {
    console.log(body.next);
  }
}
