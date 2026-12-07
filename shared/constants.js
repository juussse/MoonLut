// Constantes compartidas entre el servidor y el navegador.

export const MAX_PLAYERS = 20;
export const CUSTOMIZE_SECONDS = 10; // tiempo para terminar de personalizar al empezar
export const DEFAULT_QUESTION_SECONDS = 15;
export const MIN_QUESTION_SECONDS = 5;
export const MAX_QUESTION_SECONDS = 60;
export const MAX_QUESTIONS = 60;
export const MAX_QUESTION_LEN = 160;
export const MAX_OPTION_LEN = 48;
export const MAX_EXPLANATION_LEN = 160;
export const MAX_NAME_LEN = 12;

// Plataforma: cuadrado de 2 * HALF de lado, centrado en el origen.
export const ARENA_HALF = 9; // plataforma de 18 x 18 para 12-15 personas
export const PLAYER_RADIUS = 0.45;

// Física (unidades por segundo)
export const MOVE_SPEED = 5.5;
export const JUMP_SPEED = 7.5;
export const GRAVITY = 22;
export const PUSH_RANGE = 1.7;
export const PUSH_STRENGTH = 10;
export const PUSH_COOLDOWN_MS = 3000; // recarga del empujón para que no se empujen todo el tiempo
export const KNOCK_FRICTION = 5;

export const TICK_HZ = 30;
export const SNAPSHOT_HZ = 10;

// Tiempos de las fases (ms)
export const REVEAL_MS = 3500;
export const RESULTS_MS = 5000;
export const AUTO_NEXT_MS = 3000;

// Opciones de personalización (los índices se validan en el servidor)
export const SKIN_COLORS = ['#f6d3b3', '#e8b48c', '#c98e63', '#a0673f', '#6e4429', '#ffd84d', '#9be37a', '#8fc7ff'];
export const CLOTH_COLORS = ['#e74c3c', '#ff8c1a', '#f7c814', '#2ecc71', '#16a3a3', '#3d7bfd', '#8e5cf7', '#ff5fa2', '#f4f4f4', '#3a3a46', '#8b5a2b', '#7fd6ff'];
export const HATS = [
  { id: 'nada', label: 'Nada' },
  { id: 'gorra', label: 'Gorra' },
  { id: 'corona', label: 'Corona' },
  { id: 'vaquero', label: 'Vaquero' },
  { id: 'gato', label: 'Orejas de gato' },
  { id: 'antenas', label: 'Antenas' },
  { id: 'audifonos', label: 'Audífonos' },
  { id: 'gorro', label: 'Gorro' },
  { id: 'casco', label: 'Casco espacial' },
  { id: 'mono', label: 'Moño' },
];
export const BACKS = [
  { id: 'nada', label: 'Nada' },
  { id: 'mochila', label: 'Mochila' },
  { id: 'capa', label: 'Capa' },
  { id: 'alas', label: 'Alas' },
  { id: 'cohete', label: 'Cohete' },
];
export const FACES = [
  { id: 'feliz', label: 'Feliz' },
  { id: 'risa', label: 'Risa' },
  { id: 'guino', label: 'Guiño' },
  { id: 'sorpresa', label: 'Sorpresa' },
  { id: 'lentes', label: 'Lentes' },
  { id: 'gato', label: 'Gatito' },
];
export const EMOTES = ['saludar', 'bailar', 'aplaudir', 'festejar'];

// Losas: color, letra y figura (para quien no distingue colores)
export const TILE_STYLES = [
  { letter: 'A', color: '#e74c3c', shape: 'círculo' },
  { letter: 'B', color: '#3d7bfd', shape: 'cuadro' },
  { letter: 'C', color: '#f2b705', shape: 'triángulo' },
  { letter: 'D', color: '#27ae60', shape: 'estrella' },
];

