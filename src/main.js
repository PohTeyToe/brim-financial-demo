import { Scene, ID, PLATE, INNER, STAFF_OUT } from './scene.js';
import { replay, exportRun, pointsFor, creditCentsFor } from './ledger.js';

const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('en-CA'), cad = c => '$' + num(c / 100), minus = n => (n < 0 ? '−' : '') + num(Math.abs(n));
const TWIN = PLATE + INNER + .55; // half the width two bells need, leaving a readable staff
const EDGE = 11; // px kept clear at the screen edge
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// phase: ready > returned > duplicate > done. `compare` adds the copy with no ID check.
let S, phase = 'ready', compare = false, events = [], buy = 80000, next = 100000;
let paused = reduced.matches, running = null, seq = 0, last = 0;

const safe = () => replay(events).balance, naive = () => replay(events, { checkIds: false }).balance;
const returned = () => ({ id: ID, type: 'purchase.returned', purchaseId: 'pur_1' });

/* ---------- words and controls ---------- */
function say(big, small) { $('big').textContent = big; $('small').textContent = small; }
function result() {
  const gap = pointsFor(buy), got = pointsFor(next), s = safe();
  if (phase === 'ready') say(`${num(gap)} points earned and spent.`, `They paid for a ${cad(creditCentsFor(gap))} statement credit.`);
  else if (phase === 'returned') say(`${num(gap)} points below zero.`, 'The return took back points that were already spent.');
  else if (phase === 'duplicate') compare
    ? say('Unchecked, it counts twice.', 'The purple copy exists only in this demo.')
    : say('Duplicate return ignored.', `Balance unchanged at ${minus(safe())}. Same ID: ${ID}.`);
  else say(s > 0 ? `${num(s)} points to spend.` : s ? `Still ${num(-s)} points below zero.` : 'Back to zero.',
    `${num(got)} points earned. ${got < gap ? `${num(got)} go toward` : `${num(gap)} cover`} the gap.` + (compare ? ` The purple copy ends ${num(s - naive())} points lower.` : ''));
}
function controls() {
  const first = phase === 'ready', v = first ? buy : next, max = first ? 800 : 1200;
  $('stage').dataset.phase = phase;
  $('amount').hidden = !(first || phase === 'duplicate');
  $('amtName').textContent = first ? 'First purchase' : 'Next purchase'; $('amtOut').textContent = cad(v);
  $('amt').max = max; $('amt').value = v / 100; $('amt').setAttribute('aria-valuetext', cad(v)); $('amt').style.setProperty('--f', (v / 100 - 200) / (max - 200));
  $('go').textContent = { ready: `Return the ${cad(buy)} purchase`, returned: 'Send the same return again', duplicate: `Buy ${cad(next)} next`, done: 'Start over' }[phase];
  $('compare').hidden = compare || !(phase === 'duplicate' || phase === 'done');
  $('save').hidden = phase !== 'done'; $('reset').hidden = phase === 'ready' || phase === 'done';
}
function label(el, text) { el.hidden = !text; if (text) el.textContent = text; }
function labels(load) { label($('tagL'), load); for (const t of ['tagA', 'tagB']) $(t).hidden = !compare; S.tagPad = $('tagA').hidden ? 0 : 38; }

/* ---------- running a step: a new press fast-forwards the current one ---------- */
async function act(fn) {
  const me = ++seq;
  if (running) { S.skip = true; S.flush(); await running; }
  if (me !== seq) return;
  S.skip = false; S.instant = paused;
  running = fn(); controls(); await running;
  if (me === seq) { running = null; S.instant = paused; if (paused) draw(); }
}
// A double-click is one press. A step moves the controls under the pointer, so the panel ignores it meanwhile.
let pressed = -1e9, hold;
const once = fn => () => {
  const t = performance.now(); if (t - pressed < 350) return;
  pressed = t; $('panel').style.pointerEvents = 'none'; clearTimeout(hold); hold = setTimeout(() => { $('panel').style.pointerEvents = ''; }, 350); fn();
};

