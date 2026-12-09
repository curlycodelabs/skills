import { API_URL, failRefused, request } from './api.js';

interface Account {
  email: string;
  emailVerified: boolean;
  hasLicense: boolean;
  screenshotCredits: number;
}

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
      `Lifetime license: no. Designing is free, but only the first 2 screenshots of each set are visible: the others stay blurred in the studio. The one-time license shows them all and adds export and translations: ${PRICING_URL}`,
    );
  }

  if (body.hasLicense === undefined && body.screenshotCredits !== undefined) {
    console.log(`Screenshot credits left: ${body.screenshotCredits}`);
  }

  if (!body.emailVerified) {
    console.log('Your email is not verified yet. Verify it before creating a project.');
  }
}
