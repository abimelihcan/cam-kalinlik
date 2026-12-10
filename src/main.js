import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { INDICES, SHAPES, computeLens, outline, fmt, fmtD, N_ANG } from './lens.js';

/* ------------------------------------------------------------------ */
/* Durum                                                               */
/* ------------------------------------------------------------------ */
const STORE_KEY = 'camkalinlik.v1';
const DEFAULT = {
  R: { sph: -4, cyl: 0, axis: 180 },
  L: { sph: -4, cyl: 0, axis: 180 },
  link: true,
  index: { R: '1.50', L: '1.50' },
  idxScope: 'both',
  frame: { type: 'metal', shape: 'pilot', color: 'altin', thick: 1.2 },
  A: 54, B: 42, dbl: 18, pd: 64,
  view: 'glasses', // glasses | single | xsec
  cam: 'oblique',
  heat: false, floor: true, autoRotate: false,
  shop: 'Optik Mağazam',
  edit: { eye: 'R', field: 'sph' },
  lastField: 'sph',
  tab: 'rx',
  panelOpen: true,
};

const COLORS = {
  metal: [
    { id: 'altin', name: 'Altın', hex: 0xc9a43a },
    { id: 'gumus', name: 'Gümüş', hex: 0xc9ced6 },
    { id: 'gunmetal', name: 'Füme', hex: 0x5b6068 },
    { id: 'bronz', name: 'Bronz', hex: 0xa86f4b },
    { id: 'siyah', name: 'Siyah', hex: 0x1d1f24 },
  ],
  acetate: [
    { id: 'siyah', name: 'Siyah', hex: 0x18191c },
    { id: 'havana', name: 'Havana', hex: 0x5a3a22 },
    { id: 'lacivert', name: 'Lacivert', hex: 0x1e2a4a },
    { id: 'bordo', name: 'Bordo', hex: 0x6b1f2b },
    { id: 'seffaf', name: 'Şeffaf', hex: 0xd8dee6 },
  ],
};
const FRAME_TYPES = [
  { id: 'metal', name: 'Metal' },
  { id: 'acetate', name: 'Kemik (asetat)' },
  { id: 'rimless', name: 'Çerçevesiz' },
];

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function merge(a, b) {
  if (!b || typeof b !== 'object') return a;
  for (const k of Object.keys(a)) {
    if (!(k in b)) continue;
    if (a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]);
    else if (typeof b[k] === typeof a[k]) a[k] = b[k];
  }
  return a;
}
function loadState() {
  const s = clone(DEFAULT);
  try { merge(s, JSON.parse(localStorage.getItem(STORE_KEY) || 'null')); } catch (e) { /* yok say */ }
  // URL parametreleri (web sitesine gömme için): ?sph=-4&cyl=-1&axis=90&idx=1.60&shape=oval&frame=metal&view=single&embed=1
  const q = new URLSearchParams(location.search);
  const num = (k) => (q.has(k) && !isNaN(parseFloat(q.get(k))) ? parseFloat(q.get(k)) : null);
  for (const eye of ['R', 'L']) {
    const sph = num('sph'), cyl = num('cyl'), axis = num('axis');
    if (sph !== null) s[eye].sph = sph;
    if (cyl !== null) s[eye].cyl = cyl;
    if (axis !== null) s[eye].axis = axis;
  }
  const map = { sagSph: ['R', 'sph'], sagCyl: ['R', 'cyl'], sagAks: ['R', 'axis'], solSph: ['L', 'sph'], solCyl: ['L', 'cyl'], solAks: ['L', 'axis'] };
  for (const [k, [eye, f]] of Object.entries(map)) { const v = num(k); if (v !== null) { s[eye][f] = v; s.link = false; } }
  if (q.has('idx') && INDICES.some((i) => i.id === q.get('idx'))) s.index.R = s.index.L = q.get('idx');
  if (q.has('shape') && SHAPES.some((x) => x.id === q.get('shape'))) s.frame.shape = q.get('shape');
  if (q.has('frame') && FRAME_TYPES.some((x) => x.id === q.get('frame'))) s.frame.type = q.get('frame');
  if (q.has('view') && ['glasses', 'single', 'xsec'].includes(q.get('view'))) s.view = q.get('view');
  for (const k of ['a', 'b', 'dbl', 'pd']) { const v = num(k); if (v !== null) s[k === 'a' ? 'A' : k === 'b' ? 'B' : k] = v; }
  if (q.has('shop')) s.shop = q.get('shop');
  return s;
}
const S = loadState();
const EMBED = new URLSearchParams(location.search).get('embed') === '1';
if (EMBED) document.documentElement.classList.add('embed');
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* yok say */ } }, 300);
}

/* ------------------------------------------------------------------ */
/* Hesap                                                               */
/* ------------------------------------------------------------------ */
const D = { R: null, L: null };
function lensParams(eye, over = {}) {
  const rx = S[eye];
  return { sph: rx.sph, cyl: rx.cyl, axis: rx.axis, index: S.index[eye], shape: S.frame.shape, A: S.A, B: S.B, dbl: S.dbl, pdMono: S.pd / 2, eye, ...over };
}
function recompute() {
  D.R = computeLens(lensParams('R'));
  D.L = computeLens(lensParams('L'));
}
function isPlus(d) { return d.centerThickness > d.maxEdge + 0.05; }

/* ------------------------------------------------------------------ */
/* 3B sahne                                                            */
/* ------------------------------------------------------------------ */
const stage = document.getElementById('stage');
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
camera.position.set(150, 100, 250);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 40;
controls.maxDistance = 900;
controls.autoRotateSpeed = 1.2;

scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c7d8, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(120, 200, 260);
scene.add(key);
const rim = new THREE.DirectionalLight(0xdbe8ff, 0.9);
rim.position.set(-200, 80, -200);
scene.add(rim);

