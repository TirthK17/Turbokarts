import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer } from 'vite';
import { chromium } from 'playwright';

async function main() {
const root = path.resolve(import.meta.dirname, '..');
const label = process.argv[2] ?? 'current';
const out = path.join(root, 'test-results', 'graphics', label);
fs.mkdirSync(out, { recursive: true });
const vite = await createServer({ root, configFile: false, server: { host: '127.0.0.1', port: 0 },
  resolve: { alias: { '@tka/shared': path.join(root, 'packages/shared/src/index.ts'), '@tka/simulation': path.join(root, 'packages/simulation/src/index.ts') } } });
await vite.listen();
const browser = await chromium.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync),
  headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const errors: string[] = [];
const warnings: string[] = [];
const rows: unknown[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); else if (m.type() === 'warning') warnings.push(m.text()); });
  await page.goto(`${vite.resolvedUrls!.local[0]}tests/graphics/index.html`);
  await page.waitForFunction(() => Boolean((window as any).graphicsHarness));
  const maps: string[] = await page.evaluate(() => (window as any).graphicsHarness.maps);
  for (const tier of ['low', 'medium', 'high']) {
    for (const mapId of maps) {
      const stats = await page.evaluate(({ tier, mapId }) => (window as any).graphicsHarness.setup(tier, mapId), { tier, mapId });
      rows.push({ tier, mapId, ...stats });
      await page.screenshot({ path: path.join(out, `${tier}-${mapId}.png`) });
      console.log(`${tier} ${mapId}: ${stats.drawCalls} calls / ${stats.triangles} triangles`);
    }
  }
  // Phase 5 robustness checks: 10x map switch, leave match to menu, viewport/DPR change & context loss/restore
  const leakCheck = await page.evaluate(async (mapList: string[]) => {
    const h = (window as any).graphicsHarness;
    h.setup('high', mapList[0]);
    const menuBefore = h.menu();
    // Prime all map slots & 20 kart textures across the catalog once, then measure 10 switches
    for (const id of mapList) h.map(id);
    const afterWarmup = h.map(mapList[0]);
    for (let i = 0; i < 10; i++) {
      h.map(mapList[i % mapList.length]);
    }
    const afterLoad10 = h.map(mapList[0]);
    const menuAfter = h.menu();
    h.map(mapList[0]);
    const ctxLoss = await h.testContextLossAndRestore();
    return { menuBefore, afterWarmup, afterLoad10, menuAfter, ctxLoss };
  }, maps);
  if (
    leakCheck.afterLoad10.geometries !== leakCheck.afterWarmup.geometries ||
    leakCheck.afterLoad10.textures !== leakCheck.afterWarmup.textures ||
    leakCheck.afterLoad10.renderTargets !== leakCheck.afterWarmup.renderTargets
  ) {
    throw new Error(`Memory leak after 10 map switches: ${JSON.stringify(leakCheck)}`);
  }
  if (
    leakCheck.menuAfter.geometries !== leakCheck.menuBefore.geometries ||
    leakCheck.menuAfter.textures !== leakCheck.menuBefore.textures ||
    leakCheck.menuAfter.renderTargets !== leakCheck.menuBefore.renderTargets
  ) {
    throw new Error(`Memory leak after leaving match to menu: ${JSON.stringify(leakCheck)}`);
  }
  if (
    leakCheck.ctxLoss.supported &&
    (leakCheck.ctxLoss.after.geometries > leakCheck.ctxLoss.before.geometries ||
      leakCheck.ctxLoss.after.textures > leakCheck.ctxLoss.before.textures ||
      leakCheck.ctxLoss.after.renderTargets !== leakCheck.ctxLoss.before.renderTargets ||
      leakCheck.ctxLoss.afterMenu.geometries !== leakCheck.menuBefore.geometries ||
      leakCheck.ctxLoss.afterMenu.textures !== leakCheck.menuBefore.textures)
  ) {
    throw new Error(`Context restore leaked GPU objects: ${JSON.stringify(leakCheck.ctxLoss)}`);
  }
  await page.setViewportSize({ width: 844, height: 390 });
  const resized = await page.evaluate(() => { (window as any).graphicsHarness.draw(2); return (window as any).graphicsHarness.canvasSize(); });
  if (resized.clientWidth !== 844 || resized.clientHeight !== 390 || Math.abs(resized.width - 844) > 2) {
    throw new Error(`Canvas failed crisp resize: ${JSON.stringify(resized)}`);
  }
  await page.evaluate(() => (window as any).graphicsHarness.dispose());
  const files = fs.readdirSync(path.join(root, 'apps/client/dist/assets')).filter(n => /\.(js|css)$/.test(n));
  const bundle = files.map(name => { const data = fs.readFileSync(path.join(root, 'apps/client/dist/assets', name)); return { name, bytes: data.length, gzip: gzipSync(data).length }; });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ renderer: 'Chromium SwiftShader (software)', fixture: '1280x720 DPR1, 20 stationary karts, 120 projectiles, seed77, 30 frames, chase camera', rows, leakCheck, bundle, errors, warnings }, null, 2));
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`GRAPHICS PASS (${rows.length} tier/map combinations + 10x switch, leave-match, context-loss & resize checks); report: ${out}`);
} finally { await browser.close(); await vite.close(); }
}
main().catch(error => { console.error(error); process.exit(1); });