/* ---------- the story ---------- */
async function start() {
  phase = 'ready'; compare = false; S.b.g.visible = false; S.b.clear(); labels(); S.a.set(0);
  events = [{ id: 'pur_1', type: 'purchase.posted', amountCents: buy }, { id: 'red_1', type: 'points.redeemed', points: pointsFor(buy) }];
  const n = pointsFor(buy) / 100;
  if (!S.instant) {
    say(`${cad(buy)} purchase: +${num(n * 100)} points.`, 'Each balloon is 100 points.');
    for (let i = 1; i <= n; i++) { S.a.addBalloon(); S.a.show(i * 100); await S.wait(170); }
    await S.wait(900);
    for (let i = n - 1; i >= 0; i--) { S.a.releaseBalloon(); S.a.show(i * 100); await S.wait(90); }
  }
  result();
}
async function take(bell, n) {
  const from = bell.points;
  for (let i = 0; i < n; i++) { bell.addWeight(bell.load.take(i)); await S.wait(130); bell.show(from - (i + 1) * 100); await S.wait(70); }
  bell.load.id.visible = false; bell.setIds(bell.idCount + 1); bell.pulse = 1; bell.load.leave();
}
async function giveBack() {
  phase = 'returned'; events.push(returned()); const n = pointsFor(buy) / 100;
  say('The return arrives.', `Its ID is ${ID}. Each weight removes 100 points.`);
  S.a.load.arrive(n); labels('1st delivery'); await S.wait(850);
  await take(S.a, n); labels(); await S.wait(250); result();
}
async function duplicate() {
  phase = 'duplicate'; events.push(returned());
  say('The same return arrives again.', `Same ID: ${ID}.`);
  S.a.load.arrive(pointsFor(buy) / 100); label($('tagL'), '2nd delivery, same ID'); await S.wait(800);
  S.a.pulse = 1; S.a.load.vy = 2.6; S.a.load.sw = .3; labels('2nd delivery: ignored'); result(); await S.wait(300);
}
async function showNaive() {
  compare = true; const n = pointsFor(buy) / 100, before = naive();
  if (phase === 'done') { S.b.set(before, 2, S.a.y); S.b.g.visible = true; labels(); return result(); }
  S.b.set(before + n * 100, 1, S.a.y); S.b.g.visible = true; labels('2nd delivery: ignored');
  say('Same delivery, no ID check.', 'Watch the purple copy.'); await S.wait(500);
  S.b.load.arrive(n); await S.wait(750); await take(S.b, n); await S.wait(200); result();
}
async function lift(bell, n) {
  for (let i = 0; i < n; i++) {
    const debt = bell.weights.some(w => w.held); bell.addBalloon(); await S.wait(230);
    if (debt) bell.releaseBalloon(true);
    bell.show(bell.points + 100); await S.wait(190);
  }
}
async function buyNext() {
  phase = 'done'; events.push({ id: 'pur_2', type: 'purchase.posted', amountCents: next });
  const n = pointsFor(next) / 100; S.a.load.leave(); labels();
  say(`+${num(n * 100)} points.`, 'Each balloon lifts off a weight before any can stay.');
  await Promise.all([lift(S.a, n), compare && lift(S.b, n)]); result();
}
const forward = () => ({ ready: giveBack, returned: duplicate, duplicate: buyNext, done: start })[phase]();

