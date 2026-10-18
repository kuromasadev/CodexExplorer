import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { calculateRoutes } from './lib/routing.mjs';

const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const data = JSON.parse(await readFile(resolve(publicDir, 'data/attractions.json'), 'utf8'));
const lookup = new Map(data.attractions.map(a => [a.id, a]));
const key = process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_ROUTES_API_KEY;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/plain' };
let routingBusy = false;
const server = createServer(async (req, res) => {
  const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/config' && req.method === 'GET') return json(200, { googleConfigured: Boolean(key), transitFutureDays: 100 });
    if (url.pathname === '/api/routes' && req.method === 'POST') {
      // JSON and same-origin checks prevent other websites triggering paid calls on a local server.
      if (!req.headers['content-type']?.startsWith('application/json')) return json(415, { error: 'Send application/json.' });
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(403, { error: 'Same-origin requests only.' });
      if (!key) return json(503, { error: 'Connect Google Maps by setting GOOGLE_MAPS_API_KEY in the project .env file, then restart the server.' });
      if (routingBusy) return json(429, { error: 'A route comparison is already running. Please wait.' });
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 16000) return json(413, { error: 'Request too large.' }); }
      let body;
      try { body = JSON.parse(raw); } catch { return json(400, { error: 'Invalid JSON.' }); }
      routingBusy = true;
      try { return json(200, await calculateRoutes(body, lookup, key)); }
      catch (e) { return json(400, { error: e.message }); }
      finally { routingBusy = false; }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Method not allowed.' });
    const path = resolve(publicDir, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(publicDir.endsWith(sep) ? publicDir : publicDir + sep)) return json(403, { error: 'Forbidden' });
    const info = await stat(path);
    if (!info.isFile()) return json(404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': (mime[extname(path)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : await readFile(path));
  } catch (e) { json(e.code === 'ENOENT' ? 404 : 500, { error: e.code === 'ENOENT' ? 'Not found' : 'Server error' }); }
});
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => console.log(`London planner: http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 3000}`));