const grid = new THREE.GridHelper(800, 32, 0xa9b9cc, 0xc9d5e2);
grid.material.transparent = true;
grid.material.opacity = 0.55;
scene.add(grid);

const root = new THREE.Group();
scene.add(root);

const faceMat = new THREE.MeshPhysicalMaterial({
  color: 0xdfeefc, transparent: true, opacity: 0.38, roughness: 0.04, metalness: 0,
  clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false,
});
const edgeMat = new THREE.MeshPhysicalMaterial({
  color: 0xe4edf6, roughness: 0.22, metalness: 0, clearcoat: 0.8, envMapIntensity: 1.0, side: THREE.DoubleSide,
});
const heatFaceMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.88, roughness: 0.3, side: THREE.DoubleSide });
const heatEdgeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide });
const frameMat = new THREE.MeshStandardMaterial({ color: 0xc9a43a, metalness: 0.9, roughness: 0.28, envMapIntensity: 1.2 });

function heatColor(t, out) {
  const c = Math.min(1, Math.max(0, (t - 1) / 11));
  out.setHSL(0.36 * (1 - c), 0.75, 0.5);
  return out;
}

const tmpC = new THREE.Color();
function buildLens(d, cx, mir) {
  const { K, N, xs, ys, t, zf, id } = d;
  const cnt = 1 + K * N;
  const flip = mir < 0;
  const pos = new Float32Array(cnt * 6), col = new Float32Array(cnt * 6);
  for (let i = 0; i < cnt; i++) {
    const X = cx + mir * xs[i];
    pos[i * 3] = X; pos[i * 3 + 1] = ys[i]; pos[i * 3 + 2] = zf[i];
    const b = (cnt + i) * 3;
    pos[b] = X; pos[b + 1] = ys[i]; pos[b + 2] = zf[i] - t[i];
    heatColor(t[i], tmpC);
    col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    col.set([tmpC.r, tmpC.g, tmpC.b], b);
  }
  const ind = [];
  const tri = (a, b, c, back) => { if (flip !== back) ind.push(a, c, b); else ind.push(a, b, c); };
  for (let j = 0; j < N; j++) {
    const j1 = (j + 1) % N;
    tri(0, id(1, j), id(1, j1), false);
    tri(cnt, cnt + id(1, j1), cnt + id(1, j), false);
    for (let k = 1; k < K; k++) {
      const a = id(k, j), b = id(k, j1), c = id(k + 1, j1), e = id(k + 1, j);
      tri(a, e, c, false); tri(a, c, b, false);
      tri(cnt + a, cnt + c, cnt + e, false); tri(cnt + a, cnt + b, cnt + c, false);
    }
  }
  const faces = new THREE.BufferGeometry();
  faces.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  faces.setAttribute('color', new THREE.BufferAttribute(col, 3));
  faces.setIndex(ind);
  faces.computeVertexNormals();

  const ep = new Float32Array(N * 6), ec = new Float32Array(N * 6);
  for (let j = 0; j < N; j++) {
    const i = id(K, j);
    const X = cx + mir * xs[i];
    ep.set([X, ys[i], zf[i]], j * 3);
    ep.set([X, ys[i], zf[i] - t[i]], (N + j) * 3);
    heatColor(t[i], tmpC);
    ec.set([tmpC.r, tmpC.g, tmpC.b], j * 3);
    ec.set([tmpC.r, tmpC.g, tmpC.b], (N + j) * 3);
  }
  const eind = [];
  for (let j = 0; j < N; j++) {
    const j1 = (j + 1) % N;
    const fj = j, fj1 = j1, bj = N + j, bj1 = N + j1;
    if (!flip) eind.push(fj, bj, bj1, fj, bj1, fj1);
    else eind.push(fj, bj1, bj, fj, fj1, bj1);
  }
  const edge = new THREE.BufferGeometry();
  edge.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  edge.setAttribute('color', new THREE.BufferAttribute(ec, 3));
  edge.setIndex(eind);
  edge.computeVertexNormals();

  const g = new THREE.Group();
  const fm = new THREE.Mesh(faces, S.heat ? heatFaceMat : faceMat);
  fm.renderOrder = 2;
  const em = new THREE.Mesh(edge, S.heat ? heatEdgeMat : edgeMat);
  g.add(em, fm);
  return g;
}

// Dış hat üzerinde (yerel açı derecesi) bir noktayı dünya koordinatına çevirir
function edgePoint(d, cx, mir, angDeg, off = 0, zOff = 0) {
  const j = Math.round(((((angDeg % 360) + 360) % 360) / 360) * d.N) % d.N;
  const r = d.ol.r[j] + off;
  const th = (j / d.N) * Math.PI * 2;
  const i = d.id(d.K, j);
  return new THREE.Vector3(cx + mir * r * Math.cos(th), r * Math.sin(th), d.zf[i] + zOff);
}