export const ANIMALS = ['Ajolote', 'Jaguar', 'Colibrí', 'Tortuga', 'Delfín', 'Búho', 'Panda', 'Zorro', 'Koala', 'Pingüino', 'Conejo', 'Gato', 'Perrito', 'Tucán', 'Ballena', 'Pulpo', 'Abeja', 'Mapache', 'Llama', 'Nutria'];

export function randomLook() {
  const r = (n) => Math.floor(Math.random() * n);
  return {
    skin: r(5),
    shirt: r(CLOTH_COLORS.length),
    pants: r(CLOTH_COLORS.length),
    hat: r(HATS.length),
    hatColor: r(CLOTH_COLORS.length),
    face: r(FACES.length),
    back: 0,
    backColor: r(CLOTH_COLORS.length),
  };
}

// Devuelve el índice de la zona (0..n-1) bajo la posición x,z (H = medio lado de la plataforma).
// 2 opciones: mitad izquierda / derecha. 3: tres franjas. 4: cuadrícula 2x2.
export function tileAt(x, z, n, H = ARENA_HALF) {
  if (n === 2) return x < 0 ? 0 : 1;
  if (n === 3) {
    const w = (H * 2) / 3;
    const i = Math.floor((x + H) / w);
    return Math.max(0, Math.min(2, i));
  }
  const col = x < 0 ? 0 : 1;
  const row = z < 0 ? 0 : 1;
  return row * 2 + col;
}

// Rectángulo de cada losa: { x0, x1, z0, z1 }
export function tileRects(n, H = ARENA_HALF) {
  if (n === 2) return [{ x0: -H, x1: 0, z0: -H, z1: H }, { x0: 0, x1: H, z0: -H, z1: H }];
  if (n === 3) {
    const w = (2 * H) / 3;
    return [0, 1, 2].map((i) => ({ x0: -H + i * w, x1: -H + (i + 1) * w, z0: -H, z1: H }));
  }
  return [
    { x0: -H, x1: 0, z0: -H, z1: 0 },
    { x0: 0, x1: H, z0: -H, z1: 0 },
    { x0: -H, x1: 0, z0: 0, z1: H },
    { x0: 0, x1: H, z0: 0, z1: H },
  ];
}

// ---------- Losas pequeñas ----------
// Cada zona de respuesta se divide en losas de ~2.3 unidades. En cada pregunta algunas losas
// salen agrietadas: aunque estén en la respuesta correcta, se caen.
export const SUB_SIZE = 2.25;
const subCache = new Map();
export function subTiles(n) {
  if (subCache.has(n)) return subCache.get(n);
  const out = [];
  tileRects(n).forEach((r, q) => {
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const cols = Math.max(1, Math.round(w / SUB_SIZE)), rows = Math.max(1, Math.round(d / SUB_SIZE));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      out.push({
        q, i, j, cols, rows,
        x0: r.x0 + (i * w) / cols, x1: r.x0 + ((i + 1) * w) / cols,
        z0: r.z0 + (j * d) / rows, z1: r.z0 + ((j + 1) * d) / rows,
      });
    }
  });
  subCache.set(n, out);
  return out;
}
export function subIndexAt(x, z, n) {
  const subs = subTiles(n);
  let best = 0, bd = Infinity;
  for (let k = 0; k < subs.length; k++) {
    const s = subs[k];
    if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return k;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const dd = (x - cx) ** 2 + (z - cz) ** 2;
    if (dd < bd) { bd = dd; best = k; }
  }
  return best;
}

// ---------- Obstáculos ----------
export const SWEEPER = { length: 8.3, radius: 0.28, speed: 0.55, top: 0.75 }; // barra giratoria: sáltala
export const POSTS = [{ x: 0, z: 0, r: 0.55 }]; // poste central de la barra
export const BUMPERS = [ // resortes: te lanzan por el aire
  { x: 0, z: -6.75, r: 0.7 }, { x: 0, z: 6.75, r: 0.7 },
  { x: -6.75, z: 0, r: 0.7 }, { x: 6.75, z: 0, r: 0.7 },
];
export const BUMPER_FORCE = 7.5;

