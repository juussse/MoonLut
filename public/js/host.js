import { Net } from './net.js';
import { GameView } from './view.js';
import { readQuestionFile } from './excel.js';
import { $, $$, el, toast, sound, confetti, MOON_LOGO, ICONS } from './ui.js';
import { TILE_STYLES, CLOTH_COLORS } from '/shared/constants.js';

$$('[data-logo]').forEach((e) => { e.innerHTML = MOON_LOGO; });
$('#copy').innerHTML = ICONS.copy;
$('#fullscreen').innerHTML = ICONS.expand;

const KEY = 'moonlut-anfitrion';
const state = { questions: [], room: null, view: null, code: null, hostToken: null, game: 'piso' };

function saved() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify({ code: state.code, hostToken: state.hostToken, questions: state.questions })); }

const net = new Net({ onMessage, onStatus: (s) => { if (s === 'closed' && state.code) toast('Reconectando'); } });
net.onOpen = () => {
  const s = saved();
  if (state.code) net.send({ t: 'host_resume', code: state.code, hostToken: state.hostToken });
  else if (s?.code && s.hostToken && !state.triedResume) {
    state.triedResume = true;
    net.send({ t: 'host_resume', code: s.code, hostToken: s.hostToken });
  }
};
net.connect();

const prev = saved();
if (prev?.questions?.length) setQuestions(prev.questions, []);

// ---------- preguntas ----------
const drop = $('#drop');
$('#file').addEventListener('change', (e) => loadFile(e.target.files[0]));
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

async function loadFile(file, thenSend = false) {
  if (!file) return;
  try {
    const { questions, warnings } = await readQuestionFile(file);
    if (!questions.length) { renderWarnings(['No hay preguntas válidas.', ...warnings]); return; }
    setQuestions(questions, warnings);
    if (thenSend) net.send({ t: 'host', cmd: 'questions', questions });
    else toast(`${questions.length} preguntas`);
  } catch (err) {
    renderWarnings([err.message || 'No se pudo leer el archivo.']);
  }
}

function setQuestions(questions, warnings) {
  state.questions = questions;
  renderWarnings(warnings);
  $('#preview-empty').classList.toggle('hidden', questions.length > 0);
  $('#qcount').textContent = questions.length ? questions.length : '';
  $('#qtable').replaceChildren(
    el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'Pregunta'), el('th', {}, 'Respuestas'), el('th', {}, 'Seg'), el('th', {}, 'Escenario'))),
    el('tbody', {}, questions.map((q, i) => el('tr', {},
      el('td', {}, i + 1),
      el('td', {}, q.text),
      el('td', {}, q.options.map((o, k) => el('div', { class: k === q.correct ? 'ok' : 'opt' }, `${TILE_STYLES[k].letter}  ${o}`))),
      el('td', {}, q.time || '—'),
      el('td', {}, q.game === 'muro' ? 'Muro' : q.game === 'piso' ? 'Piso' : '—'),
    ))),
  );
  $('#create').disabled = !questions.length;
}

function renderWarnings(list) {
  const w = $('#warnings');
  if (!list.length) { w.replaceChildren(); return; }
  w.replaceChildren(el('div', { class: 'warn' }, `${list.length} ${list.length === 1 ? 'aviso' : 'avisos'}`, el('ul', {}, list.slice(0, 10).map((x) => el('li', {}, x)))));
}

function paintSeg(seg, game) { $$('button', seg).forEach((b) => b.classList.toggle('on', b.dataset.game === game)); }
$$('#game-seg button').forEach((b) => b.addEventListener('click', () => { state.game = b.dataset.game; paintSeg($('#game-seg'), state.game); }));
$$('#game-seg2 button').forEach((b) => b.addEventListener('click', () => {
  if (!['lobby', 'podium'].includes(state.room?.phase)) { toast('Cambia el juego antes de empezar o al terminar'); return; }
  cmd('settings', { settings: { game: b.dataset.game } });
}));

$('#create').addEventListener('click', () => {
  if (!state.questions.length) return;
  $('#create').disabled = true;
  $('#setup-error').textContent = '';
  net.send({
    t: 'host_create', questions: state.questions,
    settings: { game: state.game, mode: $('#mode').value, defaultTime: Number($('#time').value), push: $('#push').checked, obstacles: $('#obstacles').checked, autoNext: $('#auto').checked },
  });
});

