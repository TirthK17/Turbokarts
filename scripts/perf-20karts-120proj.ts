import fs from 'node:fs';
import { chromium } from 'playwright';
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

async function runBenchmark() {
  const srv = await createGameServer(0, '127.0.0.1', { countdownSec: 1, matchDurationSec: 30 });
  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 2567;
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
  });

  try {
    // 1. Desktop 1280x720 (High preset)
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const dPage = await desktopCtx.newPage();
    await dPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await dPage.waitForFunction(() => Boolean((window as any).TurboKartsDebug?.bench20x120));
    const desktopRes = await dPage.evaluate(() => (window as any).TurboKartsDebug.bench20x120(60, 'high'));
    await desktopCtx.close();

    // 2. Mobile 390x844 (Low preset)
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mPage = await mobileCtx.newPage();
    await mPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await mPage.waitForFunction(() => Boolean((window as any).TurboKartsDebug?.bench20x120));
    const mobileRes = await mPage.evaluate(() => (window as any).TurboKartsDebug.bench20x120(60, 'low'));
    await mobileCtx.close();

    console.log(
      `[Perf20x120] Software rendering only (SwiftShader): Desktop 1280x720 High (GL="${desktopRes.glRenderer}"): ` +
        `cpuRenderAvg=${desktopRes.avgFrameMs}ms p95=${desktopRes.p95FrameMs}ms (~${desktopRes.approxRenderFps} cpu-fps) | ` +
        `wallRafAvg=${desktopRes.avgWallMs}ms (${desktopRes.wallFps} wall-fps)`
    );
    console.log(
      `[Perf20x120] Software rendering only (SwiftShader): Mobile 390x844 Low (GL="${mobileRes.glRenderer}"): ` +
        `cpuRenderAvg=${mobileRes.avgFrameMs}ms p95=${mobileRes.p95FrameMs}ms (~${mobileRes.approxRenderFps} cpu-fps) | ` +
        `wallRafAvg=${mobileRes.avgWallMs}ms (${mobileRes.wallFps} wall-fps)`
    );
  } finally {
    await browser.close();
    await srv.gameServer.gracefullyShutdown(false);
  }
}

runBenchmark().catch((err) => {
  console.error('[Perf20x120] Failed:', err);
  process.exit(1);
});
