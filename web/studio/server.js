// SPDX-License-Identifier: MIT
// voaicey: a small server for this folder, on this machine only. ES modules need http; nothing else is served.
//   node web/studio/server.js [port]      then open http://127.0.0.1:7878/
import { createServer } from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join, normalize, extname, sep, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), port = Number(process.argv[2]) || 7878, types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.opus': 'audio/ogg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = normalize(join(here, p === '/' ? 'index.html' : p));
  if (!(f === here || f.startsWith(here + sep)) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404, { 'content-type': 'text/plain' }); r.end('not here'); return; }
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); r.end(readFileSync(f)); }).listen(port, '127.0.0.1', () => console.log('voaicey: http://127.0.0.1:' + port + '/'));
