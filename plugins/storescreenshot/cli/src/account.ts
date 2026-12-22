import { API_URL, failRefused, request } from './api.js';

interface Account {
  email: string;
  emailVerified: boolean;
  hasLicense: boolean;
  screenshotCredits: number;
  stores?: { store: string; lastError: string | null }[];
}

const STORE_NAMES: Record<string, string> = {
  'app-store': 'App Store Connect',
  'google-play': 'Google Play',
};

const PRICING_URL = `${API_URL}/pricing`;

export async function me(): Promise<void> {
  const response = await request<Account>('/api/v1/me');
  const { status, body } = response;

  if (status !== 200) {
    failRefused(response);
  }

  console.log(`Signed in as ${body.email} on ${API_URL}`);

  if (body.hasLicense === true) {
    console.log('Lifetime license: yes. Export and translations are unlocked.');
  }

  if (body.hasLicense === false) {
    console.log(
      `Lifetime license: no. Designing is free, but only the first 3 screenshots of each set are visible: the others stay blurred in the studio. The one-time license shows them all and adds export and translations: ${PRICING_URL}`,
    );
  }

  if (body.hasLicense === undefined && body.screenshotCredits !== undefined) {
    console.log(`Screenshot credits left: ${body.screenshotCredits}`);
  }

  if (body.stores !== undefined) {
    const stores = body.stores.map(({ store, lastError }) =>
      lastError ? `${STORE_NAMES[store] ?? store} (needs a new key: ${lastError})` : (STORE_NAMES[store] ?? store),
    );

    console.log(
      stores.length > 0
        ? `Connected stores: ${stores.join(', ')}. The ship command can send the screenshots there.`
        : `Connected stores: none. The ship command can send the screenshots to App Store Connect or Google Play once one is connected, with the connect command or in Settings, Stores (${API_URL}/settings/stores).`,
    );
  }

  if (!body.emailVerified) {
    console.log('Your email is not verified yet. Verify it before creating a project.');
  }
}
