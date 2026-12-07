import { ANIMALS, MAX_NAME_LEN } from '../shared/constants.js';

// Lista corta de palabras no permitidas en apodos (se comparan sin acentos ni números "disfrazados").
const BLOCKED = [
  'puto', 'puta', 'pendej', 'verga', 'chinga', 'culo', 'mierda', 'cabron', 'joto', 'marica',
  'pinche', 'cono', 'idiota', 'estupid', 'zorra', 'mamada', 'mamon', 'pito', 'nazi', 'sexo',
  'porno', 'caca', 'tonto', 'tonta', 'feo', 'fea', 'gordo', 'gorda', 'naco', 'naca', 'perra',
  'bitch', 'fuck', 'shit', 'dick', 'ass', 'nigg', 'hitler', 'kill', 'matar', 'muere', 'violar',
];

function normalize(s) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's')
    .replace(/[^a-zñ]/g, '');
}

export function isBlocked(name) {
  const n = normalize(name);
  // palabras cortas como "feo" o "ass" se revisan como palabra completa para no bloquear "Mafeo" o "Clase"
  const words = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9ñ]+/).map(normalize);
  return BLOCKED.some((b) => (b.length <= 4 ? words.includes(b) : n.includes(b)));
}

export function randomName() {
  const a = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  return `${a} ${Math.floor(Math.random() * 90) + 10}`;
}

// Limpia un apodo. Devuelve null si queda vacío o no está permitido.
export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  s = s.slice(0, MAX_NAME_LEN).trim();
  if (s.length < 2) return null;
  if (isBlocked(s)) return null;
  return s;
}
