// MakeHuman CC0 varlıklarından hazır kafa modelleri üretir → docs/heads.js
// Kullanım: node tools/build-heads.mjs <sys-asset-klasörü> <makehuman/data klasörü> <doku-klasörü>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [SYS, DATA, TEX] = process.argv.slice(2);
const MM = 100; // MakeHuman birimi desimetre → mm

function parseOBJ(text) {
  const v = [], vt = [], faces = [];
  let g = '';
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') v.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'vt') vt.push(+p[1], +p[2]);
    else if (p[0] === 'g') g = p[1];
    else if (p[0] === 'f') {
      const vs = [], ts = [];
      for (const q of p.slice(1)) { const [a, b] = q.split('/'); vs.push(+a - 1); ts.push(b ? +b - 1 : -1); }
      faces.push({ v: vs, t: ts, g });
    }
  }
  return { v: Float64Array.from(v), vt, faces };
}
function loadTarget(rel) {
  const t = [];
  for (const line of readFileSync(join(DATA, 'targets', rel), 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const p = line.trim().split(/\s+/);
    if (p.length >= 4) t.push(+p[0], +p[1], +p[2], +p[3]);
  }
  return t;
}
const tcache = new Map();
function applyTarget(V, rel, w) {
  if (!w) return;
  if (!tcache.has(rel)) tcache.set(rel, loadTarget(rel));
  const t = tcache.get(rel);
  for (let i = 0; i < t.length; i += 4) { const k = t[i] * 3; V[k] += t[i + 1] * w; V[k + 1] += t[i + 2] * w; V[k + 2] += t[i + 3] * w; }
}
function macro(V, { gender, age, weight, race }) {
  const G = [['female', 1 - gender], ['male', gender]];
  const A = [['young', 1 - age], ['old', age]];
  const W = weight < 0 ? [['minweight', -weight], ['averageweight', 1 + weight]] : [['maxweight', weight], ['averageweight', 1 - weight]];
  for (const [g, gw] of G) for (const [a, aw] of A) {
    for (const [wn, ww] of W) applyTarget(V, `macrodetails/universal-${g}-${a}-averagemuscle-${wn}.target`, gw * aw * ww);
    for (const [r, rw] of Object.entries(race)) applyTarget(V, `macrodetails/${r}-${g}-${a}.target`, gw * aw * rw);
  }
}
function parseProxy(path) {
  const ref = [];
  const scale = {};
  let inVerts = false, objFile = '';
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const p = line.trim().split(/\s+/);
    if (!p[0] || p[0][0] === '#') continue;
    if (!inVerts) {
      if (p[0] === 'obj_file') objFile = p[1];
      if (/^[xyz]_scale$/.test(p[0])) scale[p[0][0]] = [+p[1], +p[2], +p[3]];
      if (p[0] === 'verts') inVerts = true;
      continue;
    }
    if (isNaN(+p[0])) { if (/^(delete_verts|weights|offsets)$/.test(p[0])) inVerts = false; continue; }
    if (p.length === 1) ref.push([+p[0], -1, -1, 1, 0, 0, 0, 0, 0]);
    else if (p.length >= 9) ref.push(p.slice(0, 9).map(Number));
  }
  return { ref, scale, objFile };
}
function fitProxy(V, px) {
  const s = ['x', 'y', 'z'].map((ax, i) => {
    const sc = px.scale[ax];
    if (!sc) return 1;
    return Math.abs(V[sc[0] * 3 + i] - V[sc[1] * 3 + i]) / sc[2];
  });
  const out = new Float64Array(px.ref.length * 3);
  px.ref.forEach((r, i) => {
    for (let k = 0; k < 3; k++) {
      let val = 0;
      for (let m = 0; m < 3; m++) if (r[m] >= 0) val += r[3 + m] * V[r[m] * 3 + k];
      out[i * 3 + k] = val + r[6 + k] * s[k];
    }
  });
  return out;
}
// (v,vt) çiftlerinden tekil köşe listesi
function buildMesh(obj, filter) {
  const map = new Map(), src = [], uv = [], tris = [];
  const idx = (v, t) => {
    const k = v * 100000 + (t + 1);
    if (!map.has(k)) { map.set(k, src.length); src.push(v); uv.push(t >= 0 ? obj.vt[t * 2] : 0, t >= 0 ? obj.vt[t * 2 + 1] : 0); }
    return map.get(k);
  };
  for (const f of obj.faces) {
    if (!filter(f)) continue;
    const ids = f.v.map((v, i) => idx(v, f.t[i]));
    for (let i = 1; i < ids.length - 1; i++) tris.push(ids[0], ids[i], ids[i + 1]);
  }
  return { src, uv, tris };
}

