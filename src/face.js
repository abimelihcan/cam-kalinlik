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
  sm.color.setHex((SKIN_TONES.find((s) => s.id === skinTone) || SKIN_TONES[0]).hex);
  g.add(new THREE.Mesh(geometry(h.id + ':head', DATA.head, h.pos), sm));
  const hm = hairMat(h.hair);
  const hc = HAIR_COLORS.find((c) => c.id === hairColor);
  // gri tonlu doku × renk: rengi biraz açarak doğal ton elde edilir
  hm.color.setHex(hc && hc.hex !== null ? hc.hex : h.hairColor).multiplyScalar((DATA._gain && DATA._gain[h.hair]) || 2);
  // uzun saçlar büst kesiminin altına sarkmasın
  hm.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 228 * (opts.scale || 1))];
  const parts = [[h.hair, hm], [h.brow, browMat(h.brow)], ['low-poly', eyeMat()]];
  for (const [name, m] of parts) {
    const mesh = new THREE.Mesh(geometry(h.id + ':' + name, DATA.parts[name], h.parts[name]), m);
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
    const g = headGroup(h.id);
    sc.add(g);
    r.render(sc, cam);
    thumbs.set(h.id, r.domElement.toDataURL('image/png'));
    sc.remove(g);
  }
  sc.environment.dispose(); pm.dispose();
  r.dispose(); r.forceContextLoss();
}
