// Yerel test sunucusu: node serve.mjs  → http://localhost:5178
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const DIST = fileURLToPath(new URL('docs/', import.meta.url));
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
http.createServer(async(q,s)=>{let p=decodeURIComponent(new URL(q.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';
try{const b=await readFile(join(DIST,p));s.writeHead(200,{'content-type':T[extname(p)]||'application/octet-stream','cache-control':'no-store'});s.end(b)}catch{s.writeHead(404);s.end('yok')}}).listen(5178,()=>console.log('http://localhost:5178'));
