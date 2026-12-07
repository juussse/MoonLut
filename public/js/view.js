import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { World } from './world.js';
import { ARENA_HALF, PLAYER_RADIUS, MOVE_SPEED } from '/shared/constants.js';

const INTERP_DELAY = 140; // ms: se dibuja un poquito en el pasado para que el movimiento se vea suave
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
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 300);
    this.camera.position.set(0, 15, 17);
    this.camera.lookAt(0, 0, 0);
    this.world = new World(this.scene, { lowPower: this.low });
    this.avatars = new Map(); // id → { av, buf: [], seen }
    this.players = new Map(); // id → datos del cuarto (nombre, look, ...)
    this.myId = null;
    this.input = null; // lo asigna Controls
    this.pred = { active: false, x: 0, z: 0, cx: 0, cz: 0, hist: [] };
    this.camTarget = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.markers = [];
    this.last = performance.now();
    this.running = true;
    this.fps = { frames: 0, t: 0, lowCount: 0 };

    // marca del punto tocado
    this.tapMark = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 24), new THREE.MeshBasicMaterial({ color: '#fff4c2', transparent: true, opacity: 0.9, depthWrite: false }));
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
    // en pantallas verticales (celular) se aleja la cámara para ver toda la plataforma
    this.camera.fov = w / h < 0.8 ? 64 : 55;
    this.camera.updateProjectionMatrix();
  }

  setMyId(id) { this.myId = id; }

  onRoom(room) {
    this.room = room;
    const ids = new Set();
    for (const p of room.players) {
      ids.add(p.id);
      this.players.set(p.id, p);
      const e = this.avatars.get(p.id);
      if (e) { e.av.setLook(p.look); e.av.setName(p.name); }
    }
    for (const id of [...this.players.keys()]) if (!ids.has(id)) this.players.delete(id);
    for (const [id, e] of this.avatars) if (!ids.has(id)) { e.av.dispose(); this.avatars.delete(id); }

    const q = room.question;
    if (q && ['question', 'reveal', 'results'].includes(room.phase)) {
      // en "results" la plataforma vuelve a armarse
      if (room.phase === 'results') this.world.setTiles(q.options.length, null);
      else this.world.setTiles(q.options.length, q.options);
      if (room.phase === 'reveal' && room.reveal) {
        this.world.revealDrop(room.reveal.correct, room.reveal.wrong, room.reveal.at + 1000 - this.net.offset);
      }
    } else {
      this.world.setTiles(4, null);
    }
  }

  ensureAvatar(id) {
    let e = this.avatars.get(id);
    if (e) return e;
    const p = this.players.get(id);
    const av = new Avatar(p?.look || { skin: 0, shirt: 0, pants: 0, hat: 0, hatColor: 0, face: 0 }, p?.name || '', id === this.myId);
    this.scene.add(av.root);
    e = { av, buf: [], seen: 0 };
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
      e.seen = s.n;
      if (id === this.myId) this.reconcile(s.n, x, z, a);
    }
    for (const [id, e] of this.avatars) {
      if (!present.has(id)) { e.av.root.visible = false; e.buf.length = 0; if (id === this.myId) this.pred.active = false; }
    }
  }

  reconcile(n, x, z, a) {
    const P = this.pred;
    const blocked = (a & 8) || (a & 16);
    if (blocked) { P.active = false; return; }
    if (!P.active) { P.active = true; P.x = x; P.z = z; P.cx = 0; P.cz = 0; P.hist = []; return; }
    // comparo con dónde creía estar cuando el servidor procesó mis movimientos
    const t = n - this.net.offset - this.net.rtt / 2;
    let best = null;
    for (const h of P.hist) if (!best || Math.abs(h.t - t) < Math.abs(best.t - t)) best = h;
    if (!best) return;
    const ex = x - best.x, ez = z - best.z;
    if (Math.hypot(ex, ez) > 3) { P.x = x; P.z = z; P.cx = 0; P.cz = 0; P.hist = []; return; }
    P.cx += ex; P.cz += ez;
    for (const h of P.hist) { h.x += ex; h.z += ez; }
  }

  sample(e, t) {
    const b = e.buf;
    if (!b.length) return null;
    if (t <= b[0].n) return b[0];
    for (let i = b.length - 1; i > 0; i--) {
      const A = b[i - 1], B = b[i];
      if (t >= A.n && t <= B.n) {
        const k = (t - A.n) / Math.max(1, B.n - A.n);
        return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k, ry: lerpAngle(A.ry, B.ry, k), a: B.a };
      }
    }
    return b[b.length - 1];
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
    // corrección suave hacia lo que dice el servidor (empujones, choques)
    const k = Math.min(1, dt * 8);
    P.x += P.cx * k; P.z += P.cz * k;
    P.cx -= P.cx * k; P.cz -= P.cz * k;
    // no me meto dentro de otros personajes
    for (const [id, e] of this.avatars) {
      if (id === this.myId || !e.av.root.visible) continue;
      const o = e.av.root.position;
      const ox = P.x - o.x, oz = P.z - o.z, d = Math.hypot(ox, oz);
      const min = PLAYER_RADIUS * 2 * 0.95;
      if (d < min && d > 0.001 && Math.abs(o.y - (this.myY || 0)) < 1.3) { P.x += (ox / d) * (min - d); P.z += (oz / d) * (min - d); }
    }
    const lim = ARENA_HALF - PLAYER_RADIUS;
    P.x = clamp(P.x, -lim, lim); P.z = clamp(P.z, -lim, lim);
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
    this.tapMark.position.set(hit.point.x, 0.03, hit.point.z);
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
    for (const [id, e] of this.avatars) {
      const s = this.sample(e, renderT);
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
      e.av.setGhost(!!(s.a & 16));
      e.av.update(dt, a);
    }

    this.world.update(dt, Date.now());

    if (this.tapMark.visible) {
      this.tapMark.userData.t += dt;
      const k = this.tapMark.userData.t;
      this.tapMark.scale.setScalar(1 + Math.sin(k * 8) * 0.12);
      if (!this.input?.tg || k > 6) this.tapMark.visible = false;
    }

    // cámara
    const me = this.spectator ? null : this.myPosition();
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (me) {
      const portrait = this.camera.aspect < 0.8;
      // sigue al personaje pero sin perder de vista la plataforma
      // en celular vertical la cámara se aleja más para que quepa toda la plataforma
      const f = portrait ? 0.25 : 0.55;
      look.set(me.x * f, 0.5, me.z * f + (portrait ? 1.2 : 0));
      desired.set(look.x, portrait ? 23 : 11.5, look.z + (portrait ? 15 : 12));
    } else {
      const portrait = this.camera.aspect < 0.8;
      const tt = t / 1000;
      look.set(0, 0, 0.5);
      desired.set(Math.sin(tt * 0.08) * 2, portrait ? 24 : 15.5, portrait ? 19 : 16);
    }
    const k = Math.min(1, dt * 3);
    this.camera.position.lerp(desired, k);
    this.camTarget.lerp(look, k);
    this.camera.lookAt(this.camTarget);

    this.renderer.render(this.scene, this.camera);

    // si el equipo va lento, baja la resolución
    this.fps.frames++; this.fps.t += dt;
    if (this.fps.t > 2) {
      const f = this.fps.frames / this.fps.t;
      if (f < 28 && this.renderer.getPixelRatio() > 0.75) this.renderer.setPixelRatio(Math.max(0.75, this.renderer.getPixelRatio() - 0.25)), this.resize();
      this.fps.frames = 0; this.fps.t = 0;
    }
  }
}
