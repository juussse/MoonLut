import { Net } from './net.js';
import { GameView } from './view.js';
import { readQuestionFile } from './excel.js';
import { $, $$, el, toast, shapeSVG, sound, confetti, MOON_LOGO } from './ui.js';
import { TILE_STYLES, CLOTH_COLORS } from '/shared/constants.js';

$$('[data-logo]').forEach((e) => { e.innerHTML = MOON_LOGO; });

const KEY = 'moonlut-anfitrion';
const state = { questions: [], room: null, view: null, code: null, hostToken: null, resuming: false };

function saved() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify({ code: state.code, hostToken: state.hostToken, questions: state.questions })); }

const net = new Net({ onMessage, onStatus: (s) => { if (s === 'closed' && state.code) toast('Se perdió la conexión. Reconectando…'); } });
net.onOpen = () => {
  const s = saved();
  if (state.code) net.send({ t: 'host_resume', code: state.code, hostToken: state.hostToken });
  else if (s?.code && s.hostToken && !state.triedResume) {
    state.triedResume = true;
    state.resuming = true;
    net.send({ t: 'host_resume', code: s.code, hostToken: s.hostToken });
  }
};
net.connect();

// Si había preguntas guardadas, se muestran (por si la sala anterior se perdió)
const prev = saved();
if (prev?.questions?.length) setQuestions(prev.questions, []);

// ---------- Paso 1: archivo de Excel ----------
const drop = $('#drop');
$('#file').addEventListener('change', (e) => loadFile(e.target.files[0]));
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

async function loadFile(file, thenSend = false) {
  if (!file) return;
  try {
    const { questions, warnings } = await readQuestionFile(file);
    if (!questions.length) {
      renderWarnings(['No encontré preguntas válidas en el archivo.', ...warnings]);
      return;
    }
    setQuestions(questions, warnings);
    if (thenSend) net.send({ t: 'host', cmd: 'questions', questions });
    else toast(`Se leyeron ${questions.length} preguntas`);
  } catch (err) {
    renderWarnings([err.message || 'No se pudo leer el archivo. ¿Es un Excel (.xlsx)?']);
  }
}

function setQuestions(questions, warnings) {
  state.questions = questions;
  renderWarnings(warnings);
  $('#preview-empty').classList.toggle('hidden', questions.length > 0);
  $('#preview-title').textContent = `Vista previa · ${questions.length} preguntas`;
  $('#qtable').replaceChildren(
    el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'Pregunta'), el('th', {}, 'Respuestas'), el('th', {}, 'Tiempo'))),
    el('tbody', {}, questions.map((q, i) => el('tr', {},
      el('td', {}, i + 1),
      el('td', {}, q.text, q.explanation ? el('div', { class: 'small muted' }, q.explanation) : null),
      el('td', {}, q.options.map((o, k) => el('div', { class: k === q.correct ? 'ok' : '' }, `${TILE_STYLES[k].letter}) ${o}${k === q.correct ? ' ✓' : ''}`))),
      el('td', {}, q.time ? `${q.time} s` : '—'),
    ))),
  );
  $('#create').disabled = !questions.length;
}

function renderWarnings(list) {
  const w = $('#warnings');
  if (!list.length) { w.replaceChildren(); return; }
  w.replaceChildren(el('div', { class: 'warn' }, 'Revisa esto en tu archivo:', el('ul', {}, list.slice(0, 12).map((x) => el('li', {}, x))), list.length > 12 ? `y ${list.length - 12} avisos más.` : null));
}

$('#create').addEventListener('click', () => {
  if (!state.questions.length) return;
  $('#create').disabled = true;
  $('#setup-error').textContent = '';
  net.send({
    t: 'host_create', questions: state.questions,
    settings: { mode: $('#mode').value, defaultTime: Number($('#time').value), push: $('#push').checked, autoNext: $('#auto').checked },
  });
});