function loopPts(d, cx, mir, off, zFn) {
  const pts = [];
  for (let j = 0; j < d.N; j++) {
    const r = d.ol.r[j] + off, th = (j / d.N) * Math.PI * 2, i = d.id(d.K, j);
    pts.push(new THREE.Vector3(cx + mir * r * Math.cos(th), r * Math.sin(th), zFn(d.zf[i], d.t[i])));
  }
  return pts;
}
function band(a, b, flip) {
  const N = a.length;
  const pos = new Float32Array(N * 6);
  a.forEach((p, j) => pos.set([p.x, p.y, p.z], j * 3));
  b.forEach((p, j) => pos.set([p.x, p.y, p.z], (N + j) * 3));
  const ind = [];
  for (let j = 0; j < N; j++) {
    const j1 = (j + 1) % N;
    if (!flip) ind.push(j, N + j, N + j1, j, N + j1, j1);
    else ind.push(j, N + j1, N + j, j, j1, N + j1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(ind);
  g.computeVertexNormals();
  return g;
}

function buildFrame(dR, cxR, dL, cxL) {
  const g = new THREE.Group();
  const type = S.frame.type;
  const col = (COLORS[type === 'acetate' ? 'acetate' : 'metal'].find((c) => c.id === S.frame.color) || COLORS.metal[0]);
  frameMat.color.setHex(col.hex);
  frameMat.metalness = type === 'acetate' ? 0.0 : 0.9;
  frameMat.roughness = type === 'acetate' ? 0.32 : 0.26;
  frameMat.transparent = col.id === 'seffaf';
  frameMat.opacity = col.id === 'seffaf' ? 0.5 : 1;
  frameMat.side = THREE.DoubleSide;
  const th = S.frame.thick;
  const lenses = [[dR, cxR, -1], [dL, cxL, 1]];

  for (const [d, cx, mir] of lenses) {
    if (type === 'metal') {
      const pts = loopPts(d, cx, mir, th * 0.35, (zf) => zf - 0.7);
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 220, th / 2, 10, true), frameMat));
      // burun pedleri
      const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), faceMat.clone());
      pad.material.opacity = 0.55; pad.material.depthWrite = true;
      const pp = edgePoint(d, cx, mir, 218, -4, -7);
      pad.position.copy(pp); pad.scale.set(2.2, 4.2, 1.1);
      g.add(pad);
      const arm = new THREE.CatmullRomCurve3([edgePoint(d, cx, mir, 200, th * 0.35, -0.7), pp.clone().add(new THREE.Vector3(0, 2, 2))]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(arm, 8, 0.45, 6, false), frameMat));
    } else if (type === 'acetate') {
      const w = Math.max(3, th * 3.2), depth = 4.4, inner = -0.6;
      const zTop = (zf) => zf + 1.2, zBot = (zf) => zf + 1.2 - depth;
      const of = loopPts(d, cx, mir, w, zTop), ob = loopPts(d, cx, mir, w, zBot);
      const ib = loopPts(d, cx, mir, inner, zBot), inf = loopPts(d, cx, mir, inner, zTop);
      for (const [a, b] of [[of, ob], [ob, ib], [ib, inf], [inf, of]]) g.add(new THREE.Mesh(band(a, b, mir < 0), frameMat));
    }
  }

  // köprü
  const rad = type === 'acetate' ? Math.max(1.6, th * 1.3) : type === 'rimless' ? 0.75 : th / 2;
  const off = type === 'acetate' ? 2 : type === 'metal' ? th * 0.35 : 0;
  const zo = type === 'acetate' ? -1 : -0.7;
  const bR = edgePoint(dR, cxR, -1, 162, off, zo), bL = edgePoint(dL, cxL, 1, 162, off, zo);
  const mid = new THREE.Vector3(0, Math.max(bR.y, bL.y) + (type === 'acetate' ? 1 : 3), Math.max(bR.z, bL.z) + 1);
  const bridge = new THREE.CatmullRomCurve3([bR, mid, bL]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(bridge, 40, rad, 10, false), frameMat));
  if (type === 'metal') {
    const tR = edgePoint(dR, cxR, -1, 135, off, zo), tL = edgePoint(dL, cxL, 1, 135, off, zo);
    const top = new THREE.CatmullRomCurve3([tR, new THREE.Vector3(0, Math.max(tR.y, tL.y) + 1.5, Math.max(tR.z, tL.z)), tL]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(top, 40, rad * 0.9, 10, false), frameMat));
  }
  // saplar
  for (const [d, cx, mir] of lenses) {
    const p0 = edgePoint(d, cx, mir, 12, type === 'acetate' ? 3.5 : off, type === 'acetate' ? -1.5 : zo);
    const s = mir;
    const end = new THREE.Vector3(p0.x + s * 4, p0.y, p0.z);
    const curve = new THREE.CatmullRomCurve3([
      p0, end,
      new THREE.Vector3(p0.x + s * 7, p0.y, p0.z - 8),
      new THREE.Vector3(p0.x + s * 9, p0.y - 0.5, p0.z - 45),
      new THREE.Vector3(p0.x + s * 10, p0.y - 2, p0.z - 100),
      new THREE.Vector3(p0.x + s * 9, p0.y - 10, p0.z - 122),
      new THREE.Vector3(p0.x + s * 7, p0.y - 22, p0.z - 134),
    ]);
    const tr = type === 'acetate' ? Math.max(1.3, th * 0.9) : type === 'rimless' ? 0.75 : Math.max(0.6, th * 0.45);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, tr, 8, false), frameMat));
    if (type === 'rimless') {
      // vida noktaları
      const sc = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), frameMat);
      sc.position.copy(edgePoint(d, cx, mir, 12, -1.5, 0.3));
      g.add(sc);
      const sc2 = sc.clone(); sc2.position.copy(edgePoint(d, cx, mir, 162, -1.5, 0.3)); g.add(sc2);
    }
  }
  return g;
}

function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    if (c.material && c.material !== faceMat && c.material !== edgeMat && c.material !== heatFaceMat && c.material !== heatEdgeMat && c.material !== frameMat) c.material.dispose();
  });
}

let tagWorld = null;
function rebuild() {
  for (const c of [...root.children]) { root.remove(c); disposeTree(c); }
  const half = (S.A + S.dbl) / 2;
  if (S.view === 'single') {
    const d = D[S.edit.eye];
    root.add(buildLens(d, 0, -1));
    tagWorld = tagPoint(d, 0, -1);
  } else {
    root.add(buildLens(D.R, -half, -1));
    root.add(buildLens(D.L, half, 1));
    root.add(buildFrame(D.R, -half, D.L, half));
    const eye = S.edit.eye;
    tagWorld = tagPoint(D[eye], eye === 'R' ? -half : half, eye === 'R' ? -1 : 1);
  }
  grid.position.y = -S.B / 2 - (S.view === 'single' ? 18 : 32);
  grid.visible = S.floor;
}
function tagPoint(d, cx, mir) {
  if (isPlus(d)) return { p: new THREE.Vector3(cx + mir * d.ocx, 0, -d.CT / 2), v: d.centerThickness, kind: 'merkez' };
  const p = edgePoint(d, cx, mir, d.maxEdgeAngle);
  const j = Math.round((d.maxEdgeAngle / 360) * d.N) % d.N;
  p.z -= d.t[d.id(d.K, j)] / 2;
  return { p, v: d.maxEdge, kind: 'kenar' };
}

