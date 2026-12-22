import * as THREE from 'three';
import { drawFlat } from './flat.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const FOV = 22, TAN = Math.tan(FOV * Math.PI / 360), ZF = 1.25;
export const ID = 'ret_1';
// Half-widths from a bell's centre, in units: outer side with ID plates, inner side with weights.
export const PLATE = 2.08, INNER = 1.5, STAFF_OUT = 3.25;
const RED = '#e8341c', INK = '#07323f', PLUM = '#7a3fa0';
const WAVE_GLSL = `
uniform float t; uniform vec4 rip;
float wav(float x,float z){
  float d=abs(x-rip.x);
  return .055*sin(x*1.1+t*1.3+z*.6)+.035*sin(x*2.3-t*1.7+z*.9)+.02*sin(x*.5+t*.6)
    + rip.y*.22*exp(-d*.55)*cos(d*3.2-t*7.);
}`;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  tx.redraw = d => { g.clearRect(0, 0, w, h); d(g, w, h); tx.needsUpdate = true; };
  return tx;
}
const text = (g, s, x, y, size, color) => {
  g.font = `${size}px Dela`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const m = g.measureText(s); g.fillText(s, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
};
export const signed = n => n < 0 ? '−' + Math.abs(n) : (n > 0 ? '+' : '') + n;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas; this.s = new THREE.Scene();
    // Probe first, so a browser without WebGL gets the 2D drawing without any console errors.
    let context = null; try { context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch {}
    if (!context) this.goFlat();
    else {
      const r = this.r = new THREE.WebGLRenderer({ canvas, context });
      this.ratio = Math.min(devicePixelRatio, 2); r.setPixelRatio(this.ratio);
      r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.localClippingEnabled = true;
      this.s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .03).texture;
      this.s.environmentIntensity = .75;
      canvas.addEventListener('webglcontextlost', () => this.goFlat());
    }
    this.cam = new THREE.PerspectiveCamera(FOV, 1, .5, 900);
    const sun = this.sun = new THREE.DirectionalLight('#fff4d8', 2.6); sun.position.set(-6, 11, 9); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -11, near: 1, far: 40 });
    this.s.add(sun, sun.target);
    this.t = 0; this.U = 60; this.wl = 400; this.twin = 0; this.waiters = []; this.instant = false; this.skip = false; this.slow = 0;
    this.assets(); this.water(); this.staff(); this.particles();
    this.a = new Bell(this, RED, 1); this.b = new Bell(this, PLUM, -1); this.b.g.visible = false;
  }
  /** No WebGL: same simulation, drawn with canvas 2D on a fresh canvas. */
  goFlat() {
    this.r = null; const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; this.g2 = c.getContext('2d');
    this.size = ''; if (this.l) { this.setLayout(this.l); this.render(); }
  }
  assets() {
    const P = o => new THREE.MeshPhysicalMaterial(o);
    const pts = []; // latex balloon profile
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI; const y = -Math.cos(a); pts.push(new THREE.Vector2(Math.max(.001, Math.sin(a) * (y < 0 ? 1 - .16 * y * y : 1)) * .5, y * (y < 0 ? .64 : .54))); }
    this.balloonGeo = new THREE.LatheGeometry(pts, 40); this.balloonGeo.rotateY(Math.PI);
    this.balloonMat = P({ roughness: .22, clearcoat: 1, clearcoatRoughness: .08, sheen: .4, map: canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); text(g, '100', w / 2, h * .52, 118, RED); }) });
    this.knotGeo = new THREE.ConeGeometry(.075, .11, 16);
    this.knotMat = P({ color: '#fffdf6', roughness: .4 });
    this.iron = P({ color: '#262c30', roughness: .5, metalness: .55, clearcoat: .35, clearcoatRoughness: .5 });
    // cast-iron market weight: tapered block with a loop
    const sh = new THREE.Shape(); sh.moveTo(-.33, -.3); sh.lineTo(.33, -.3); sh.lineTo(.25, .22); sh.lineTo(-.25, .22); sh.closePath();
    this.weightGeo = new THREE.ExtrudeGeometry(sh, { depth: .26, bevelEnabled: true, bevelSize: .055, bevelThickness: .055, bevelSegments: 4 });
    this.weightGeo.translate(0, 0, -.13);
    this.loopGeo = new THREE.TorusGeometry(.11, .035, 10, 24);
    this.plateGeo = new THREE.PlaneGeometry(.56, .28);
    this.plateMat = new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(256, 128, (g, w, h) => text(g, '100', w / 2, h / 2, 86, '#fff')) });
    this.cord = new THREE.LineBasicMaterial({ color: INK });
    this.idGeo = new THREE.BoxGeometry(1.02, .42, .06);
    const plate = canvasTex(512, 210, (g, w, h) => { g.fillStyle = RED; g.fillRect(0, 0, w, h); g.fillStyle = '#fffaf0'; g.fillRect(16, 16, w - 32, h - 32); text(g, ID, w / 2, h / 2, 128, INK); });
    const side = P({ color: RED, roughness: .4 }); this.idMat = [side, side, side, side, new THREE.MeshBasicMaterial({ map: plate, toneMapped: false }), side];
    this.brass = P({ color: '#d99a2b', metalness: .95, roughness: .24, clearcoat: .5 });
  }
  water() {
    this.wu = { t: { value: 0 }, rip: { value: new THREE.Vector4(0, 0, 0, 0) } };
    const col = `vec3 deep(float d){ vec3 c=mix(vec3(.035,.56,.60),vec3(.02,.42,.49),smoothstep(0.,1.6,d)); return mix(c,vec3(.012,.215,.30),smoothstep(1.,11.,d)); }`;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), new THREE.ShaderMaterial({ uniforms: this.wu, toneMapped: false,
      vertexShader: `varying vec3 p; void main(){ vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 p; uniform float t; ${col}
        void main(){ float d=-p.y; vec3 c=deep(d); float u=p.x+d*.55;
          float s=pow(.5+.5*sin(u*.9+t*.11),5.)*.7+pow(.5+.5*sin(u*2.1-t*.17+1.3),8.)*.4+pow(.5+.5*sin(u*.37-t*.07),4.)*.6;
          c+=vec3(.10,.20,.18)*s*exp(-d*.2); gl_FragColor=vec4(c,1.); }` }));
    back.position.set(0, -80.02, -5); this.s.add(back);
    // front cut face: tints whatever is submerged
    const fg = new THREE.PlaneGeometry(120, 120, 900, 1); fg.translate(0, -60, ZF);
    const front = new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: this.wu, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `${WAVE_GLSL} varying vec3 p; varying float top; void main(){ vec3 q=position; top=wav(q.x,${ZF}); if(q.y>-.01) q.y=top; p=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `varying vec3 p; varying float top; ${col}
        void main(){ float d=top-p.y; float a=mix(.12,.5,smoothstep(0.,12.,d)); vec3 c=deep(d);
          float lip=1.-smoothstep(.0,.055,d); float under=(1.-smoothstep(.05,.42,d))*.3;
          c=mix(c,vec3(.62,.95,.9),under); a=max(a,under); c=mix(c,vec3(1.),lip); a=max(a,lip*.95); gl_FragColor=vec4(c,a); }` }));
    front.renderOrder = 10; this.s.add(front);
    // sea surface running back to the horizon
    const sg = new THREE.PlaneGeometry(1, 1, 500, 90), pos = sg.attributes.position;
    for (let i = 0; i < pos.count; i++) { const v = pos.getY(i) + .5, z = ZF - Math.pow(v, 3.2) * 500; pos.setXYZ(i, pos.getX(i) * (60 + (ZF - z) * 2.4), 0, z); }
    const top = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: this.wu, transparent: true, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `${WAVE_GLSL} varying vec3 p; void main(){ vec3 q=position; q.y=wav(q.x,q.z)*exp(-(${ZF}-q.z)*.05); p=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `varying vec3 p; uniform float t;
        void main(){ float z=${ZF}-p.z; float f=1.-exp(-z*.028);
          float k=1./(1.+z*.05); float n=sin(p.x*1.4*k+t*.8+sin(p.z*1.1))+sin(p.x*2.7*k-t*.6+p.z*2.3*k)+sin(p.z*4.*k+t*1.1+p.x*.4*k);
          vec3 c=mix(vec3(.10,.68,.69),vec3(.36,.80,.74),f); c=mix(c,vec3(1.,.93,.62),smoothstep(.85,1.,f)*.55);
          c+=vec3(.20,.17,.10)*smoothstep(1.1,2.3,n); c-=vec3(.05,.06,.04)*smoothstep(.6,2.2,-n);
          gl_FragColor=vec4(c,mix(.8,1.,smoothstep(0.,4.,z))); }` }));
    top.renderOrder = 9; top.frustumCulled = front.frustumCulled = false; this.s.add(top);
  }
  staff() {
    // harbour tide staff: 1 unit = 100 points
    const top = 6, bot = -12, H = top - bot, px = 128;
    const tx = canvasTex(192, H * px, (g, w, h) => {
      g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h);
      for (let v = top; v > bot; v--) {
        const y = (top - v) * px, c = v < 0 ? RED : INK; g.fillStyle = c;
        g.fillRect(0, y - 5, w * (v === 0 ? 1 : .2), 10);
        for (let k = 1; k < 4; k++) g.fillRect(0, y + k * px / 4 - 3, w * .1, 6);
        if (v !== top) text(g, v === 0 ? '0' : String(Math.abs(v) * 100).replace(/^/, v < 0 ? '−' : ''), w * .62, y + (v === 0 ? -34 : 0), v === 0 ? 62 : v < -9 ? 33 : 40, c);
      }
    });
    const white = new THREE.MeshPhysicalMaterial({ color: '#fffaf0', roughness: .3, clearcoat: 1 });
    const face = new THREE.MeshPhysicalMaterial({ map: tx, roughness: .3, clearcoat: 1, clearcoatRoughness: .1 });
    this.clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 50); // the phone staff ends above the panel
    white.clippingPlanes = face.clippingPlanes = [this.clip];
    this.st = new THREE.Mesh(new THREE.BoxGeometry(1.5, H, .16), [white, white, white, white, face, white]);
    this.st.position.set(0, (top + bot) / 2, -.9); this.st.receiveShadow = true; this.s.add(this.st);
  }
  particles() {
    this.N = 140; this.ps = [];
    this.pm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshPhysicalMaterial({ color: '#eafffb', roughness: .1, transparent: true, opacity: .72, clearcoat: 1 }), this.N);
    this.pm.frustumCulled = false; this.s.add(this.pm); this.m4 = new THREE.Matrix4();
  }
  emit(kind, x, y, n, spread = .6) {
    if (this.instant) return;
    for (let i = 0; i < n; i++) {
      if (this.ps.length >= this.N) this.ps.shift();
      const R = Math.random; const drop = kind === 'drop';
      this.ps.push({ kind, x: x + (R() - .5) * spread * 2, y: y + (R() - .5) * .3, z: .2 + R() * .8, r: drop ? .03 + R() * .05 : .025 + R() * .07,
        vx: drop ? (R() - .5) * 4 : 0, vy: drop ? 2 + R() * 3.5 : .9 + R() * 1.4, s: R() * 9 });
    }
  }
  splash(x, k = 1) { if (this.instant) return; this.wu.rip.value.x = x; this.wu.rip.value.y = Math.min(1, this.wu.rip.value.y + k); this.emit('drop', x, .1, Math.round(22 * k), .9); }
  wait(ms) { if (this.instant || this.skip) return Promise.resolve(); return new Promise(f => this.waiters.push({ at: this.t + ms / 1000, f })); }
  flush() { this.waiters.splice(0).forEach(w => w.f()); }

  /** Screen layout. l: {W,H,top,bottom,ax,bx,sx,twinAx,umax,fixed} in CSS px */
  setLayout(l) {
    this.l = l; this.cam.aspect = l.W / l.H; this.snapCam = true;
    const size = l.W + 'x' + l.H; if (size === this.size) return; this.size = size; // sizing clears the canvas, so only when it changed
    if (this.r) this.r.setSize(l.W, l.H, false); else { const d = Math.min(devicePixelRatio, 2); this.canvas.width = l.W * d; this.canvas.height = l.H * d; this.g2.setTransform(d, 0, 0, d, 0, 0); }
  }
  fit() {
    const cap = this.b.g.visible ? this.l.twinCap : this.l.cap;
    const { l } = this, pad = this.tagPad || 0, on = [this.a, ...(this.b.g.visible ? [this.b] : [])];
    let hi = .4, lo = -.4;
    for (const b of on) { const n = b.balloons.filter(x => x.held).length, w = b.weights.filter(x => x.held).length;
      hi = Math.max(hi, b.value + (n > 3 ? 4.1 : n ? 3.5 : 1.45)); lo = Math.min(lo, b.value - (w > 4 ? 2.75 : w ? 1.95 : 1.2));
      if (b.load.on) hi = Math.max(hi, b.load.goal + 1.6); }
    let U, wl;
    if (l.fixed) { wl = l.H * l.fixed; U = Math.min(cap, (wl - l.top) / hi, (l.H - l.bottom - pad - wl) / -lo); }
    else { const av = l.H - l.top - l.bottom - pad; U = Math.min(cap, av / (hi - lo)); wl = l.top + (av - U * (hi - lo)) / 2 + hi * U;
      const min = l.top + l.H * .075 + 8; if (wl < min) { wl = min; U = Math.min(cap, (l.H - l.bottom - pad - wl) / -lo); } }
    return { U, wl };
  }
  /** Advance in small substeps so slow machines stay in real time, then draw once. Drawing comes last: resizing clears the canvas. */
  step(dt) { const n = Math.max(1, Math.ceil(dt / .02)); for (let i = 0; i < n; i++) this.advance(dt / n); this.adapt(dt); this.render(); }
  adapt(dt) { if (!this.r || !dt) return; this.slow = this.slow * .95 + (dt > .034 ? .05 : 0); if (this.slow > .6 && this.ratio > .75) { this.ratio = Math.max(.75, this.ratio * .7); this.r.setPixelRatio(this.ratio); this.slow = 0; } }
  advance(dt) {
    this.t += dt; this.wu.t.value = this.t;
    const due = this.waiters.filter(w => w.at <= this.t); this.waiters = this.waiters.filter(w => w.at > this.t); due.forEach(w => w.f());
    const snap = this.instant || this.snapCam, { l } = this, k = snap ? 1 : 1 - Math.exp(-dt * 2.6), f = this.fit();
    this.U += (f.U - this.U) * (snap ? 1 : f.U < this.U ? 1 - Math.exp(-dt * 6) : k); this.wl += (f.wl - this.wl) * k; this.twin += ((this.b.g.visible ? 1 : 0) - this.twin) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    this.snapCam = false;
    const { cam, U } = this, D = l.H / (2 * U * TAN), kk = .15 * TAN; cam.position.set(0, kk * D, D);
    cam.setViewOffset(l.W, l.H, 0, l.H / 2 + kk / TAN * l.H / 2 - this.wl, l.W, l.H);
    const wx = px => (px - l.W / 2) / U, mix = (a, b) => a + (b - a) * this.twin;
    // Two bells share the staff between them: plate, bell, staff, bell, plates must fit inside twinL..twinR.
    const mid = (l.twinL + l.twinR) / 2, gap = Math.min((l.twinR - l.twinL) / 2 - PLATE * U, Math.max(2.5 * U, l.twinGap));
    this.a.x = wx(mix(l.ax, mid - gap)); this.b.x = mix(this.a.x, wx(mid + gap));
    this.st.position.x = wx(mix(l.ax + 2.5 * U, mid)); this.st.scale.x = Math.max(.1, Math.min(1, mix(1, (gap / U - INNER) / .75)));
    this.clip.constant = l.fixed ? 50 : (l.H - l.bottom - this.wl) / U;
    this.sun.target.position.set(this.a.x + 1.5, -2, 0); this.sun.position.set(this.a.x - 5, 9, 11);
    this.a.step(dt); this.b.step(dt);
    this.wu.rip.value.y *= Math.exp(-dt * 1.5);
    this.ps = this.ps.filter(p => { if (p.kind === 'drop') { p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; return p.y > -.2; }
      p.y += p.vy * dt; p.x += Math.sin(this.t * 4 + p.s) * .25 * dt; return p.y < -.04; });
  }
  render() {
    if (!this.r) return drawFlat(this);
    for (let i = 0; i < this.N; i++) { const p = this.ps[i]; this.m4.makeScale(p ? p.r : 0, p ? p.r : 0, p ? p.r : 0); if (p) this.m4.setPosition(p.x, p.y, p.z); this.pm.setMatrixAt(i, this.m4); }
    this.pm.instanceMatrix.needsUpdate = true;
    // On phones nothing may be drawn over the title, whatever is flying.
    const { W, H, top, fixed } = this.l; this.r.setScissorTest(!fixed); this.r.setScissor(0, 0, W, fixed ? H : H - top);
    this.r.render(this.s, this.cam);
  }
  /** Pixel extents as actually drawn (bell, held weights, ID plates, staff), for layout checks. */
  bounds() {
    this.cam.updateMatrixWorld();
    const span = list => { let lo = 1e9, hi = -1e9; const box = new THREE.Box3(), v = new THREE.Vector3();
      for (const o of list) { o.updateWorldMatrix(true, true); box.setFromObject(o); for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) { const px = (v.set(x, box.min.y, z).project(this.cam).x + 1) * this.l.W / 2; lo = Math.min(lo, px); hi = Math.max(hi, px); } } return [lo, hi]; };
    const bell = b => span([...b.g.children.filter(m => m.visible), ...b.weights.filter(w => w.held).map(w => w.g), ...b.balloons.filter(w => w.held).map(w => w.g)]);
    return { unit: this.U, staff: span([this.st]), red: bell(this.a), purple: this.b.g.visible ? bell(this.b) : null };
  }
  toScreen(x, y) { return { x: this.l.W / 2 + x * this.U, y: this.wl - y * this.U }; }
}

