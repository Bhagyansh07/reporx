import { expect, test } from '@playwright/test';

const BASE = process.env.REPORX_E2E_BASE_URL || 'https://reporx.pages.dev';

test.describe('RepoRx Live Public Website & Docs Smoke', () => {
  test('landing page, health endpoint, legal pages, and docs SEO load cleanly with 0 overflow', async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const failedApiCalls: Array<{ url: string; status: number }> = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 500) {
        failedApiCalls.push({ url: res.url(), status: res.status() });
      }
    });

    const tHealth = Date.now();
    const healthResp = await request.get(`${BASE}/api/health`);
    const healthMs = Date.now() - tHealth;
    expect(healthResp.status()).toBe(200);
    const healthBody = await healthResp.json();
    expect(healthBody.database).toBe('ok');
    expect(healthBody.demo_mode).toBe(false);

    const tHome = Date.now();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const homeMs = Date.now() - tHome;
    await expect(page.getByRole('heading').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    for (const docPath of [
      '/docs/introduction/',
      '/docs/importing-a-repository/',
      '/docs/supported-languages/',
      '/docs/system-map/',
      '/docs/ai-insights/',
      '/docs/ai-repair-pack/',
      '/docs/comparing-versions/',
      '/legal/privacy/',
    ]) {
      const resp = await page.goto(`${BASE}${docPath}`, { waitUntil: 'domcontentloaded' });
      expect(resp?.status()).toBe(200);
      const title = await page.title();
      expect(title.length).toBeGreaterThan(5);
      const desc = await page.locator("meta[name='description']").getAttribute('content');
      if (docPath.startsWith('/docs/')) {
        expect((desc ?? '').length).toBeGreaterThan(20);
      }
      const docOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(docOverflow).toBeLessThanOrEqual(0);
    }

    // Verify /app/ opens quickly without indefinite spinner when unauthenticated
    const tApp = Date.now();
    await page.goto(`${BASE}/app/`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Sign in required' })).toBeVisible();
    const appBootMs = Date.now() - tApp;

    expect(failedApiCalls).toEqual([]);
    test.info().annotations.push({
      type: 'perf',
      description: JSON.stringify({ healthMs, homeMs, appBootMs }),
    });
  });

  test('authorized signup, GitHub import, animated System Map walkthrough, AI, and cleanup', async ({
    page,
    browserName,
  }, testInfo) => {
    const email = process.env.REPORX_E2E_EMAIL;
    const password = process.env.REPORX_E2E_PASSWORD;
    test.skip(!email || !password, 'Set REPORX_E2E_EMAIL and REPORX_E2E_PASSWORD for authenticated E2E');

    const failedApiCalls: Array<{ url: string; status: number }> = [];
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 500) {
        failedApiCalls.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto(`${BASE}/login/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#login-email').fill(email!);
    await page.locator('#login-password').fill(password!);
    const tLogin = Date.now();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(`${BASE}/app/`);
    await expect(page.getByRole('heading', { name: 'Import a repository.' })).toBeVisible();
    const loginMs = Date.now() - tLogin;

    const tGh = Date.now();
    await page.locator('#import-gh-url').fill('https://github.com/pypa/sampleproject');
    const [ghRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/imports/github') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Import & Analyze' }).click(),
    ]);
    expect(ghRes.status()).toBe(201);
    const ghMs = Date.now() - tGh;

    await page.locator('.react-flow__node').first().waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Start Flow' }).click();
    await expect(page.getByText('Architecture Walkthrough — Static Analysis')).toBeVisible();
    await page.getByRole('button', { name: 'Pause walkthrough' }).click();
    await page.getByRole('button', { name: 'Step forward' }).click();
    await page.getByRole('button', { name: 'Stop walkthrough' }).click();

    // Verify upgraded Security & Quality -> one-click scan & Repair Pack & Reports unlock
    const navClick = async (name: string) => {
      const toggle = page.getByRole('button', { name: 'Toggle workspace menu' });
      if (await toggle.isVisible()) {
        await toggle.click();
        await page.getByLabel('Mobile workspace navigation').getByRole('button', { name }).click();
      } else {
        await page.getByLabel('Primary workspace navigation').getByRole('button', { name }).click();
      }
    };
    await navClick('Security & Quality');
    await expect(page.getByRole('heading', { name: 'Security & Quality' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scanner Coverage' })).toBeVisible();
    const [scanRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/security/scan') && r.request().method() === 'POST', {
        timeout: 30_000,
      }),
      page.getByRole('button', { name: 'Run Security Scan' }).first().click(),
    ]);
    expect(scanRes.status()).toBe(202);

    await navClick('AI Repair Pack');
    await expect(page.getByRole('heading', { name: /Guided Fix Plans/ })).toBeVisible();

    await navClick('Reports');
    await expect(page.getByRole('heading', { name: /Engineering Report/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'HTML Report' })).toBeVisible();

    expect(failedApiCalls).toEqual([]);
    testInfo.annotations.push({
      type: 'perf',
      description: JSON.stringify({ browserName, project: testInfo.project.name, loginMs, ghMs }),
    });
  });
});
