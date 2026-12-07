// Controles: flechas del teclado, joystick (dedo o ratón), tocar el piso y botones.
import { PUSH_COOLDOWN_MS } from '/shared/constants.js';

// Joystick en pantalla. Funciona con el dedo y con el ratón (arrastrando).
export class Joystick {
  constructor(pad) {
    this.pad = pad;
    this.knob = pad.querySelector('.knob');
    this.x = 0; this.y = 0; this.active = false; this.id = null;
    const R = 46;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(x, y);
      if (d > R) { x = (x / d) * R; y = (y / d) * R; }
      this.knob.style.transform = `translate(${x}px, ${y}px)`;
      this.x = x / R; this.y = y / R;
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);
      this.active = true; this.id = e.pointerId;
      this.onStart?.();
      move(e);
    });
    pad.addEventListener('pointermove', (e) => { if (this.active && e.pointerId === this.id) move(e); });
    const end = (e) => {
      if (e.pointerId !== this.id) return;
      this.active = false; this.x = 0; this.y = 0;
      this.knob.style.transform = '';
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
  }
}

// Dirección a partir de las teclas presionadas (flechas; WASD también funciona)
export function keyAxes(keys) {
  let mx = 0, mz = 0;
  if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
  if (keys.has('arrowright') || keys.has('d')) mx += 1;
  if (keys.has('arrowup') || keys.has('w')) mz -= 1;
  if (keys.has('arrowdown') || keys.has('s')) mz += 1;
  return [mx, mz];
}

export class Controls {
  constructor({ view, net, root, onEmote }) {
    this.view = view;
    this.net = net;
    this.state = { mx: 0, mz: 0, jc: 0, pc: 0, ts: 0, tg: null };
    view.input = this.state;
    this.keys = new Set();
    this.enabled = true;
    this.lastSent = '';
    this.lastSentAt = 0;
    this.onEmote = onEmote;

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.target.closest('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === ' ') this.jump();
      if (k === 'e' || k === 'shift' || k === 'k') this.push();
      if (['1', '2', '3', '4'].includes(k)) this.onEmote?.(Number(k) - 1);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    this.stick = new Joystick(root.querySelector('.joystick'));
    this.stick.onStart = () => { this.state.tg = null; };

    root.querySelectorAll('[data-act="jump"]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.jump(); }));
    root.querySelectorAll('[data-act="push"]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.push(); }));
    this.pushEls = [...root.querySelectorAll('[data-act="push"]')];
    this.pushReadyAt = 0;
    this.pushAllowed = true;

    // tocar el piso para caminar hasta ahí
    const canvas = view.canvas;
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || !this.enabled) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 12 && performance.now() - down.t < 600) {
        const p = view.pickGround(e.clientX, e.clientY);
        if (p) { this.state.tg = p; this.state.ts++; this.sendNow(); }
      }
      down = null;
    });

    setInterval(() => this.tick(), 66);
  }

  jump() { if (this.enabled) { this.state.jc++; this.sendNow(); } }
  push() {
    if (!this.enabled || !this.pushAllowed) return;
    const now = performance.now();
    if (now < this.pushReadyAt) return; // todavía recargando
    this.pushReadyAt = now + PUSH_COOLDOWN_MS + 60;
    this.state.pc++;
    this.sendNow();
    this.onPush?.();
  }

  // indicador de recarga del empujón (0 = listo, 1 = recién usado)
  paintCooldown() {
    const left = Math.max(0, this.pushReadyAt - performance.now());
    const k = left / PUSH_COOLDOWN_MS;
    for (const el of this.pushEls) {
      el.style.setProperty('--cd', k.toFixed(3));
      el.classList.toggle('cool', k > 0);
    }
  }

  readAxes() {
    let [mx, mz] = keyAxes(this.keys);
    if (this.stick.active) { mx = this.stick.x; mz = this.stick.y; }
    const d = Math.hypot(mx, mz);
    if (d > 1) { mx /= d; mz /= d; }
    return [mx, mz];
  }

  tick() {
    this.paintCooldown();
    if (!this.enabled) { this.state.mx = 0; this.state.mz = 0; return; }
    const [mx, mz] = this.readAxes();
    this.state.mx = Math.round(mx * 100) / 100;
    this.state.mz = Math.round(mz * 100) / 100;
    if (Math.hypot(mx, mz) > 0.15) this.state.tg = null;
    const me = this.view.myPosition();
    if (this.state.tg && me && Math.hypot(me.x - this.state.tg[0], me.z - this.state.tg[1]) < 0.3) this.state.tg = null;
    const key = `${this.state.mx},${this.state.mz},${this.state.jc},${this.state.pc},${this.state.ts}`;
    const now = performance.now();
    if (key !== this.lastSent || now - this.lastSentAt > 400) this.sendNow();
  }

  sendNow() {
    const s = this.state;
    this.lastSent = `${s.mx},${s.mz},${s.jc},${s.pc},${s.ts}`;
    this.lastSentAt = performance.now();
    this.net.send({ t: 'in', mx: s.mx, mz: s.mz, jc: s.jc, pc: s.pc, ts: s.ts, tg: s.tg });
  }

  setEnabled(on) { this.enabled = on; if (!on) { this.keys.clear(); this.state.tg = null; } }
}
