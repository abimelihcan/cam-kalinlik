// Hazır kafa modelleri (MakeHuman CC0 varlıklarından üretilir: tools/build-heads.mjs → docs/heads.js)
import * as THREE from 'three';

export const SKIN_TONES = [
  { id: 'acik', name: 'Açık', hex: 0xffffff },
  { id: 'bugday', name: 'Buğday', hex: 0xf0d2b4 },
  { id: 'esmer', name: 'Esmer', hex: 0xd2a27c },
  { id: 'koyu', name: 'Koyu', hex: 0x9a6a4c },
];
export const HAIR_COLORS = [
  { id: '', name: 'Modelin rengi', hex: null },
  { id: 'siyah', name: 'Siyah', hex: 0x18120e },
  { id: 'koyu', name: 'Koyu kahve', hex: 0x3a2618 },
  { id: 'kahve', name: 'Kahve', hex: 0x6b4a2a },
  { id: 'sari', name: 'Sarı', hex: 0xc9a46a },
  { id: 'kizil', name: 'Kızıl', hex: 0x8a3c1e },
  { id: 'gri', name: 'Gri', hex: 0x9a958e },
];

let DATA = null;
let loading = null;
export function headsReady() { return !!DATA; }
export function headList() { return DATA ? DATA.heads : []; }
export function headInfo(id) { return DATA ? DATA.heads.find((h) => h.id === id) || DATA.heads[0] : null; }

export function loadHeads() {
  if (DATA) return Promise.resolve(DATA);
  if (loading) return loading;
  loading = new Promise((res, rej) => {
    const done = () => {
      const d = window.HEADS_DATA;
      if (!d) { rej(new Error('veri yok')); return; }
      // dokuları önceden çöz (önizleme görselleri boş çıkmasın)
      const imgs = {};
      Promise.all(Object.entries(d.tex).map(([k, src]) => new Promise((ok) => {
        const im = new Image();
        im.onload = im.onerror = () => ok();
        im.src = src; imgs[k] = im;
      }))).then(() => {
        d._img = imgs;
        d._gain = {};
        const cv = document.createElement('canvas'); cv.width = cv.height = 64;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        for (const k of Object.keys(imgs)) {
          if (!k.endsWith('L') || !imgs[k.slice(0, -1) + 'A']) continue;
          cx.drawImage(imgs[k], 0, 0, 64, 64); const L = cx.getImageData(0, 0, 64, 64).data;
          cx.drawImage(imgs[k.slice(0, -1) + 'A'], 0, 0, 64, 64); const A = cx.getImageData(0, 0, 64, 64).data;
          let sum = 0, n = 0;
          for (let i = 0; i < L.length; i += 4) if (A[i] > 128) { sum += L[i] / 255; n++; }
          const mean = n ? sum / n : 0.4;
          d._gain[k.slice(0, -1)] = Math.min(8, Math.max(1, 0.5 / Math.max(0.05, mean)));
        }
        DATA = d; res(d);
      });
    };
    if (window.HEADS_DATA) { done(); return; }
    const s = document.createElement('script');
    s.src = 'heads.js';
    s.onload = done;
    s.onerror = () => { loading = null; rej(new Error('heads.js yüklenemedi')); };
    document.head.appendChild(s);
  });
  return loading;
}

function dec(b64, Type) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Type(u8.buffer);
}

// UV dikişlerinde normal kırılmasını önlemek için aynı konumdaki köşelerin normallerini birleştirir
function weldNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position.array, n = geo.attributes.normal.array;
  const map = new Map();
  const key = (i) => `${Math.round(p[i * 3] * 20)}|${Math.round(p[i * 3 + 1] * 20)}|${Math.round(p[i * 3 + 2] * 20)}`;
  const cnt = p.length / 3;
  for (let i = 0; i < cnt; i++) {
    const k = key(i);
    let a = map.get(k);
    if (!a) map.set(k, (a = [0, 0, 0, []]));
    a[0] += n[i * 3]; a[1] += n[i * 3 + 1]; a[2] += n[i * 3 + 2]; a[3].push(i);
  }
  for (const [x, y, z, ids] of map.values()) {
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) { n[i * 3] = x / l; n[i * 3 + 1] = y / l; n[i * 3 + 2] = z / l; }
  }
  geo.attributes.normal.needsUpdate = true;
}

