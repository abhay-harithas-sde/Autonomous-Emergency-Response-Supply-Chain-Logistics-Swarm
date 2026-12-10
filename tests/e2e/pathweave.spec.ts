import { expect, test } from '@playwright/test';

test.describe('PathWeave Core Portal, Security, Accessibility & Responsive E2E', () => {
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

    // Verify Dark / Light Government Theme Toggle and localStorage persistence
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

    // Removed internal vendor/database brand names must NOT be visible on public UI
    await expect(
      page.getByText(/Multi-Agent AI • Hazard-Aware A\* • Supabase RLS • Gemini 2\.5 Flash/i)
    ).toHaveCount(0);
    await expect(page.getByText(/Supabase|Gemini|Open-Meteo|OSRM|CARTO|Leaflet/i)).toHaveCount(0);

    // Clicking Launch / Open unauthenticated must route to /login
    await page.getByRole('button', { name: /Sign In to Command Center/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Commander Sign In/i })).toBeVisible();
    await expect(page.getByText(/Supabase|Gemini/i)).toHaveCount(0);

    // Instant Demo Commander Access requires a valid Admin Secret Auth Code
    await page.getByRole('button', { name: /Instant Demo Commander Access/i }).click();
    await expect(page.getByPlaceholder('PW-XXXX-XXXX-XXXX')).toBeVisible();
    await page.getByPlaceholder('PW-XXXX-XXXX-XXXX').fill('PW-FAKE-9999-XXXX');
    await page.getByRole('button', { name: /Verify Code & Launch Demo/i }).click();
    await expect(page.getByText(/Invalid secret auth code/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /Register Commander Account/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Instant Demo Commander Access/i })).toBeVisible();

    // Every protected route must redirect unauthenticated users to /login
    for (const protectedPath of ['/dashboard', '/onboarding', '/profile', '/drills', '/history']) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
    }

    // Backend protected features MUST reject unauthenticated calls with 401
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

  test('2. Accessibility landmarks, skip-to-content keyboard focus & accessible form labels', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toHaveAttribute('href', '#main-content');
    await expect(page.locator('main#main-content')).toBeVisible();

    // Pressing Tab focuses the skip link and reveals it inside viewport
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    const skipBox = await skipLink.boundingBox();
    expect(skipBox).not.toBeNull();
    expect(skipBox!.x).toBeGreaterThanOrEqual(0);

    // Login page landmarks & labeled controls
    await page.goto('/login');
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.getByLabel(/Email Address/i)).toBeVisible();
    await expect(page.getByLabel(/Password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i })).toBeVisible();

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
});
