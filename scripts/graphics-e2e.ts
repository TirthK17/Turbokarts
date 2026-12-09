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
  await page.evaluate(() => (window as any).graphicsHarness.dispose());
  const files = fs.readdirSync(path.join(root, 'apps/client/dist/assets')).filter(n => /\.(js|css)$/.test(n));
  const bundle = files.map(name => { const data = fs.readFileSync(path.join(root, 'apps/client/dist/assets', name)); return { name, bytes: data.length, gzip: gzipSync(data).length }; });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ renderer: 'Chromium SwiftShader (software)', fixture: '1280x720 DPR1, 20 stationary karts, 120 projectiles, seed77, 30 frames, chase camera', rows, bundle, errors, warnings }, null, 2));
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`GRAPHICS PASS (${rows.length} tier/map combinations); report: ${out}`);
} finally { await browser.close(); await vite.close(); }
}
main().catch(error => { console.error(error); process.exit(1); });