const geoCache = new Map();
function geometry(cacheKey, topo, posB64) {
  if (geoCache.has(cacheKey)) return geoCache.get(cacheKey);
  if (!topo._idx) { topo._idx = dec(topo.idx, Uint16Array); topo._uv = dec(topo.uv, Float32Array); }
  const q = dec(posB64, Int16Array);
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) pos[i] = q[i] * DATA.q;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(topo._uv, 2));
  g.setIndex(new THREE.BufferAttribute(topo._idx, 1));
  weldNormals(g);
  geoCache.set(cacheKey, g);
  return g;
}

const texCache = new Map();
function tex(key, srgb = true) {
  if (texCache.has(key)) return texCache.get(key);
  const im = DATA._img[key];
  if (!im) return null;
  const t = new THREE.Texture(im);
  t.needsUpdate = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

const mats = {};
function skinMat(key) {
  if (!mats['s' + key]) mats['s' + key] = new THREE.MeshStandardMaterial({ map: tex(key), roughness: 0.62, metalness: 0, envMapIntensity: 0.7 });
  return mats['s' + key];
}
function hairMat(name) {
  if (!mats['h' + name]) {
    mats['h' + name] = new THREE.MeshStandardMaterial({
      map: tex(name + 'L'), alphaMap: tex(name + 'A', false), alphaTest: 0.45,
      side: THREE.DoubleSide, roughness: 0.55, metalness: 0, envMapIntensity: 0.8,
    });
  }
  return mats['h' + name];
}
function browMat(name) {
  if (!mats['b' + name]) mats['b' + name] = new THREE.MeshStandardMaterial({ map: tex(name), transparent: true, alphaTest: 0.2, depthWrite: false, roughness: 0.8, side: THREE.DoubleSide });
  return mats['b' + name];
}
function eyeMat() {
  if (!mats.eye) mats.eye = new THREE.MeshPhysicalMaterial({ map: tex('eye'), roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02 });
  return mats.eye;
}

export const HEAD_MATS = () => Object.values(mats);

/** Kafa grubunu üretir; malzemeler ve geometriler önbellekten paylaşılır (dispose edilmemeli) */
export function headGroup(id, opts = {}) {
  const { skinTone = 'acik', hairColor = '' } = opts;
  const h = headInfo(id);
  const g = new THREE.Group();
  g.userData.shared = true;
  const sm = skinMat(h.skin);
  const fit = opts.photo !== false && photo && fits.get(h.id) && fits.get(h.id).ver === photo.ver ? fits.get(h.id) : null;
  const geo = (name, topo, b64) => (fit ? deformedGeometry(h, name, topo, b64) : geometry(h.id + ':' + name, topo, b64));
  if (skinTone === 'foto' && fit) sm.color.setRGB(fit.tint[0], fit.tint[1], fit.tint[2], THREE.LinearSRGBColorSpace);
  else sm.color.setHex((SKIN_TONES.find((s) => s.id === skinTone) || SKIN_TONES[0]).hex);
  g.add(new THREE.Mesh(geo('head', DATA.head, h.pos), sm));
  const hm = hairMat(h.hair);
  const hc = HAIR_COLORS.find((c) => c.id === hairColor);
  // gri tonlu doku × renk: rengi biraz açarak doğal ton elde edilir
  hm.color.setHex(hc && hc.hex !== null ? hc.hex : h.hairColor).multiplyScalar((DATA._gain && DATA._gain[h.hair]) || 2);
  // uzun saçlar büst kesiminin altına sarkmasın
  hm.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 228 * (opts.scale || 1))];
  const parts = [[h.hair, hm], [h.brow, browMat(h.brow)], ['low-poly', eyeMat()]];
  for (const [name, m] of parts) {
    const mesh = new THREE.Mesh(geo(name, DATA.parts[name], h.parts[name]), m);
    if (name === h.brow) mesh.renderOrder = 3;
    g.add(mesh);
  }
  return g;
}

