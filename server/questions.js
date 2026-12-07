import {
  MAX_QUESTIONS, MAX_QUESTION_LEN, MAX_OPTION_LEN, MAX_EXPLANATION_LEN,
  MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS,
} from '../shared/constants.js';

const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim().slice(0, max);

// Valida el banco de preguntas que manda el panel del anfitrión (ya leído del Excel en su navegador).
// Cada pregunta: { text, options: [2..4 textos], correct: 0..3, time?: segundos, explanation?: texto }
export function validateQuestions(input) {
  if (!Array.isArray(input)) return { questions: [], error: 'El banco de preguntas no es válido.' };
  const out = [];
  for (const q of input.slice(0, MAX_QUESTIONS)) {
    if (!q || typeof q !== 'object') continue;
    const text = str(q.text, MAX_QUESTION_LEN);
    const options = Array.isArray(q.options) ? q.options.map((o) => str(o, MAX_OPTION_LEN)).filter(Boolean).slice(0, 4) : [];
    const correct = Number.isInteger(q.correct) ? q.correct : -1;
    if (!text || options.length < 2 || correct < 0 || correct >= options.length) continue;
    let time = Number(q.time);
    time = Number.isFinite(time) && time > 0 ? Math.round(Math.min(MAX_QUESTION_SECONDS, Math.max(MIN_QUESTION_SECONDS, time))) : 0;
    const game = q.game === 'muro' || q.game === 'piso' ? q.game : '';
    out.push({ text, options, correct, time, explanation: str(q.explanation, MAX_EXPLANATION_LEN), game });
  }
  if (!out.length) return { questions: [], error: 'No se encontró ninguna pregunta válida.' };
  return { questions: out, error: null };
}