/* Kamera açıları */
const VIEWS = [
  { id: 'oblique', name: 'Eğik', icon: '<path d="M4 8l8-4 8 4-8 4z"/><path d="M4 8v8l8 4 8-4V8"/><path d="M12 12v8"/>' },
  { id: 'front', name: 'Ön', icon: '<circle cx="7" cy="12" r="4"/><circle cx="17" cy="12" r="4"/><path d="M11 12h2"/>' },
  { id: 'top', name: 'Üst', icon: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>' },
  { id: 'right', name: 'Sağ yan', icon: '<path d="M12 4v16"/><path d="M4 12h5"/><path d="M6 9l-3 3 3 3"/><path d="M15 12h5"/>' },
  { id: 'left', name: 'Sol yan', icon: '<path d="M12 4v16"/><path d="M15 12h5"/><path d="M18 9l3 3-3 3"/><path d="M4 12h5"/>' },
];
function viewSpec(id) {
  const single = S.view === 'single';
  const W = single ? S.A + 12 : 2 * S.A + S.dbl + 18;
  const H = (single ? S.B + 12 : S.B + 24);
  const Dp = single ? 26 : 150;
  const tz = single ? -4 : -10;
  switch (id) {
    case 'front': return { dir: new THREE.Vector3(0, 0.02, 1), target: new THREE.Vector3(0, 0, tz), ew: W, eh: H };
    case 'top': return { dir: new THREE.Vector3(0, 1, 0.03), target: new THREE.Vector3(0, 0, single ? -4 : -55), ew: W, eh: Dp };
    case 'right': return { dir: new THREE.Vector3(-1, 0.04, 0.001), target: new THREE.Vector3(0, 0, single ? -4 : -45), ew: Dp + (single ? 20 : 40), eh: single ? H : H + 20 };
    case 'left': return { dir: new THREE.Vector3(1, 0.04, 0.001), target: new THREE.Vector3(0, 0, single ? -4 : -45), ew: Dp + (single ? 20 : 40), eh: single ? H : H + 20 };
    default: return { dir: new THREE.Vector3(0.75, 0.42, 1), target: new THREE.Vector3(0, 0, single ? -4 : -30), ew: W * 1.05 + Dp * 0.55, eh: H * 1.4 + 40 };
  }
}
let tween = null;
function goView(id, instant = false) {
  S.cam = id;
  const v = viewSpec(id);
  const vf = THREE.MathUtils.degToRad(camera.fov);
  const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
  const dist = Math.max(v.eh / 2 / (Math.tan(vf / 2) * insetFrac), v.ew / 2 / Math.tan(hf / 2)) * 1.08 + 8;
  const dir = v.dir.clone().normalize();
  if (instant) {
    controls.target.copy(v.target);
    camera.position.copy(v.target).addScaledVector(dir, dist);
    controls.update();
  } else {
    const fromDir = camera.position.clone().sub(controls.target);
    tween = {
      t0: performance.now(), dur: 750,
      fromT: controls.target.clone(), toT: v.target.clone(),
      fromDir: fromDir.clone().normalize(), toDir: dir,
      fromD: fromDir.length(), toD: dist,
    };
  }
  document.querySelectorAll('.views button').forEach((b) => b.classList.toggle('on', b.dataset.v === id));
  save();
}
function stepTween(now) {
  if (!tween) return;
  let k = Math.min(1, (now - tween.t0) / tween.dur);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const dir = tween.fromDir.clone().lerp(tween.toDir, e);
  if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
  dir.normalize();
  controls.target.lerpVectors(tween.fromT, tween.toT, e);
  camera.position.copy(controls.target).addScaledVector(dir, tween.fromD + (tween.toD - tween.fromD) * e);
  if (k >= 1) tween = null;
}

let insetFrac = 1; // görünür (kaplanmamış) yüksekliğin oranı
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const st = stage.getBoundingClientRect();
  const top = Math.max(0, document.querySelector('.readout').getBoundingClientRect().bottom - st.top + 6);
  const bot = 54;
  const usable = Math.max(h * 0.35, h - top - bot);
  insetFrac = usable / h;
  camera.setViewOffset(w, h, 0, -(top - bot) / 2, w, h);
  camera.updateProjectionMatrix();
}
let lastSize = '';
new ResizeObserver(() => {
  resize();
  const k = stage.clientWidth + 'x' + stage.clientHeight;
  if (lastSize && k !== lastSize && !tween) goView(S.cam, true);
  lastSize = k;
}).observe(stage);

const tagEl = document.getElementById('tag');
const tv = new THREE.Vector3();
function updateTag() {
  if (!tagWorld || S.view === 'xsec') { tagEl.hidden = true; return; }
  tv.copy(tagWorld.p).project(camera);
  if (tv.z > 1) { tagEl.hidden = true; return; }
  tagEl.hidden = false;
  const x = (tv.x * 0.5 + 0.5) * stage.clientWidth, y = (-tv.y * 0.5 + 0.5) * stage.clientHeight;
  tagEl.style.transform = `translate(${x}px, ${y}px)`;
  tagEl.querySelector('b').textContent = `${fmt(tagWorld.v)} mm`;
  tagEl.querySelector('i').textContent = tagWorld.kind === 'merkez' ? 'merkez' : 'en kalın';
}

function loop(now) {
  stepTween(now);
  stepAnim(now);
  controls.autoRotate = S.autoRotate && !tween;
  controls.update();
  renderer.render(scene, camera);
  updateTag();
  requestAnimationFrame(loop);
}

