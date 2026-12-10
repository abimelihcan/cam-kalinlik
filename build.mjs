// Tek dosyalık (internetsiz çalışan) index.html üretir: node build.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

mkdirSync('docs', { recursive: true });
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['es2020', 'safari15'], write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
let html = readFileSync('src/template.html', 'utf8');
html = html.replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
writeFileSync('docs/index.html', html);

// Fotoğraftan yüz modülü (ayrı dosya, gerektiğinde yüklenir) + MediaPipe motoru ve modeli
mkdirSync('docs/mp', { recursive: true });
await build({ entryPoints: ['src/photo.js'], bundle: true, minify: true, format: 'iife', target: ['es2020', 'safari15'], outfile: 'docs/mp/photo.js', legalComments: 'none', logLevel: 'error' });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync('node_modules/@mediapipe/tasks-vision/wasm/' + f, 'docs/mp/' + f);

const ver = Date.now().toString(36);
writeFileSync('docs/sw.js', `const C='camkalinlik-${ver}';const M='camkalinlik-mp-1';const MF=['mp/photo.js','mp/vision_wasm_internal.js','mp/vision_wasm_internal.wasm','mp/face_landmarker.task'];const F=['./','index.html','heads.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>caches.open(M)).then(c=>c.match(MF[3]).then(h=>h?0:c.addAll(MF))).catch(()=>{}).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x!==M).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);if(u.origin===location.origin&&u.pathname.includes('/mp/')&&/(wasm|task)$/.test(u.pathname)){e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(h=>h||fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(M).then(x=>x.put(e.request,c))}return r})));return}const same=u.origin===location.origin;e.respondWith(fetch(same?new Request(e.request,{cache:'no-store'}):e.request).then(r=>{if(r.ok&&new URL(e.request.url).origin===location.origin){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
`);
writeFileSync('docs/manifest.webmanifest', JSON.stringify({
  name: 'Cam Kalınlık Önizleme', short_name: 'Cam Kalınlık', start_url: './index.html', display: 'standalone',
  orientation: 'any', background_color: '#1b2230', theme_color: '#1b2230', lang: 'tr',
  icons: [
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
  ],
}, null, 2));
writeFileSync('docs/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#1b2230"/><g fill="none" stroke="#4ade80" stroke-width="30" stroke-linecap="round"><circle cx="160" cy="262" r="86"/><circle cx="352" cy="262" r="86"/><path d="M246 262h20"/></g><path d="M118 212c20-22 60-28 84-14" stroke="#e9f1fa" stroke-width="14" fill="none" stroke-linecap="round" opacity=".7"/></svg>`);
console.log('docs/index.html', (html.length / 1024).toFixed(0) + ' KB');

