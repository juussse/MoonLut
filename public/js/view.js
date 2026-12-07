import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { World } from './world.js';
import { Fx } from './fx.js';
import { ARENA_HALF, PLAYER_RADIUS, MOVE_SPEED, MURO, LAVA, CUADRO_WALL } from '/shared/constants.js';

const INTERP_DELAY = 140; // ms: se dibuja un poco en el pasado para que todo se vea suave
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export const isLowPower = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.hardwareConcurrency || 4) <= 4;

export class GameView {
  constructor(canvas, { net, spectator = false }) {
    this.canvas = canvas;
    this.net = net;
    this.spectator = spectator;
    this.low = isLowPower();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.low, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.low ? 1.25 : 1.75));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 300);
    this.camera.position.set(0, 16, 18);
    this.camera.lookAt(0, 0, 0);
    this.world = new World(this.scene, { lowPower: this.low });
    this.fx = new Fx(this.scene, this.low ? 160 : 320);
    this.world.onBubble = (x, y, z, big) => this.fx.burst(x, y, z, { count: big ? 14 : (this.low ? 2 : 4), color: ['#ffd84d', '#ff8a2a', '#ff5a1f'], speed: big ? 2.5 : 0.8, up: big ? 5 : 2.5, size: big ? 0.2 : 0.12, life: 0.8 });
    this.world.onTileFall = (x, z, cracked) => this.fx.burst(x, -0.2, z, { count: this.low ? 3 : 6, color: cracked ? ['#d9d4ee', '#1d1838'] : ['#ffffff', '#cfc9f5'], speed: 1.5, up: 2, size: 0.22, life: 0.9 });
    this.avatars = new Map(); // id → { av, buf: [], wasAir }
    this.players = new Map();
    this.myId = null;
    this.input = null;
    this.pred = { active: false, x: 0, z: 0, cx: 0, cz: 0, hist: [] };
    this.camTarget = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.objBuf = []; // ángulo de la barra y posición del muro
    this.shakeAmt = 0;
    this.onEvent = null;
    this.last = performance.now();
    this.running = true;
    this.fps = { frames: 0, t: 0 };
    this.orbit = 0;

    this.tapMark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 4), new THREE.MeshBasicMaterial({ color: '#ffd84d', transparent: true, opacity: 0.95, depthWrite: false }));
    this.tapMark.rotation.x = -Math.PI / 2;
    this.tapMark.visible = false;
    this.scene.add(this.tapMark);

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 64 : 50;
    this.camera.updateProjectionMatrix();
  }

  setMyId(id) { this.myId = id; }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  get game() { return this.room?.arena || this.room?.settings?.game || 'piso'; }

  onRoom(room) {
    const prevPhase = this.room?.phase;
    this.room = room;
    const ids = new Set();
    const leader = [...room.players].filter((p) => p.score > 0).sort((a, b) => b.score - a.score)[0];
    for (const p of room.players) {
      ids.add(p.id);
      this.players.set(p.id, p);
      const e = this.avatars.get(p.id);
      if (e) { e.av.setLook(p.look); e.av.setName(p.name); e.av.setLeader(!!leader && leader.id === p.id); }
    }
    for (const id of [...this.players.keys()]) if (!ids.has(id)) this.players.delete(id);
    for (const [id, e] of this.avatars) if (!ids.has(id)) { e.av.dispose(); this.avatars.delete(id); }

    this.world.setGame(this.game);
    this.world.setObstacles(!!room.settings.obstacles);
    const q = room.question;
    if (q && ['question', 'reveal'].includes(room.phase)) {
      this.world.setQuestion(q.options.length, q.options, q.cracked || [], room.cuadro);
      if (room.phase === 'reveal' && room.reveal) {
        const at = room.reveal.at - this.net.offset + (this.game === 'muro' ? 0 : 1000);
        this.world.revealAnswer(room.reveal.correct, room.reveal.holes, at);
        if (prevPhase !== 'reveal') this.celebrate(room.reveal);
      }
    } else {
      this.world.setQuestion(q && room.phase === 'results' ? q.options.length : 4, null, [], room.cuadro);
    }
  }

  // chispas doradas sobre quienes acertaron
  celebrate(reveal) {
    for (const [id, gain] of Object.entries(reveal.gains || {})) {
      if (!(gain > 0)) continue;
      const p = this.posOf(Number(id));
      if (p) this.fx.burst(p.x, p.y + 2.2, p.z, { count: this.low ? 8 : 16, color: ['#ffd84d', '#fff4c2', '#ffffff'], speed: 2.2, up: 4, size: 0.14, life: 1, gravity: 6 });
    }
  }

  ensureAvatar(id) {
    let e = this.avatars.get(id);
    if (e) return e;
    const p = this.players.get(id);
    const av = new Avatar(p?.look || { skin: 0, shirt: 0, pants: 0, hat: 0, hatColor: 0, face: 0 }, p?.name || '', id === this.myId);
    this.scene.add(av.root);
    e = { av, buf: [], wasAir: true };
    this.avatars.set(id, e);
    return e;
  }

  onSnapshot(s) {
    const present = new Set();
    for (const [id, x, y, z, ry, a] of s.p) {
      present.add(id);
      const e = this.ensureAvatar(id);
      e.buf.push({ n: s.n, x, y, z, ry, a });
      if (e.buf.length > 30) e.buf.shift();
      if (id === this.myId) this.reconcile(s.n, x, z, a);
    }
    for (const [id, e] of this.avatars) {
      if (!present.has(id)) { e.av.root.visible = false; e.buf.length = 0; if (id === this.myId) this.pred.active = false; }
    }
    this.objBuf.push({ n: s.n, sw: s.sw || 0, wz: s.wz ?? MURO.startZ });
    if (this.objBuf.length > 20) this.objBuf.shift();
    if (s.ev) for (const ev of s.ev) this.handleEvent(ev);
  }

  posOf(id) {
    const e = this.avatars.get(id);
    return e && e.av.root.visible ? e.av.root.position : null;
  }

  handleEvent(ev) {
    const me = this.myId;
    if (ev.k === 'push') {
      const p = this.posOf(ev.b);
      if (p) this.fx.burst(p.x, p.y + 1, p.z, { count: 10, color: ['#ff9ec7', '#ffffff'], speed: 3.5, up: 2, size: 0.12, life: 0.5 });
      if (ev.b === me) this.shake(0.35);
      if (ev.a === me) this.shake(0.12);
    } else if (ev.k === 'bump') {
      this.world.bump(ev.i);
      const p = this.posOf(ev.b);
      if (p) this.fx.burst(p.x, 0.3, p.z, { count: 12, color: ['#ff5fa2', '#ffd84d'], speed: 3, up: 5, size: 0.13, life: 0.7 });
      if (ev.b === me) this.shake(0.25);
    } else if (ev.k === 'sweep') {
      const p = this.posOf(ev.b);
      if (p) this.fx.burst(p.x, p.y + 0.6, p.z, { count: 10, color: ['#ffd84d', '#1d1838'], speed: 3, up: 3, size: 0.13, life: 0.5 });
      if (ev.b === me) this.shake(0.4);
    } else if (ev.k === 'fall' && ev.b === me) {
      this.shake(0.3);
    } else if (ev.k === 'burn') {
      const p = this.posOf(ev.b);
      if (p) this.fx.burst(p.x, LAVA.level + 0.2, p.z, { count: 16, color: ['#ffd84d', '#ff5a1f', '#2b2363'], speed: 2.5, up: 5, size: 0.16, life: 0.8 });
      if (ev.b === me) this.shake(0.45);
    }
    this.onEvent?.(ev);
  }

  reconcile(n, x, z, a) {
    const P = this.pred;
    if ((a & 8) || (a & 16)) { P.active = false; return; }
    if (!P.active) { P.active = true; P.x = x; P.z = z; P.cx = 0; P.cz = 0; P.hist = []; return; }
    const t = n - this.net.offset - this.net.rtt / 2;
    let best = null;
    for (const h of P.hist) if (!best || Math.abs(h.t - t) < Math.abs(best.t - t)) best = h;
    if (!best) return;
    const ex = x - best.x, ez = z - best.z;
    if (Math.hypot(ex, ez) > 3) { P.x = x; P.z = z; P.cx = 0; P.cz = 0; P.hist = []; return; }
    P.cx += ex; P.cz += ez;
    for (const h of P.hist) { h.x += ex; h.z += ez; }
  }

  sample(buf, t) {
    if (!buf.length) return null;
    if (t <= buf[0].n) return buf[0];
    for (let i = buf.length - 1; i > 0; i--) {
      const A = buf[i - 1], B = buf[i];
      if (t >= A.n && t <= B.n) return { A, B, k: (t - A.n) / Math.max(1, B.n - A.n) };
    }
    return buf[buf.length - 1];
  }

  samplePlayer(e, t) {
    const r = this.sample(e.buf, t);
    if (!r || !r.A) return r;
    const { A, B, k } = r;
    return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k, ry: lerpAngle(A.ry, B.ry, k), a: B.a };
  }

  bounds() {
    if (this.game === 'cuadro') { const l = (this.room?.cuadro?.half || 4) - PLAYER_RADIUS; return { x0: -l, x1: l, z0: -l, z1: l }; }
    if (this.game === 'lava') { const l = LAVA.half - PLAYER_RADIUS; return { x0: -l, x1: l, z0: -l, z1: l }; }
    if (this.game === 'muro') return { x0: -MURO.halfW + PLAYER_RADIUS, x1: MURO.halfW - PLAYER_RADIUS, z0: MURO.zFront + PLAYER_RADIUS, z1: MURO.zBack + 3 };
    const l = ARENA_HALF - PLAYER_RADIUS;
    return { x0: -l, x1: l, z0: -l, z1: l };
  }

  predict(dt) {
    const P = this.pred;
    if (!P.active || !this.input || this.spectator) return;
    const inp = this.input;
    let dx = 0, dz = 0;
    if (Math.hypot(inp.mx, inp.mz) > 0.15) { dx = inp.mx; dz = inp.mz; }
    else if (inp.tg) {
      const ex = inp.tg[0] - P.x, ez = inp.tg[1] - P.z, d = Math.hypot(ex, ez);
      if (d > 0.2) { const s = Math.min(1, d * 1.5); dx = (ex / d) * s; dz = (ez / d) * s; }
    }
    P.moving = Math.hypot(dx, dz) > 0.05;
    if (P.moving) P.ry = Math.atan2(dx, dz);
    P.x += dx * MOVE_SPEED * dt;
    P.z += dz * MOVE_SPEED * dt;
    const k = Math.min(1, dt * 8);
    P.x += P.cx * k; P.z += P.cz * k;
    P.cx -= P.cx * k; P.cz -= P.cz * k;
    for (const [id, e] of this.avatars) {
      if (id === this.myId || !e.av.root.visible) continue;
      const o = e.av.root.position;
      const ox = P.x - o.x, oz = P.z - o.z, d = Math.hypot(ox, oz);
      const min = PLAYER_RADIUS * 2 * 0.95;
      if (d < min && d > 0.001 && Math.abs(o.y - (this.myY || 0)) < 1.3) { P.x += (ox / d) * (min - d); P.z += (oz / d) * (min - d); }
    }
    const b = this.bounds();
    P.x = clamp(P.x, b.x0, b.x1); P.z = clamp(P.z, b.z0, b.z1);
    // paredes del cuadro
    if (this.game === 'cuadro' && (this.myY || 0) < CUADRO_WALL.height) {
      for (const w of this.room?.cuadro?.walls || []) {
        const cx = clamp(P.x, w.x - w.hw, w.x + w.hw), cz = clamp(P.z, w.z - w.hd, w.z + w.hd);
        const dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz);
        if (d < PLAYER_RADIUS && d > 1e-4) { P.x = cx + (dx / d) * PLAYER_RADIUS; P.z = cz + (dz / d) * PLAYER_RADIUS; }
      }
    }
    const now = Date.now();
    P.hist.push({ t: now, x: P.x, z: P.z });
    while (P.hist.length && now - P.hist[0].t > 1500) P.hist.shift();
  }

  pickGround(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const hit = this.raycaster.intersectObject(this.world.ground)[0];
    if (!hit) return null;
    this.tapMark.position.set(hit.point.x, 0.04, hit.point.z);
    this.tapMark.visible = true;
    this.tapMark.userData.t = 0;
    return [Math.round(hit.point.x * 100) / 100, Math.round(hit.point.z * 100) / 100];
  }

  myPosition() {
    const e = this.avatars.get(this.myId);
    return e && e.av.root.visible ? e.av.root.position : null;
  }

  loop(t) {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (document.hidden) return;

    this.predict(dt);
    const renderT = this.net.serverNow() - INTERP_DELAY;

    const o = this.sample(this.objBuf, renderT);
    if (o) {
      if (o.A) {
        this.world.setSweeper(lerpAngle(o.A.sw, o.B.sw, o.k));
        this.world.setWall(o.A.wz + (o.B.wz - o.A.wz) * o.k);
      } else { this.world.setSweeper(o.sw); this.world.setWall(o.wz); }
    }

    for (const [id, e] of this.avatars) {
      const s = this.samplePlayer(e, renderT);
      if (!s) { e.av.root.visible = false; continue; }
      e.av.root.visible = true;
      const isMe = id === this.myId && !this.spectator;
      let a = s.a;
      if (isMe && this.pred.active) {
        e.av.root.position.set(this.pred.x, s.y, this.pred.z);
        this.myY = s.y;
        if (this.pred.moving) { a |= 1; e.av.body.rotation.y = lerpAngle(e.av.body.rotation.y, this.pred.ry, Math.min(1, dt * 14)); }
        else a &= ~1;
      } else {
        e.av.root.position.set(s.x, s.y, s.z);
        e.av.body.rotation.y = lerpAngle(e.av.body.rotation.y, s.ry, Math.min(1, dt * 12));
      }
      const air = !!(s.a & 2);
      if (e.wasAir && !air && !(s.a & 8)) {
        e.av.land();
        const p = e.av.root.position;
        this.fx.burst(p.x, 0.05, p.z, { count: this.low ? 4 : 8, color: ['#ffffff', '#e5e1ff'], speed: 1.8, up: 0.8, size: 0.1, life: 0.45, gravity: 2 });
      }
      e.wasAir = air;
      e.av.setGhost(!!(s.a & 16));
      e.av.update(dt, a);
    }

    this.world.update(dt, Date.now());
    this.fx.update(dt);

    if (this.tapMark.visible) {
      this.tapMark.userData.t += dt;
      const k = this.tapMark.userData.t;
      this.tapMark.rotation.z += dt * 3;
      this.tapMark.scale.setScalar(1 + Math.sin(k * 8) * 0.12);
      if (!this.input?.tg || k > 6) this.tapMark.visible = false;
    }

    this.updateCamera(dt, t);
    this.renderer.render(this.scene, this.camera);

    this.fps.frames++; this.fps.t += dt;
    if (this.fps.t > 2) {
      const f = this.fps.frames / this.fps.t;
      if (f < 28 && this.renderer.getPixelRatio() > 0.75) { this.renderer.setPixelRatio(Math.max(0.75, this.renderer.getPixelRatio() - 0.25)); this.resize(); }
      this.fps.frames = 0; this.fps.t = 0;
    }
  }

  updateCamera(dt, t) {
    const me = this.spectator ? null : this.myPosition();
    const portrait = this.camera.aspect < 0.8;
    const muro = this.game === 'muro';
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (!this.myId && !this.spectator) {
      // pantalla de inicio: la cámara gira despacio alrededor de la plataforma
      this.orbit += dt * 0.12;
      look.set(0, 0, 0);
      desired.set(Math.sin(this.orbit) * 24, 14, Math.cos(this.orbit) * 24);
    } else if (me && this.game === 'cuadro') {
      const H = this.room?.cuadro?.half || 4;
      look.set(me.x * 0.35, 0.4, me.z * 0.35 + 0.3);
      desired.set(look.x, portrait ? 10 + H * 2.6 : 7 + H * 1.5, look.z + (portrait ? 7 + H * 1.8 : 6 + H * 1.4));
    } else if (me) {
      if (muro) {
        look.set(me.x * 0.35, 0.8, me.z - 4);
        desired.set(look.x, portrait ? 20 : 11, me.z + (portrait ? 15 : 11));
      } else {
        const f = portrait ? 0.25 : 0.5;
        look.set(me.x * f, 0.5, me.z * f + (portrait ? 1.2 : 0.4));
        desired.set(look.x, portrait ? 29 : 15, look.z + (portrait ? 18 : 15));
      }
    } else if (this.game === 'cuadro') {
      const H = this.room?.cuadro?.half || 4;
      look.set(0, 0, 0.3);
      desired.set(0, portrait ? 12 + H * 2.8 : 8 + H * 1.9, portrait ? 8 + H * 2 : 7 + H * 1.8);
    } else if (muro) {
      look.set(0, 0.5, -1);
      desired.set(0, portrait ? 32 : 19, portrait ? 24 : 18);
    } else {
      look.set(0, 0, 0.5);
      desired.set(Math.sin((t / 1000) * 0.08) * 2, portrait ? 31 : 20, portrait ? 23 : 20);
    }
    const k = Math.min(1, dt * 3);
    this.camera.position.lerp(desired, k);
    this.camTarget.lerp(look, k);
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-dt * 7);
    }
    this.camera.lookAt(this.camTarget);
  }
}