/** Küçük önizleme görselleri (tek seferlik geçici bir çizici ile hepsi birden) */
const thumbs = new Map();
export function thumbOf(id) { return thumbs.get(id); }
export function makeThumbs(env) {
  const todo = headList().filter((h) => !thumbs.has(h.id));
  if (!todo.length) return;
  const size = 168;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.localClippingEnabled = true;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xb9c7d8, 1.0));
  const dl = new THREE.DirectionalLight(0xffffff, 1.5); dl.position.set(80, 120, 200); sc.add(dl);
  const pm = new THREE.PMREMGenerator(r);
  sc.environment = pm.fromScene(env, 0.04).texture;
  const cam = new THREE.PerspectiveCamera(24, 1, 10, 3000);
  cam.position.set(170, 20, 470);
  cam.lookAt(0, -25, -70);
  for (const h of todo) {
    const g = headGroup(h.id, { photo: false });
    sc.add(g);
    r.render(sc, cam);
    thumbs.set(h.id, r.domElement.toDataURL('image/png'));
    sc.remove(g);
  }
  sc.environment.dispose(); pm.dispose();
  r.dispose(); r.forceContextLoss();
}

// ───────────── Fotoğraftan yüz ─────────────
// Yöntem: MediaPipe aynı 478 noktayı hem müşterinin fotoğrafında hem de hazır kafanın önden
// çizilmiş görüntüsünde bulur. İki nokta kümesi göz bebekleri hizalanıp ölçeklenir; farklar
// simetrik hale getirilip yumuşak bir bozulma alanıyla kafanın (ve saç/kaşın) köşelerine uygulanır.
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const IRIS_A = 468, IRIS_B = 473;
const SKIN_PTS = [50, 280, 205, 425, 117, 346];

let photo = null;      // { local, tint, pd, warn, ver }
const fits = new Map(); // kafa id → { ctrl: Float32Array, n, ver }
const modelLm = new Map(); // kafa id → { lm(mm), skin: [r,g,b] }

export function photoActive() { return !!photo; }
export function photoInfo() { return photo && { pd: photo.pd, warn: photo.warn }; }
export function clearPhoto() {
  photo = null; fits.clear();
  for (const [k, g] of geoCache) if (k.includes(':f')) { g.dispose(); geoCache.delete(k); }
}
export function photoFitted(id) { return !photo || (fits.get(id) && fits.get(id).ver === photo.ver); }