// ---------- mensajes ----------
function onMessage(m) {
  switch (m.t) {
    case 'host_ok':
      state.code = m.code;
      state.hostToken = m.hostToken;
      save();
      showLive();
      break;
    case 'host_lost':
      state.code = null;
      break;
    case 'host_replaced':
      toast('El panel se abrió en otra pestaña');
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
      localStorage.removeItem(KEY);
      setTimeout(() => location.reload(), 1500);
      break;
  }
}

// ---------- sala en vivo ----------
function showLive() {
  $('#setup').classList.add('hidden');
  $('#live').classList.remove('hidden');
  $('#code').textContent = state.code;
  $('#link').value = `${location.origin}/?sala=${state.code}`;
  if (!state.view) state.view = new GameView($('#stage'), { net, spectator: true });
  state.view.resize();
}

$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#link').value); toast('Enlace copiado'); } catch { $('#link').select(); }
});
$('#fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen(); else $('#stagebox').requestFullscreen?.();
});
document.addEventListener('fullscreenchange', () => setTimeout(() => state.view?.resize(), 50));
$('#lock').addEventListener('change', (e) => cmd('lock', { value: e.target.checked }));
$('#push2').addEventListener('change', (e) => cmd('settings', { settings: { push: e.target.checked } }));
$('#obstacles2').addEventListener('change', (e) => cmd('settings', { settings: { obstacles: e.target.checked } }));
$('#auto2').addEventListener('change', (e) => cmd('settings', { settings: { autoNext: e.target.checked } }));
$('#time2').addEventListener('change', (e) => cmd('settings', { settings: { defaultTime: Number(e.target.value) } }));
$('#file2').addEventListener('change', (e) => loadFile(e.target.files[0], true));

function cmd(name, extra = {}) { net.send({ t: 'host', cmd: name, ...extra }); }

function iconBtn(svg, label, onclick) {
  const b = el('button', { 'aria-label': label, title: label, onclick });
  b.innerHTML = svg;
  return b;
}

