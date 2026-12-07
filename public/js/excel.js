// Lee el banco de preguntas desde un archivo de Excel (.xlsx, .xls) o .csv, en el navegador del anfitrión.
// Columnas esperadas: Pregunta | A | B | C | D | Correcta | Tiempo (opcional) | Explicación (opcional)
import { MAX_QUESTIONS, MAX_QUESTION_LEN, MAX_OPTION_LEN, MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS } from '/shared/constants.js';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function headerIndex(row) {
  const idx = {};
  row.forEach((cell, i) => {
    const h = norm(cell);
    if (!h) return;
    if (idx.text === undefined && (h.includes('pregunta') || h === 'question')) idx.text = i;
    else if (h.includes('correct')) idx.correct = i;
    else if (h.includes('tiempo') || h.includes('segundo')) idx.time = i;
    else if (h.includes('explica') || h.includes('retroaliment') || h.includes('nota')) idx.explanation = i;
    else if (h.includes('escenario') || h.includes('juego') || h.includes('modo')) idx.game = i;
    else {
      const m = h.match(/^(?:opcion|respuesta|resp|op)?\s*([abcd1-4])$/);
      if (m) { const k = 'abcd1234'.indexOf(m[1]) % 4; if (idx['o' + k] === undefined) idx['o' + k] = i; }
    }
  });
  return idx;
}

// Piso, Muro, Cuadro o Lava (también el nombre completo del juego); vacío → el del panel
function gameOf(v) {
  const g = norm(v);
  if (!g) return '';
  if (g.includes('lava') || g.includes('repisa')) return 'lava';
  if (g.includes('cuadro') || g.includes('apretado')) return 'cuadro';
  if (g.includes('muro') || g.includes('puerta')) return 'muro';
  if (g.includes('piso') || g.includes('losa') || g.includes('suelo')) return 'piso';
  return '';
}

export async function readQuestionFile(file) {
  if (!window.XLSX) throw new Error('No se pudo cargar el lector de Excel. Revisa tu conexión y recarga la página.');
  const buf = await file.arrayBuffer();
  const wb = window.XLSX.read(buf, { type: 'array' });
  // usa la hoja llamada "Preguntas" si existe; si no, la primera
  const sheetName = wb.SheetNames.find((n) => norm(n).includes('pregunta')) || wb.SheetNames[0];
  const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '', raw: false });
  return parseRows(rows);
}

export function parseRows(rows) {
  const warnings = [];
  const questions = [];
  // busca el renglón de encabezados en las primeras 10 filas
  let start = 0;
  let idx = null;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const h = headerIndex(rows[r]);
    if (h.text !== undefined && h.o0 !== undefined) { idx = h; start = r + 1; break; }
  }
  if (!idx) {
    idx = { text: 0, o0: 1, o1: 2, o2: 3, o3: 4, correct: 5, time: 6, explanation: 7, game: 8 };
    warnings.push('Sin títulos de columnas: se usó el orden Pregunta, A, B, C, D, Correcta, Tiempo, Explicación, Escenario.');
  }
  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    const line = r + 1;
    const text = clean(row[idx.text]);
    const opts = [0, 1, 2, 3].map((k) => (idx['o' + k] !== undefined ? clean(row[idx['o' + k]]) : ''));
    if (!text && opts.every((o) => !o)) continue; // fila vacía
    if (!text) { warnings.push(`Fila ${line}: falta la pregunta.`); continue; }
    // las opciones deben ir seguidas (A, B, luego C, luego D)
    const options = [];
    for (const o of opts) { if (!o) break; options.push(o); }
    if (options.length < opts.filter(Boolean).length) warnings.push(`Fila ${line}: hay una opción vacía en medio; solo se usaron ${options.length}.`);
    if (options.length < 2) { warnings.push(`Fila ${line}: necesita al menos 2 respuestas (A y B).`); continue; }
    const raw = clean(row[idx.correct]);
    let correct = -1;
    const r1 = norm(raw);
    if (/^[abcd]$/.test(r1)) correct = 'abcd'.indexOf(r1);
    else if (/^[1-4]$/.test(r1)) correct = Number(r1) - 1;
    else if (r1) correct = options.findIndex((o) => norm(o) === r1);
    if (correct < 0 || correct >= options.length) { warnings.push(`Fila ${line}: la respuesta correcta "${raw || '(vacía)'}" no corresponde a ninguna opción. Escribe A, B, C o D.`); continue; }
    if (text.length > MAX_QUESTION_LEN) warnings.push(`Fila ${line}: la pregunta es muy larga; se recortó a ${MAX_QUESTION_LEN} caracteres.`);
    if (options.some((o) => o.length > MAX_OPTION_LEN)) warnings.push(`Fila ${line}: una respuesta pasa de ${MAX_OPTION_LEN} caracteres; se recortó.`);
    let time = Number(String(row[idx.time] ?? '').replace(/[^0-9.]/g, ''));
    time = Number.isFinite(time) && time > 0 ? Math.min(MAX_QUESTION_SECONDS, Math.max(MIN_QUESTION_SECONDS, Math.round(time))) : 0;
    questions.push({
      text: text.slice(0, MAX_QUESTION_LEN),
      options: options.map((o) => o.slice(0, MAX_OPTION_LEN)),
      correct,
      time,
      explanation: idx.explanation !== undefined ? clean(row[idx.explanation]).slice(0, 160) : '',
      game: gameOf(idx.game !== undefined ? row[idx.game] : ''),
    });
  }
  if (questions.length > MAX_QUESTIONS) {
    warnings.push(`Solo se usan las primeras ${MAX_QUESTIONS} preguntas.`);
    questions.length = MAX_QUESTIONS;
  }
  return { questions, warnings };
}