// ---------- Mensajes ----------
function onMessage(m) {
  switch (m.t) {
    case 'host_ok':
      state.code = m.code;
      state.hostToken = m.hostToken;
      state.resuming = false;
      save();
      showLive();
      break;
    case 'host_lost':
      state.resuming = false;
      state.code = null;
      if (state.questions.length) toast('La sala anterior ya terminó. Puedes crear una nueva con las mismas preguntas.', 5000);
      break;
    case 'host_replaced':
      toast('Abriste el panel en otra pestaña. Esta ya no controla la sala.', 6000);
      state.code = null;
      net.close();
      break;
    case 'error':
      $('#setup-error').textContent = m.msg;
      $('#create').disabled = false;
      break;
    case 'toast':
      toast(m.msg);
      break;
    case 'room':
      state.room = m;
      if (m.questions) { state.questions = m.questions; save(); }
      renderLive(m);
      break;
    case 's':
      state.view?.onSnapshot(m);
      break;
    case 'closed':
      toast('La sala se cerró por inactividad.');
      localStorage.removeItem(KEY);
      setTimeout(() => location.reload(), 2500);
      break;
  }
}

// ---------- Paso 2: sala en vivo ----------
function showLive() {
  $('#setup').classList.add('hidden');
  $('#live').classList.remove('hidden');
  $('#code').textContent = state.code;
  const link = `${location.origin}/?sala=${state.code}`;
  $('#link').value = link;
  if (!state.view) state.view = new GameView($('#stage'), { net, spectator: true });
  state.view.resize();
}

$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#link').value); toast('Enlace copiado. Pégalo en el chat de Meet.'); }
  catch { $('#link').select(); toast('Selecciona y copia el enlace.'); }
});
$('#lock').addEventListener('change', (e) => cmd('lock', { value: e.target.checked }));
$('#push2').addEventListener('change', (e) => cmd('settings', { settings: { push: e.target.checked } }));
$('#auto2').addEventListener('change', (e) => cmd('settings', { settings: { autoNext: e.target.checked } }));
$('#time2').addEventListener('change', (e) => cmd('settings', { settings: { defaultTime: Number(e.target.value) } }));
$('#file2').addEventListener('change', (e) => loadFile(e.target.files[0], true));

function cmd(name, extra = {}) { net.send({ t: 'host', cmd: name, ...extra }); }

