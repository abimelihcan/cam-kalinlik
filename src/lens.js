// Cam kalınlığı hesap motoru (DOM / 3D bağımsız — web sitesine ayrıca da alınabilir)
// Model: menisküs cam, küresel ön yüzey (baz eğri), arka yüzey meridyen gücüne göre (torik yaklaşım).
// Kalınlık(x,y) = MK + sag(baz - F(φ), ρ) - sag(baz, ρ)

export const INDICES = [
  { n: 1.50, id: '1.50', label: 'Standart', ct: 2.0, density: 1.32 },
  { n: 1.56, id: '1.56', label: 'Orta indis', ct: 1.8, density: 1.28 },
  { n: 1.59, id: '1.59', label: 'Polikarbonat', ct: 1.5, density: 1.20 },
  { n: 1.60, id: '1.60', label: 'İnce', ct: 1.5, density: 1.30 },
  { n: 1.67, id: '1.67', label: 'Ekstra ince', ct: 1.3, density: 1.35 },
  { n: 1.74, id: '1.74', label: 'Ultra ince', ct: 1.2, density: 1.47 },
];

export const MIN_EDGE = 1.0; // artı camlarda en ince kenar (mm)

export const SHAPES = [
  { id: 'oval', name: 'Oval' },
  { id: 'yuvarlak', name: 'Yuvarlak' },
  { id: 'dikdortgen', name: 'Dikdörtgen' },
  { id: 'kare', name: 'Kare' },
  { id: 'pilot', name: 'Pilot' },
  { id: 'kedigozu', name: 'Kedi gözü' },
  { id: 'altigen', name: 'Altıgen' },
  { id: 'sekizgen', name: 'Sekizgen' },
  { id: 'panto', name: 'Panto' },
  { id: 'kelebek', name: 'Kelebek' },
];

export const N_ANG = 144; // dış hat açısal örnek sayısı