/* ------------------------------------------------------------------ */
/* Arayüz                                                              */
/* ------------------------------------------------------------------ */
const $ = (s, el = document) => el.querySelector(s);
const FIELDS = {
  sph: { name: 'SPH', long: 'SPH (GÖZ DERECESİ)', sub: 'küre', min: -16, max: 10, step: 0.25, unit: 'D' },
  cyl: { name: 'CYL', long: 'CYL (SİLİNDİR)', sub: 'silindir / astigmat', min: -6, max: 6, step: 0.25, unit: 'D' },
  axis: { name: 'AKS', long: 'AKS', sub: 'silindirin ekseni', min: 0, max: 180, step: 1, unit: '°' },
};
const EYE_NAME = { R: 'SAĞ', L: 'SOL' };
function fmtField(f, v) { return f === 'axis' ? `${Math.round(v)}°` : fmtD(v); }

function setRx(eye, field, v) {
  const f = FIELDS[field];
  v = Math.min(f.max, Math.max(f.min, v));
  v = field === 'axis' ? Math.round(v) : Math.round(v / 0.25) * 0.25;
  const eyes = S.link ? ['R', 'L'] : [eye];
  for (const e of eyes) S[e][field] = v;
  S.lastField = field;
  changed();
}

let dirty = false;
function changed(opts = {}) {
  recompute();
  rebuild();
  if (!opts.skipPanel) refreshPanel();
  refreshReadout();
  if (S.view === 'xsec') drawXsec();
  save();
}

function refreshReadout() {
  const eye = S.edit.eye;
  const d = D[eye];
  const lf = S.lastField;
  let label, value, sub;
  const plus = isPlus(d);
  const thickTxt = plus ? `merkez kalınlığı ${fmt(d.centerThickness)} mm` : `en kalın kenar ${fmt(d.maxEdge)} mm`;
  if (lf === 'index') {
    label = `İNDİS ${d.idx.id}`;
    value = `${fmt(plus ? d.centerThickness : d.maxEdge)} mm`;
    sub = `${plus ? 'merkez' : 'en kalın kenar'} · ağırlık ${fmt(d.weight)} g`;
  } else if (lf === 'frame') {
    const t = FRAME_TYPES.find((x) => x.id === S.frame.type);
    const sh = SHAPES.find((x) => x.id === S.frame.shape);
    const c = (COLORS[S.frame.type === 'acetate' ? 'acetate' : 'metal'].find((x) => x.id === S.frame.color) || {}).name;
    label = `${t.name.toLocaleUpperCase('tr')} · ${sh.name.toLocaleUpperCase('tr')}`;
    value = S.frame.type === 'rimless' ? 'Çerçevesiz' : c || '';
    sub = thickTxt;
  } else if (lf === 'size') {
    label = 'ÇERÇEVE ÖLÇÜSÜ';
    value = `${S.A}□${S.dbl}`;
    sub = `PD ${S.pd} · ${thickTxt}`;
  } else {
    const f = FIELDS[lf] || FIELDS.sph;
    label = (S.link ? '' : EYE_NAME[eye] + ' · ') + f.long;
    value = fmtField(lf in FIELDS ? lf : 'sph', S[eye][lf in FIELDS ? lf : 'sph']);
    sub = thickTxt;
  }
  $('#roLabel').textContent = label;
  $('#roValue').textContent = value;
  $('#roSub').textContent = sub;
}

/* Panel */
const panel = document.getElementById('panel');
const TABS = [
  { id: 'rx', name: 'Reçete' },
  { id: 'lens', name: 'Cam' },
  { id: 'frame', name: 'Çerçeve' },
  { id: 'size', name: 'Ölçü' },
  { id: 'set', name: 'Ayarlar' },
];

function renderPanel() {
  $('#tabs').innerHTML = TABS.filter((t) => !(EMBED && t.id === 'set'))
    .map((t) => `<button data-tab="${t.id}" class="${S.tab === t.id ? 'on' : ''}">${t.name}</button>`).join('');
  const body = $('#tabBody');
  body.innerHTML = ({ rx: tabRx, lens: tabLens, frame: tabFrame, size: tabSize, set: tabSet }[S.tab] || tabRx)();
  refreshPanel();
}

