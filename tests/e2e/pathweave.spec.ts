import { expect, test, type Page } from '@playwright/test';

const E2E_EMAIL = process.env.E2E_EMAIL;
const E2E_PASSWORD = process.env.E2E_PASSWORD;
const E2E_DEMO_CODE = process.env.E2E_DEMO_CODE;

const HAS_E2E_CREDENTIALS = Boolean((E2E_EMAIL && E2E_PASSWORD) || E2E_DEMO_CODE);

async function signInForE2E(page: Page) {
  await page.goto('/login');
  if (E2E_DEMO_CODE) {
    await page.getByRole('button', { name: /Instant Demo Commander Access/i }).click();
    await page.getByPlaceholder('Capt. Field Evaluator').fill('Capt. E2E Evaluator');
    await page.getByPlaceholder('PW-XXXX-XXXX-XXXX').fill(E2E_DEMO_CODE);
    await page.getByRole('button', { name: /Verify Code & Launch Demo/i }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    return;
  }
  await page.getByPlaceholder('commander@agency.org').fill(E2E_EMAIL!);
  await page.getByPlaceholder('••••••••').fill(E2E_PASSWORD!);
  await page.getByRole('button', { name: /Sign In to Command Center/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/onboarding$/);
}

test.describe('PathWeave Full User Journey (Browser E2E)', () => {
  test('1. Landing page omits removed badge, removes demo bypass, and enforces login on all features', async ({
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

    // Verify Dark / Light Government Theme Toggle
    const toggleBtn = page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i });
    await expect(toggleBtn).toBeVisible();
    const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await toggleBtn.click();
    const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(toggledTheme).not.toBe(initialTheme);
    await page.getByRole('button', { name: /Switch to (Light|Dark) Theme/i }).click();

    // Removed vendor/tech names must NOT be visible on public UI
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

    expect(pageErrors).toEqual([]);
  });

  test('2. Authenticated onboarding, dual maps, carousels, chaos injection, Intel Lab, SITREP & API Portal', async ({
    page,
  }) => {
    test.skip(!HAS_E2E_CREDENTIALS, 'Set E2E_DEMO_CODE or E2E_EMAIL/E2E_PASSWORD to run full authenticated E2E');
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await signInForE2E(page);
    await expect(page.getByRole('heading', { name: /Commander Onboarding/i })).toBeVisible();
    await page.getByRole('button', { name: /Complete Setup & Enter Command Center/i }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('PATHWEAVE')).toBeVisible();
    await expect(page.getByText('Live Tactical Grid')).toBeVisible();

    // Switch Map Mode to Live Geo Map (Leaflet) and back to Tactical Grid
    await page.getByRole('button', { name: /Live Geo Map/i }).click();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await page.getByRole('button', { name: /Tactical Grid/i }).click();
    await expect(page.getByText('Live Tactical Grid')).toBeVisible();

    // Open Theater Carousel Modal, advance slide, and deploy 4th theater
    await page.getByRole('button', { name: /Theaters/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Next slide' }).click();
    await dialog.getByRole('button', { name: 'Next slide' }).click();
    await expect(dialog.getByText(/Kaveri Reservoir Breach/i)).toBeVisible();
    await dialog.getByRole('button', { name: /Deploy Swarm to Theater/i }).last().click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('header select')).toHaveValue('river-dam-breach');

    // Bottom Carousels: Fleet -> Relief Hubs -> Swarm Agents
    await page.getByRole('button', { name: /Relief Hubs/i }).click();
    await expect(page.getByRole('button', { name: /Surge/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Swarm Agents/i }).click();
    await expect(page.getByText('SENTINEL-WX').first()).toBeVisible();
    await page.getByRole('button', { name: /Fleet Telemetry/i }).click();
    await page.getByRole('button', { name: /Track/i }).first().click();

    // Chaos Injection & Manual Priority Relief Order
    await page.getByRole('button', { name: /^Chaos$/i }).click();
    await page.getByRole('button', { name: /Spawn Flash Flood/i }).click();
    await page.getByRole('button', { name: /Submit to Swarm Orchestrator/i }).click();

    // Verify Orders tab shows active orders & fleet
    await page.getByRole('button', { name: /^Orders$/i }).click();
    await expect(page.getByText(/Autonomous Fleet/i)).toBeVisible();
    await expect(page.getByText(/Relief Orders/i)).toBeVisible();

    // Intel & Lab: Collaboration Mesh, Deficit Matrix & A* Route Analyzer
    await page.getByRole('button', { name: /Intel & Lab/i }).click();
    await expect(page.getByText(/Live Swarm Collaboration Mesh/i)).toBeVisible();
    await expect(page.getByText(/Hub × Supply Deficit Matrix/i)).toBeVisible();
    await page.getByRole('button', { name: /Compare Safe Detour vs Direct & UAV/i }).click();
    await expect(page.getByText('Safe A*')).toBeVisible();
    await expect(page.getByText('UAV Air')).toBeVisible();
    await expect(page.getByText(/Road Geo Corridor:/i)).toBeVisible();

    // Timeline Replay Scrubber & Keyboard Shortcuts Modal
    await page.getByRole('button', { name: /Replay/i }).click();
    await expect(page.getByText('Replay Mode')).toBeVisible();
    await page.getByRole('button', { name: /Exit Replay/i }).click();
    await page.keyboard.press('k');
    await expect(page.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeVisible();
    await page.getByRole('dialog', { name: /Keyboard Shortcuts/i }).getByRole('button', { name: 'Close' }).click();

    // AI SITREP Briefing
    await page.getByRole('button', { name: /^SITREP$/i }).click();
    await page.getByPlaceholder(/Ask commander/i).fill('Which hub is highest priority?');
    await page.getByRole('button', { name: /^Briefing$/i }).click();
    await expect(page.getByText(/Key Risks|Swarm Actions/i).first()).toBeVisible({
      timeout: 20_000,
    });

    // API & Wx Explorer + Multi-language snippets
    await page.getByRole('button', { name: /API & Wx/i }).click();
    await expect(page.getByText(/Resilience & Circuit Breakers/i)).toBeVisible();
    await page.getByRole('button', { name: 'Python' }).click();
    await expect(page.getByText(/import requests/i)).toBeVisible();
    await page.getByRole('button', { name: /Try-It-Out/i }).click();
    await expect(page.getByText('HTTP 200')).toBeVisible();

    // Save Snapshot from Command Center header
    await page.getByRole('button', { name: /Save/i }).first().click();
    await expect(page.getByRole('button', { name: /Saved!/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('3. AI Crisis Drills, Recovery Schedule, Saved History, Notes & Profile', async ({
    page,
  }) => {
    test.skip(!HAS_E2E_CREDENTIALS, 'Set E2E_DEMO_CODE or E2E_EMAIL/E2E_PASSWORD to run full authenticated E2E');
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await signInForE2E(page);

    // Navigate to AI Drills & Plans
    await page.getByRole('link', { name: /AI Drills & Plans/i }).click();
    await expect(page).toHaveURL(/\/drills$/);
    await page.getByRole('button', { name: /New Crisis Drill/i }).click();
    await expect(page.getByPlaceholder(/Write your tactical dispatch plan/i)).toBeVisible({
      timeout: 20_000,
    });

    await page
      .getByPlaceholder(/Write your tactical dispatch plan/i)
      .fill(
        'Deploy Cargo UAV immediately for cold-chain insulin via air corridor, send Amphibious Craft for bulk potable water via safe highland detour, and monitor SENTINEL-WX alerts.'
      );
    await page.getByRole('button', { name: /Submit Plan for AI Evaluation/i }).click();
    await expect(page.getByText(/Score:/i)).toBeVisible({ timeout: 20_000 });

    // Generate Multi-Day Recovery Plan
    await page.getByRole('button', { name: /Generate Recovery Plan/i }).click();
    await expect(page.getByText(/Day 1:/i)).toBeVisible({ timeout: 20_000 });

    // Navigate to Saved & History -> Save snapshot, Favourite, Field Note
    const runTag = Date.now();
    const snapTitle = `E2E Verification Snapshot ${runTag}`;
    const noteText = `Bridge E2E-${runTag} confirmed passable for amphibious vehicles.`;

    await page.getByRole('link', { name: /Saved & History/i }).click();
    await expect(page).toHaveURL(/\/history$/);
    await page.getByPlaceholder(/Snapshot title/i).fill(snapTitle);
    await page.getByRole('button', { name: /Save Current State/i }).click();
    await expect(page.getByText(snapTitle)).toBeVisible();

    await page.getByTitle('Favourite').first().click();
    await page.getByRole('button', { name: 'Favourites' }).click();
    await expect(page.getByText(snapTitle)).toBeVisible();

    await page.getByPlaceholder(/Log operational observation/i).fill(noteText);
    await page.getByRole('button', { name: /Save Field Note/i }).click();
    await expect(page.getByText(noteText)).toBeVisible();

    // Navigate to Profile & Sign Out
    await page.getByRole('link', { name: /^Profile$/i }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await page.getByRole('button', { name: /Save Profile Settings/i }).click();
    await expect(page.getByText(/Profile preferences saved!/i)).toBeVisible();

    await page.getByRole('button', { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(pageErrors).toEqual([]);
  });
});
