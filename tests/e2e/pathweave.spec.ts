import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { SwarmSimulationEngine } from '../../server/engine/swarmEngine';

async function expectZeroAxeViolations(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .disableRules(['color-contrast']) // tactical dark/light map overlays checked via design tokens
    .analyze();
  expect(results.violations, `${contextLabel} axe violations`).toEqual([]);
}

test.describe('PathWeave Core Portal, Security, Accessibility & Dashboard E2E', () => {
  test('1. Landing portal, theme persistence, vendor privacy, auth redirects & 401 guards', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(
      page.getByText(/OFFICIAL EMERGENCY LOGISTICS & DISASTER COORDINATION PORTAL/i)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Coordinated Relief Routing/i })).toBeVisible();
    await expect(page.getByText('5-Agent Collaborative Swarm')).toBeVisible();
    await expect(page.getByText('4 Real-World Disaster Theaters')).toBeVisible();

    const toggleBtn = page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i });
    await expect(toggleBtn).toBeVisible();
    const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await toggleBtn.click();
    const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(toggledTheme).not.toBe(initialTheme);
    await page.reload();
    const reloadedTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(reloadedTheme).toBe(toggledTheme);
    await page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i }).click();

    await expect(
      page.getByText(/Multi-Agent AI • Hazard-Aware A\* • Supabase RLS • Gemini 2\.5 Flash/i)
    ).toHaveCount(0);
    await expect(page.getByText(/Supabase|Gemini|Open-Meteo|OSRM|CARTO|Leaflet/i)).toHaveCount(0);

    await page.getByRole('button', { name: /Sign In to Command Center/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Commander Sign In/i })).toBeVisible();
    await expect(page.getByText(/Supabase|Gemini/i)).toHaveCount(0);

    await page.getByRole('button', { name: /Instant Demo Commander Access/i }).click();
    await expect(page.getByPlaceholder('PW-XXXX-XXXX-XXXX')).toBeVisible();
    await page.getByPlaceholder('PW-XXXX-XXXX-XXXX').fill('PW-FAKE-9999-XXXX');
    await page.getByRole('button', { name: /Verify Code & Launch Demo/i }).click();
    await expect(page.getByText(/Invalid secret auth code/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /Register Commander Account/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Instant Demo Commander Access/i })).toBeVisible();

    for (const protectedPath of ['/dashboard', '/onboarding', '/profile', '/drills', '/history']) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
    }

    for (const apiPath of [
      '/api/v1/state',
      '/api/v1/orders',
      '/api/v1/missions',
      '/api/v1/drills',
      '/api/v1/admin/demo-codes',
    ]) {
      const res = await request.get(apiPath);
      expect(res.status()).toBe(401);
    }

    const healthRes = await request.get('/api/v1/health');
    expect(healthRes.status()).toBe(200);
    const csp = healthRes.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("default-src 'self'");

    expect(pageErrors).toEqual([]);
  });

  test('2. WCAG 2.1 AA Axe audit, skip-to-content keyboard focus & accessible form labels', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toHaveAttribute('href', '#main-content');
    await expect(page.locator('main#main-content')).toBeVisible();

    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    const skipBox = await skipLink.boundingBox();
    expect(skipBox).not.toBeNull();
    expect(skipBox!.x).toBeGreaterThanOrEqual(0);

    await expectZeroAxeViolations(page, 'Landing Dark');
    await page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i }).click();
    await expectZeroAxeViolations(page, 'Landing Light');
    await page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i }).click();

    await page.goto('/login');
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.getByLabel(/Email Address/i)).toBeVisible();
    await expect(page.getByLabel(/Password/i)).toBeVisible();
    await expectZeroAxeViolations(page, 'Login');

    await page.goto('/register');
    await expectZeroAxeViolations(page, 'Register');

    expect(pageErrors).toEqual([]);
  });

  test('3. Responsive desktop & mobile layout renders without horizontal overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(viewport);
      for (const route of ['/', '/login', '/register']) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow).toBeLessThanOrEqual(2);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test('4. Command Center dashboard UI, SVG keyboard inspection, console tabs & WCAG AA audit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const initialState = engine.getState();

    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/api/v1/stream')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          body: `data: ${JSON.stringify(initialState)}\n\n`,
        });
        return;
      }
      if (url.includes('/api/v1/system/resilience')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            uptimeSeconds: 120,
            sseSubscribers: 1,
            activeSessions: 1,
            memoryMb: 64,
            breakers: [],
          }),
        });
        return;
      }
      if (url.includes('/api/v1/routes/geometry')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            source: 'EUCLIDEAN_FALLBACK',
            routeProvider: 'EUCLIDEAN_FALLBACK',
            distanceKm: 12.4,
            durationMin: 18,
            coordinates: [
              [12.92, 80.18],
              [12.97, 80.24],
            ],
            googleMapsDirUrl: 'https://www.google.com/maps/dir/?api=1',
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(initialState),
      });
    });

    await page.addInitScript(() => {
      sessionStorage.setItem(
        'pathweave_demo_code_session',
        JSON.stringify({
          accessToken: 'pw_demo.e2e-fixture-token',
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          user: {
            id: 'e2e-demo-commander',
            email: 'judge@pathweave.test',
            fullName: 'Judge Evaluator',
            mode: 'DEMO_CODE',
            rankRole: 'DEMO_COMMANDER',
          },
        })
      );
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Live Tactical Grid')).toBeVisible();
    await expect(page.locator('main#main-content')).toBeVisible();

    // Verify keyboard-accessible SVG entity inspection
    const firstSvgEntity = page.locator('svg g[role="button"]').first();
    await firstSvgEntity.focus();
    await expect(firstSvgEntity).toBeFocused();
    await firstSvgEntity.press('Enter');
    await expect(page.getByRole('region', { name: /Selected tactical entity details/i })).toBeVisible();
    await page.getByRole('button', { name: /Close inspector/i }).click();

    // Verify console tabs & keyboard shortcuts modal
    await page.getByRole('tab', { name: /Orders/i }).click();
    await expect(page.getByText(/Autonomous Fleet/i)).toBeVisible();
    await page.getByRole('tab', { name: /API & Wx/i }).click();
    await expect(page.getByText(/NavIC PNT, Google Maps & India Govt/i)).toBeVisible();

    await page.keyboard.press('k');
    await expect(page.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeVisible();
    await page.getByRole('dialog', { name: /Keyboard Shortcuts/i }).getByRole('button', { name: /Close/i }).first().click();

    await expectZeroAxeViolations(page, 'Dashboard Command Center');
    expect(pageErrors).toEqual([]);
  });
});