let lastPhase = null;
function renderLive(r) {
  state.view?.onRoom(r);
  $('#lock').checked = r.locked;
  if (document.activeElement !== $('#time2')) $('#time2').value = r.settings.defaultTime;
  $('#push2').checked = r.settings.push;
  $('#auto2').checked = r.settings.autoNext;

  // participantes
  const sorted = [...r.players].sort((a, b) => b.score - a.score || a.id - b.id);
  $('#pcount').textContent = `(${r.players.length})`;
  $('#plist').replaceChildren(...(sorted.length ? sorted.map((p) => {
    let tag;
    if (!p.connected) tag = el('span', { class: 'tag off' }, 'Desconectado');
    else if (p.eliminated) tag = el('span', { class: 'tag' }, 'Espectador');
    else if (r.phase === 'lobby') tag = el('span', { class: p.ready ? 'tag ok' : 'tag' }, p.ready ? 'Listo' : 'Personalizando');
    else if (!p.inArena) tag = el('span', { class: 'tag' }, 'Personalizando');
    return el('li', {},
      el('span', { class: 'dot', style: `background:${CLOTH_COLORS[p.look.shirt]}` }),
      el('span', { class: 'nm' }, p.name), tag || null,
      r.phase !== 'lobby' ? el('b', {}, p.score) : null,
      el('button', { title: 'Cambiar apodo', 'aria-label': `Cambiar el apodo de ${p.name}`, onclick: () => cmd('rename', { id: p.id }) }, '✏️'),
      el('button', { title: 'Sacar de la sala', 'aria-label': `Sacar a ${p.name}`, onclick: () => { if (confirm(`¿Sacar a "${p.name}" de la sala?`)) cmd('kick', { id: p.id }); } }, '✖'),
    );
  }) : [el('li', { class: 'muted' }, 'Todavía no entra nadie. Comparte el código.')]));

  // botones según la fase
  const acts = [];
  const next = r.qIndex + 2;
  if (r.phase === 'lobby') acts.push(el('button', { class: 'btn btn-moon', disabled: !r.players.length, onclick: () => cmd('start') }, 'Empezar partida'), el('span', { class: 'small muted', style: 'align-self:center' }, 'Tendrán 10 segundos para terminar de personalizar.'));
  if (r.phase === 'starting') acts.push(el('button', { class: 'btn', disabled: true }, 'Personalizando…'));
  if (r.phase === 'waiting') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('next') }, `Siguiente pregunta (${next} de ${r.qTotal})`));
  if (r.phase === 'question') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('endTime') }, 'Terminar el tiempo ya'));
  if (r.phase === 'reveal' || r.phase === 'results') acts.push(el('button', { class: 'btn', disabled: true }, 'Mostrando resultados…'));
  if (r.phase === 'podium') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('again') }, 'Jugar otra vez'));
  if (!['lobby', 'podium'].includes(r.phase)) acts.push(el('button', { class: 'btn btn-danger', onclick: () => { if (confirm('¿Terminar la partida y mostrar el podio?')) cmd('end'); } }, 'Terminar partida'));
  $('#actions').replaceChildren(...acts);
  $('#new-bank').classList.toggle('hidden', !['lobby', 'podium'].includes(r.phase));

  // pantalla grande (para compartir en Meet)
  const q = r.question;
  const sq = $('#stage-q');
  if (q && (r.phase === 'question' || r.phase === 'reveal')) { sq.textContent = `${r.qIndex + 1}. ${q.text}`; sq.classList.remove('hidden'); } else sq.classList.add('hidden');
  const big = $('#stage-big');
  if (r.phase === 'lobby') big.textContent = `Entra con el código ${r.code}`;
  else if (r.phase === 'podium') {
    const top = [...r.players].sort((a, b) => b.score - a.score).slice(0, 3);
    big.textContent = top.map((p, i) => `${['🥇', '🥈', '🥉'][i]} ${p.name}`).join('   ');
  } else if (r.phase !== 'starting') big.textContent = '';

  if (r.phase !== lastPhase) {
    if (r.phase === 'podium') confetti(document.body);
    if (r.phase === 'question') sound.play('go');
    lastPhase = r.phase;
  }

  // información de la pregunta para quien dirige
  const info = $('#qinfo');
  const full = r.qIndex >= 0 ? r.questions?.[r.qIndex] : null;
  if (full && ['question', 'reveal', 'results'].includes(r.phase)) {
    $('#qinfo-title').textContent = `Pregunta ${r.qIndex + 1} de ${r.qTotal}`;
    const counts = r.phase === 'question' ? r.live || [] : r.reveal?.counts || [];
    const total = Math.max(1, counts.reduce((a, b) => a + b, 0));
    info.replaceChildren(
      el('p', { style: 'margin:0 0 8px;font-weight:900;font-size:18px;color:var(--ink)' }, full.text),
      el('div', { class: 'live' }, full.options.map((o, i) => {
        const s = TILE_STYLES[i];
        return el('div', { class: 'live-row' },
          el('span', { class: 'lt', style: `background:${s.color}` }, shapeSVG(s.shape, '#fff', 14), s.letter),
          el('div', {}, el('div', { style: 'font-weight:800;color:var(--ink)' }, o, i === full.correct ? ' ✓' : ''), el('div', { class: 'bar' }, el('i', { style: `width:${((counts[i] || 0) / total) * 100}%;background:${s.color}` }))),
          el('b', { style: 'color:var(--ink)' }, counts[i] || 0));
      })),
      ...(full.explanation ? [el('p', { class: 'small', style: 'margin:10px 0 0' }, `Explicación: ${full.explanation}`)] : []),
    );
  } else if (r.phase === 'waiting' && r.questions?.[r.qIndex + 1]) {
    $('#qinfo-title').textContent = `Sigue: pregunta ${r.qIndex + 2} de ${r.qTotal}`;
    const nq = r.questions[r.qIndex + 1];
    info.replaceChildren(el('p', { style: 'margin:0;font-weight:800;color:var(--ink)' }, nq.text), el('p', { class: 'small muted' }, nq.options.map((o, i) => `${TILE_STYLES[i].letter}) ${o}${i === nq.correct ? ' ✓' : ''}`).join('   ')));
  }
}

// cuenta regresiva en la pantalla grande
setInterval(() => {
  const r = state.room;
  if (!r) return;
  const now = net.serverNow();
  const st = $('#stage-time');
  if (r.endsAt && ['starting', 'question', 'waiting'].includes(r.phase)) {
    const s = Math.max(0, Math.ceil((r.endsAt - now) / 1000));
    st.textContent = s;
    st.classList.remove('hidden');
    if (r.phase === 'starting') $('#stage-big').textContent = `¡Terminen de personalizar! ${s}`;
  } else st.classList.add('hidden');
}, 200);
