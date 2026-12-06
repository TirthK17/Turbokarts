import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createGameServer } from '../apps/server/src/index.js';

function findBrowserExecutable(): string | undefined {
  const candidates = [
    process.env.CHROMIUM_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].filter(Boolean) as string[];
  return candidates.find((p) => fs.existsSync(p));
}

async function main() {
  const srv = await createGameServer(0, '127.0.0.1');
  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 2567;
  const baseUrl = `http://127.0.0.1:${port}`;
  const distDir = path.resolve(import.meta.dirname, '../apps/client/dist');
  if (!fs.existsSync(distDir)) {
    throw new Error('Client dist/ missing. Run `npm run build` before `npm run test:e2e`.');
  }

  const executablePath = findBrowserExecutable();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
  });

  const errors: string[] = [];
  try {
    // 1. Desktop 1280x720 test
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await desktopCtx.newPage();
    page.on('pageerror', (e) => errors.push(`Desktop pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`Desktop console.error: ${m.text()}`);
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean((window as any).TurboKartsDebug), { timeout: 15000 });
    const initial = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot());
    if (initial.screen !== 'menu') throw new Error(`Expected menu screen, got ${initial.screen}`);
    await page.waitForTimeout(400);
    const shotDir = process.env.SHOT_DIR;
    if (shotDir) {
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, 'e2e_menu.png') });
      await page.getByRole('button', { name: 'GARAGE' }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(shotDir, 'e2e_garage.png') });
      await page.getByRole('button', { name: 'BACK TO MENU' }).click();
    }

    // Open Practice modal & start offline match
    await page.locator('#btn-practice').click();
    await page.locator('#btn-start-practice').click();
    await page.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().screen === 'playing', {
      timeout: 10000,
    });

    // Wait for 3s countdown to enter active phase
    await page.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().phase === 'active', {
      timeout: 8000,
    });

    const beforePos = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().localKart);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(450);
    await page.keyboard.up('KeyD');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, 'e2e_desktop_play.png') });
    }

    const afterDrive = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().localKart);
    const movedDist = Math.hypot(afterDrive.x - beforePos.x, afterDrive.z - beforePos.z);
    if (movedDist < 3) {
      throw new Error(`Kart did not move far enough on desktop drive test (${movedDist.toFixed(2)}m)`);
    }

    // Open & close settings modal via Esc
    await page.keyboard.press('Escape');
    await page.waitForSelector('text=SETTINGS', { timeout: 5000 });
    await page.getByRole('button', { name: 'DONE' }).click();

    await desktopCtx.close();

    // 2. Mobile Touch Portrait 390x844 test
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('pageerror', (e) => errors.push(`Mobile pageerror: ${e.message}`));
    await mPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await mPage.waitForFunction(() => Boolean((window as any).TurboKartsDebug), { timeout: 15000 });
    await mPage.locator('#btn-practice').click();
    await mPage.locator('#btn-start-practice').click();
    await mPage.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().phase === 'active', {
      timeout: 8000,
    });

    // Verify Touch Controls render automatically on touch mobile viewport
    await mPage.waitForSelector('text=GAS', { timeout: 5000 });
    await mPage.waitForSelector('text=FIRE', { timeout: 5000 });
    await mPage.waitForSelector('text=DRIFT', { timeout: 5000 });
    if (shotDir) {
      await mPage.waitForTimeout(300);
      await mPage.screenshot({ path: path.join(shotDir, 'e2e_mobile_play.png') });
    }

    await mobileCtx.close();

    // 3. Two independent browser clients connecting to live multiplayer room
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    pageA.on('pageerror', (e) => errors.push(`ClientA pageerror: ${e.message}`));
    pageB.on('pageerror', (e) => errors.push(`ClientB pageerror: ${e.message}`));

    await pageA.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageA.locator('#btn-quick-match').click();
    await pageA.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().screen === 'lobby', {
      timeout: 10000,
    });

    await pageB.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageB.locator('#btn-quick-match').click();
    await pageB.waitForFunction(
      () => (window as any).TurboKartsDebug.snapshot().kartsCount >= 2,
      { timeout: 10000 }
    );

    await ctxA.close();
    await ctxB.close();

    if (errors.length > 0) {
      throw new Error(`Browser console/page errors detected:\n${errors.join('\n')}`);
    }
    console.log('E2E PASS: Desktop WebGL drive, Settings, Mobile touch controls, and 2-browser Colyseus multiplayer verified.');
  } finally {
    await browser.close();
    await srv.gameServer.gracefullyShutdown(false);
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