const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
const Q = 0.02; // mm adımı
function quant(pos) { const o = new Int16Array(pos.length); for (let i = 0; i < pos.length; i++) o[i] = Math.round(pos[i] / Q); return o; }

const base = parseOBJ(readFileSync(join(DATA, '3dobjs/base.obj'), 'utf8'));
const groupCenter = (V, name) => {
  const set = new Set();
  for (const f of base.faces) if (f.g === name) f.v.forEach((x) => set.add(x));
  let c = [0, 0, 0];
  for (const i of set) for (let k = 0; k < 3; k++) c[k] += V[i * 3 + k] / set.size;
  return c;
};

// Kafa kırpımı (temel ağ üzerinden, tüm kafalarda aynı topoloji)
const eyeBase = groupCenter(base.v, 'joint-l-eye');
const CUT = eyeBase[1] - 2.35;
const headMesh = buildMesh(base, (f) => f.g === 'body' && f.v.every((i) => base.v[i * 3 + 1] > CUT));

const HAIRS = ['braid01', 'long01', 'ponytail01', 'short01', 'short02', 'short03', 'short04'];
const HEADS = [
  { id: 'k1', name: 'Kadın · örgü saç', gender: 'f', g: 0, age: 0, weight: 0, race: { caucasian: 1 }, t: [['head/head-oval.target', 0.7]], hair: 'braid01', brow: 'eyebrow001', skin: 'skinF', hairColor: 0x3a2618 },
  { id: 'k2', name: 'Kadın · uzun saç', gender: 'f', g: 0, age: 0.05, weight: 0.15, race: { caucasian: 0.8, asian: 0.2 }, t: [['head/head-round.target', 0.5]], hair: 'long01', brow: 'eyebrow001', skin: 'skinF', hairColor: 0x2a1a10 },
  { id: 'k3', name: 'Kadın · at kuyruğu', gender: 'f', g: 0, age: 0, weight: -0.3, race: { caucasian: 1 }, t: [['head/head-invertedtriangular.target', 0.6]], hair: 'ponytail01', brow: 'eyebrow001', skin: 'skinF', hairColor: 0x6b4a2a },
  { id: 'k4', name: 'Kadın · olgun, kısa saç', gender: 'f', g: 0, age: 0.4, weight: 0.3, race: { caucasian: 1 }, t: [['head/head-square.target', 0.3]], hair: 'short02', brow: 'eyebrow001', skin: 'skinF2', hairColor: 0x8a8580 },
  { id: 'e1', name: 'Erkek · oval yüz', gender: 'm', g: 1, age: 0, weight: 0, race: { caucasian: 1 }, t: [['head/head-oval.target', 0.6]], hair: 'short02', brow: 'eyebrow010', skin: 'skinM', hairColor: 0x2a1c12 },
  { id: 'e2', name: 'Erkek · kare yüz', gender: 'm', g: 1, age: 0.1, weight: 0.1, race: { caucasian: 1 }, t: [['head/head-square.target', 0.8]], hair: 'short04', brow: 'eyebrow010', skin: 'skinM', hairColor: 0x1d1510 },
  { id: 'e3', name: 'Erkek · dolgun yüz', gender: 'm', g: 1, age: 0.15, weight: 0.6, race: { caucasian: 0.7, african: 0.3 }, t: [['head/head-round.target', 0.7]], hair: 'short01', brow: 'eyebrow010', skin: 'skinM', hairColor: 0x15100c },
  { id: 'e4', name: 'Erkek · olgun', gender: 'm', g: 1, age: 0.45, weight: 0.2, race: { caucasian: 1 }, t: [['head/head-rectangular.target', 0.5]], hair: 'short03', brow: 'eyebrow010', skin: 'skinM2', hairColor: 0x9a958e },
];