const BSLOT = [[0, 2.45, .1], [-.82, 2.1, 0], [.82, 2.1, 0], [-.42, 3.05, -.35], [.46, 3.1, -.3], [0, 2.75, -.8], [-1.1, 2.8, -.7], [1.1, 2.85, -.7]];
const WSLOT = [[-.38, -1.28, .55], [.38, -1.28, .55], [-1.04, -.98, .3], [1.04, -.98, .3], [-.38, -2.08, .55], [.38, -2.08, .55], [-1.04, -1.78, .3], [1.04, -1.78, .3]];

class Bell {
  constructor(S, color, side) {
    this.S = S; this.value = 0; this.x = 0; this.y = 0; this.vy = 0; this.balloons = []; this.weights = []; this.phase = Math.random() * 6;
    const g = this.g = new THREE.Group(), add = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], par = g) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
    const enamel = new THREE.MeshPhysicalMaterial({ color, roughness: .32, clearcoat: 1, clearcoatRoughness: .06 }), { brass, iron } = S;
    add(new THREE.SphereGeometry(.96, 64, 48), enamel);
    const band = new THREE.TorusGeometry(.955, .055, 14, 80, 4.86); band.rotateZ(2.28); band.rotateX(Math.PI / 2); add(band, brass); // waist band, open at the porthole
    add(new THREE.ConeGeometry(.12, .3, 24), brass, [side * 1.18, .02, 0], [0, 0, -side * Math.PI / 2]);       // pointer to the staff
    add(new THREE.TorusGeometry(.62, .1, 18, 64), brass, [0, 0, .76]);                                  // porthole
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + .31; add(new THREE.SphereGeometry(.042, 12, 10), brass, [Math.cos(a) * .62, Math.sin(a) * .62, .865]); }
    this.tx = canvasTex(512, 512, () => { });
    const dome = new THREE.SphereGeometry(.985, 48, 24, 0, Math.PI * 2, 0, .64), dp = dome.attributes.position, uv = dome.attributes.uv; dome.rotateX(Math.PI / 2);
    for (let i = 0; i < dp.count; i++) uv.setXY(i, .5 + dp.getX(i) / 1.18, .5 + dp.getY(i) / 1.18);
    const face = add(dome, new THREE.MeshBasicMaterial({ map: this.tx, toneMapped: false })); face.castShadow = face.receiveShadow = false;
    add(new THREE.CylinderGeometry(.34, .42, .2, 40), enamel, [0, .97, 0]);                              // hatch
    add(new THREE.CylinderGeometry(.38, .38, .06, 40), brass, [0, 1.08, 0]);
    add(new THREE.TorusGeometry(.13, .04, 12, 32), iron, [0, 1.2, 0]);
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(.13, .13, .16, 24), brass, [s * .98, .02, 0], [0, 0, Math.PI / 2]);
      add(new THREE.CapsuleGeometry(.05, .5, 6, 14), brass, [s * .74, .62, .36], [.35, 0, s * .82]); }
    add(new THREE.TorusGeometry(.62, .06, 12, 60), iron, [0, -.86, 0], [Math.PI / 2, 0, 0]);
    this.ids = [0, 1].map(i => { const m = add(S.idGeo, S.idMat, [-side * 1.42, -.12 - i * .5, .5]); m.visible = false; return m; }); this.side = side; this.pulse = 0;
    S.s.add(g); this.load = new Load(S, this); this.show(0);
  }
  get idCount() { return this.ids.filter(m => m.visible).length; }
  setIds(n) { this.ids.forEach((m, i) => { m.visible = i < n; }); }
  show(v) { this.value = v / 100; this.points = v; const s = signed(v);
    this.tx.redraw((g, w, h) => { const gr = g.createRadialGradient(w * .4, h * .3, 20, w / 2, h / 2, w * .6); gr.addColorStop(0, '#fffef8'); gr.addColorStop(1, '#ffe9b0');
      g.fillStyle = gr; g.fillRect(0, 0, w, h); text(g, s, w / 2, h / 2, s.length > 3 ? 132 : 210, v < 0 ? '#c4210c' : INK); }); }
  line(o) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector3())), this.S.cord); l.frustumCulled = false; this.S.s.add(l); o.line = l; }
  mk(kind) {
    const S = this.S, g = new THREE.Group(), sub = (geo, m, y = 0, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(0, y, z); q.castShadow = true; g.add(q); return q; };
    if (kind === 'balloon') { sub(S.balloonGeo, S.balloonMat); sub(S.knotGeo, S.knotMat, -.67); }
    else { sub(S.weightGeo, S.iron); sub(S.loopGeo, S.iron, .33); sub(S.plateGeo, S.plateMat, -.05, .195).castShadow = false; }
    S.s.add(g); const o = { g, held: true, v: new THREE.Vector3(), sc: 1, seed: Math.random() * 6 }; this.line(o); return o;
  }
  drop(o) { this.S.s.remove(o.g, o.line); o.line.geometry.dispose(); }
  addBalloon() { const o = this.mk('balloon'); o.slot = BSLOT[this.free(this.balloons, BSLOT)]; o.sc = this.S.instant ? 1 : .05; o.g.position.set(this.x, this.y + 1.5, o.slot[2]); this.balloons.push(o); return o; }
  /** from: world position the weight starts at (a load's hook) */
  addWeight(from) { const o = this.mk('weight'); o.slot = WSLOT[this.free(this.weights, WSLOT)];
    if (from) o.g.position.copy(from); else o.g.position.set(this.x + o.slot[0], this.y + o.slot[1], o.slot[2]); this.weights.push(o); return o; }
  free(list, slots) { for (let i = 0; i < slots.length; i++) if (!list.some(o => o.held && o.slot === slots[i])) return i; return 0; }
  releaseBalloon(carry) { const o = this.balloons.findLast(b => b.held); if (!o) return; o.held = false; if (carry) { const w = this.weights.findLast(w => w.held); if (w) { w.held = false; w.by = o; w.g.position.z = 1.4; } } }
  clear() { this.load.on = false; this.load.y = 20; [...this.balloons, ...this.weights].forEach(o => this.drop(o)); this.balloons = []; this.weights = []; }
  /** Jump to a resting state. at: optional balloon-units height to spring from. */
  set(points, ids = 0, at) { this.clear(); this.show(points); this.setIds(ids); this.y = at ?? this.value; this.vy = 0; const n = points / 100;
    for (let i = 0; i < n; i++) this.addBalloon().sc = 1; for (let i = 0; i < -n; i++) this.addWeight(); this.place = at === undefined; }
  step(dt) {
    const S = this.S, t = S.t, vis = this.g.visible, snap = S.instant || this.place; this.place = false;
    const bob = Math.sin(t * 1.25 + this.phase) * .045, was = this.y;
    if (snap) { this.y = this.value; this.vy = 0; } else { this.vy += ((this.value - this.y) * 11 - this.vy * 4.4) * dt; this.y += this.vy * dt; }
    if (vis && (was - .0) * (this.y - .0) < 0 && Math.abs(this.vy) > .5) S.splash(this.x, Math.min(1, Math.abs(this.vy) * .45));
    if (vis && this.y < -.8 && Math.abs(this.vy) > .4 && Math.random() < dt * 34) S.emit('bubble', this.x, this.y + .6, 1, .9);
    if (vis && this.y < -1.2 && Math.random() < dt * 2.2) S.emit('bubble', this.x + .8, this.y + .8, 1, .1);
    const y = this.y + bob; this.g.position.set(this.x, y, 0);
    this.g.rotation.set(0, Math.sin(t * .5 + this.phase) * .07, Math.sin(t * .9 + this.phase) * .03 + this.vy * .012);
    this.load.step(dt, vis, snap); this.pulse = snap ? 0 : this.pulse * Math.exp(-dt * 3); this.ids.forEach(m => m.scale.setScalar(1 + this.pulse * .2 * Math.abs(Math.cos(this.pulse * 9))));
    const run = (list, isB) => list.filter(o => {
      const p = o.g.position; o.sc += (1 - o.sc) * (snap ? 1 : 1 - Math.exp(-dt * 7)); o.g.scale.setScalar(o.sc);
      if (o.held) {
        const tx = this.x + o.slot[0] + Math.sin(t * .8 + o.seed) * .06, ty = y + o.slot[1] + (isB ? Math.sin(t * 1.1 + o.seed) * .05 : 0);
        if (snap) { p.set(tx, ty, o.slot[2]); o.v.set(0, 0, 0); }
        else { const K = isB ? 60 : 85, C = isB ? 9 : 12; o.v.x += ((tx - p.x) * K - o.v.x * C) * dt; o.v.y += Math.max(-60, Math.min(60, (ty - p.y) * K - o.v.y * C)) * dt; p.x += o.v.x * dt; p.y += o.v.y * dt; p.z += (o.slot[2] - p.z) * Math.min(1, dt * 5); }
        o.g.rotation.z = (isB ? -1 : -.6) * (p.x - this.x - o.slot[0]) * .5 + (isB ? -o.slot[0] * .28 : 0);
      } else if (o.by) { p.x += (o.by.g.position.x - p.x) * Math.min(1, dt * 5); const ty = o.by.g.position.y - 1.6; p.y += (ty - p.y) * Math.min(1, dt * 9); if (p.y > 12 || snap) return this.drop(o), false; }
      else if (isB) { o.v.y = Math.min(7.5, o.v.y + 5.5 * dt); p.y += o.v.y * dt; p.x += Math.sin(t * 2 + o.seed) * .5 * dt + (o.seed - 3) * .12 * dt; p.z += (1.0 - p.z) * Math.min(1, dt * 3); if (p.y > 14 || snap) return this.drop(o), false; }
      o.g.visible = vis;
      // cords
      const L = o.line; L.visible = vis && (o.held || !!o.by); if (L.visible) {
        const a = o.by ? [o.by.g.position.x, o.by.g.position.y - .7, o.by.g.position.z] : isB ? [this.x, y + 1.28, 0] : [this.x + o.slot[0] * .8, y - .62, .5];
        const b = isB ? [p.x, p.y - .7 * o.sc, p.z] : [p.x, p.y + .4, p.z], at = L.geometry.attributes.position;
        for (let i = 0; i < 8; i++) { const k = i / 7, sag = Math.sin(k * Math.PI) * .05; at.setXYZ(i, a[0] + (b[0] - a[0]) * k + sag, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); } at.needsUpdate = true; }
      return true; });
    this.balloons = run(this.balloons, true); this.weights = run(this.weights, false);
  }
}