// Görüntü noktalarını yüze bağlı bir eksen takımına çevirir (x: göz hattı, y: yukarı), birim mm
function toLocal(lm, W, H, ipdMm) {
  const P = lm.map((p) => [p.x * W, p.y * H, p.z * W]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const c = P[IRIS_A].map((v, i) => (v + P[IRIS_B][i]) / 2);
  let ex = sub(P[IRIS_B], P[IRIS_A]);
  const ipdU = Math.hypot(...ex);
  ex = nrm(ex);
  // kişinin solu/sağı görüntüde hangi yanda olursa olsun x ekseni hep aynı yöne baksın
  if (ex[0] < 0) ex = ex.map((v) => -v);
  let up = sub(P[10], P[152]);
  up = sub(up, ex.map((v) => v * dot(up, ex)));
  up = nrm(up);
  const k = ipdMm / ipdU;
  const local = P.map((p) => { const d = sub(p, c); return [dot(d, ex) * k, dot(d, up) * k]; });
  return { local, ipdU, P, ex, up, c };
}

function sampleColor(ctx, P, ids, rad) {
  const acc = [[], [], []];
  for (const i of ids) {
    const r = Math.max(2, Math.round(rad));
    const x0 = Math.round(P[i][0] - r), y0 = Math.round(P[i][1] - r);
    let d;
    try { d = ctx.getImageData(x0, y0, r * 2, r * 2).data; } catch (e) { continue; }
    for (let j = 0; j < d.length; j += 4) for (let c = 0; c < 3; c++) acc[c].push(d[j + c]);
  }
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return acc.map((a) => { if (!a.length) return 0.5; a.sort((p, q) => p - q); return lin(a[a.length >> 1]); });
}

/** Müşterinin fotoğrafını işler. canvas: fotoğrafın çizildiği 2B tuval. Başarısızsa hata fırlatır. */
export async function setPhoto(canvas) {
  const lm = await window.PhotoFace.detect(canvas);
  if (!lm || lm.length < 478) throw new Error('Fotoğrafta yüz bulunamadı. Yüz karşıdan, iyi ışıkta ve net görünmeli.');
  const W = canvas.width, H = canvas.height;
  const L = toLocal(lm, W, H, 62);
  const warn = [];
  // göz bebeği (iris) çapı ≈ 11,7 mm → yaklaşık PD
  const d3 = (a, b) => Math.hypot(L.P[a][0] - L.P[b][0], L.P[a][1] - L.P[b][1], L.P[a][2] - L.P[b][2]);
  const iris = (d3(469, 471) + d3(474, 476)) / 2;
  const pd = Math.round((L.ipdU * 11.7 / iris) * 2) / 2;
  if (iris < 9) warn.push('Fotoğraf çözünürlüğü düşük; yüze daha yakından çekin.');
  const lx = L.local[234][0] - L.local[1][0], rx = L.local[454][0] - L.local[1][0];
  if (Math.abs(lx + rx) / Math.abs(rx - lx) > 0.18) warn.push('Yüz tam karşıdan değil; sonuç daha az benzer olabilir.');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const skin = sampleColor(ctx, L.P, SKIN_PTS, iris * 0.35);
  photo = { local: L.local, skin, pd: pd > 45 && pd < 80 ? pd : null, warn, ver: (photo ? photo.ver : 0) + 1 };
  fits.clear();
  for (const [k, g] of geoCache) if (k.includes(':f')) { g.dispose(); geoCache.delete(k); }
  return photoInfo();
}

// Hazır kafayı önden (ortografik) çizip aynı noktaları onda da bulur
async function modelLandmarks(id) {
  if (modelLm.has(id)) return modelLm.get(id);
  const h = headInfo(id);
  const S = 640, half = 120, cy = -30;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(S, S, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0x8a9099);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x9aa3ad, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(0, 40, 300); sc.add(dl);
  const sm = new THREE.MeshStandardMaterial({ map: tex(h.skin), roughness: 0.7 });
  const head = geometry(h.id + ':head', DATA.head, h.pos);
  sc.add(new THREE.Mesh(head, sm));
  sc.add(new THREE.Mesh(geometry(h.id + ':' + h.brow, DATA.parts[h.brow], h.parts[h.brow]), browMat(h.brow)));
  sc.add(new THREE.Mesh(geometry(h.id + ':low-poly', DATA.parts['low-poly'], h.parts['low-poly']), eyeMat()));
  const cam = new THREE.OrthographicCamera(-half, half, cy + half, cy - half, 1, 2000);
  cam.position.set(0, 0, 600); cam.lookAt(0, 0, 0);
  r.render(sc, cam);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(r.domElement, 0, 0);
  sm.dispose(); r.dispose(); r.forceContextLoss();
  const lm = await window.PhotoFace.detect(cv);
  if (!lm) throw new Error('Model yüzü okunamadı');
  // piksel → mm (ortografik olduğu için birebir), derinlik: o noktadaki en öndeki köşe
  const pos = head.attributes.position.array, nv = pos.length / 3;
  const mm = lm.map((p) => {
    const x = -half + p.x * 2 * half, y = cy + half - p.y * 2 * half;
    let z = -1e9;
    for (let i = 0; i < nv; i++) {
      const dx = pos[i * 3] - x, dy = pos[i * 3 + 1] - y;
      if (dx * dx + dy * dy < 16 && pos[i * 3 + 2] > z) z = pos[i * 3 + 2];
    }
    return [x, y, z > -1e8 ? z : 0];
  });
  const P = lm.map((p) => [p.x * S, p.y * S]);
  const skin = sampleColor(ctx, P, SKIN_PTS, 6);
  const out = { mm, skin };
  modelLm.set(id, out);
  return out;
}

/** Seçili kafa için fotoğraf yüzünün bozulma noktalarını hazırlar (asenkron) */
export async function fitHead(id) {
  if (!photo) return;
  const ver = photo.ver;
  const h = headInfo(id);
  const M = await modelLandmarks(id);
  // modeli de aynı eksen takımına al (göz ortası, göz hattı) ve fotoğrafı modelin göz aralığına ölçekle
  const ia = M.mm[IRIS_A], ib = M.mm[IRIS_B];
  const cx = (ia[0] + ib[0]) / 2, cy = (ia[1] + ib[1]) / 2;
  const ipdM = Math.abs(ib[0] - ia[0]) || h.ipd;
  const k = ipdM / 62;
  const N = 468;
  const d = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    d[i * 2] = photo.local[i][0] * k + cx - M.mm[i][0];
    d[i * 2 + 1] = photo.local[i][1] * k + cy - M.mm[i][1];
  }
  // simetri: her noktanın aynadaki eşini bul ve farkları ortala (hem doğal görünüm hem poz hatalarına karşı)
  const sym = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const mx = 2 * cx - M.mm[i][0], my = M.mm[i][1];
    let best = i, bd = 1e9;
    for (let j = 0; j < N; j++) { const q = (M.mm[j][0] - mx) ** 2 + (M.mm[j][1] - my) ** 2; if (q < bd) { bd = q; best = j; } }
    sym[i * 2] = (d[i * 2] - d[best * 2]) / 2;
    sym[i * 2 + 1] = (d[i * 2 + 1] + d[best * 2 + 1]) / 2;
  }
  // gözlerin çevresi sabit kalsın (gözlük ve PD oturması için), aşırı değerleri kırp
  const ovalSet = new Set(OVAL);
  const ctrl = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const p = M.mm[i];
    const de = Math.min(Math.hypot(p[0] - ia[0], p[1] - ia[1]), Math.hypot(p[0] - ib[0], p[1] - ib[1]));
    const t = Math.min(1, Math.max(0, (de - 10) / 14));
    let dx = sym[i * 2] * 0.9 * t * t * (3 - 2 * t), dy = sym[i * 2 + 1] * 0.9 * t * t * (3 - 2 * t);
    const l = Math.hypot(dx, dy); if (l > 16) { dx *= 16 / l; dy *= 16 / l; }
    ctrl.set([p[0], p[1], p[2], dx, dy, ovalSet.has(i) ? 90 : 22], i * 6);
  }
  const tl = M.skin, ts = photo.skin;
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // ten: fotoğrafın modele göre koyuluğundan doğal ten skalasında bir ton seç (her zaman ten rengi kalır)
  const ratio = lum(ts) / Math.max(0.02, lum(tl));
  const t = Math.min(1, Math.max(0, (1.05 - ratio) / 0.8)) * (SKIN_TONES.length - 1);
  const i0 = Math.min(SKIN_TONES.length - 2, Math.floor(t)), fr = t - i0;
  const ca = new THREE.Color(SKIN_TONES[i0].hex), cb = new THREE.Color(SKIN_TONES[i0 + 1].hex);
  const cc = ca.lerp(cb, fr);
  const tint = [cc.r, cc.g, cc.b];
  fits.set(id, { ctrl, n: N, ver, tint });
}

