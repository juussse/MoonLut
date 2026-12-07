import crypto from 'node:crypto';
import {
  MAX_PLAYERS, CUSTOMIZE_SECONDS, DEFAULT_QUESTION_SECONDS, MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS,
  ARENA_HALF, PLAYER_RADIUS, MOVE_SPEED, JUMP_SPEED, GRAVITY, PUSH_RANGE, PUSH_STRENGTH, PUSH_COOLDOWN_MS,
  KNOCK_FRICTION, REVEAL_MS, RESULTS_MS, AUTO_NEXT_MS, SKIN_COLORS, CLOTH_COLORS, HATS, BACKS, FACES, EMOTES,
  randomLook, tileAt, subTiles, subIndexAt, SWEEPER, POSTS, BUMPERS, BUMPER_FORCE, MURO, doorCenters, laneAt,
  GAME_IDS, cuadroHalf, CUADRO_WALL, LAVA, lavaLayout, platformAt,
} from '../shared/constants.js';
import { cleanName, randomName } from './names.js';
import { validateQuestions } from './questions.js';

const token = () => crypto.randomBytes(16).toString('hex');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;

const DISCONNECT_GRACE_MS = 3 * 60 * 1000; // se guarda el lugar de quien se desconecta por 3 minutos
const FALL_DELAY_MS = 1000; // las losas tiemblan 1 s antes de caer

// Fases: lobby → starting (10 s para personalizar) → waiting ⇄ question → reveal → results → ... → podium
export class Room {
  constructor(code, questions, settings) {
    this.code = code;
    this.hostToken = token();
    this.host = null; // socket del anfitrión
    this.questions = questions;
    this.settings = {
      mode: settings?.mode === 'ultimo' ? 'ultimo' : 'todos',
      push: settings?.push !== false,
      autoNext: !!settings?.autoNext,
      obstacles: settings?.obstacles !== false,
      game: GAME_IDS.includes(settings?.game) ? settings.game : 'piso',
      defaultTime: clamp(Math.round(Number(settings?.defaultTime) || DEFAULT_QUESTION_SECONDS), MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS),
    };
    this.players = new Map();
    this.nextId = 1;
    this.phase = 'lobby';
    this.phaseEndsAt = 0;
    this.qIndex = -1;
    this.qStart = 0;
    this.reveal = null;
    this.locked = false;
    this.kicked = new Set();
    this.dirty = true;
    this.lastInfoAt = 0;
    this.lastCountsAt = 0;
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.events = [];
    this.sweepA = 0;
    this.wallZ = MURO.startZ;
    this.cracked = [];
    this.arena = this.settings.game; // escenario actual (puede cambiar en cada pregunta)
    this.cuadro = { half: 3, walls: [] };
  }

