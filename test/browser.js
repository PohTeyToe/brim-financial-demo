// Real-browser checks over HTTP. Usage: node test/browser.js [screenshot folder]. Needs Chrome (CHROME_PATH to override).
import { chromium } from 'playwright-core'; import http from 'node:http'; import { readFile, mkdir } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url';
import { exportRun } from '../src/ledger.js';
const root = fileURLToPath(new URL('..', import.meta.url)), shots = process.argv[2]; if (shots) await mkdir(shots, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = http.createServer(async (q, a) => { const p = normalize(new URL(q.url, 'http://x').pathname); try { const f = await readFile(join(root, p === '/' ? 'index.html' : p)); a.writeHead(200, { 'content-type': mime[extname(p)] || 'text/html' }); a.end(f); } catch { a.writeHead(404); a.end(); } });
await new Promise(f => server.listen(0, '127.0.0.1', f)); const base = `http://127.0.0.1:${server.address().port}/`;
const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 }, laptop: { width: 1024, height: 700 }, small: { width: 360, height: 740 }, narrow: { width: 900, height: 801 }, short: { width: 390, height: 664 }, shortest: { width: 360, height: 640 } };
const where = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }; let failed = 0;

async function check(name, size, { still, noGL, wideText, init }, fn) {
  const t0 = Date.now(), b = await chromium.launch({ ...where, args: noGL ? ['--disable-webgl', '--disable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const bad = [];
  try {
    const p = await b.newPage({ viewport: sizes[size], isMobile: size === 'phone' || size === 'small', hasTouch: size === 'phone', reducedMotion: still ? 'reduce' : 'no-preference' });
    p.setDefaultTimeout(25000); p.on('pageerror', e => bad.push(e.message)); p.on('response', r => r.status() >= 400 && bad.push(r.status() + ' ' + r.url())); p.on('request', r => /^http/.test(r.url()) && !r.url().startsWith(base) && bad.push('external ' + r.url()));
    p.on('console', m => m.type() === 'error' && bad.push(m.text()));
    if (init) await p.addInitScript(init); await p.goto(base); if (wideText) await p.addStyleTag({ content: '#panel *{letter-spacing:.25px}' }); await p.waitForFunction(() => window.ballast);
    const h = { p, st: () => p.evaluate(() => ballast.state()), shot: s => shots && p.screenshot({ path: join(shots, `${size}-${noGL && !s.startsWith('flat') ? 'flat-' : ''}${s}.png`) }),
      idle: () => p.waitForFunction(() => !ballast.state().busy), press: async s => { await p.click(s); await p.waitForTimeout(360); },
      fits: async () => assert.deepEqual(await p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth) o.push('wide'); const H = document.getElementById('stage').clientHeight; for (const e of document.querySelectorAll('#panel button,#panel p,#pause,h1,.tag')) { if (!e.offsetParent) continue; const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > H) o.push(e.id || e.className || e.tagName); }
        const box = e => e.getBoundingClientRect(), a = box(document.getElementById('panel')); for (const e of document.querySelectorAll('.tag')) if (e.offsetParent) { const r = box(e); for (const f of document.querySelectorAll('.tag')) if (f !== e && f.offsetParent) { const c = box(f); if (r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top) o.push('labels touch ' + e.id); } for (const c of [a, box(document.querySelector('h1'))]) if (r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top) o.push('overlap ' + e.id); } const s = ballast.state(), { staff, red, purple, unit } = s.bounds, W = innerWidth;
        if (red[0] < 8 || (purple && purple[1] > W - 8)) o.push(`plates cut off ${red[0].toFixed()} ${purple && purple[1].toFixed()}`); if (staff[0] < red[1] - 2 || (purple && staff[1] > purple[0] + 2)) o.push(`staff squeezed ${red[1].toFixed()} ${staff.map(Math.round)} ${purple && purple[0].toFixed()}`); if (staff[1] - staff[0] < 28) o.push('staff ' + (staff[1] - staff[0]).toFixed()); if (staff[1] > W || unit < (innerHeight < 700 ? 18 : 22)) o.push('scale ' + unit);
        if (W >= 900) { if (red[0] < a.right) o.push('bell over panel'); for (const id of ['pause', 'reset']) { const e = document.getElementById(id); if (e.offsetParent && box(e).left < staff[1] && s.compare === false) o.push('staff under ' + id); } }
        for (const q of ['#go', '.src']) if (box(document.querySelector(q)).bottom > innerHeight) o.push(q + ' below the fold');
        return o; }), []) };
    await fn(h); assert.deepEqual(bad, []); console.log(`ok   ${name} ${size} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) { failed++; console.log(`FAIL ${name} ${size}: ${e.message.slice(0, 600)} ${bad.join(' | ')}`); } finally { await b.close(); }
}
const balances = async (h, phase, red, purple) => { const s = await h.st(); assert.equal(s.phase, phase); assert.equal(s.red, red); assert.equal(s.safe, red); if (purple !== undefined) { assert.equal(s.purple, purple); assert.equal(s.naive, purple); } };
const story = tag => async h => {
  await h.idle(); await balances(h, 'ready', 0); await h.fits(); await h.shot(tag + '1-ready');
  await h.press('#go'); await balances(h, 'returned', -400); await h.fits(); await h.shot(tag + '2-returned');
  await h.press('#go'); await balances(h, 'duplicate', -400); assert.equal(await h.p.textContent('#big'), 'Duplicate return ignored.'); await h.fits(); await h.shot(tag + '3-duplicate');
  await h.press('#compare'); await balances(h, 'duplicate', -400, -800); await h.fits(); await h.shot(tag + '4-compare');
  await h.press('#go'); await balances(h, 'done', 100, -300); await h.fits(); await h.shot(tag + '5-done');
};
const extras = async h => {
  const { p } = h; await h.idle(); await p.focus('#amt'); await p.keyboard.press('ArrowLeft'); await h.idle(); assert.equal(await p.textContent('#go'), 'Return the $600 purchase');
  await h.press('#go'); await balances(h, 'returned', -300); await h.press('#go'); await balances(h, 'duplicate', -300);
  await p.focus('#amt'); await p.keyboard.press('Home'); await h.press('#go'); await balances(h, 'done', -200); assert.match(await p.textContent('#big'), /Still 200 points below/); assert.match(await p.textContent('#small'), /100 go toward the gap/); await h.shot('6-small-next');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); const j = JSON.parse(await readFile(await d.path(), 'utf8')); assert.deepEqual(j, exportRun(j.deliveries)); assert.equal(j.expected.withIdCheck.balance, -200); assert.equal(j.deliveries[2].id, j.deliveries[3].id);
  if (shots) await d.saveAs(join(shots, 'ballast-events-sample.json'));
  await p.click('#more'); assert.equal(await p.locator('#log tr').count(), 5); await h.shot('7-details'); await p.keyboard.press('Escape'); await h.press('#go'); await balances(h, 'ready', 0);
};
const twins = async h => { // both copies at every extreme of the two sliders
  const { p } = h, set = async v => { await p.evaluate(v => { const e = document.getElementById('amt'); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, v); await h.idle(); };
  for (const [b, n] of [[200, 200], [400, 200], [200, 600], [200, 1200], [800, 200], [800, 1200]]) {
    await set(b); await h.press('#go'); await h.press('#go'); await h.press('#compare'); await balances(h, 'duplicate', -b / 2, -b); await h.fits(); await h.shot(`twins-${b}`);
    await set(n); await h.press('#go'); await balances(h, 'done', (n - b) / 2, (n - 2 * b) / 2); await h.fits(); await h.shot(`twins-${b}-${n}`); await h.press('#go');
  }
};
const moving = async h => { // animated run, with frames caught mid-step
  await h.p.waitForFunction(() => ballast.state().red >= 300); await h.shot('m0-load'); await h.idle();
  await h.p.click('#go'); await h.p.waitForTimeout(700); await h.shot('m1-first-delivery'); await h.idle(); await balances(h, 'returned', -400);
  const t = Date.now(); await h.p.click('#go'); await h.p.waitForFunction(() => document.getElementById('big').textContent.startsWith('Duplicate')); console.log(`     duplicate verdict after ${Date.now() - t}ms`); await h.idle(); await h.p.waitForTimeout(500); await h.shot('m2-duplicate'); await balances(h, 'duplicate', -400);
  await h.p.click('#go'); await h.p.waitForTimeout(1000); await h.shot('m3-lifting'); await h.idle(); await balances(h, 'done', 100);
};
const watchPixels = () => { // slow clock, and a pixel read after everything that can clear the canvas
  const raf = requestAnimationFrame.bind(window), RO = ResizeObserver; let t = performance.now(); window.frames = [];
  const read = (from, before) => { const c = document.getElementById('sea'), gl = window.ballast && c.getContext('webgl2'); if (!gl) return; const px = new Uint8Array(4); gl.readPixels(8, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); frames.push({ from, alpha: px[3], resized: before !== c.width }); };
  window.requestAnimationFrame = f => raf(() => { const w = document.getElementById('sea').width; f(t += 75); read('frame', w); });
  window.ResizeObserver = class extends RO { constructor(f) { super((...a) => { const w = document.getElementById('sea').width; f(...a); read('resize', w); }); } };
};
const noBlank = async h => {
  const { p } = h; await p.waitForFunction(() => frames.some(f => f.resized), null, { polling: 100 });
  const { width, height } = p.viewportSize(), smaller = width > 900 ? 1280 : 360;
  for (let i = 0; i < 3; i++) { // a real window resize, both ways, while each step is moving
    await p.click('#go'); await p.waitForTimeout(200); await p.setViewportSize({ width: smaller, height }); await p.waitForTimeout(250); await p.setViewportSize({ width, height }); await p.waitForTimeout(250);
  }
  const f = await p.evaluate(() => frames), n = k => f.filter(x => x.from === k).length; assert.ok(f.filter(x => x.from === 'resize' && x.resized).length >= 4, 'window resize not seen');
  const blank = f.filter(x => !x.alpha); assert.equal(blank.length, 0, `${blank.length} blank: ${['frame', 'resize'].map(k => `${blank.filter(x => x.from === k).length} of ${n(k)} after ${k}`)}`);
};
const rapid = async h => { // hammer the button during the opening, then keep pressing mid-animation
  const { p } = h; await p.evaluate(() => { for (let i = 0; i < 12; i++) document.getElementById('go').click(); }); assert.equal((await h.st()).events.length <= 3, true);
  await p.waitForFunction(() => ballast.state().phase === 'returned'); for (let i = 0; i < 9; i++) { await p.waitForTimeout(370); await p.evaluate(() => document.getElementById('go').click()); }
  await h.idle(); const s = await h.st(); assert.equal(s.red, s.safe); const ids = s.events.map(e => e.id).join(); assert.ok(['pur_1,red_1', 'pur_1,red_1,ret_1', 'pur_1,red_1,ret_1,ret_1', 'pur_1,red_1,ret_1,ret_1,pur_2'].includes(ids), ids);
  await p.click('#pause'); assert.equal(await p.textContent('#pause'), 'Play motion'); await p.waitForTimeout(360); await h.press('#go'); const q = await h.st(); assert.equal(q.red, q.safe); assert.equal(q.busy, false);
};
const pauses = async h => { // pause part-way through every step: it must settle to the final state and stay usable
  const { p } = h, steps = [['ready', 0], ['returned', -400], ['duplicate', -400], ['done', 100]];
  for (const [i, [phase, red]] of steps.entries()) {
    if (i) await p.click('#go'); await p.waitForTimeout(500); await p.click('#pause'); await p.waitForTimeout(150);
    assert.equal((await h.st()).busy, false); await balances(h, phase, red); await h.fits();
    const words = await p.textContent('#big'), a = await p.screenshot(); await p.waitForTimeout(400); assert.ok(a.equals(await p.screenshot()), 'still moving while paused in ' + phase); assert.equal(await p.textContent('#big'), words);
    assert.equal(await p.getAttribute('#go', 'aria-disabled'), null); await p.click('#pause');
  }
};
const doubles = async h => { // a real double-click at one spot, while the controls move under the pointer
  const { p } = h, extra = [], at = p.viewportSize().width < 900 ? .25 : .5; p.on('popup', () => extra.push('new tab')); p.on('download', () => extra.push('download'));
  const twice = async s => { const r = await p.locator(s).boundingBox(); await p.mouse.dblclick(r.x + r.width * at, r.y + r.height / 2); await p.waitForTimeout(400); await h.idle(); };
  await h.idle(); await twice('#go'); await balances(h, 'returned', -400);
  await twice('#go'); await balances(h, 'duplicate', -400); assert.equal((await h.st()).compare, false); assert.equal(await p.textContent('#amtOut'), '$1,000');
  await twice('#compare'); await balances(h, 'duplicate', -400, -800);
  await twice('#go'); await balances(h, 'done', 100, -300); assert.deepEqual(extra, []);
  assert.deepEqual(await p.evaluate(() => [document.activeElement.id, String(getSelection())]), ['go', '']);
};
// Independent checks run side by side in small groups, so software rendering is not starved. ONLY=text runs matching checks.
const still = { still: true }, flat = async h => { assert.equal((await h.st()).renderer, 'canvas2d'); await story('flat-')(h); };
const groups = [
  [['story, reduced motion', 'desktop', still, story('')], ['story, reduced motion', 'narrow', still, story('')], ['story, reduced motion', 'phone', still, story('')], ['story, reduced motion', 'small', still, story('')], ['no WebGL', 'phone', { still: true, noGL: true }, flat]],
  [['twins at extremes', 'desktop', still, twins], ['twins at extremes', 'phone', still, twins], ['twins at extremes', 'small', still, twins], ['twins at extremes', 'narrow', still, twins]],
  [['story, reduced motion', 'short', still, story('')], ['story, reduced motion', 'shortest', still, story('')], ['twins at extremes', 'short', still, twins], ['twins at extremes', 'shortest', still, twins]],
  // Other machines render text slightly wider; the scene must not shrink because a line wrapped.
  [['wider text, twins', 'small', { still: true, wideText: true }, twins], ['wider text, twins', 'shortest', { still: true, wideText: true }, twins]],
  [['animated', 'desktop', {}, moving], ['no WebGL, animated', 'desktop', { noGL: true }, moving]],
  [['animated', 'phone', {}, moving], ['pause mid-step', 'phone', {}, pauses]],
  [['no blank frames', 'phone', { init: watchPixels }, noBlank], ['no blank frames', 'desktop', { init: watchPixels }, noBlank]],
  [['double-click', 'phone', still, doubles], ['double-click', 'shortest', still, doubles], ['double-click', 'laptop', still, doubles]],
  [['pause mid-step', 'desktop', {}, pauses], ['rapid presses, pause', 'phone', {}, rapid], ['story, reduced motion', 'laptop', still, story('')], ['slider, export, details', 'phone', still, extras]],
];
for (const g of groups) await Promise.all(g.filter(c => `${c[0]} ${c[1]}`.includes(process.env.ONLY || '')).map(c => check(...c)));
server.close(); process.exit(failed ? 1 : 0);