function tabRx() {
  const f = FIELDS[S.edit.field];
  const cell = (eye, field) => `<button class="cell ${S.edit.eye === eye && S.edit.field === field ? 'on' : ''}" data-eye="${eye}" data-field="${field}"><small>${FIELDS[field].name}</small><b data-bind="rx-${eye}-${field}"></b></button>`;
  return `
  <div class="rx">
    <div class="rx-row"><span class="eye">SAĞ</span>${cell('R', 'sph')}${cell('R', 'cyl')}${cell('R', 'axis')}</div>
    <button class="link ${S.link ? 'on' : ''}" data-act="link" title="İki gözü bağla">
      <svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>
      <span>${S.link ? 'Bağlı' : 'Ayrı'}</span></button>
    <div class="rx-row"><span class="eye">SOL</span>${cell('L', 'sph')}${cell('L', 'cyl')}${cell('L', 'axis')}</div>
  </div>
  <div class="editor">
    <div class="ed-head"><span><b>${EYE_NAME[S.edit.eye]} · ${f.name}</b> (${f.sub})${S.link ? ' · <em>iki göze</em>' : ''}</span><span class="badge" data-bind="kind"></span></div>
    <div class="ed-main">
      <button class="round" data-act="dec">−</button>
      <div class="ed-val" data-bind="edval"></div>
      <button class="round" data-act="inc">+</button>
    </div>
    <input type="range" id="slider" min="${f.min}" max="${f.max}" step="${f.step}">
    <div class="ticks">${(S.edit.field === 'axis' ? [0, 45, 90, 135, 180] : S.edit.field === 'cyl' ? [-6, -3, 0, 3, 6] : [-16, -12, -8, -4, 0, 4, 8]).map((v) => `<span>${S.edit.field === 'axis' ? v + '°' : v > 0 ? '+' + v : v}</span>`).join('')}</div>
    ${S.edit.field === 'sph' ? `<button class="ghost wide" data-act="animate">▶ 0'dan bu dereceye canlandır</button>` : ''}
    ${S.edit.field === 'axis' ? `<p class="hint">Aksı çevirin: kalınlığın toplandığı yön değişir.</p>` : ''}
    ${S.edit.field === 'cyl' ? `<p class="hint">Astigmat varsa kalınlık bir yöne toplanır.</p>` : ''}
  </div>`;
}

function tabLens() {
  const sc = S.idxScope;
  return `
  <div class="sec-title">CAM İNDİSİ <span class="seg">${[['R', 'Sağ'], ['L', 'Sol'], ['both', 'İkisi']].map(([k, n]) => `<button data-scope="${k}" class="${sc === k ? 'on' : ''}">${n}</button>`).join('')}</span></div>
  <div class="chips">${INDICES.map((i) => `<button class="chip" data-index="${i.id}"><b>${i.id}</b><small data-bind="chip-${i.id}"></small></button>`).join('')}</div>
  <div class="sec-title">KARŞILAŞTIRMA <small>(${EYE_NAME[S.edit.eye].toLocaleLowerCase('tr')} cam)</small></div>
  <div class="bars" data-bind="bars"></div>
  <p class="hint">Kaliteli camlarda indis yükseldikçe kenar incelir ve cam hafifler.</p>`;
}

function shapeIcon(id) {
  const ol = outline(id, 50, 40);
  let d = '';
  for (let j = 0; j < N_ANG; j += 2) {
    const th = (j / N_ANG) * Math.PI * 2;
    d += `${j ? 'L' : 'M'}${(30 + ol.r[j] * Math.cos(th)).toFixed(1)} ${(24 - ol.r[j] * Math.sin(th)).toFixed(1)}`;
  }
  return `<svg viewBox="0 0 60 48"><path d="${d}Z"/></svg>`;
}
function tabFrame() {
  const type = S.frame.type;
  const colors = type === 'rimless' ? COLORS.metal : COLORS[type === 'acetate' ? 'acetate' : 'metal'];
  return `
  <div class="sec-title">ÇERÇEVE TİPİ</div>
  <div class="seg big">${FRAME_TYPES.map((t) => `<button data-ftype="${t.id}" class="${type === t.id ? 'on' : ''}">${t.name}</button>`).join('')}</div>
  <div class="sec-title">ŞEKİL</div>
  <div class="shapes">${SHAPES.map((s) => `<button data-shape="${s.id}" class="${S.frame.shape === s.id ? 'on' : ''}">${shapeIcon(s.id)}<span>${s.name}</span></button>`).join('')}</div>
  <div class="sec-title">RENK</div>
  <div class="swatches">${colors.map((c) => `<button data-color="${c.id}" title="${c.name}" class="${S.frame.color === c.id ? 'on' : ''}" style="--c:#${c.hex.toString(16).padStart(6, '0')}"></button>`).join('')}</div>
  ${type !== 'rimless' ? `<div class="stepper"><span>ÇERÇEVE KALINLIĞI</span><button class="round sm" data-act="thick-">−</button><b data-bind="thick"></b><button class="round sm" data-act="thick+">+</button></div>` : ''}
  <p class="hint">${type === 'rimless' ? 'Çerçevesiz modelde camın kenarı tamamen görünür.' : 'Kalın camın kenarı çerçevenin arkasından taşar — yandan bakınca görülür.'}</p>`;
}

const SIZES = [
  { k: 'A', name: 'Cam genişliği', min: 40, max: 64 },
  { k: 'B', name: 'Cam yüksekliği', min: 24, max: 54 },
  { k: 'dbl', name: 'Köprü', min: 12, max: 26 },
  { k: 'pd', name: 'Göz bebeği mesafesi (PD)', min: 48, max: 78 },
];
function tabSize() {
  return `
  <div class="sizes">${SIZES.map((s) => `<div class="stepper"><span>${s.name}</span><button class="round sm" data-size="${s.k}" data-d="-1">−</button><b data-bind="size-${s.k}"></b><button class="round sm" data-size="${s.k}" data-d="1">+</button></div>`).join('')}</div>
  <div class="info" data-bind="decinfo"></div>
  <p class="hint">Çerçeve genişledikçe ve PD daraldıkça optik merkez burna kayar; eksi camlarda şakak tarafındaki kenar kalınlaşır. Küçük çerçeve = ince cam.</p>`;
}

function tabSet() {
  return `
  <label class="field"><span>Mağaza adı (üstte görünür)</span><input id="shopIn" value="${S.shop.replace(/"/g, '&quot;')}" maxlength="40"></label>
  <div class="toggles">
    ${[['heat', 'Renkli kalınlık haritası'], ['floor', 'Zemin ızgarası'], ['autoRotate', 'Otomatik döndür']].map(([k, n]) => `<label class="tog"><input type="checkbox" data-tog="${k}" ${S[k] ? 'checked' : ''}><i></i><span>${n}</span></label>`).join('')}
  </div>
  <button class="ghost wide" data-act="reset">Varsayılanlara dön</button>
  <p class="hint">Değerler tipik üretim kurallarına göre yapılan <b>yaklaşık tahminlerdir</b> (menisküs cam, standart baz eğrisi, eksi camda tipik merkez kalınlığı, artı camda 1 mm min. kenar). Kesin değer için cam üreticisinin hesabı esas alınır.</p>
  <p class="hint small">Web sitesine gömme: <code>&lt;iframe src="…/index.html?embed=1&amp;sph=-4&amp;idx=1.60"&gt;</code></p>`;
}

function refreshPanel() {
  const set = (k, v) => document.querySelectorAll(`[data-bind="${k}"]`).forEach((el) => { if (el.innerHTML !== v) el.innerHTML = v; });
  for (const eye of ['R', 'L']) for (const f of ['sph', 'cyl', 'axis']) set(`rx-${eye}-${f}`, fmtField(f, S[eye][f]));
  const eye = S.edit.eye, field = S.edit.field;
  set('edval', `${fmtField(field, S[eye][field])}${field === 'axis' ? '' : ' <small>D</small>'}`);
  const sl = $('#slider');
  if (sl && document.activeElement !== sl) sl.value = S[eye][field];
  if (sl) {
    const f = FIELDS[field];
    const p = ((S[eye][field] - f.min) / (f.max - f.min)) * 100;
    sl.style.setProperty('--p', p + '%');
    sl.style.setProperty('--z', (((field === 'axis' ? 0 : 0) - f.min) / (f.max - f.min)) * 100 + '%');
  }
  const sph = S[eye].sph;
  set('kind', field === 'sph' ? (sph < 0 ? 'MİYOP' : sph > 0 ? 'HİPERMETROP' : 'NÖTR') : field === 'cyl' ? (S[eye].cyl !== 0 ? 'ASTİGMAT' : '—') : '');
  // indis çipleri ve çubuklar
  if (S.tab === 'lens') {
    const rows = INDICES.map((i) => {
      const d = computeLens(lensParams(eye, { index: i.id }), { rings: 12 });
      return { i, v: isPlus(d) ? d.centerThickness : d.maxEdge, w: d.weight };
    });
    const sel = S.index[eye];
    document.querySelectorAll('.chip').forEach((b) => {
      const id = b.dataset.index;
      const on = S.idxScope === 'both' ? S.index.R === id && S.index.L === id : S.index[S.idxScope] === id;
      b.classList.toggle('on', on);
      b.classList.toggle('soft', !on && (S.index.R === id || S.index.L === id));
    });
    for (const r of rows) set(`chip-${r.i.id}`, `${fmt(r.v)} mm`);
    const max = Math.max(...rows.map((r) => r.v));
    const ref = rows[0];
    set('bars', rows.map((r) => {
      const pct = Math.round((1 - r.v / ref.v) * 100);
      return `<div class="bar ${r.i.id === sel ? 'on' : ''}" data-index="${r.i.id}"><span class="bn">${r.i.id}<small>${r.i.label}</small></span><span class="bt"><i style="width:${(r.v / max) * 100}%"></i></span><span class="bv">${fmt(r.v)} mm<small>${fmt(r.w)} g${pct > 0 ? ` · %${pct} ince` : ''}</small></span></div>`;
    }).join(''));
  }
  set('thick', `${fmt(S.frame.thick)} mm`);
  for (const s of SIZES) set(`size-${s.k}`, `${S[s.k]} mm`);
  const d = D[eye];
  if (d) set('decinfo', `Optik merkez kaydırma: <b>${fmt(Math.abs(d.dec))} mm</b> ${d.dec >= 0 ? 'burun tarafına' : 'şakak tarafına'} · çerçeve ölçüsü <b>${S.A}□${S.dbl}</b>`);
  panel.classList.toggle('closed', !S.panelOpen);
  document.querySelectorAll('.modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.view));
  $('#shopName').textContent = S.shop;
}

/* 0'dan canlandırma */
let anim = null;
function startAnim() {
  const eye = S.edit.eye;
  const target = S[eye].sph;
  if (target === 0) return;
  anim = { t0: performance.now(), dur: 2600, target, eye };
}
function stepAnim(now) {
  if (!anim) return;
  const k = Math.min(1, (now - anim.t0) / anim.dur);
  const e = 1 - Math.pow(1 - k, 2);
  const v = Math.round((anim.target * e) / 0.25) * 0.25;
  const eyes = S.link ? ['R', 'L'] : [anim.eye];
  if (eyes.some((x) => S[x].sph !== v)) {
    for (const x of eyes) S[x].sph = v;
    S.lastField = 'sph';
    changed();
  }
  if (k >= 1) anim = null;
}

/* Kesit (2B) */
function drawXsec() {
  const el = $('#xsec');
  const eye = S.edit.eye;
  const d = D[eye];
  const ref = S.index[eye] !== '1.50' ? computeLens(lensParams(eye, { index: '1.50' })) : null;
  const xN = -d.ol.r[d.N / 2], xT = d.ol.r[0];
  const prof = (dd) => {
    const top = [], bot = [];
    for (let i = 0; i <= 90; i++) {
      const x = xN + ((xT - xN) * i) / 90;
      const p = dd.profileAt(x);
      top.push([x, p.zFront]); bot.push([x, p.zFront - p.t]);
    }
    return { top, bot };
  };
  const P = prof(d);
  const R = ref ? prof(ref) : null;
  const allZ = [...P.top, ...P.bot, ...(R ? [...R.top, ...R.bot] : [])].map((p) => p[1]);
  const zMax = Math.max(...allZ), zMin = Math.min(...allZ);
  const pad = 3;
  const W = xT - xN + pad * 2, H = zMax - zMin + pad + 9;
  const X = (x) => x - xN + pad, Y = (z) => zMax - z + pad + 4;
  const path = (pp) => `M${pp.top.map((p) => `${X(p[0]).toFixed(2)} ${Y(p[1]).toFixed(2)}`).join('L')}L${[...pp.bot].reverse().map((p) => `${X(p[0]).toFixed(2)} ${Y(p[1]).toFixed(2)}`).join('L')}Z`;
  const ePN = d.profileAt(xN + 0.01), ePT = d.profileAt(xT - 0.01), ePC = d.profileAt(d.ocx);
  const dim = (x, p, label, anchor, above) => {
    const x1 = X(x), y1 = Y(p.zFront), y2 = Y(p.zFront - p.t);
    const lx = anchor === 'end' ? x1 - 1 : anchor === 'start' ? x1 + 1 : x1;
    const ty = above ? Math.max(4, y1 - 5.5) : y2 + 4.5;
    return `<line class="dim" x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}"/><text class="dl" x="${lx}" y="${ty}" text-anchor="${anchor}">${label} <tspan class="dv">${fmt(p.t)} mm</tspan></text>`;
  };
  el.innerHTML = `<div class="xcap"><b>Üstten kesit</b> · ${EYE_NAME[eye]} cam · indis ${d.idx.id} · gerçek oran${R ? '<br><span>kesikli çizgi: aynı reçete 1.50 standart camda</span>' : ''}</div>
  <svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" preserveAspectRatio="xMidYMid meet">
    <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f3ff"/><stop offset="1" stop-color="#b9d3ef"/></linearGradient></defs>
    ${R ? `<path d="${path(R)}" class="ref"/>` : ''}
    <path d="${path(P)}" class="lens"/>
    ${dim(xN + 0.3, ePN, 'burun', 'start')}
    ${dim(d.ocx, ePC, 'merkez', 'middle', true)}
    ${dim(xT - 0.3, ePT, 'şakak', 'end')}
  </svg>`;
}