  // ---------- utilidades de envío ----------
  send(ws, obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }
  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p.ws && p.ws.readyState === 1) p.ws.send(s);
    if (this.host && this.host.readyState === 1) this.host.send(s);
  }

  get question() {
    return this.qIndex >= 0 ? this.questions[this.qIndex] : null;
  }

  activePlayers() {
    return [...this.players.values()].filter((p) => p.inArena && !p.eliminated && !p.hidden);
  }

  // ---------- entrada de participantes ----------
  canJoin() {
    if (this.locked) return 'La sala está cerrada. Pide a quien dirige que la abra.';
    if (this.players.size >= MAX_PLAYERS) return 'La sala está llena.';
    return null;
  }

  addPlayer(ws) {
    const now = Date.now();
    const id = this.nextId++;
    const names = new Set([...this.players.values()].map((p) => p.name));
    let name = randomName();
    while (names.has(name)) name = randomName();
    const p = {
      id, token: token(), ws, connected: true, disconnectedAt: 0,
      name, look: randomLook(), ready: false,
      // si la partida ya empezó, tiene 10 s para personalizar antes de entrar
      customUntil: this.phase === 'lobby' || this.phase === 'starting' ? 0 : now + CUSTOMIZE_SECONDS * 1000,
      inArena: false, eliminated: false, hidden: false, falling: false, fallAt: 0,
      x: 0, y: 0, z: 0, vy: 0, kx: 0, kz: 0, ry: 0,
      mx: 0, mz: 0, hasTarget: false, tx: 0, tz: 0, ts: -1, jc: -1, pc: -1,
      moving: false, pushUntil: 0, lastPushAt: 0, emote: -1, emoteUntil: 0,
      score: 0, streak: 0, tile: -1, tileSince: 0, lastGain: 0,
      msgCount: 0, msgWindow: now,
    };
    this.players.set(id, p);
    this.dirty = true;
    this.lastActivity = now;
    return p;
  }

  resumePlayer(id, tok, ws) {
    const p = this.players.get(id);
    if (!p || p.token !== tok) return null;
    if (p.ws && p.ws !== ws && p.ws.readyState === 1) {
      this.send(p.ws, { t: 'kicked', reason: 'Abriste el juego en otra pestaña.' });
      try { p.ws.close(); } catch {}
    }
    p.ws = ws;
    p.connected = true;
    p.disconnectedAt = 0;
    this.dirty = true;
    return p;
  }

  disconnect(p) {
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.ws = null;
    p.mx = 0; p.mz = 0; p.hasTarget = false;
    this.dirty = true;
  }

  canCustomize(p, now) {
    if (this.phase === 'lobby' || this.phase === 'starting') return true;
    return p.customUntil > now;
  }

  spawn(p, i, n) {
    if (this.arena === 'cuadro' || this.arena === 'lava') {
      const H = this.arena === 'cuadro' ? this.cuadro.half - 0.6 : 1.5;
      const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
      const step = cols > 1 ? (2 * H) / (cols - 1) : 0;
      p.x = -H + (i % cols) * step + (Math.random() - 0.5) * 0.1;
      p.z = -H + Math.floor(i / cols) * step + (Math.random() - 0.5) * 0.1;
      if (cols === 1) { p.x = 0; p.z = 0; }
      p.y = 2.5; p.vy = 0; p.kx = 0; p.kz = 0;
      p.falling = false; p.fallAt = 0; p.hidden = false; p.hasTarget = false; p.inArena = true; p.tile = -1; p.respawnAt = 0;
      if (this.arena === 'cuadro') this.wallSolve(p);
      return;
    }
    if (this.arena === 'muro') {
      const cols = 7;
      p.x = -6 + (i % cols) * 2 + (Math.floor(i / cols) % 2) * 0.8;
      p.z = MURO.spawnZ - Math.floor(i / cols) * 1.3;
      p.y = 3; p.vy = 0; p.kx = 0; p.kz = 0;
      p.falling = false; p.fallAt = 0; p.hidden = false; p.hasTarget = false; p.inArena = true; p.tile = -1;
      return;
    }
    const ang = (i / Math.max(1, n)) * Math.PI * 2;
    const rad = 2.2 + (i % 3) * 1.5;
    p.x = Math.cos(ang) * rad;
    p.z = Math.sin(ang) * rad;
    p.y = 3; // aparece cayendo suavemente sobre la plataforma
    p.vy = 0; p.kx = 0; p.kz = 0;
    p.falling = false; p.fallAt = 0; p.hidden = false;
    p.hasTarget = false;
    p.inArena = true;
    p.tile = -1;
  }

  // ---------- mensajes de participantes ----------
  onPlayerMessage(p, msg, now) {
    // límite simple de mensajes por segundo
    if (now - p.msgWindow > 1000) { p.msgWindow = now; p.msgCount = 0; }
    if (++p.msgCount > 60) return;
    this.lastActivity = now;

    switch (msg.t) {
      case 'in': {
        p.mx = clamp(Number(msg.mx) || 0, -1, 1);
        p.mz = clamp(Number(msg.mz) || 0, -1, 1);
        const len = Math.hypot(p.mx, p.mz);
        if (len > 1) { p.mx /= len; p.mz /= len; }
        if (len > 0.15) p.hasTarget = false;
        if (Number.isInteger(msg.ts) && msg.ts !== p.ts) {
          p.ts = msg.ts;
          if (Array.isArray(msg.tg) && msg.tg.length === 2) {
            p.tx = clamp(Number(msg.tg[0]) || 0, -ARENA_HALF, ARENA_HALF);
            p.tz = clamp(Number(msg.tg[1]) || 0, -ARENA_HALF, ARENA_HALF);
            p.hasTarget = true;
          }
        }
        if (Number.isInteger(msg.jc)) {
          if (p.jc >= 0 && msg.jc !== p.jc) p.wantJump = true;
          p.jc = msg.jc;
        }
        if (Number.isInteger(msg.pc)) {
          if (p.pc >= 0 && msg.pc !== p.pc) p.wantPush = true;
          p.pc = msg.pc;
        }
        break;
      }
      case 'custom': {
        if (!this.canCustomize(p, now)) {
          this.send(p.ws, { t: 'toast', msg: 'El tiempo para personalizar terminó.' });
          return;
        }
        const L = msg.look || {};
        const ok = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
        const look = { ...p.look };
        if (ok(L.skin, SKIN_COLORS.length)) look.skin = L.skin;
        if (ok(L.shirt, CLOTH_COLORS.length)) look.shirt = L.shirt;
        if (ok(L.pants, CLOTH_COLORS.length)) look.pants = L.pants;
        if (ok(L.hat, HATS.length)) look.hat = L.hat;
        if (ok(L.hatColor, CLOTH_COLORS.length)) look.hatColor = L.hatColor;
        if (ok(L.face, FACES.length)) look.face = L.face;
        if (ok(L.back, BACKS.length)) look.back = L.back;
        if (ok(L.backColor, CLOTH_COLORS.length)) look.backColor = L.backColor;
        p.look = look;
        if (typeof msg.name === 'string' && msg.name !== p.name) {
          const n = cleanName(msg.name);
          const taken = [...this.players.values()].some((o) => o !== p && o.name.toLowerCase() === n?.toLowerCase());
          if (!n) this.send(p.ws, { t: 'toast', msg: 'Ese apodo no se puede usar. Prueba con otro.' });
          else if (taken) this.send(p.ws, { t: 'toast', msg: 'Alguien ya usa ese apodo.' });
          else p.name = n;
        }
        this.dirty = true;
        break;
      }
      case 'ready': {
        if (this.phase === 'lobby' || this.phase === 'starting') p.ready = true;
        else if (p.customUntil > now) p.customUntil = now; // entra ya a la partida
        this.dirty = true;
        break;
      }
      case 'emote': {
        if (Number.isInteger(msg.e) && msg.e >= 0 && msg.e < EMOTES.length) {
          p.emote = msg.e;
          p.emoteUntil = now + 2500;
        }
        break;
      }
    }
  }

  // ---------- mensajes del anfitrión ----------
  onHostMessage(msg, now) {
    this.lastActivity = now;
    const cmd = msg.cmd;
    const p = Number.isInteger(msg.id) ? this.players.get(msg.id) : null;
    switch (cmd) {
      case 'start':
        if (this.phase !== 'lobby') return;
        if (!this.players.size) return this.send(this.host, { t: 'toast', msg: 'Espera a que entre al menos una persona.' });
        this.setPhase('starting', now + CUSTOMIZE_SECONDS * 1000);
        break;
      case 'next':
        if (this.phase === 'waiting') this.startQuestion(now);
        break;
      case 'endTime':
        if (this.phase === 'question') this.endQuestion(now);
        break;
      case 'end':
        if (this.phase !== 'lobby' && this.phase !== 'podium') this.toPodium(now);
        break;
      case 'again':
        if (this.phase !== 'podium') return;
        for (const pl of this.players.values()) { pl.score = 0; pl.streak = 0; pl.eliminated = false; pl.lastGain = 0; }
        this.qIndex = -1;
        this.arena = this.gameFor(this.questions[0]);
          if (this.arena === 'cuadro') this.layoutCuadro();
        this.respawnAll();
        this.setPhase('waiting', this.settings.autoNext ? now + AUTO_NEXT_MS : 0);
        break;
      case 'lock':
        this.locked = !!msg.value;
        this.dirty = true;
        break;
      case 'kick':
        if (!p) return;
        this.kicked.add(p.token);
        this.send(p.ws, { t: 'kicked', reason: 'Quien dirige la sala te sacó de la partida.' });
        try { p.ws?.close(); } catch {}
        this.players.delete(p.id);
        this.dirty = true;
        break;
      case 'rename':
        if (!p) return;
        p.name = randomName();
        this.send(p.ws, { t: 'toast', msg: `Quien dirige cambió tu apodo a "${p.name}".` });
        this.dirty = true;
        break;
      case 'settings': {
        const s = msg.settings || {};
        if (typeof s.push === 'boolean') this.settings.push = s.push;
        if (typeof s.obstacles === 'boolean') this.settings.obstacles = s.obstacles;
        if (typeof s.autoNext === 'boolean') {
          this.settings.autoNext = s.autoNext;
          if (this.phase === 'waiting' && s.autoNext && this.qIndex < this.questions.length - 1) this.phaseEndsAt = now + AUTO_NEXT_MS;
          if (this.phase === 'waiting' && !s.autoNext) this.phaseEndsAt = 0;
        }
        if (Number.isFinite(Number(s.defaultTime))) this.settings.defaultTime = clamp(Math.round(Number(s.defaultTime)), MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS);
        if (this.phase === 'lobby' && (s.mode === 'todos' || s.mode === 'ultimo')) this.settings.mode = s.mode;
        if ((this.phase === 'lobby' || this.phase === 'podium') && GAME_IDS.includes(s.game) && s.game !== this.settings.game) {
          this.settings.game = s.game;
          this.arena = this.gameFor(this.questions[0]);
          if (this.arena === 'cuadro') this.layoutCuadro();
          if (this.phase === 'podium') this.respawnAll();
        }
        this.dirty = true;
        break;
      }
      case 'questions': {
        if (this.phase !== 'lobby' && this.phase !== 'podium') return this.send(this.host, { t: 'toast', msg: 'Solo puedes cambiar las preguntas antes de empezar o al terminar.' });
        const { questions, error } = validateQuestions(msg.questions);
        if (error) return this.send(this.host, { t: 'toast', msg: error });
        this.questions = questions;
        this.qIndex = -1;
        this.dirty = true;
        this.send(this.host, { t: 'toast', msg: `Se cargaron ${questions.length} preguntas.` });
        break;
      }
    }
  }

  // ---------- escenario ----------
  gameFor(q) { return q?.game || this.settings.game; }

  // Cambia de escenario y acomoda a todo el grupo en el nuevo
  setArena(game) {
    if (game === this.arena) return false;
    this.arena = game;
    this.wallZ = MURO.startZ;
    if (game === 'cuadro') this.layoutCuadro();
    const list = [...this.players.values()].filter((p) => p.inArena && !p.eliminated);
    list.forEach((p, i) => this.spawn(p, i, list.length));
    this.dirty = true;
    return true;
  }

  // Cuadro apretado: el tamaño depende de cuántas personas juegan y las paredes cambian en cada pregunta
  layoutCuadro() {
    const count = [...this.players.values()].filter((p) => p.inArena && !p.eliminated).length || this.players.size;
    const H = cuadroHalf(count);
    const walls = [];
    const want = H < 3.2 ? 2 : H < 4.5 ? 3 : 4;
    const T = CUADRO_WALL.thick / 2;
    for (let tries = 0; walls.length < want && tries < 80; tries++) {
      const horiz = Math.random() < 0.5;
      const len = Math.min(H * 0.9, 0.9 + Math.random() * 0.4 * H);
      const along = (Math.random() * 2 - 1) * (H - 0.7 - len / 2);
      const across = (Math.random() * 2 - 1) * (H - 1.1);
      const w = horiz ? { x: along, z: across, hw: len / 2, hd: T } : { x: across, z: along, hw: T, hd: len / 2 };
      if (walls.some((o) => Math.hypot(o.x - w.x, o.z - w.z) < 1.8)) continue;
      walls.push({ x: r2(w.x), z: r2(w.z), hw: r2(w.hw), hd: r2(w.hd) });
    }
    this.cuadro = { half: H, walls };
    this.dirty = true;
  }

  // Empuja a la persona fuera de las paredes del cuadro
  wallSolve(p) {
    const R = PLAYER_RADIUS;
    for (const w of this.cuadro.walls) {
      const cx = clamp(p.x, w.x - w.hw, w.x + w.hw), cz = clamp(p.z, w.z - w.hd, w.z + w.hd);
      let dx = p.x - cx, dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-4) { // el centro quedó dentro: sale por el lado más cercano
        const px = w.hw - Math.abs(p.x - w.x), pz = w.hd - Math.abs(p.z - w.z);
        if (px < pz) p.x = w.x + Math.sign(p.x - w.x || 1) * (w.hw + R); else p.z = w.z + Math.sign(p.z - w.z || 1) * (w.hd + R);
      } else { p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; }
    }
  }

  // Zona (respuesta) donde está parada una persona, según el escenario
  zoneOf(p, n) {
    if (this.arena === 'muro') return laneAt(p.x, n);
    if (this.arena === 'cuadro') return tileAt(p.x, p.z, n, this.cuadro.half);
    if (this.arena === 'lava') { const L = lavaLayout(n); const i = platformAt(p.x, p.z, L); return i >= 0 ? L[i].q : -1; }
    return tileAt(p.x, p.z, n);
  }

  // ---------- fases ----------
  setPhase(phase, endsAt) {
    this.phase = phase;
    this.phaseEndsAt = endsAt || 0;
    this.dirty = true;
    this.lastInfoAt = 0; // enviar de inmediato
  }

  respawnAll() {
    const list = [...this.players.values()].filter((p) => p.inArena || p.customUntil === 0);
    list.forEach((p, i) => { if (!p.eliminated) this.spawn(p, i, list.length); });
  }

  startQuestion(now) {
    if (this.qIndex >= this.questions.length - 1) return this.toPodium(now);
    this.qIndex++;
    const q = this.question;
    this.setArena(this.gameFor(q));
    const secs = q.time || this.settings.defaultTime;
    this.qStart = now;
    this.reveal = null;
    this.cracked = this.arena === 'piso' ? this.makeCracked(q.options.length) : [];
    if (this.arena === 'cuadro') { this.layoutCuadro(); for (const p of this.players.values()) if (p.inArena) this.wallSolve(p); }
    // en la lava, cada pregunta es una carrera desde la isla de salida
    if (this.arena === 'lava') { const list = this.activePlayers(); list.forEach((p, i) => this.spawn(p, i, list.length)); }
    this.wallZ = MURO.startZ;
    for (const p of this.players.values()) { p.tile = -1; p.tileSince = now; p.lastGain = 0; }
    this.setPhase('question', now + secs * 1000);
  }

  // Elige losas agrietadas en cada zona. Siempre quedan suficientes losas firmes para todo el grupo.
  makeCracked(n) {
    const subs = subTiles(n);
    const players = Math.max(1, this.activePlayers().length);
    const out = [];
    for (let q = 0; q < n; q++) {
      const idx = subs.map((s, k) => (s.q === q ? k : -1)).filter((k) => k >= 0);
      const safeMin = Math.min(idx.length - 1, Math.max(3, Math.ceil(players / 3)));
      const crack = Math.max(0, Math.min(idx.length - safeMin, Math.round(idx.length * 0.4)));
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      out.push(...idx.slice(0, crack));
    }
    return out.sort((a, b) => a - b);
  }

  endQuestion(now) {
    const q = this.question;
    const n = q.options.length;
    const duration = Math.max(1, (q.time || this.settings.defaultTime) * 1000);
    const active = this.activePlayers().filter((p) => !p.falling);
    const wrong = [];
    for (let i = 0; i < n; i++) if (i !== q.correct) wrong.push(i);
    const counts = new Array(n).fill(0);
    const gains = {};
    const losers = [];
    const subs = subTiles(n);
    const cracked = new Set(this.cracked);
    const muro = this.arena === 'muro';
    const door = doorCenters(n)[q.correct];
    const piso = this.arena === 'piso';
    for (const p of active) {
      const k = piso ? subIndexAt(p.x, p.z, n) : -1;
      const t = piso ? subs[k].q : this.zoneOf(p, n);
      if (t >= 0) counts[t]++;
      const safe = muro ? Math.abs(p.x - door) <= MURO.doorW / 2 - PLAYER_RADIUS * 0.6 : piso ? t === q.correct && !cracked.has(k) : t === q.correct;
      if (safe) {
        const elapsed = clamp((p.tileSince - this.qStart) / duration, 0, 1);
        const speed = Math.round(50 * (1 - elapsed));
        p.streak++;
        const streakBonus = Math.min(50, (p.streak - 1) * 10);
        p.lastGain = 100 + speed + streakBonus;
        p.score += p.lastGain;
      } else {
        p.streak = 0;
        p.lastGain = 0;
        losers.push(p);
      }
      gains[p.id] = p.lastGain;
    }
    // "Último en pie": si todos fallan nadie queda eliminado en esa ronda
    const eliminate = this.settings.mode === 'ultimo' && losers.length < active.length;
    for (const p of losers) {
      if (!muro) p.fallAt = now + FALL_DELAY_MS; // en el muro, el muro los empuja al abismo
      if (eliminate) p.eliminateAfter = true;
    }
    const holes = [];
    // holes: lo que se cae (losas, zonas del cuadro o plataformas de la lava)
    if (piso) subs.forEach((s, k) => { if (s.q !== q.correct || cracked.has(k)) holes.push(k); });
    if (this.arena === 'cuadro') for (let i = 0; i < n; i++) if (i !== q.correct) holes.push(i);
    if (this.arena === 'lava') lavaLayout(n).forEach((pl, i) => { if (pl.q !== q.correct) holes.push(i); });
    this.reveal = { correct: q.correct, wrong, holes, counts, gains, explanation: q.explanation, at: now };
    this.setPhase('reveal', now + REVEAL_MS);
  }

  toResults(now) {
    for (const p of this.players.values()) {
      if (p.eliminateAfter) { p.eliminated = true; p.eliminateAfter = false; }
    }
    this.setPhase('results', now + RESULTS_MS);
  }

  afterResults(now) {
    // se reconstruye la plataforma y reaparece quien cayó
    const list = [...this.players.values()].filter((p) => p.inArena && !p.eliminated);
    const next = this.questions[this.qIndex + 1];
    // si la siguiente pregunta usa otro escenario, todo el grupo pasa al nuevo
    if (!(next && this.setArena(this.gameFor(next)))) list.forEach((p, i) => { if (p.falling || p.hidden) this.spawn(p, i, list.length); });
    const remaining = list.length;
    const total = [...this.players.values()].filter((p) => p.inArena).length;
    if (this.qIndex >= this.questions.length - 1 || (this.settings.mode === 'ultimo' && total > 1 && remaining <= 1)) {
      return this.toPodium(now);
    }
    this.setPhase('waiting', this.settings.autoNext ? now + AUTO_NEXT_MS : 0);
  }

  toPodium(now) {
    for (const p of this.players.values()) {
      if (p.inArena && (p.falling || p.hidden || p.eliminated)) {
        p.eliminated = false;
      }
    }
    const list = [...this.players.values()].filter((p) => p.inArena);
    list.forEach((p, i) => this.spawn(p, i, list.length));
    this.reveal = null;
    this.setPhase('podium', 0);
  }

  // ---------- simulación ----------
  tick(dt, now) {
    // fin de fases con tiempo
    if (this.phaseEndsAt && now >= this.phaseEndsAt) {
      switch (this.phase) {
        case 'starting':
          this.arena = this.gameFor(this.questions[0]);
          if (this.arena === 'cuadro') this.layoutCuadro();
          [...this.players.values()].forEach((p, i, arr) => { p.customUntil = 0; this.spawn(p, i, arr.length); });
          this.setPhase('waiting', this.settings.autoNext ? now + AUTO_NEXT_MS : 0);
          break;
        case 'waiting': this.startQuestion(now); break;
        case 'question': this.endQuestion(now); break;
        case 'reveal': this.toResults(now); break;
        case 'results': this.afterResults(now); break;
      }
    }

    // quienes entraron tarde aparecen cuando acaba su tiempo de personalizar
    if (this.phase !== 'lobby' && this.phase !== 'starting') {
      const arena = [...this.players.values()];
      for (const p of arena) {
        if (!p.inArena && p.customUntil && now >= p.customUntil) {
          p.customUntil = 0;
          this.spawn(p, Math.floor(Math.random() * 8), 8);
          this.dirty = true;
        }
      }
    }

    // limpiar desconectados viejos
    for (const p of this.players.values()) {
      if (!p.connected && now - p.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.players.delete(p.id);
        this.dirty = true;
      }
    }

    // quien cayó a la lava regresa a la isla mientras la ronda siga
    if (this.arena === 'lava' && (this.phase === 'waiting' || this.phase === 'question')) {
      for (const p of this.players.values()) {
        if (p.hidden && p.respawnAt && now >= p.respawnAt && !p.eliminated) { this.spawn(p, Math.floor(Math.random() * 9), 9); this.dirty = true; }
      }
    }

    if (this.phase === 'lobby' || this.phase === 'starting') return;
    this.simulate(dt, now);
  }

  holesAt(now) {
    // losas que ya cayeron (durante la revelación)
    if (this.arena === 'muro' || this.phase !== 'reveal' || !this.reveal || now < this.reveal.at + FALL_DELAY_MS) return null;
    return this.reveal.holes;
  }

  sweeperActive() {
    return this.arena === 'piso' && this.settings.obstacles && (this.phase === 'waiting' || this.phase === 'question');
  }

  updateWall(now) {
    if (this.arena !== 'muro') return;
    if (this.phase === 'question' && this.question) {
      const dur = (this.question.time || this.settings.defaultTime) * 1000;
      const k = clamp((now - this.qStart) / dur, 0, 1);
      this.wallZ = MURO.startZ + (MURO.stopZ - MURO.startZ) * k;
    } else if (this.phase === 'reveal' && this.reveal) {
      this.wallZ = Math.min(MURO.zBack + 2.5, MURO.stopZ + (MURO.sweepSpeed * (now - this.reveal.at)) / 1000);
    } else {
      this.wallZ = MURO.startZ;
    }
  }

  // El muro: sólido salvo la puerta correcta cuando se revela la respuesta
  wallHits(p) {
    if (this.phase !== 'question' && this.phase !== 'reveal') return;
    if (p.y > MURO.wallHeight) return;
    const wz = this.wallZ, half = MURO.wallHalf + PLAYER_RADIUS;
    const dz = p.z - wz;
    if (Math.abs(dz) >= half) return;
    if (this.phase === 'reveal' && this.reveal) {
      const n = this.question.options.length;
      const c = doorCenters(n)[this.reveal.correct];
      if (Math.abs(p.x - c) <= MURO.doorW / 2 - PLAYER_RADIUS) return; // pasa por la puerta abierta
      // si roza el marco de la puerta correcta, lo acomoda hacia adentro
      if (Math.abs(p.x - c) < MURO.doorW / 2 + PLAYER_RADIUS && dz > -0.1) {
        p.x = c + Math.sign(p.x - c) * (MURO.doorW / 2 - PLAYER_RADIUS - 0.01);
        return;
      }
    }
    if (dz >= 0) {
      p.z = wz + half;
      if (this.phase === 'reveal') { p.kz = Math.max(p.kz, 2.5); p.hasTarget = false; }
    } else p.z = wz - half;
  }

  // Choques con el poste, la barra giratoria y los resortes
  obstacleHits(p, now) {
    const R = PLAYER_RADIUS;
    for (const o of POSTS) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 0.001;
      if (d < o.r + R) { p.x = o.x + (dx / d) * (o.r + R); p.z = o.z + (dz / d) * (o.r + R); }
    }
    if (this.sweeperActive() && p.y < SWEEPER.top) {
      const ux = Math.cos(this.sweepA), uz = Math.sin(this.sweepA);
      const vx = -uz, vz = ux; // hacia donde avanza la barra
      const t = p.x * ux + p.z * uz;
      const side = p.x * vx + p.z * vz;
      const reach = SWEEPER.radius + R;
      if (t > 0.3 && t < SWEEPER.length + R && Math.abs(side) < reach) {
        const dir = side >= 0 ? 1 : -1;
        p.x = ux * t + vx * reach * dir;
        p.z = uz * t + vz * reach * dir;
        if (dir > 0) {
          const push = SWEEPER.speed * t + 4.5;
          p.kx = vx * push; p.kz = vz * push;
          if (p.vy <= 0) p.vy = 3.5;
          p.hasTarget = false;
          if (!p.sweptAt || now - p.sweptAt > 800) { p.sweptAt = now; this.events.push({ k: 'sweep', b: p.id }); }
        }
      }
    }
    BUMPERS.forEach((b, i) => {
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 0.001;
      if (d < b.r + R && p.y < 0.35) {
        const ux = dx / d, uz = dz / d;
        p.x = b.x + ux * (b.r + R); p.z = b.z + uz * (b.r + R);
        p.kx = ux * BUMPER_FORCE; p.kz = uz * BUMPER_FORCE;
        p.vy = 7.5;
        p.hasTarget = false;
        this.events.push({ k: 'bump', i, b: p.id });
      }
    });
  }

  // ¿Hay piso firme en x,z?
  floorAt(x, z, n, holes) {
    if (this.arena === 'muro') return true;
    if (this.arena === 'lava') {
      const L = lavaLayout(n);
      return platformAt(x, z, L, holes ? new Set(holes) : null) >= 0;
    }
    if (!holes) return true;
    if (this.arena === 'cuadro') return !holes.includes(tileAt(x, z, n, this.cuadro.half));
    return !holes.includes(subIndexAt(x, z, n));
  }

  simulate(dt, now) {
    const n = this.question ? this.question.options.length : 4;
    if (this.sweeperActive()) this.sweepA = (this.sweepA + SWEEPER.speed * dt) % (Math.PI * 2);
    this.updateWall(now);
    const muro = this.arena === 'muro';
    const holes = this.holesAt(now);
    const lim = ARENA_HALF - PLAYER_RADIUS;
    const bodies = [];

    for (const p of this.players.values()) {
      if (!p.inArena || p.eliminated || p.hidden) continue;

      if (p.fallAt && now >= p.fallAt && !p.falling) { p.falling = true; p.fallAt = 0; p.vy = 0; this.dirty = true; }

      if (p.falling) {
        p.vy -= GRAVITY * dt;
        p.y += p.vy * dt;
        p.x += p.kx * dt; p.z += p.kz * dt;
        // en la lava se quema enseguida y vuelve a la isla si la ronda sigue
        if (this.arena === 'lava' && p.y < LAVA.level - 0.2) { p.hidden = true; p.respawnAt = now + 1400; this.dirty = true; }
        if (p.y < -25) p.hidden = true;
        continue;
      }

      // dirección de movimiento: joystick/teclado o punto tocado
      let dx = 0, dz = 0;
      const stick = Math.hypot(p.mx, p.mz);
      if (stick > 0.15) { dx = p.mx; dz = p.mz; }
      else if (p.hasTarget) {
        const ex = p.tx - p.x, ez = p.tz - p.z;
        const d = Math.hypot(ex, ez);
        if (d < 0.2) p.hasTarget = false;
        else { const s = Math.min(1, d * 1.5); dx = (ex / d) * s; dz = (ez / d) * s; }
      }
      if (!p.connected) { dx = 0; dz = 0; }
      p.moving = Math.hypot(dx, dz) > 0.05;
      if (p.moving) p.ry = Math.atan2(dx, dz);

      // saltar
      const grounded = p.y <= 0.001 && p.vy <= 0;
      if (p.wantJump) { if (grounded) p.vy = JUMP_SPEED; p.wantJump = false; }

      p.x += (dx * MOVE_SPEED + p.kx) * dt;
      p.z += (dz * MOVE_SPEED + p.kz) * dt;
      const decay = Math.exp(-KNOCK_FRICTION * dt);
      p.kx *= decay; p.kz *= decay;

      // ¿hay piso debajo?
      const overHole = !this.floorAt(p.x, p.z, n, holes);
      if (p.y > 0 || p.vy > 0 || overHole) {
        const prevY = p.y;
        p.vy -= GRAVITY * dt;
        p.y += p.vy * dt;
        // aterriza si venía de arriba; si ya bajó de la orilla, de un hueco no se sale caminando
        if (!overHole && p.y <= 0 && prevY > -0.25) { p.y = 0; p.vy = 0; }
        if (p.y < -0.6) {
          p.falling = true; this.dirty = true;
          if (this.arena === 'lava') this.events.push({ k: 'burn', b: p.id });
        }
      }

      if (muro) {
        this.wallHits(p);
        p.x = clamp(p.x, -MURO.halfW + PLAYER_RADIUS, MURO.halfW - PLAYER_RADIUS);
        if (p.z < MURO.zFront + PLAYER_RADIUS) p.z = MURO.zFront + PLAYER_RADIUS;
        if (p.z > MURO.zBack + 0.2) { p.falling = true; p.vy = Math.min(p.vy, 0); p.kz = Math.max(p.kz, 2); this.dirty = true; this.events.push({ k: 'fall', b: p.id }); }
      } else if (this.arena === 'cuadro') {
        const L = this.cuadro.half - PLAYER_RADIUS;
        p.x = clamp(p.x, -L, L); p.z = clamp(p.z, -L, L);
        if (p.y < CUADRO_WALL.height) this.wallSolve(p);
      } else if (this.arena === 'lava') {
        const L = LAVA.half - PLAYER_RADIUS;
        p.x = clamp(p.x, -L, L); p.z = clamp(p.z, -L, L);
      } else {
        if (this.settings.obstacles && !overHole) this.obstacleHits(p, now);
        // paredes invisibles en la orilla
        p.x = clamp(p.x, -lim, lim);
        p.z = clamp(p.z, -lim, lim);
      }

      // empujar
      if (p.wantPush) {
        p.wantPush = false;
        if (this.settings.push && now - p.lastPushAt >= PUSH_COOLDOWN_MS) {
          p.lastPushAt = now;
          p.pushUntil = now + 350;
          const fx = Math.sin(p.ry), fz = Math.cos(p.ry);
          for (const o of this.players.values()) {
            if (o === p || !o.inArena || o.eliminated || o.hidden || o.falling) continue;
            const ox = o.x - p.x, oz = o.z - p.z;
            const d = Math.hypot(ox, oz);
            if (d > PUSH_RANGE || Math.abs(o.y - p.y) > 1.5) continue;
            const ux = d > 0.01 ? ox / d : fx, uz = d > 0.01 ? oz / d : fz;
            const facing = ux * fx + uz * fz;
            if (facing < 0.2 && d > 0.95) continue; // hay que mirar hacia quien empujas
            const s = PUSH_STRENGTH * (1 - (d / PUSH_RANGE) * 0.4);
            o.kx += ux * s; o.kz += uz * s;
            if (o.y <= 0.001) o.vy = Math.max(o.vy, 3.2);
            o.hasTarget = false;
            this.events.push({ k: 'push', a: p.id, b: o.id });
          }
        }
      }

      // losa actual (para el bono de rapidez)
      if (this.phase === 'question') {
        const tile = this.zoneOf(p, n);
        if (tile !== p.tile) { p.tile = tile; p.tileSince = now; }
      }
      bodies.push(p);
    }

    // colisiones entre participantes (círculos): se separan y quien camina empuja al otro
    const R2 = PLAYER_RADIUS * 2;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (Math.abs(a.y - b.y) > 1.3) continue;
          let dx = b.x - a.x, dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          if (d >= R2) continue;
          if (d < 0.0001) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz); }
          const overlap = (R2 - d) / 2;
          const ux = dx / d, uz = dz / d;
          // quien no se mueve cede un poco más, así se siente el empujón al caminar contra alguien
          const wa = a.moving && !b.moving ? 0.3 : !a.moving && b.moving ? 0.7 : 0.5;
          a.x -= ux * overlap * 2 * wa; a.z -= uz * overlap * 2 * wa;
          b.x += ux * overlap * 2 * (1 - wa); b.z += uz * overlap * 2 * (1 - wa);
        }
      }
      for (const p of bodies) {
        if (muro) { p.x = clamp(p.x, -MURO.halfW + PLAYER_RADIUS, MURO.halfW - PLAYER_RADIUS); if (!p.falling) this.wallHits(p); }
        else { p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim); }
      }
    }
  }

  // ---------- estado para los clientes ----------
  snapshot(now) {
    const list = [];
    for (const p of this.players.values()) {
      if (!p.inArena || p.eliminated || p.hidden) continue;
      let a = 0;
      if (p.moving) a |= 1;
      if (p.y > 0.05) a |= 2;
      if (p.pushUntil > now) a |= 4;
      if (p.falling) a |= 8;
      if (!p.connected) a |= 16;
      if (p.emoteUntil > now) a |= (p.emote + 1) << 5;
      list.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.ry), a]);
    }
    const ev = this.events;
    this.events = [];
    return { t: 's', n: now, p: list, sw: r2(this.sweepA), wz: this.arena === 'muro' ? r2(this.wallZ) : undefined, ev: ev.length ? ev : undefined };
  }

  publicQuestion() {
    const q = this.question;
    if (!q || !['question', 'reveal', 'results'].includes(this.phase)) return null;
    return { text: q.text, options: q.options, time: q.time || this.settings.defaultTime, cracked: this.cracked };
  }

  info(now, forHost) {
    const players = [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, look: p.look, score: p.score, gain: p.lastGain, streak: p.streak,
      connected: p.connected, ready: p.ready, inArena: p.inArena, eliminated: p.eliminated,
      cust: p.customUntil > now ? p.customUntil : 0,
    }));
    const base = {
      t: 'room', now, code: this.code, phase: this.phase, endsAt: this.phaseEndsAt,
      qIndex: this.qIndex, qTotal: this.questions.length, question: this.publicQuestion(),
      reveal: this.phase === 'reveal' || this.phase === 'results' ? this.reveal : null,
      players, settings: this.settings, locked: this.locked, arena: this.arena,
      cuadro: this.arena === 'cuadro' ? this.cuadro : undefined,
    };
    if (forHost) {
      base.questions = this.questions;
      if (this.phase === 'question' && this.question) {
        const n = this.question.options.length;
        const counts = new Array(n).fill(0);
        for (const p of this.activePlayers()) if (!p.falling) { const z = this.zoneOf(p, n); if (z >= 0) counts[z]++; }
        base.cracked = this.cracked;
        base.live = counts;
      }
    }
    return base;
  }

  flushInfo(now) {
    // durante la pregunta el anfitrión ve en vivo cuántos hay en cada losa
    if (this.phase === 'question' && now - this.lastCountsAt > 500) {
      this.lastCountsAt = now;
      if (this.host) this.send(this.host, this.info(now, true));
    }
    if (!this.dirty || now - this.lastInfoAt < 150) return;
    this.dirty = false;
    this.lastInfoAt = now;
    const msg = JSON.stringify(this.info(now, false));
    for (const p of this.players.values()) if (p.ws && p.ws.readyState === 1) p.ws.send(msg);
    if (this.host) this.send(this.host, this.info(now, true));
  }
}

