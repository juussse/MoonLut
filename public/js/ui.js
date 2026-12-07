// Utilidades de interfaz compartidas por el juego y el panel.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

let toastTimer;
export function toast(msg, ms = 3200) {
  let t = $('#toast');
  if (!t) { t = el('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// Figura de cada losa en SVG (para la interfaz)
export function shapeSVG(shape, color = '#fff', size = 22) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true');
  let p;
  if (shape === 'círculo') { p = document.createElementNS(ns, 'circle'); p.setAttribute('cx', 12); p.setAttribute('cy', 12); p.setAttribute('r', 9); }
  else if (shape === 'cuadro') { p = document.createElementNS(ns, 'rect'); p.setAttribute('x', 4); p.setAttribute('y', 4); p.setAttribute('width', 16); p.setAttribute('height', 16); p.setAttribute('rx', 2); }
  else if (shape === 'triángulo') { p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M12 3 L21 20 L3 20 Z'); }
  else { p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M12 2l2.9 6.9 7.1.6-5.4 4.7 1.7 7-6.3-3.9-6.3 3.9 1.7-7L2 9.5l7.1-.6z'); }
  p.setAttribute('fill', color);
  s.append(p);
  return s;
}

// Sonidos cortitos generados (no hay archivos que descargar)
let ctx = null;
export const sound = {
  muted: localStorage.getItem('moonlut-mute') === '1',
  toggle() { this.muted = !this.muted; localStorage.setItem('moonlut-mute', this.muted ? '1' : '0'); return this.muted; },
  play(kind) {
    if (this.muted) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      const seq = {
        tick: [[660, 0.08]], go: [[880, 0.12], [1320, 0.18]], good: [[660, 0.1], [880, 0.1], [1175, 0.2]],
        bad: [[392, 0.15], [262, 0.3]], fall: [[500, 0.5, 'slide']], pop: [[520, 0.06]], start: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]],
      }[kind];
      if (!seq) return;
      let t = ctx.currentTime;
      for (const [f, d, mode] of seq) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f, t);
        if (mode === 'slide') o.frequency.exponentialRampToValueAtTime(90, t + d);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(ctx.destination);
        o.start(t); o.stop(t + d + 0.02);
        t += d * 0.9;
      }
    } catch {}
  },
};

export function speak(text) {
  if (!('speechSynthesis' in window)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'es-MX';
  u.rate = 0.95;
  const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('es'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
  return true;
}

export function confetti(container, n = 80) {
  const colors = ['#e74c3c', '#3d7bfd', '#f2b705', '#27ae60', '#ff5fa2', '#fff4c2'];
  for (let i = 0; i < n; i++) {
    const c = el('i', { class: 'confetti', style: `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 1.5}s;animation-duration:${2.5 + Math.random() * 2}s;transform:rotate(${Math.random() * 360}deg)` });
    container.append(c);
    setTimeout(() => c.remove(), 5500);
  }
}

export const MOON_LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="mg" cx="40%" cy="35%"><stop offset="0" stop-color="#fffbe6"/><stop offset="1" stop-color="#ffd84d"/></radialGradient></defs><mask id="mm"><rect width="64" height="64" fill="#fff"/><circle cx="46" cy="22" r="21" fill="#000"/></mask><circle cx="32" cy="32" r="26" fill="url(#mg)" mask="url(#mm)"/><circle cx="20" cy="38" r="3.2" fill="#f2c230"/><circle cx="28" cy="48" r="2.2" fill="#f2c230"/><circle cx="14" cy="26" r="1.8" fill="#f2c230"/></svg>`;

// Íconos de línea (sin emojis)
const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  sound: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9c1.5 1.5 1.5 4.5 0 6M19 6c3 3 3 9 0 12"/>'),
  mute: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  speak: svg('<path d="M3 4h18v12H9l-5 4v-4H3z"/><path d="M8 10h8"/>'),
  dice: svg('<path d="M4 4h16v16H4z"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01"/>'),
  edit: svg('<path d="M4 20h4L20 8l-4-4L4 16z"/>'),
  close: svg('<path d="M5 5l14 14M19 5L5 19"/>'),
  expand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  copy: svg('<path d="M8 8h12v12H8z"/><path d="M4 16V4h12"/>'),
  joystick: svg('<path d="M12 3l4 4-4 4-4-4z"/><path d="M12 11v6"/><path d="M5 21h14l-2-4H7z"/>'),
  keyboard: svg('<path d="M3 7h18v10H3z"/><path d="M7 11h.01M11 11h.01M15 11h.01M8 14h8"/>'),
};