const out = { q: Q, head: { idx: b64(Uint16Array.from(headMesh.tris)), uv: b64(Float32Array.from(headMesh.uv)), n: headMesh.src.length }, parts: {}, heads: [] };
const partTopo = {};
function partFor(kind, name) {
  const dir = join(SYS, kind, name);
  const px = parseProxy(join(dir, `${name}.mhclo`));
  if (!partTopo[name]) {
    const obj = parseOBJ(readFileSync(join(dir, px.objFile), 'utf8'));
    const m = buildMesh(obj, () => true);
    partTopo[name] = m;
    out.parts[name] = { idx: b64(Uint16Array.from(m.tris)), uv: b64(Float32Array.from(m.uv)), n: m.src.length };
  }
  return px;
}

for (const h of HEADS) {
  const V = Float64Array.from(base.v);
  macro(V, { gender: h.g, age: h.age, weight: h.weight, race: h.race });
  for (const [t, w] of h.t) applyTarget(V, t, w);
  const eL = groupCenter(V, 'joint-l-eye'), eR = groupCenter(V, 'joint-r-eye');
  const O = [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2, (eL[2] + eR[2]) / 2];
  const toMM = (arr, srcIdx) => {
    const o = new Float64Array(srcIdx.length * 3);
    srcIdx.forEach((s, i) => { for (let k = 0; k < 3; k++) o[i * 3 + k] = (arr[s * 3 + k] - O[k]) * MM; });
    return o;
  };
  const headPos = toMM(V, headMesh.src);
  const parts = {};
  for (const [kind, name] of [['hair', h.hair], ['eyebrows', h.brow], ['eyes', 'low-poly']]) {
    const px = partFor(kind, name);
    const fitted = fitProxy(V, px);
    const topo = partTopo[name];
    parts[name] = b64(quant(toMM(fitted, topo.src)));
  }
  // şakak / kulak noktası (sap ucunun oturacağı yer)
  let earX = 0, earZ = 0, n = 0;
  for (let i = 0; i < headMesh.src.length; i++) {
    const x = headPos[i * 3], y = headPos[i * 3 + 1], z = headPos[i * 3 + 2];
    if (y > -8 && y < 8 && z < -60 && z > -110) { if (Math.abs(x) > earX) { earX = Math.abs(x); } }
  }
  let headHalfW = 0;
  for (let i = 0; i < headMesh.src.length; i++) {
    const x = headPos[i * 3], y = headPos[i * 3 + 1], z = headPos[i * 3 + 2];
    if (y > -5 && y < 15 && z < -10 && z > -60) headHalfW = Math.max(headHalfW, Math.abs(x));
  }
  const eyeR = Math.hypot(...[0, 1, 2].map((k) => (eL[k] - eR[k]) * MM)) / 2;
  out.heads.push({
    id: h.id, name: h.name, gender: h.gender, skin: h.skin, hair: h.hair, brow: h.brow, hairColor: h.hairColor,
    pos: b64(quant(headPos)), parts,
    ipd: eyeR * 2, eyeZ: 0, corneaZ: 12, headHalfW, earX,
  });
  console.log(h.id, 'ipd', (eyeR * 2).toFixed(1), 'mm, yarım genişlik', headHalfW.toFixed(1), 'kulak', earX.toFixed(1));
}

// dokular
const tex = {};
for (const [k, f] of Object.entries({
  skinF: 'skinF.jpg', skinF2: 'skinF2.jpg', skinM: 'skinM.jpg', skinM2: 'skinM2.jpg', eye: 'eye.jpg',
  eyebrow001: 'eyebrow001.png', eyebrow010: 'eyebrow010.png',
  ...Object.fromEntries(HAIRS.flatMap((h) => [[h + 'L', `${h}-l.jpg`], [h + 'A', `${h}-a.jpg`]])),
})) {
  const p = join(TEX, f);
  if (existsSync(p)) tex[k] = `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,` + readFileSync(p).toString('base64');
}
out.tex = tex;
const js = `window.HEADS_DATA=${JSON.stringify(out)};`;
writeFileSync('docs/heads.js', js);
console.log('docs/heads.js', (js.length / 1024).toFixed(0) + ' KB');
