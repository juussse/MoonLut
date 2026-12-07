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
export const ARENA_HALF = 7;
export const PLAYER_RADIUS = 0.45;

// Física (unidades por segundo)
export const MOVE_SPEED = 5.5;
export const JUMP_SPEED = 7.5;
export const GRAVITY = 22;
export const PUSH_RANGE = 1.7;
export const PUSH_STRENGTH = 10;
export const PUSH_COOLDOWN_MS = 1200;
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
  { id: 'sombrero', label: 'Sombrero' },
  { id: 'orejas', label: 'Orejas' },
  { id: 'antena', label: 'Antena' },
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
  };
}

// Devuelve el índice de la losa (0..n-1) bajo la posición x,z.
// 2 opciones: mitad izquierda / derecha. 3: tres franjas. 4: cuadrícula 2x2.
export function tileAt(x, z, n) {
  if (n === 2) return x < 0 ? 0 : 1;
  if (n === 3) {
    const w = (ARENA_HALF * 2) / 3;
    const i = Math.floor((x + ARENA_HALF) / w);
    return Math.max(0, Math.min(2, i));
  }
  const col = x < 0 ? 0 : 1;
  const row = z < 0 ? 0 : 1;
  return row * 2 + col;
}

// Rectángulo de cada losa: { x0, x1, z0, z1 }
export function tileRects(n) {
  const H = ARENA_HALF;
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