// ---------- registro de salas ----------
const CONS = 'BCDFGJKLMNPRSTVZ';
const VOW = 'AEIOU';
const BAD_CODES = ['PUTO', 'PUTA', 'CACA', 'CULO', 'PENE', 'MOCO', 'PEDO', 'NACO', 'NACA', 'JOTO', 'COJE', 'MAMA', 'MECO'];

export class Lobby {
  constructor() { this.rooms = new Map(); }

  newCode() {
    for (let i = 0; i < 500; i++) {
      const c = CONS[Math.floor(Math.random() * CONS.length)] + VOW[Math.floor(Math.random() * 5)] + CONS[Math.floor(Math.random() * CONS.length)] + VOW[Math.floor(Math.random() * 5)];
      if (!this.rooms.has(c) && !BAD_CODES.includes(c)) return c;
    }
    return null;
  }

  create(questions, settings) {
    if (this.rooms.size >= 50) return null;
    const code = this.newCode();
    if (!code) return null;
    const room = new Room(code, questions, settings);
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    return typeof code === 'string' ? this.rooms.get(code.toUpperCase().trim()) : undefined;
  }

  tick(dt, now, sendSnapshots) {
    for (const [code, room] of this.rooms) {
      room.tick(dt, now);
      if (sendSnapshots && room.phase !== 'lobby' && room.phase !== 'starting') room.broadcast(room.snapshot(now));
      room.flushInfo(now);
      const anyone = (room.host && room.host.readyState === 1) || [...room.players.values()].some((p) => p.connected);
      if ((!anyone && now - room.lastActivity > 15 * 60 * 1000) || now - room.createdAt > 6 * 3600 * 1000) {
        room.broadcast({ t: 'closed' });
        this.rooms.delete(code);
      }
    }
  }
}