/* Olaylar */
function onClick(e) {
  const b = e.target.closest('button, [data-index].bar');
  if (!b) return;
  const ds = b.dataset;
  if (ds.tab) { S.tab = ds.tab; if (!S.panelOpen) S.panelOpen = true; renderPanel(); save(); return; }
  if (ds.v) { goView(ds.v); return; }
  if (ds.mode) {
    S.view = ds.mode;
    $('#xsec').hidden = S.view !== 'xsec';
    stage.classList.toggle('is-xsec', S.view === 'xsec');
    changed();
    if (S.view !== 'xsec') goView(S.view === 'single' && S.cam === 'oblique' ? 'oblique' : S.cam);
    return;
  }
  if (ds.eye && ds.field) {
    S.edit = { eye: ds.eye, field: ds.field }; S.lastField = ds.field;
    renderPanel(); refreshReadout(); rebuild(); if (S.view === 'xsec') drawXsec(); save(); return;
  }
  if (ds.scope) { S.idxScope = ds.scope; if (ds.scope !== 'both') S.edit.eye = ds.scope; renderPanel(); changed(); return; }
  if (ds.index) {
    if (S.idxScope === 'both') S.index.R = S.index.L = ds.index; else S.index[S.idxScope] = ds.index;
    S.lastField = 'index'; changed(); return;
  }
  if (ds.ftype) {
    S.frame.type = ds.ftype;
    const list = ds.ftype === 'acetate' ? COLORS.acetate : COLORS.metal;
    if (!list.some((c) => c.id === S.frame.color)) S.frame.color = list[0].id;
    if (ds.ftype === 'acetate' && S.frame.thick < 1.5) S.frame.thick = 1.6;
    if (ds.ftype === 'metal' && S.frame.thick > 2) S.frame.thick = 1.2;
    S.lastField = 'frame'; renderPanel(); changed(); return;
  }
  if (ds.shape) { S.frame.shape = ds.shape; S.lastField = 'frame'; renderPanel(); changed(); return; }
  if (ds.color) { S.frame.color = ds.color; S.lastField = 'frame'; renderPanel(); changed(); return; }
  if (ds.size) {
    const s = SIZES.find((x) => x.k === ds.size);
    S[s.k] = Math.min(s.max, Math.max(s.min, S[s.k] + Number(ds.d)));
    S.lastField = 'size'; changed(); return;
  }
  switch (ds.act) {
    case 'link':
      S.link = !S.link;
      if (S.link) { const o = S.edit.eye === 'R' ? 'L' : 'R'; S[o] = { ...S[S.edit.eye] }; S.index[o] = S.index[S.edit.eye]; }
      renderPanel(); changed(); break;
    case 'inc': case 'dec': {
      const f = FIELDS[S.edit.field];
      const st = S.edit.field === 'axis' ? 5 : f.step;
      setRx(S.edit.eye, S.edit.field, S[S.edit.eye][S.edit.field] + (ds.act === 'inc' ? st : -st));
      break;
    }
    case 'animate': startAnim(); break;
    case 'thick-': case 'thick+':
      S.frame.thick = Math.round(Math.min(3, Math.max(0.6, S.frame.thick + (ds.act === 'thick+' ? 0.1 : -0.1))) * 10) / 10;
      S.lastField = 'frame'; changed(); break;
    case 'panel': S.panelOpen = !S.panelOpen; refreshPanel(); save(); break;
    case 'reset':
      if (confirm('Tüm ayarlar varsayılana dönsün mü?')) { const shop = S.shop; Object.assign(S, clone(DEFAULT)); S.shop = shop; renderPanel(); changed(); goView('oblique'); }
      break;
  }
}
document.addEventListener('click', onClick);
document.addEventListener('input', (e) => {
  if (e.target.id === 'slider') { setRx(S.edit.eye, S.edit.field, parseFloat(e.target.value)); return; }
  if (e.target.id === 'shopIn') { S.shop = e.target.value || ' '; $('#shopName').textContent = S.shop; save(); return; }
  if (e.target.dataset.tog) {
    S[e.target.dataset.tog] = e.target.checked;
    changed({ skipPanel: true });
  }
});

/* Başlat */
document.querySelector('.views').innerHTML = `<div class="vt">AÇI</div>` + VIEWS.map((v) => `<button data-v="${v.id}"><svg viewBox="0 0 24 24">${v.icon}</svg><span>${v.name}</span></button>`).join('');
recompute();
rebuild();
renderPanel();
refreshReadout();
resize();
$('#xsec').hidden = S.view !== 'xsec';
stage.classList.toggle('is-xsec', S.view === 'xsec');
if (S.view === 'xsec') drawXsec();
goView(S.cam || 'oblique', true);
requestAnimationFrame(loop);
window.addEventListener('resize', () => { if (S.view === 'xsec') drawXsec(); });

// Çevrimdışı kurulum (yalnızca http/https üzerinden açıldığında)
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
