import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import { Lobby } from './room.js';
import { validateQuestions } from './questions.js';
import { TICK_HZ, SNAPSHOT_HZ } from '../shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const require = createRequire(import.meta.url);

function pkgDir(name, sub) {
  try { return path.join(path.dirname(require.resolve(name)), sub); } catch { console.warn(`Falta el paquete ${name}`); return null; }
}

// Carpetas que se sirven tal cual
const STATIC = [
  { prefix: '/shared/', dir: path.join(ROOT, 'shared') },
  { prefix: '/vendor/three/', dir: pkgDir('three', '') }, // node_modules/three/build
  { prefix: '/vendor/xlsx/', dir: pkgDir('xlsx', 'dist') },
  { prefix: '/', dir: path.join(ROOT, 'public') },
].filter((s) => s.dir);
// Solo para pruebas automáticas sin WebGL
if (process.env.MOONLUT_STUB_THREE) STATIC.unshift({ prefix: '/vendor/three/', dir: path.join(ROOT, 'test', 'stub-three') });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res) {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { urlPath = '/'; }
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath === '/anfitrion' || urlPath === '/host') urlPath = '/host.html';
  for (const { prefix, dir } of STATIC) {
    if (!urlPath.startsWith(prefix)) continue;
    const file = path.resolve(dir, '.' + urlPath.slice(prefix.length - 1));
    if (!file.startsWith(dir + path.sep) && file !== dir) break; // evita salir de la carpeta
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      const ext = path.extname(file).toLowerCase();
      const isVendor = prefix.startsWith('/vendor/');
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': isVendor ? 'public, max-age=604800' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(file).pipe(res);
      return;
    } catch { /* sigue buscando */ }
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('No encontrado');
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  serveStatic(req, res);
});

const lobby = new Lobby();
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let room = null;
  let player = null;
  let isHost = false;
  const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    const now = Date.now();

    if (msg.t === 'ping') return send({ t: 'pong', c: msg.c, n: now });

    // --- anfitrión ---
    if (msg.t === 'host_create') {
      if (room) return;
      const { questions, error } = validateQuestions(msg.questions);
      if (error) return send({ t: 'error', msg: error });
      room = lobby.create(questions, msg.settings);
      if (!room) return send({ t: 'error', msg: 'El servidor está lleno. Intenta en unos minutos.' });
      room.host = ws; isHost = true;
      send({ t: 'host_ok', code: room.code, hostToken: room.hostToken });
      room.dirty = true;
      return;
    }
    if (msg.t === 'host_resume') {
      const r = lobby.get(msg.code);
      if (!r || r.hostToken !== msg.hostToken) return send({ t: 'host_lost' });
      if (r.host && r.host !== ws && r.host.readyState === 1) { r.send(r.host, { t: 'host_replaced' }); try { r.host.close(); } catch {} }
      room = r; room.host = ws; isHost = true;
      send({ t: 'host_ok', code: room.code, hostToken: room.hostToken });
      room.dirty = true; room.lastInfoAt = 0;
      return;
    }
    if (msg.t === 'host' && isHost && room) return room.onHostMessage(msg, now);

    // --- participantes ---
    if (msg.t === 'join') {
      if (room) return;
      const r = lobby.get(msg.code);
      if (!r) return send({ t: 'error', msg: 'No existe una sala con ese código. Revisa las letras.' });
      if (msg.resume && Number.isInteger(msg.resume.id) && typeof msg.resume.token === 'string') {
        if (r.kicked.has(msg.resume.token)) return send({ t: 'error', msg: 'No puedes volver a entrar a esta sala.' });
        const p = r.resumePlayer(msg.resume.id, msg.resume.token, ws);
        if (p) {
          room = r; player = p;
          send({ t: 'joined', id: p.id, token: p.token, code: r.code, resumed: true });
          r.send(ws, r.info(now, false));
          return;
        }
      }
      const why = r.canJoin();
      if (why) return send({ t: 'error', msg: why });
      room = r;
      player = r.addPlayer(ws);
      send({ t: 'joined', id: player.id, token: player.token, code: r.code });
      r.lastInfoAt = 0;
      return;
    }
    if (room && player && room.players.get(player.id) === player) room.onPlayerMessage(player, msg, now);
  });

  ws.on('close', () => {
    if (!room) return;
    if (isHost && room.host === ws) { room.host = null; room.lastActivity = Date.now(); }
    if (player && player.ws === ws) room.disconnect(player);
  });
});

// Detecta conexiones muertas (celulares que pierden señal)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 15000);

// Ciclo principal del juego
let last = Date.now();
let tickCount = 0;
const snapEvery = Math.round(TICK_HZ / SNAPSHOT_HZ);
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tickCount++;
  lobby.tick(dt, now, tickCount % snapEvery === 0);
}, 1000 / TICK_HZ);

server.listen(PORT, () => console.log(`MoonLut escuchando en el puerto ${PORT}`));
