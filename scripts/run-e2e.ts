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
  const srv = await createGameServer(0, '127.0.0.1', { countdownSec: 1, matchDurationSec: 14, resultsDurationSec: 30 });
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
  browser.on('context', context => {
    context.on('page', page => {
      page.on('pageerror', e => errors.push(`Page error: ${e.message}`));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(`Console error: ${message.text()} (${message.location().url})`);
      });
    });
  });
  try {
    // 1. Desktop 1280x720 test
    console.log('E2E: desktop menu, garage, offline drive and pause');
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await desktopCtx.newPage();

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
    await desktopCtx.setOffline(true);
    const offlineRequests: string[] = [];
    page.on('request', request => offlineRequests.push(request.url()));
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
    const pausedClock = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().timeRemainingSec);
    await page.waitForTimeout(350);
    if (await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().timeRemainingSec) !== pausedClock) throw Error('Practice clock advanced while paused');
    await page.getByRole('button', { name: 'DONE' }).click();
    console.log('E2E: new arena previews and both expansion maps offline');
    for (const mapId of ['ember_island', 'alpine_rush']) {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'LEAVE MATCH' }).click();
      await page.getByRole('button', { name: 'MAPS', exact: true }).click();
      await page.getByText('7 PLAYABLE 3D ARENAS').waitFor();
      if (shotDir && mapId === 'ember_island') await page.screenshot({ path: path.join(shotDir, 'e2e_map_catalog.png') });
      await page.locator(`[data-map-id="${mapId}"]`).getByRole('button', { name: 'PLAY PRACTICE' }).click();
      await page.waitForFunction(id => {
        const s = (window as any).TurboKartsDebug.snapshot();
        return s.mapId === id && s.phase === 'active' && s.kartsCount === 8;
      }, mapId, { timeout: 15000 });
      const start = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().localKart);
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1000);
      await page.keyboard.up('KeyW');
      const finish = await page.evaluate(() => (window as any).TurboKartsDebug.snapshot().localKart);
      if (Math.hypot(finish.x - start.x, finish.z - start.z) < 3) throw Error(`Unable to drive on ${mapId}`);
      if (shotDir) await page.screenshot({ path: path.join(shotDir, `e2e_${mapId}.png`) });
    }
    if (offlineRequests.length) throw Error(`Offline practice issued network requests: ${offlineRequests.join(', ')}`);

    await desktopCtx.close();

    // 2. Mobile Touch Portrait 390x844 test
    console.log('E2E: mobile portrait and landscape touch');
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const mPage = await mobileCtx.newPage();
    await mPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await mPage.waitForFunction(() => Boolean((window as any).TurboKartsDebug), { timeout: 15000 });
    await mPage.locator('#btn-practice').click();
    await mPage.locator('select').first().selectOption('alpine_rush');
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

    await mPage.setViewportSize({ width: 844, height: 390 });
    const gas = await mPage.getByRole('button', { name: 'GAS', exact: true }).boundingBox();
    if (!gas) throw Error('Landscape gas pedal missing');
    const touch = await mobileCtx.newCDPSession(mPage);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2 }] });
    await mPage.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().localKart.speed > 1);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await mobileCtx.close();

    // 3. Two independent browser clients connecting to live multiplayer room
    console.log('E2E: invite, multiplayer, reload reconnection and rematch');
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await pageA.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageA.locator('#btn-create-room').click();
    await pageA.getByRole('button', { name: 'CREATE LOBBY' }).click();
    await pageA.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().screen === 'lobby');
    await pageA.locator('select').first().selectOption('ember_island');
    await pageA.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().mapId === 'ember_island');
    const code = await pageA.evaluate(() => (window as any).TurboKartsDebug.snapshot().roomCode);
    await pageB.goto(`${baseUrl}/?join=${code}`);
    await pageB.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().kartsCount === 2);
    if (await pageB.evaluate(() => (window as any).TurboKartsDebug.snapshot().mapId) !== 'ember_island') throw Error('Guest arena did not match host');
    await pageA.getByRole('button', { name: 'START MATCH NOW' }).click();
    await pageB.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().phase === 'active');
    const guestId = await pageB.evaluate(() => (window as any).TurboKartsDebug.snapshot().localId);
    await pageB.keyboard.down('KeyW');
    await pageB.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().localKart.lastAckSeq > 0);
    await pageB.keyboard.up('KeyW');
    await pageB.reload();
    await pageB.waitForFunction(id => {
      const s = (window as any).TurboKartsDebug.snapshot();
      return s.localId === id && s.screen === 'playing' && s.kartsCount === 2;
    }, guestId);
    await pageA.getByRole('button', { name: 'PLAY AGAIN' }).waitFor({ timeout: 45000 });
    await pageB.getByRole('button', { name: 'READY UP' }).click();
    await pageB.getByRole('button', { name: 'READY FOR REMATCH' }).waitFor();
    await pageA.getByRole('button', { name: 'PLAY AGAIN' }).click();
    await pageB.waitForFunction(() => (window as any).TurboKartsDebug.snapshot().phase === 'active');
    const history = await pageB.evaluate(() => JSON.parse(localStorage.getItem('tka.profile.v2')!).history);
    if (history.length !== 1 || history[0].players !== 2) throw Error('Invalid rematch history');

    await ctxA.close();
    await ctxB.close();

    if (errors.length > 0) {
      throw new Error(`Browser console/page errors detected:\n${errors.join('\n')}`);
    }
    console.log('E2E PASS: offline drive and pause, seven-map catalog, both expansion maps offline, mobile portrait/landscape touch, Ember Island private invite, two-player race, reload reconnection, results, rematch and career history.');
  } finally {
    await browser.close();
    await srv.gameServer.gracefullyShutdown(false);
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