/** A returned purchase arriving: a hook, a bar of iron weights, and the event's ID plate. */
class Load {
  constructor(S, bell) {
    this.S = S; this.bell = bell; this.on = false; this.y = 20; this.vy = 0; this.goal = 0; this.sw = 0; this.n = 0;
    const g = this.g = new THREE.Group(), add = (geo, mat, x, y, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    this.bar = add(new THREE.CapsuleGeometry(.055, 1, 6, 12).rotateZ(Math.PI / 2), S.brass, 0, 0);
    this.id = add(S.idGeo, S.idMat, 0, .4, .1); add(new THREE.CylinderGeometry(.022, .022, 40, 8), S.iron, 0, 20.1);
    this.ws = [0, 1, 2, 3].map(() => { const w = new THREE.Group(); w.add(new THREE.Mesh(S.weightGeo, S.iron), new THREE.Mesh(S.loopGeo, S.iron), new THREE.Mesh(S.plateGeo, S.plateMat)); w.children[1].position.y = .33; w.children[2].position.set(0, -.05, .195); w.children[0].castShadow = true; g.add(w); return w; });
    g.visible = false; S.s.add(g);
  }
  /** Lower n weights to just above the bell. */
  arrive(n) { this.on = true; this.n = n; this.goal = this.bell.value + 2.85; this.sw = .16; this.vy = 0; this.y = (this.S.wl + 70) / this.S.U;
    this.id.visible = true; this.bar.scale.x = Math.max(.5, n * .68 - .3);
    this.ws.forEach((w, i) => { w.visible = i < n; w.position.set((i - (n - 1) / 2) * .7, -.55, 0); }); }
  take(i) { const v = this.ws[i].getWorldPosition(new THREE.Vector3()); this.ws[i].visible = false; return this.S.instant ? undefined : v; }
  leave() { this.on = false; this.vy = 1; }
  step(dt, vis, snap) {
    const was = this.y;
    if (this.on) { if (snap) { this.y = this.goal; this.vy = 0; } else { this.vy += ((this.goal - this.y) * 46 - this.vy * 10.5) * dt; this.y += this.vy * dt; } }
    else if (this.y < 20) { this.vy += 26 * dt; this.y = snap ? 20 : this.y + this.vy * dt; }
    if (vis && (was - .5) * (this.y - .5) < 0) this.S.splash(this.bell.x, .5);
    this.sw *= Math.exp(-dt * .9); this.g.visible = vis && this.y < 19;
    this.g.position.set(this.bell.x, this.y, .15); this.g.rotation.z = Math.sin(this.S.t * 4.2) * this.sw * .35 + Math.sin(this.S.t * 1.1) * .012;
  }
}
