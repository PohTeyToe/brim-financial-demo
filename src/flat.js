// Canvas 2D drawing of the same simulation, for browsers without WebGL.
const RED = '#e8341c', INK = '#07323f', FOAM = '#fffaf0', BRASS = '#d99a2b', IRON = '#262c30';
export function drawFlat(S) {
  const g = S.g2, { W, H } = S.l, U = S.U, wl = S.wl, X = x => W / 2 + x * U, Y = y => wl - y * U;
  const word = (s, x, y, px, c) => { g.font = `${px}px Dela`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const cord = (x1, y1, x2, y2) => { g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke(); };
  const plate = (x, y, k = 1) => { const w = 1.02 * U * k, h = .42 * U * k; g.fillStyle = RED; g.fillRect(X(x) - w / 2, Y(y) - h / 2, w, h); g.fillStyle = FOAM; g.fillRect(X(x) - w / 2 + 2, Y(y) - h / 2 + 2, w - 4, h - 4); word('ret_1', X(x), Y(y), h * .58, INK); };
  const weight = (x, y) => { const cx = X(x), cy = Y(y); g.strokeStyle = IRON; g.lineWidth = .08 * U; g.beginPath(); g.arc(cx, cy - .33 * U, .11 * U, 0, 7); g.stroke();
    g.fillStyle = IRON; g.beginPath(); g.moveTo(cx - .3 * U, cy - .26 * U); g.lineTo(cx + .3 * U, cy - .26 * U); g.lineTo(cx + .38 * U, cy + .34 * U); g.lineTo(cx - .38 * U, cy + .34 * U); g.fill(); word('100', cx, cy + .06 * U, .2 * U, '#fff'); };
  g.clearRect(0, 0, W, H); g.save();
  if (!S.l.fixed) { g.beginPath(); g.rect(0, S.l.top, W, H); g.clip(); } // keep the title clear
  g.fillStyle = '#2bb5b2'; g.fillRect(0, wl - H * .075, W, H);
  const sea = g.createLinearGradient(0, wl, 0, H); sea.addColorStop(0, '#0b7f8c'); sea.addColorStop(1, '#053f52'); g.fillStyle = sea; g.fillRect(0, wl, W, H);
  // tide staff
  const sx = X(S.st.position.x), sw = 1.5 * U * S.st.scale.x, hi = Math.min(6, S.l.fixed ? 6 : (wl - S.l.top) / U), lo = Math.max(-12, -S.clip.constant);
  g.fillStyle = FOAM; g.fillRect(sx - sw / 2, Y(hi), sw, (hi - lo) * U);
  for (let v = 5; v > -12; v--) if (v < hi - .15 && v > lo + .15) { const c = v < 0 ? '#c4210c' : INK; g.fillStyle = c; g.fillRect(sx - sw / 2, Y(v) - 2, v ? sw * .18 : sw, 4); word((v < 0 ? '−' : '') + Math.abs(v * 100), sx + sw * .12, Y(v) - (v ? 0 : .27 * U), Math.min(.3 * U, sw * .22), c); }
  for (const [b, color] of [[S.a, RED], [S.b, '#7a3fa0']]) {
    if (!b.g.visible) continue; const y = b.g.position.y, x = b.x, cx = X(x), cy = Y(y);
    for (const o of b.balloons) { const p = o.g.position; if (o.held) cord(x, y + 1.2, p.x, p.y - .6); g.fillStyle = '#fffdf6'; g.beginPath(); g.ellipse(X(p.x), Y(p.y), .48 * U * o.sc, .6 * U * o.sc, 0, 0, 7); g.fill(); word('100', X(p.x), Y(p.y), .28 * U * o.sc, RED); }
    g.fillStyle = color; g.fillRect(cx - .38 * U, cy - 1.12 * U, .76 * U, .4 * U); disc(cx, cy, .96 * U, color);
    g.fillStyle = BRASS; g.fillRect(cx - 1.02 * U, cy - .05 * U, 2.04 * U, .1 * U); g.beginPath(); const s = b.side * U; g.moveTo(cx + s, cy - .13 * U); g.lineTo(cx + 1.33 * s, cy); g.lineTo(cx + s, cy + .13 * U); g.fill();
    disc(cx, cy, .72 * U, BRASS); disc(cx, cy, .56 * U, '#fff4d2'); const v = b.points; word((v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v), cx, cy, (v ? .3 : .44) * U, v < 0 ? '#c4210c' : INK);
    for (const o of b.weights) { const p = o.g.position; if (o.by) cord(o.by.g.position.x, o.by.g.position.y - .6, p.x, p.y + .4); weight(p.x, p.y); }
    b.ids.forEach(m => m.visible && plate(x + m.position.x, y + m.position.y, m.scale.x));
    if (b.load.g.visible) { const L = b.load; cord(x, 40, x, L.y); g.fillStyle = BRASS; const w = L.bar.scale.x * U; g.fillRect(cx - w / 2, Y(L.y) - .05 * U, w, .1 * U); L.ws.forEach(q => q.visible && weight(x + q.position.x, L.y - .55)); if (L.id.visible) plate(x, L.y + .4); }
  }
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= W; i += 8) g.lineTo(i, wl + Math.sin(i / 46 + S.t * 1.3) * 3); g.stroke(); g.restore();
}