let lastPhase = null;
function renderLive(r) {
  state.view?.onRoom(r);
  $('#lock').checked = r.locked;
  if (document.activeElement !== $('#time2')) $('#time2').value = r.settings.defaultTime;
  $('#push2').checked = r.settings.push;
  $('#obstacles2').checked = r.settings.obstacles;
  $('#auto2').checked = r.settings.autoNext;
  paintSeg($('#game-seg2'), r.settings.game);

  const sorted = [...r.players].sort((a, b) => b.score - a.score || a.id - b.id);
  $('#pcount').textContent = r.players.length;
  $('#plist').replaceChildren(...(sorted.length ? sorted.map((p) => {
    let st = '', cls = 'st';
    if (!p.connected) { st = 'Fuera'; cls += ' off'; }
    else if (p.eliminated) st = 'Mira';
    else if (r.phase === 'lobby') { st = p.ready ? 'Listo' : ''; if (p.ready) cls += ' ok'; }
    else if (!p.inArena) st = 'Entrando';
    return el('li', {},
      el('span', { class: 'dot', style: `background:${CLOTH_COLORS[p.look.shirt]}` }),
      el('span', { class: 'nm' }, p.name),
      el('span', { class: cls }, st),
      el('b', {}, r.phase !== 'lobby' ? p.score : ''),
      iconBtn(ICONS.edit, `Cambiar apodo de ${p.name}`, () => cmd('rename', { id: p.id })),
      iconBtn(ICONS.close, `Sacar a ${p.name}`, () => { if (confirm(`¿Sacar a ${p.name}?`)) cmd('kick', { id: p.id }); }),
    );
  }) : [el('li', { class: 'empty' }, 'Nadie todavía')]));

  const acts = [];
  if (r.phase === 'lobby') acts.push(el('button', { class: 'btn btn-moon', disabled: !r.players.length, onclick: () => cmd('start') }, 'Empezar'));
  if (r.phase === 'starting') acts.push(el('button', { class: 'btn', disabled: true }, 'Personalizando'));
  if (r.phase === 'waiting') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('next') }, `Pregunta ${r.qIndex + 2} / ${r.qTotal}`));
  if (r.phase === 'question') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('endTime') }, 'Terminar tiempo'));
  if (r.phase === 'reveal' || r.phase === 'results') acts.push(el('button', { class: 'btn', disabled: true }, 'Resultados'));
  if (r.phase === 'podium') acts.push(el('button', { class: 'btn btn-moon', onclick: () => cmd('again') }, 'Jugar otra vez'));
  if (!['lobby', 'podium'].includes(r.phase)) acts.push(el('button', { class: 'btn btn-danger', onclick: () => { if (confirm('¿Terminar la partida?')) cmd('end'); } }, 'Terminar'));
  $('#actions').replaceChildren(...acts);
  $('#new-bank').classList.toggle('hidden', !['lobby', 'podium'].includes(r.phase));

  const q = r.question;
  const sq = $('#stage-q');
  if (q && (r.phase === 'question' || r.phase === 'reveal')) { sq.textContent = q.text; sq.classList.remove('hidden'); } else sq.classList.add('hidden');
  const big = $('#stage-big');
  if (r.phase === 'lobby') big.replaceChildren(el('div', {}, el('small', {}, location.host), r.code));
  else if (r.phase === 'podium') {
    const top = [...r.players].sort((a, b) => b.score - a.score).slice(0, 3);
    big.replaceChildren(el('div', {}, ...top.map((p, i) => el('div', {}, `${i + 1}  ${p.name}`))));
  } else if (r.phase !== 'starting') big.replaceChildren();

  if (r.phase !== lastPhase) {
    if (r.phase === 'podium') confetti(document.body);
    if (r.phase === 'question') sound.play('go');
    lastPhase = r.phase;
  }

  const info = $('#qinfo');
  const full = r.qIndex >= 0 ? r.questions?.[r.qIndex] : null;
  if (full && ['question', 'reveal', 'results'].includes(r.phase)) {
    $('#qinfo-title').textContent = `Pregunta ${r.qIndex + 1} / ${r.qTotal} · ${r.arena === 'muro' ? 'Muro' : 'Piso'}`;
    const counts = r.phase === 'question' ? r.live || [] : r.reveal?.counts || [];
    const total = Math.max(1, counts.reduce((a, b) => a + b, 0));
    info.className = '';
    info.replaceChildren(
      el('p', { class: 'qinfo-text' }, full.text),
      el('div', { class: 'live' }, full.options.map((o, i) => {
        const s = TILE_STYLES[i];
        return el('div', { class: 'live-row' },
          el('span', { class: 'lt', style: `background:${s.color}` }, s.letter),
          el('div', {}, el('div', { class: i === full.correct ? 'ok' : '' }, o), el('div', { class: 'bar' }, el('i', { style: `width:${((counts[i] || 0) / total) * 100}%;background:${s.color}` }))),
          el('b', {}, counts[i] || 0));
      })),
    );
  } else if (r.phase === 'waiting' && r.questions?.[r.qIndex + 1]) {
    const nq = r.questions[r.qIndex + 1];
    $('#qinfo-title').textContent = `Sigue ${r.qIndex + 2} / ${r.qTotal} · ${(nq.game || r.settings.game) === 'muro' ? 'Muro' : 'Piso'}`;
    info.className = '';
    info.replaceChildren(el('p', { class: 'qinfo-text' }, nq.text), el('div', { class: 'live' }, nq.options.map((o, i) => el('div', { class: i === nq.correct ? 'live-row ok' : 'empty' }, `${TILE_STYLES[i].letter}  ${o}`))));
  }
}

setInterval(() => {
  const r = state.room;
  if (!r) return;
  const now = net.serverNow();
  const st = $('#stage-time');
  if (r.endsAt && ['starting', 'question', 'waiting'].includes(r.phase)) {
    const s = Math.max(0, Math.ceil((r.endsAt - now) / 1000));
    st.textContent = s;
    st.classList.remove('hidden');
    if (r.phase === 'starting') $('#stage-big').replaceChildren(el('div', {}, el('small', {}, 'Empieza en'), s));
  } else st.classList.add('hidden');
}, 200);
