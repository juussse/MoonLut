// Controles: tocar el piso, joystick en pantalla, teclado y botones.
import { PUSH_COOLDOWN_MS } from '/shared/constants.js';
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
    this.stick = { active: false, id: null, x: 0, y: 0 };
    this.onEmote = onEmote;

    // teclado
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

    // joystick
    const pad = root.querySelector('.joystick');
    const knob = root.querySelector('.joystick .knob');
    this.pad = pad; this.knob = knob;
    const R = 46;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(x, y);
      if (d > R) { x = (x / d) * R; y = (y / d) * R; }
      knob.style.transform = `translate(${x}px, ${y}px)`;
      this.stick.x = x / R; this.stick.y = y / R;
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);
      this.stick.active = true; this.stick.id = e.pointerId;
      this.state.tg = null;
      move(e);
    });
    pad.addEventListener('pointermove', (e) => { if (this.stick.active && e.pointerId === this.stick.id) move(e); });
    const end = (e) => {
      if (e.pointerId !== this.stick.id) return;
      this.stick.active = false; this.stick.x = 0; this.stick.y = 0;
      knob.style.transform = '';
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);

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
    let mx = 0, mz = 0;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup')) mz -= 1;
    if (k.has('s') || k.has('arrowdown')) mz += 1;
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
    // si ya llegué al punto tocado, lo olvido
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