/* ---------- details and export ---------- */
function details() {
  const a = replay(events).steps, b = replay(events, { checkIds: false }).steps;
  const names = { 'purchase.posted': 'Purchase', 'points.redeemed': 'Points spent', 'purchase.returned': 'Return' };
  $('log').replaceChildren(...a.map((s, i) => { const tr = document.createElement('tr');
    for (const t of [names[s.type] + (s.duplicate ? ' (duplicate)' : ''), s.id, minus(s.balance), minus(b[i].balance)]) tr.append(Object.assign(document.createElement('td'), { textContent: t })); return tr; }));
  $('info').showModal();
}
function save() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(exportRun(events), null, 2) + '\n'], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'ballast-events.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- drawing ---------- */
function layout() {
  const W = $('stage').clientWidth, H = $('stage').clientHeight, wide = W >= 900, right = el => el.getBoundingClientRect().right;
  if (!wide) return S.setLayout({ W, H, top: $('head').offsetTop + $('head').offsetHeight + 4, bottom: H - $('panel').offsetTop + 12,
    ax: W * .37, cap: Math.min(66, (W * .37 - EDGE) / PLATE, (W * .63 - EDGE) / STAFF_OUT), twinL: EDGE, twinR: W - EDGE, twinCap: Math.min(66, (W - 2 * EDGE) / (2 * TWIN)), twinGap: W * .245 });
  // The scene lives between the words on the left and the controls at top right.
  const L = Math.max(right($('head').querySelector('h1')), right($('panel'))) + 10, R = W - parseFloat(getComputedStyle($('tools')).right) - 116 - 10, max = H * .1;
  const cap = Math.min(max, (R - L) / (PLATE + STAFF_OUT));
  S.setLayout({ W, H, fixed: .45, top: 24, bottom: 24, ax: R - STAFF_OUT * cap, cap, twinL: L, twinR: W - 2 * EDGE, twinCap: Math.min(max, (W - 2 * EDGE - L) / (2 * TWIN)), twinGap: W * .115 });
}
// Labels stay on screen and off the staff: side -1 is left of it, 1 is right.
function place(el, x, y, below, side = -1) { if (!el.hidden) { const half = .75 * S.st.scale.x * side, edge = S.toScreen(S.st.position.x + half, 0).x, w = el.offsetWidth / 2 + 5, lo = side < 0 ? w + (S.l.fixed ? S.l.twinL - 5 : 0) : edge + w, hi = side < 0 ? edge - w : S.l.W - w; el.style.transform = `translate(${Math.max(lo, Math.min(hi, x))}px,${y}px) translate(-50%,${below ? 0 : -100}%)`; } }
function tags() {
  if (compare) { $('tagA').textContent = `ID check: ${minus(S.a.points)}`; $('tagB').textContent = `No check: ${minus(S.b.points)}`; }
  for (const [b, t] of [[S.a, $('tagA')], [S.b, $('tagB')]]) { const w = b.weights.filter(o => o.held).length, p = S.toScreen(b.x, b.value - (w > 4 ? 2.6 : w ? 1.8 : 1.1)); place(t, p.x, Math.max(p.y, S.wl + 14), true, b.side * -1); }
  const p = S.toScreen(S.a.x, S.a.load.y + .78); place($('tagL'), p.x, S.l.fixed ? p.y : Math.max(p.y, S.l.top + $('tagL').offsetHeight + 4));
}
function draw() { S.step(0); tags(); }
function loop(now) { if (paused) return; const dt = Math.min(.12, Math.max(0, (now - last) / 1000)); last = now; S.step(dt); tags(); requestAnimationFrame(loop); }
// Pausing settles any half-finished step to its end state, so controls and scene are never stranded mid-way.
function motion(p) { paused = p; $('pause').textContent = p ? 'Play motion' : 'Pause motion'; S.instant = p; if (p) { S.flush(); Promise.resolve(running).then(() => paused && draw()); } else { last = performance.now(); requestAnimationFrame(loop); } }

(async () => {
  await Promise.all([document.fonts.load('40px Dela', '−+0123456789'), document.fonts.load('16px Onest')]).catch(() => {});
  S = new Scene($('sea')); layout(); motion(paused);
  $('go').onclick = once(() => act(forward)); $('compare').onclick = once(() => { act(showNaive); $('go').focus({ preventScroll: true }); });
  $('reset').onclick = once(() => { act(start); $('go').focus({ preventScroll: true }); });
  $('sea').onmousedown = e => { if (e.detail > 1) e.preventDefault(); }; // the ignored half of a double-click: keep the focus, select no text
  $('pause').onclick = () => motion(!paused); reduced.onchange = e => motion(e.matches);
  $('amt').oninput = e => { const v = e.target.value * 100; if (phase === 'ready') buy = v; else next = v; controls(); };
  $('amt').onchange = () => { if (phase === 'ready') act(start); };
  $('more').onclick = details; $('save').onclick = $('save2').onclick = save; $('close').onclick = () => $('info').close();
  $('info').onclick = e => { if (e.target === $('info')) $('info').close(); };
  const ro = new ResizeObserver(() => { layout(); draw(); }); ro.observe($('stage')); ro.observe($('panel')); ro.observe($('head'));
  window.ballast = { state: () => ({ phase, compare, busy: !!running, safe: safe(), naive: naive(), red: S.a.points, purple: S.b.points, events: structuredClone(events), renderer: S.r ? 'webgl' : 'canvas2d', bounds: S.bounds() }) };
  act(start);
})();