function chaikin(pts, it) {
  for (let k = 0; k < it; k++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
      out.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    pts = out;
  }
  return pts;
}
function densify(pts, per) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    for (let s = 0; s < per; s++) {
      const t = s / per;
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
function poly(nv, offDeg) {
  const P = [];
  for (let k = 0; k < nv; k++) {
    const a = ((offDeg + (k * 360) / nv) * Math.PI) / 180;
    P.push([Math.cos(a), Math.sin(a)]);
  }
  return chaikin(densify(P, 10), 2);
}
function superellipse(p) {
  const P = [];
  for (let i = 0; i < 240; i++) {
    const t = (i / 240) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    P.push([Math.sign(c) * Math.abs(c) ** (2 / p), Math.sign(s) * Math.abs(s) ** (2 / p)]);
  }
  return P;
}

// Sağ göz camı yerel koordinatı: +x = şakak (temporal), -x = burun (nazal), +y = yukarı
function rawShape(id) {
  let P;
  switch (id) {
    case 'yuvarlak':
    case 'oval': P = superellipse(2); break;
    case 'dikdortgen': P = superellipse(5); break;
    case 'kare': P = superellipse(7); break;
    case 'pilot':
      P = chaikin([[-0.9, 0.95], [0.3, 1], [0.95, 0.9], [1, 0.3], [0.85, -0.45], [0.45, -0.98], [-0.2, -1], [-0.75, -0.6], [-1, 0.05], [-1, 0.6]], 4);
      break;
    case 'kedigozu':
      P = chaikin([[-0.95, 0.55], [-0.4, 0.8], [0.5, 0.92], [1, 1], [0.95, 0.3], [0.6, -0.7], [0, -1], [-0.6, -0.85], [-1, -0.2]], 4);
      break;
    case 'panto':
      P = chaikin([[-1, 0.5], [-0.65, 0.95], [0.65, 0.95], [1, 0.5], [0.95, -0.3], [0.55, -0.92], [0, -1], [-0.55, -0.92], [-0.95, -0.3]], 4);
      break;
    case 'kelebek':
      P = chaikin([[-1, 0.7], [-0.3, 0.95], [0.6, 1], [1, 0.85], [1, 0.1], [0.72, -0.6], [0.2, -1], [-0.4, -0.9], [-0.9, -0.3]], 4);
      break;
    case 'altigen': P = poly(6, 0); break;
    case 'sekizgen': P = poly(8, 22.5); break;
    default: P = superellipse(2);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return P.map(([x, y]) => [((x - x0) / (x1 - x0)) * 2 - 1, ((y - y0) / (y1 - y0)) * 2 - 1]);
}

const outlineCache = new Map();
// Dış hattı mm cinsinden, merkezden açısal olarak örneklenmiş yarıçap dizisi olarak döndürür
export function outline(shapeId, A, B) {
  if (shapeId === 'yuvarlak') B = A;
  const key = `${shapeId}|${A}|${B}`;
  if (outlineCache.has(key)) return outlineCache.get(key);
  const P = rawShape(shapeId).map(([x, y]) => [(x * A) / 2, (y * B) / 2]);
  const r = new Float64Array(N_ANG);
  for (let j = 0; j < N_ANG; j++) {
    const th = (j / N_ANG) * Math.PI * 2, dx = Math.cos(th), dy = Math.sin(th);
    let best = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (a[0] * ey - a[1] * ex) / den;
      const u = (a[0] * dy - a[1] * dx) / den;
      if (t > 0 && u >= -1e-7 && u <= 1 + 1e-7 && t > best) best = t;
    }
    r[j] = best;
  }
  for (let j = 0; j < N_ANG; j++) if (!(r[j] > 0)) r[j] = (r[(j + N_ANG - 1) % N_ANG] + r[(j + 1) % N_ANG]) / 2 || 1;
  const res = { r, A, B };
  outlineCache.set(key, res);
  if (outlineCache.size > 200) outlineCache.delete(outlineCache.keys().next().value);
  return res;
}

function sagS(D, rho, n) {
  if (Math.abs(D) < 1e-6) return 0;
  const R = (1000 * (n - 1)) / Math.abs(D);
  const rr = Math.min(rho, R * 0.999);
  return Math.sign(D) * (R - Math.sqrt(R * R - rr * rr));
}

export function baseCurve(sph, cyl, n) {
  const se = sph + cyl / 2;
  let b = se >= 0 ? se + 6 : se / 2 + 6;
  b -= Math.max(0, n - 1.5) * 4; // yüksek indiste daha düz baz
  return Math.min(11, Math.max(0.5, b));
}

/**
 * p: { sph, cyl, axis, index ('1.60'), shape, A, B, dbl, pdMono, eye: 'R'|'L' }
 */
export function computeLens(p, opts = {}) {
  const idx = INDICES.find((i) => i.id === p.index) || INDICES[0];
  const n = idx.n;
  const ol = outline(p.shape, p.A, p.B);
  const K = opts.rings || 22;
  const N = N_ANG;
  const base = baseCurve(p.sph, p.cyl, n);
  const dec = (ol.A + p.dbl) / 2 - p.pdMono; // optik merkez nazale kayar
  const ocx = -dec;
  const ax = (p.axis * Math.PI) / 180;
  const sign = p.eye === 'L' ? 1 : -1; // muayene eden kişinin bakışına (TABO) çevirmek için

  const g = (x, y) => {
    const xe = sign * (x - ocx);
    const rho = Math.hypot(x - ocx, y);
    const phi = Math.atan2(y, xe);
    const s = Math.sin(phi - ax);
    const F = p.sph + p.cyl * s * s;
    return { g: sagS(base - F, rho, n) - sagS(base, rho, n), rho, D2: base - F };
  };

  // Izgara: kutu merkezinden kutupsal halkalar
  const cnt = 1 + K * N;
  const xs = new Float64Array(cnt), ys = new Float64Array(cnt), gs = new Float64Array(cnt), zf = new Float64Array(cnt);
  const id = (k, j) => (k === 0 ? 0 : 1 + (k - 1) * N + j);
  let minG = Infinity;
  for (let k = 0; k <= K; k++) {
    const s = k / K;
    const sEff = 1 - (1 - s) * (1 - s) * 0.0 - 0; // doğrusal
    for (let j = 0; j < (k === 0 ? 1 : N); j++) {
      const th = (j / N) * Math.PI * 2;
      const rr = sEff * ol.r[j];
      const x = k === 0 ? 0 : rr * Math.cos(th), y = k === 0 ? 0 : rr * Math.sin(th);
      const i = id(k, j);
      const r = g(x, y);
      xs[i] = x; ys[i] = y; gs[i] = r.g;
      zf[i] = -sagS(base, r.rho, n);
      if (r.g < minG) minG = r.g;
    }
  }
  // OC'nin kendisi de dahil
  minG = Math.min(minG, 0);
  const CT = Math.max(idx.ct, MIN_EDGE - minG);

  const t = new Float64Array(cnt);
  for (let i = 0; i < cnt; i++) t[i] = CT + gs[i];

  // Kenar istatistikleri
  let maxE = -Infinity, minE = Infinity, maxJ = 0, minJ = 0;
  for (let j = 0; j < N; j++) {
    const v = t[id(K, j)];
    if (v > maxE) { maxE = v; maxJ = j; }
    if (v < minE) { minE = v; minJ = j; }
  }
  let maxT = -Infinity;
  for (let i = 0; i < cnt; i++) if (t[i] > maxT) maxT = t[i];

  // Hacim / ağırlık
  let vol = 0;
  const dth = (Math.PI * 2) / N;
  for (let j = 0; j < N; j++) {
    const r2 = ol.r[j] * ol.r[j];
    for (let k = 1; k <= K; k++) {
      const s1 = (k - 1) / K, s2 = k / K;
      const area = 0.5 * r2 * (s2 * s2 - s1 * s1) * dth;
      const tAvg = (t[id(k - 1, j)] + t[id(k, j)]) / 2;
      vol += area * tAvg;
    }
  }
  const weight = (vol / 1000) * idx.density;

  return {
    idx, n, base, CT, dec, ocx, K, N, ol,
    xs, ys, t, zf, id,
    maxEdge: maxE, minEdge: minE, maxEdgeAngle: (maxJ / N) * 360, minEdgeAngle: (minJ / N) * 360,
    maxThickness: maxT,
    centerThickness: CT,
    weight,
    // Yatay kesit (y = 0) için yardımcı
    profileAt: (x) => {
      const r = g(x, 0);
      return { zFront: -sagS(base, r.rho, n), t: CT + r.g };
    },
  };
}

export function fmt(v, d = 1) {
  return v.toFixed(d).replace('.', ',');
}
export function fmtD(v) {
  const s = (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  return s.replace('.', ',');
}