function deform(pos, f) {
  const out = new Float32Array(pos.length);
  const { ctrl, n } = f;
  const s2 = 2 * 14 * 14;
  for (let v = 0; v < pos.length; v += 3) {
    const x = pos[v], y = pos[v + 1], z = pos[v + 2];
    let sw = 0.04, sx = 0, sy = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      const dx = x - ctrl[o], dy = y - ctrl[o + 1];
      const q = dx * dx + dy * dy;
      if (q > 3000) continue;
      const bz = Math.max(0, ctrl[o + 2] - z - 6);
      const w = Math.exp(-q / s2 - (bz * bz) / (2 * ctrl[o + 5] * ctrl[o + 5]));
      sw += w; sx += w * ctrl[o + 3]; sy += w * ctrl[o + 4];
    }
    out[v] = x + sx / sw; out[v + 1] = y + sy / sw; out[v + 2] = z;
  }
  return out;
}

function deformedGeometry(h, name, topo, posB64) {
  const f = fits.get(h.id);
  const key = h.id + ':' + name + ':f' + f.ver;
  if (geoCache.has(key)) return geoCache.get(key);
  const base = geometry(h.id + ':' + name, topo, posB64);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(deform(base.attributes.position.array, f), 3));
  g.setAttribute('uv', base.attributes.uv);
  g.setIndex(base.index);
  weldNormals(g);
  geoCache.set(key, g);
  return g;
}
