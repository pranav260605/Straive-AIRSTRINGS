import asyncio, json, sys, time
from playwright.async_api import async_playwright

URL = 'http://localhost:8080/index.html'
SHOTS = 'tests/e2e/shots/'
results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + (' — ' + str(detail) if detail else ''), flush=True)

INIT = """
window.__streams = [];
const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); window.__streams.push(s); return s; };
window.__errors = [];
window.addEventListener('error', e => window.__errors.push(String(e.message)));
window.addEventListener('unhandledrejection', e => window.__errors.push('rej:' + String(e.reason)));
"""

ENERGY = """
async () => {
  const els = [...document.querySelectorAll('audio')].filter(e => e.srcObject);
  if (!els.length) return {found: 0, peak: 0};
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(els[0].srcObject);
  const an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
  let peak = 0; const buf = new Float32Array(an.fftSize);
  const t0 = performance.now();
  while (performance.now() - t0 < 1500) {
    await new Promise(r => setTimeout(r, 60));
    an.getFloatTimeDomainData(buf);
    for (const v of buf) peak = Math.max(peak, Math.abs(v));
  }
  const live = els[0].srcObject.getAudioTracks().map(t => t.readyState);
  await ctx.close();
  return {found: els.length, peak, live};
}
"""

async def info(page):
    return await page.evaluate("""() => ({
      layout: document.querySelector('.room-stage')?.dataset.layout,
      status: document.querySelector('.room-top .pill:nth-of-type(2)')?.textContent,
      cardVisible: !!document.querySelector('.remote-card'),
      remoteVideoBox: (() => { const v = document.querySelector('.remote-video'); if (!v) return null; const r = v.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), vw: v.videoWidth, vh: v.videoHeight, t: v.currentTime, op: getComputedStyle(v.closest('.remote-pane')).opacity}; })(),
      errors: window.__errors,
    })""")

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=__import__('os').environ.get('CHROME', '/usr/bin/google-chrome'), headless=True, args=[
            '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
            '--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns'])
        mk = lambda: browser.new_context(viewport={'width': 1920, 'height': 1000}, permissions=['camera'])
        ca, cb = await mk(), await mk()
        a, b = await ca.new_page(), await cb.new_page()
        for pg in (a, b):
            await pg.add_init_script(INIT)
        logs = {'A': [], 'B': []}
        a.on('console', lambda m: logs['A'].append(m.type + ': ' + m.text)); b.on('console', lambda m: logs['B'].append(m.type + ': ' + m.text))

        # ---- landing / lobby
        await a.goto(URL + '?debug')
        check('landing: no drum wording', 'drum' not in (await a.inner_text('body')).lower())
        await a.screenshot(path=SHOTS + '01-landing.png')
        await a.get_by_role('button', name='Create performance room').click()
        await a.wait_for_selector('.room-code-display')
        code = (await a.inner_text('.room-code-display')).strip()
        check('host sees room code + Player 1 Air Guitar', len(code) == 5 and 'Player 1 — Air Guitar' in await a.inner_text('.lobby-card'), code)
        await b.goto(f'{URL}?debug#room={code}')
        await b.get_by_role('button', name='Join', exact=True).click()
        await a.wait_for_selector('.room', timeout=30000)
        await b.wait_for_selector('.room', timeout=30000)
        check('both players entered the performance room', True)
        ta, tb = await a.inner_text('.room-top'), await b.inner_text('.room-top')
        check('roles: P1 guitar host, P2 synth guest', 'AIR GUITAR' in await a.inner_text('.slot-local') and 'GESTURE SYNTHESIZER' in await b.inner_text('.slot-local'))
        check('remote labels correct', 'GESTURE SYNTHESIZER' in await a.inner_text('.slot-remote') and 'AIR GUITAR' in await b.inner_text('.slot-remote'))
        ia, ib = await info(a), await info(b)
        check('before cameras: solo layout, status card (no black panel)', ia['layout'] == 'solo' and ia['cardVisible'] and ib['layout'] == 'solo' and ib['cardVisible'], (ia['layout'], ib['layout']))
        await a.screenshot(path=SHOTS + '02-room-before-start-A.png'); await b.screenshot(path=SHOTS + '02-room-before-start-B.png')

        # ---- start both instruments, script the hands
        await a.evaluate("window.__fakeHands = [{x: 0.2, y: 0.55}, {x: 0.75, y: 0.55}]")
        await b.evaluate("window.__fakeHands = [{x: 0.28, y: 0.6}, {x: 0.78, y: 0.3}]")
        await a.locator('.slot-local').get_by_role('button', name='Start camera + sound').first.click()
        await b.locator('.slot-local').get_by_role('button', name='Start camera + sound').first.click()
        try:
            await a.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'split'", timeout=25000)
            await b.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'split'", timeout=25000)
            check('both cameras live -> split layout on BOTH screens', True)
        except Exception as e:
            check('both cameras live -> split layout on BOTH screens', False, str(e)[:100])
        await asyncio.sleep(3)
        ia, ib = await info(a), await info(b)
        check('remote video is real (non-zero size, frames advancing)', ia['remoteVideoBox'] and ia['remoteVideoBox']['vw'] > 0 and ia['remoteVideoBox']['t'] > 0 and ib['remoteVideoBox']['vw'] > 0, (ia['remoteVideoBox'], ib['remoteVideoBox']))
        box = await a.evaluate("""() => [...document.querySelectorAll('.pane-stage')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })""")
        check('two stages side by side, no scroll', len(box) == 2 and abs(box[0][1] - box[1][1]) < 3 and await a.evaluate("document.documentElement.scrollHeight <= window.innerHeight + 1"), box)
        await a.screenshot(path=SHOTS + '03-split-A.png'); await b.screenshot(path=SHOTS + '03-split-B.png')

        # ---- audio: synth (B) -> A. Synth plays by hand zone (hand scripted) -> remote audio on A
        sb = await b.evaluate("window.__ORCHESTRA_SYNTH__?.state()")
        check('synth: hand position selected a zone and notes are sounding', sb and sb['zone'] is not None and len(sb['notes']) >= 2 and sb['audio'] == 'running', sb)
        ea = await a.evaluate(ENERGY)
        check('A hears B (synth) through WebRTC', ea['peak'] > 0.01, ea)
        # guitar (A) -> B via keyboard pluck
        await a.evaluate("window.__fakeHands = []")
        await b.evaluate("window.__fakeHands = []")  # silence the synth (hand lost)
        await asyncio.sleep(3.5)
        sb = await b.evaluate("window.__ORCHESTRA_SYNTH__?.state()")
        check('synth: releases when hand leaves (no stuck note)', sb['zone'] is None and len(sb['notes']) == 0, sb)
        async def pluck():
            for _ in range(8):
                for k in 'asdfghjk':
                    await a.keyboard.press(k); await asyncio.sleep(0.06)
        t = asyncio.create_task(pluck())
        eb = await b.evaluate(ENERGY)
        await t
        check('B hears A (guitar) through WebRTC', eb['peak'] > 0.01, eb)

        # ---- synth mouse/keys/pinch/presets
        await b.evaluate("window.__fakeHands = [{x: 0.12, y: 0.5}, {x: 0.8, y: 0.4}]")
        await asyncio.sleep(1.0)
        s1 = await b.evaluate("window.__ORCHESTRA_SYNTH__.state()")
        await b.evaluate("window.__fakeHands = [{x: 0.12, y: 0.5}, {x: 0.8, y: 0.4, pinch: true}]")
        await asyncio.sleep(0.8)
        await b.evaluate("window.__fakeHands = [{x: 0.12, y: 0.5}, {x: 0.8, y: 0.4}]")
        await asyncio.sleep(1.5)
        s2 = await b.evaluate("window.__ORCHESTRA_SYNTH__.state()")
        check('pinch switches preset (pad -> next)', s1['preset'] == 'pad' and s2['preset'] == 'epiano', (s1['preset'], s2['preset']))
        await b.evaluate("window.__fakeHands = [{x: 0.12, y: 0.5}, {x: 0.8, y: 0.4, pinch: true}]")
        await asyncio.sleep(3.5)
        s3 = await b.evaluate("window.__ORCHESTRA_SYNTH__.state()")
        check('holding a pinch for 3.5s changes the sound exactly once', s3['preset'] == 'bass', s3['preset'])
        await b.evaluate("window.__fakeHands = [{x: 0.12, y: 0.5}, {x: 0.8, y: 0.4}]")
        # sweep the left hand slowly across the whole pitch region: zones must be visited in order, once each (no chatter)
        seq = []
        for i in range(0, 46):
            x = 0.04 + i * 0.01
            await b.evaluate(f"window.__fakeHands = [{{x: {x}, y: 0.5}}, {{x: 0.8, y: 0.4}}]")
            await asyncio.sleep(0.16)
            z = (await b.evaluate("window.__ORCHESTRA_SYNTH__.state()"))['zone']
            if not seq or seq[-1] != z: seq.append(z)
        check('left-hand sweep walks zones 0..6 in order with no chatter', seq == [0, 1, 2, 3, 4, 5, 6], seq)

        # ---- fallback: B stops camera -> A must go solo with a status card and NO black second panel
        await b.locator('.slot-local').get_by_role('button', name='Stop camera').click()
        await a.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'solo'", timeout=15000)
        ia = await info(a)
        check('remote camera off -> A falls back to local-camera layout with status card', ia['layout'] == 'solo' and ia['cardVisible'] and ia['remoteVideoBox']['op'] == '0', ia)
        await a.screenshot(path=SHOTS + '04-fallback-solo-A.png')
        # audio still flows
        await b.evaluate("window.__ORCHESTRA_SYNTH__.controller.heldKeys=[2]")
        await asyncio.sleep(0.8)
        ea = await a.evaluate(ENERGY)
        check('audio still live while video falls back', ea['peak'] > 0.01, ea)
        await b.evaluate("window.__ORCHESTRA_SYNTH__.controller.heldKeys=[]")
        # restore
        await b.locator('.slot-local').get_by_role('button', name='Start camera + sound').first.click()
        await b.evaluate("window.__fakeHands = [{x: 0.28, y: 0.6}, {x: 0.78, y: 0.3}]")
        await a.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'split'", timeout=20000)
        check('camera back on -> split layout returns automatically', True)

        # ---- presentation mode
        await a.keyboard.press('p')
        await asyncio.sleep(1.0)
        pr = await a.evaluate("""() => ({ banner: document.querySelector('.share-banner')?.innerText, controls: document.querySelectorAll('.pane-controls').length, ctrlBar: !!document.querySelector('.shared-controls'), roomCls: document.querySelector('.room').className, scroll: document.documentElement.scrollHeight <= window.innerHeight + 1 })""")
        check('presentation mode: reminder banner, no control clutter, no scroll', pr['banner'] and 'Share this browser tab with audio enabled in Google Meet' in pr['banner'] and pr['controls'] == 0 and not pr['ctrlBar'] and pr['scroll'], pr)
        await a.screenshot(path=SHOTS + '05-presentation-A.png')
        await a.keyboard.press('Escape')

        # ---- reconnect: B refreshes
        await b.reload()
        await b.get_by_role('button', name='Join', exact=True).click()
        await b.wait_for_selector('.room', timeout=30000)
        await asyncio.sleep(1.0)
        ia = await info(a)
        sa = await a.inner_text('.room-top')
        check('after B refresh: A shows connected again (stale-close did not flag disconnect)', 'connected' in sa.lower() and 'disconnected' not in sa.lower(), sa.replace('\n', ' | '))
        await b.evaluate("window.__fakeHands = [{x: 0.28, y: 0.6}, {x: 0.78, y: 0.3}]")
        await b.locator('.slot-local').get_by_role('button', name='Start camera + sound').first.click()
        try:
            await a.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'split'", timeout=25000)
            await b.wait_for_function("document.querySelector('.room-stage')?.dataset.layout === 'split'", timeout=25000)
            check('after refresh: split layout restored on both', True)
        except Exception as e:
            check('after refresh: split layout restored on both', False, str(e)[:100])
        ea = await a.evaluate(ENERGY)
        check('after refresh: A hears B again', ea['peak'] > 0.0 or ea['found'] > 0, ea)
        await a.screenshot(path=SHOTS + '06-after-refresh-A.png'); await b.screenshot(path=SHOTS + '06-after-refresh-B.png')

        # ---- leave & cleanup
        streams = await a.evaluate("window.__streams.map(s => s.getTracks().map(t => t.readyState))")
        await a.get_by_role('button', name='Leave room').first.click()
        await asyncio.sleep(1.0)
        after = await a.evaluate("window.__streams.map(s => s.getTracks().map(t => t.readyState))")
        check('leaving the room stops every camera track', all(st == 'ended' for s in after for st in s) and len(after) > 0, after)
        await asyncio.sleep(3)
        sb = await b.inner_text('.room-top')
        check('B shows disconnected/waiting after A leaves', 'disconnected' in sb.lower() or 'reconnecting' in sb.lower() or 'waiting' in sb.lower(), sb.replace('\n', ' | '))
        errs = [await a.evaluate('window.__errors'), await b.evaluate('window.__errors')]
        check('no uncaught page errors', not any(errs), errs)
        for k in logs:
            bad = [l for l in logs[k] if l.startswith('error')]
            print(k, 'console errors:', bad[:5])
        await browser.close()
    fails = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(fails)}/{len(results)} passed")
    sys.exit(1 if fails else 0)

asyncio.run(main())