// ---------- Juego 2: Muro que avanza ----------
// Plataforma delgada y flotante. Un muro con puertas avanza hacia el grupo; al acabar el tiempo
// solo la puerta de la respuesta correcta queda abierta y el muro empuja al abismo a los demás.
export const MURO = {
  halfW: 8, // ancho de la plataforma: x entre -8 y 8
  zFront: -12, // orilla lejana (con barandal)
  zBack: 10, // orilla del abismo (sin barandal)
  wallHalf: 0.35, // medio grosor del muro
  wallHeight: 3.2,
  doorW: 2.8,
  startZ: -11.2, // donde espera el muro
  stopZ: -1.5, // hasta donde llega mientras corre el tiempo
  sweepSpeed: 6, // velocidad al revelar la respuesta
  spawnZ: 5,
};
export function doorCenters(n) {
  if (n === 2) return [-4, 4];
  if (n === 3) return [-5.3, 0, 5.3];
  return [-6, -2, 2, 6];
}
export function laneAt(x, n) {
  const c = doorCenters(n);
  let best = 0;
  for (let i = 1; i < c.length; i++) if (Math.abs(x - c[i]) < Math.abs(x - c[best])) best = i;
  return best;
}
export const GAMES = [
  { id: 'piso', label: 'Piso que se cae' },
  { id: 'muro', label: 'Muro que avanza' },
  { id: 'cuadro', label: 'Cuadro apretado' },
  { id: 'lava', label: 'Piso de lava' },
];
export const GAME_IDS = GAMES.map((g) => g.id);
export const gameLabel = (id) => (GAMES.find((g) => g.id === id) || GAMES[0]).label;

// ---------- Juego 3: Cuadro apretado ----------
// Un solo cuadrado, a propósito más chico de lo que el grupo necesita, con paredes que estorban.
export const CUADRO_WALL = { thick: 0.32, height: 1.7 };
export function cuadroHalf(players) {
  return Math.round(Math.max(2.6, Math.min(8, 1.2 + Math.sqrt(Math.max(1, players)) * 0.75)) * 10) / 10;
}

// ---------- Juego 4: Piso de lava ----------
// Isla de salida al centro, piedras para saltar y repisas flotantes (una o más por respuesta).
export const LAVA = { half: 9.5, level: -1.4 };
export function lavaLayout(n) {
  // [x, z, medio ancho, medio fondo]; los huecos (~1 unidad) se cruzan saltando
  const S = (x, z, h = 0.55) => ({ x, z, hw: h, hd: h, kind: 'stone', q: -1 });
  const L = (x, z, hw, hd, q) => ({ x, z, hw, hd, kind: 'ledge', q });
  const start = { x: 0, z: 0, hw: 2, hd: 2, kind: 'start', q: -1 };
  if (n === 2) return [start, S(-3.65, 0, 0.65), L(-7.2, 0, 1.9, 2.6, 0), S(3.65, 0, 0.65), L(7.2, 0, 1.9, 2.6, 1)];
  if (n === 3) return [start, S(-3.55, -2.4), L(-7, -4.4, 1.8, 1.8, 0), S(3.55, -2.4), L(7, -4.4, 1.8, 1.8, 1), S(0, 3.55, 0.6), L(0, 7, 1.9, 1.9, 2)];
  return [start, S(-3.4, -3.4), L(-6.6, -6.6, 1.8, 1.8, 0), S(3.4, -3.4), L(6.6, -6.6, 1.8, 1.8, 1), S(-3.4, 3.4), L(-6.6, 6.6, 1.8, 1.8, 2), S(3.4, 3.4), L(6.6, 6.6, 1.8, 1.8, 3)];
}
export function platformAt(x, z, layout, skip) {
  for (let i = 0; i < layout.length; i++) {
    if (skip && skip.has(i)) continue;
    const p = layout[i];
    if (Math.abs(x - p.x) <= p.hw && Math.abs(z - p.z) <= p.hd) return i;
  }
  return -1;
}
