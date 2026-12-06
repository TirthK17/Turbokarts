"""Optional integration test; uses the installed browser, never the network."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None), args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'])
    page = browser.new_page(viewport={'width':1280,'height':720})
    errors=[]; external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
    # Inline the exact local assets for a navigation-free integration test.
    html=(ROOT/'index.html').read_text()
    html=html.replace('<link rel="stylesheet" href="src/style.css">','<style>'+(ROOT/'src/style.css').read_text()+'</style>')
    for asset in ['physics.js','renderer.js','game.js']:
        html=html.replace(f'<script src="src/{asset}"></script>','<script>'+(ROOT/'src'/asset).read_text()+'</script>')
    page.set_content(html); page.wait_for_function('!!window.TurboKarts',timeout=10000)
    snap=lambda: page.evaluate('TurboKarts.snapshot()')
    assert snap()['mode']=='menu'
    page.locator('#play').click(); page.wait_for_function("TurboKarts.snapshot().mode==='playing'")
    page.wait_for_timeout(300)
    if os.environ.get('SCREENSHOT'): page.screenshot(path=os.environ['SCREENSHOT'])
    page.keyboard.down('w'); page.wait_for_function('TurboKarts.snapshot().k.vz>5',timeout=15000); page.keyboard.up('w')
    assert snap()['k']['z']>12
    page.keyboard.down('w'); page.wait_for_function('TurboKarts.snapshot().count>=1',timeout=15000); page.keyboard.up('w')
    page.keyboard.press('Escape'); assert snap()['mode']=='paused'; t=snap()['time']; page.wait_for_timeout(300); assert snap()['time']==t
    page.locator('#play').click(); assert snap()['mode']=='playing'
    page.keyboard.press('r'); assert abs(snap()['k']['z']-12)<.1 and snap()['count']==1
    page.keyboard.down('w'); page.keyboard.down('Shift'); page.wait_for_function('TurboKarts.snapshot().k.boost<95',timeout=15000); page.keyboard.up('Shift'); page.keyboard.up('w')
    page.keyboard.press('Escape'); page.locator('#restart').click(); assert snap()['mode']=='playing' and snap()['count']==0
    assert not errors,errors
    assert not external,external
    print('Backend:',snap()['backend']); print('PASS: in-memory startup, 3D renderer, drive, core pickup, pause/frozen timer, resume, reset, boost, restart, no external requests or JS errors.')
    browser.close()
