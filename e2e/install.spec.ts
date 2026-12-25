// SP-022 (QA, 2026-12-25): behind Cloudflare Access, the app's install file (manifest) was redirected
// to the sign-in page, because browsers fetch a manifest without cookies unless the <link> asks
// for them. An installed copy could lose its name, icon and stand-alone window.
//
// Here the beta build is put behind a stand-in for Access: every request without the session
// cookie is redirected to a sign-in page on another address, as Access does. Access itself is not
// changed or loosened.

import { expect, test, type Page } from '@playwright/test';
import { BETA_PORT } from '../playwright.config';

const BETA = `http://localhost:${BETA_PORT}/`;
const COOKIE = 'CF_Authorization';

/** Answers like Access: no session cookie, no app. Returns the paths that were refused. */
async function behindSignIn(page: Page): Promise<string[]> {
  const refused: string[] = [];
  await page.context().addCookies([{ name: COOKIE, value: 'signed-in', url: BETA }]);
  await page.route(`${BETA}**`, async (route) => {
    const cookie = (await route.request().headerValue('cookie')) ?? '';
    if (cookie.includes(`${COOKIE}=`)) return route.continue();
    refused.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 302, headers: { location: 'https://stockpilot-beta.cloudflareaccess.test/cdn-cgi/access/login' } });
  });
  return refused;
}

/** What Chrome reads when it decides whether, and how, the app can be installed. */
async function appManifest(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (await cdp.send('Page.getAppManifest')) as { url: string; errors: { message: string }[]; data?: string };
}

test.describe('installing the beta behind the sign-in (SP-022)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Reads the manifest through Chrome’s own tools.');

  test('the install file loads with the sign-in cookie, and nothing else is refused', async ({ page }) => {
    const refused = await behindSignIn(page);
    await page.goto(BETA);
    await expect(page.getByRole('radio', { name: /^Reseller Mode/ })).toBeVisible();
    const m = await appManifest(page);
    expect(refused).toEqual([]);
    expect(m.errors).toEqual([]);
    expect(m.url).toBe(`${BETA}manifest.webmanifest`);
    const manifest = JSON.parse(m.data ?? '{}');
    expect(manifest).toMatchObject({ name: expect.stringContaining('StockPilot'), display: 'standalone' });
    expect(manifest.icons.length).toBeGreaterThan(0);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('crossorigin', 'use-credentials');
  });

  test('signed out, the stand-in refuses the install file like everything else', async ({ page }) => {
    // Checks the test's own assumption: without the cookie nothing loads, the manifest included.
    const refused = await behindSignIn(page);
    await page.context().clearCookies();
    await page.goto(`${BETA}manifest.webmanifest`).catch(() => undefined);
    expect(refused).toContain('/manifest.webmanifest');
  });
});
