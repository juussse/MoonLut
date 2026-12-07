import { Net } from './net.js';
import { GameView } from './view.js';
import { Controls } from './controls.js';
import { Preview } from './preview.js';
import { $, $$, el, toast, shapeSVG, sound, speak, confetti, MOON_LOGO } from './ui.js';
import { SKIN_COLORS, CLOTH_COLORS, HATS, FACES, TILE_STYLES, ANIMALS, EMOTES, MAX_NAME_LEN, randomLook } from '/shared/constants.js';

$$('[data-logo]').forEach((e) => { e.innerHTML = MOON_LOGO; });

const SESSION_KEY = 'moonlut-sesion';
const state = {
  me: null, // { id, token, code }
  room: null,
  view: null,
  controls: null,
  preview: null,
  look: randomLook(),
  pendingJoin: null,
  screen: 'join',
  lastPhase: null,
  lastQ: -1,
  lastTick: -1,
  kicked: false,
};

const net = new Net({ onMessage, onStatus });
net.onOpen = () => {
  // al reconectar, recupero mi lugar en la sala
  if (state.me) net.send({ t: 'join', code: state.me.code, resume: { id: state.me.id, token: state.me.token } });
  else if (state.pendingJoin) sendJoin(state.pendingJoin);
};
net.connect();

function onStatus(s) {
  $('#conn').classList.toggle('hidden', s === 'open' || !state.me || state.kicked);
}

// ---------- Entrar ----------
const codeInput = $('#code');
const params = new URLSearchParams(location.search);
const fromLink = (params.get('sala') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
codeInput.value = fromLink;
codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-ZÑ]/g, '').slice(0, 4);
  $('#join-error').textContent = '';
});
codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('#join').addEventListener('click', join);

function savedSession(code) {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY)); return s && s.code === code ? s : null; } catch { return null; }
}

function join() {
  const code = codeInput.value.trim();
  if (code.length !== 4) { $('#join-error').textContent = 'El código tiene 4 letras.'; return; }
  $('#join').disabled = true;
  $('#join').textContent = 'Entrando…';
  sound.play('pop');
  state.pendingJoin = code;
  if (net.ws?.readyState === 1) sendJoin(code);
}

function sendJoin(code) {
  const s = savedSession(code);
  net.send({ t: 'join', code, resume: s ? { id: s.id, token: s.token } : undefined });
}

// Si recargó la página dentro de una partida, vuelve solo
if (fromLink && savedSession(fromLink)) join();
else codeInput.focus();

// ---------- Mensajes del servidor ----------
function onMessage(m) {
  switch (m.t) {
    case 'joined':
      state.me = { id: m.id, token: m.token, code: m.code };
      state.pendingJoin = null;
      localStorage.setItem(SESSION_KEY, JSON.stringify(state.me));
      history.replaceState(null, '', `/?sala=${m.code}`);
      startGame();
      break;
    case 'error':
      $('#join').disabled = false;
      $('#join').textContent = 'Entrar';
      if (state.me) { // no pudo recuperar su lugar
        localStorage.removeItem(SESSION_KEY);
        showMessage(m.msg);
        return;
      }
      state.pendingJoin = null;
      if (savedSession(codeInput.value)) { localStorage.removeItem(SESSION_KEY); }
      $('#join-error').textContent = m.msg;
      break;
    case 'room':
      state.room = m;
      onRoom(m);
      break;
    case 's':
      state.view?.onSnapshot(m);
      if (m.ev) for (const e of m.ev) if (e.k === 'push' && (e.a === state.me?.id || e.b === state.me?.id)) sound.play('pop');
      break;
    case 'toast':
      toast(m.msg);
      break;
    case 'kicked':
      state.kicked = true;
      localStorage.removeItem(SESSION_KEY);
      net.close();
      showMessage(m.reason || 'Saliste de la sala.');
      break;
    case 'closed':
      localStorage.removeItem(SESSION_KEY);
      state.kicked = true;
      net.close();
      showMessage('La sala terminó. ¡Gracias por jugar!');
      break;
  }
}

function showMessage(text) {
  $('#msg-text').textContent = text;
  show('msg');
}

function show(screen) {
  state.screen = screen;
  $('#screen-join').classList.toggle('hidden', screen !== 'join');
  $('#screen-custom').classList.toggle('hidden', screen !== 'custom');
  $('#hud').classList.toggle('hidden', screen !== 'hud');
  $('#screen-msg').classList.toggle('hidden', screen !== 'msg');
  state.controls?.setEnabled(screen === 'hud');
  if (screen === 'hud') state.view?.resize();
}

function startGame() {
  if (state.view) return;
  state.view = new GameView($('#game'), { net });
  state.view.setMyId(state.me.id);
  state.controls = new Controls({ view: state.view, net, root: $('#hud'), onEmote: emote });
  state.controls.setEnabled(false);
  buildCustomizer();
}

function myPlayer() {
  return state.room?.players.find((p) => p.id === state.me?.id);
}

// ---------- Personalización ----------
const TABS = [
  { id: 'skin', label: 'Piel' },
  { id: 'shirt', label: 'Playera' },
  { id: 'pants', label: 'Pantalón' },
  { id: 'hat', label: 'Sombrero' },
  { id: 'face', label: 'Cara' },
];
let activeTab = 'skin';
let customTimer = null;
let nameDirty = false;

function buildCustomizer() {
  state.preview = new Preview($('#preview'), state.look);
  const tabs = $('#tabs');
  tabs.replaceChildren(...TABS.map((t) => el('button', {
    class: 'tab' + (t.id === activeTab ? ' active' : ''), role: 'tab', 'aria-selected': t.id === activeTab ? 'true' : 'false',
    onclick: () => { activeTab = t.id; buildCustomizer.renderTabs(); renderOptions(); },
  }, t.label)));
  buildCustomizer.renderTabs = () => $$('.tab', tabs).forEach((b, i) => { const on = TABS[i].id === activeTab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  renderOptions();

  const name = $('#name');
  name.addEventListener('input', () => { nameDirty = true; clearTimeout(name._t); name._t = setTimeout(sendCustom, 700); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { name.blur(); sendCustom(); } });
  name.addEventListener('blur', () => { if (nameDirty) sendCustom(); });
  $('#dice').addEventListener('click', () => {
    name.value = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]} ${Math.floor(Math.random() * 90) + 10}`.slice(0, MAX_NAME_LEN);
    nameDirty = true;
    sound.play('pop');
    sendCustom();
  });
  $('#ready').addEventListener('click', () => {
    net.send({ t: 'ready' });
    sendCustom();
    state.preview.celebrate();
    sound.play('good');
  });
}

function swatches(colors, key) {
  return el('div', { class: 'swatches' }, colors.map((c, i) => el('button', {
    class: 'swatch' + (state.look[key] === i ? ' on' : ''), style: `background:${c}`, 'aria-label': `Color ${i + 1}`, 'aria-pressed': state.look[key] === i ? 'true' : 'false',
    onclick: () => setLook(key, i),
  })));
}

function renderOptions() {
  const box = $('#opts');
  const L = state.look;
  let content;
  if (activeTab === 'skin') content = swatches(SKIN_COLORS, 'skin');
  else if (activeTab === 'shirt') content = swatches(CLOTH_COLORS, 'shirt');
  else if (activeTab === 'pants') content = swatches(CLOTH_COLORS, 'pants');
  else if (activeTab === 'hat') {
    content = el('div', {},
      el('div', { class: 'choices' }, HATS.map((h, i) => el('button', { class: 'choice' + (L.hat === i ? ' on' : ''), 'aria-pressed': L.hat === i ? 'true' : 'false', onclick: () => setLook('hat', i) }, h.label))),
      L.hat > 0 ? el('p', { class: 'label small' }, 'Color') : null,
      L.hat > 0 ? swatches(CLOTH_COLORS, 'hatColor') : null,
    );
  } else {
    content = el('div', { class: 'choices' }, FACES.map((f, i) => el('button', { class: 'choice' + (L.face === i ? ' on' : ''), 'aria-pressed': L.face === i ? 'true' : 'false', onclick: () => setLook('face', i) }, f.label)));
  }
  box.replaceChildren(content);
}

function setLook(key, i) {
  const p = myPlayer();
  if (p && !canCustomize(p)) { toast('El tiempo para personalizar terminó.'); return; }
  state.look = { ...state.look, [key]: i };
  state.preview.setLook(state.look);
  renderOptions();
  sound.play('pop');
  clearTimeout(customTimer);
  customTimer = setTimeout(sendCustom, 120);
}

function sendCustom() {
  nameDirty = false;
  net.send({ t: 'custom', look: state.look, name: $('#name').value.trim() });
}

function canCustomize(p) {
  const r = state.room;
  return r.phase === 'lobby' || r.phase === 'starting' || p.cust > net.serverNow();
}

// ---------- Estado de la sala ----------
function onRoom(r) {
  const p = myPlayer();
  if (!p) return;
  state.view?.onRoom(r);

  // la primera vez tomo lo que el servidor guardó (por ejemplo, al reconectar)
  if (!state.lookSynced) {
    state.lookSynced = true;
    state.look = { ...p.look };
    state.preview?.setLook(state.look);
    renderOptions();
  }
  const nameInput = $('#name');
  if (document.activeElement !== nameInput && !nameDirty) nameInput.value = p.name;
  $('#me-name').textContent = p.name;
  $('#me-score').textContent = p.score;

  const customizing = canCustomize(p) && !p.inArena;
  if (customizing) {
    if (state.screen !== 'custom') show('custom');
  } else if (state.screen !== 'hud') {
    show('hud');
    sound.play('start');
    if (state.preview) { state.preview.stop(); state.preview = null; }
  }

  const total = r.players.length;
  $('#lobby-status').textContent = r.phase === 'lobby'
    ? (p.ready ? `¡Listo! Espera a que empiece la partida · ${total} ${total === 1 ? 'persona' : 'personas'} en la sala` : `Personaliza tu personaje y toca "¡Listo!" · ${total} ${total === 1 ? 'persona' : 'personas'} en la sala`)
    : 'Entras a la partida en cuanto acabe el tiempo.';

  if (r.phase !== state.lastPhase || r.qIndex !== state.lastQ) {
    onPhaseChange(r, p, state.lastPhase);
    state.lastPhase = r.phase;
    state.lastQ = r.qIndex;
  }
  renderQuestion(r);
  if (r.phase === 'results') renderScoreboard(r);
}

function onPhaseChange(r, p, prev) {
  const big = $('#big-msg');
  big.classList.add('hidden');
  $('#scoreboard').classList.add('hidden');
  $('#podium').classList.add('hidden');
  if (r.phase === 'question') { sound.play('go'); speakQuestion(false); }
  if (r.phase === 'reveal' && r.reveal) {
    const gain = r.reveal.gains[p.id];
    if (gain === undefined) { /* no estaba en la plataforma */ }
    else if (gain > 0) { bigMsg(`¡Correcto! +${gain}`, 'good'); sound.play('good'); }
    else { bigMsg(r.settings.mode === 'ultimo' ? '¡Oh no! Te caíste' : '¡Casi! La siguiente es tuya', 'bad'); setTimeout(() => sound.play('fall'), 1000); }
  }
  if (r.phase === 'results' && p.eliminated) bigMsg('Ahora eres espectador. ¡Echa porras con los gestos!', 'info');
  if (r.phase === 'waiting' && (prev === 'starting' || prev === 'lobby' || prev === null)) bigMsg('¡Bienvenidos a la plataforma! Toca el piso para caminar', 'info', 3500);
  if (r.phase === 'podium') renderPodium(r);
}

function bigMsg(text, kind, ms = 2600) {
  const big = $('#big-msg');
  big.textContent = text;
  big.className = `big-msg ${kind}`;
  clearTimeout(bigMsg.t);
  bigMsg.t = setTimeout(() => big.classList.add('hidden'), ms);
}

function speakQuestion(force) {
  const q = state.room?.question;
  if (!q) return;
  if (!force && localStorage.getItem('moonlut-leer') !== '1') return;
  speak(`${q.text}. ${q.options.map((o, i) => `${TILE_STYLES[i].letter}: ${o}`).join('. ')}`);
}
$('#speak').addEventListener('click', () => { localStorage.setItem('moonlut-leer', '1'); speakQuestion(true); });
$('#mute').textContent = sound.muted ? '🔇' : '🔊';
$('#mute').addEventListener('click', () => { $('#mute').textContent = sound.toggle() ? '🔇' : '🔊'; });

function renderQuestion(r) {
  const q = r.question;
  const bar = $('#qbar');
  if (!q) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  $('#qnum').textContent = `${r.qIndex + 1}/${r.qTotal}`;
  $('#qtext').textContent = q.text;
  const rev = r.reveal;
  const key = `${r.qIndex}|${r.phase}`;
  if ($('#answers').dataset.key !== key) {
    $('#answers').dataset.key = key;
    $('#answers').replaceChildren(...q.options.map((o, i) => {
      const s = TILE_STYLES[i];
      const cls = rev ? (i === rev.correct ? 'ans correct' : 'ans dim') : 'ans';
      return el('div', { class: cls, style: `--c:${s.color}` },
        el('span', { class: 'ans-badge' }, shapeSVG(s.shape, '#fff', 18), el('b', {}, s.letter)), el('span', { class: 'ans-text' }, o));
    }));
  }
  const ex = $('#explain');
  if (rev && rev.explanation) { ex.textContent = rev.explanation; ex.classList.remove('hidden'); } else ex.classList.add('hidden');
}

// cuenta regresiva (se actualiza seguido)
setInterval(() => {
  const r = state.room;
  if (!r) return;
  const now = net.serverNow();
  const p = myPlayer();
  // banner de personalización
  const banner = $('#cust-banner');
  let secs = -1, text = '';
  if (r.phase === 'starting') { secs = Math.ceil((r.endsAt - now) / 1000); text = `¡La partida empieza en ${Math.max(0, secs)}! Termina de personalizar`; }
  else if (p && p.cust > now) { secs = Math.ceil((p.cust - now) / 1000); text = `Entras a la partida en ${Math.max(0, secs)} segundos`; }
  banner.classList.toggle('hidden', secs < 0);
  if (secs >= 0) { banner.textContent = text; banner.classList.toggle('urgent', secs <= 3); }
  if (secs >= 0 && secs <= 3 && secs !== state.lastTick) { state.lastTick = secs; if (secs > 0) sound.play('tick'); }

  // reloj de la pregunta
  if (r.phase === 'question' && r.question) {
    const total = r.question.time * 1000;
    const left = Math.max(0, r.endsAt - now);
    const s = Math.ceil(left / 1000);
    $('#timer-num').textContent = s;
    const ring = $('#timer-ring');
    const C = 2 * Math.PI * 19;
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = C * (1 - left / total);
    $('.timer').classList.toggle('urgent', s <= 3);
    if (s <= 3 && s > 0 && s !== state.qTick) { state.qTick = s; sound.play('tick'); }
  } else {
    $('#timer-num').textContent = r.phase === 'reveal' || r.phase === 'results' ? '✓' : '';
    $('#timer-ring').style.strokeDashoffset = 0;
    $('.timer').classList.remove('urgent');
  }
  // indicación de espera
  if (r.phase === 'waiting' && r.endsAt) {
    const s = Math.ceil((r.endsAt - now) / 1000);
    $('#tip').textContent = `Siguiente pregunta en ${Math.max(0, s)}…`;
  } else if (r.phase === 'waiting') $('#tip').textContent = 'Esperando la siguiente pregunta · Toca el piso para caminar';
  else if (r.phase === 'question') $('#tip').textContent = '¡Ve a la losa de la respuesta correcta!';
  else $('#tip').textContent = '';
}, 200);

function renderScoreboard(r) {
  const sb = $('#scoreboard');
  const sorted = [...r.players].filter((p) => p.inArena || p.score > 0).sort((a, b) => b.score - a.score);
  const myRank = sorted.findIndex((p) => p.id === state.me.id) + 1;
  sb.replaceChildren(el('div', { class: 'card board' },
    el('h2', {}, 'Marcador'),
    el('ol', {}, sorted.slice(0, 8).map((p, i) => el('li', { class: p.id === state.me.id ? 'me' : '' },
      el('span', { class: 'rank' }, i + 1), el('span', { class: 'nm' }, p.name), p.gain > 0 ? el('span', { class: 'gain' }, `+${p.gain}`) : el('span', { class: 'gain' }), el('b', {}, p.score)))),
    myRank > 8 ? el('p', { class: 'hint' }, `Vas en el lugar ${myRank} con ${myPlayer().score} puntos`) : null,
  ));
  sb.classList.remove('hidden');
}

function renderPodium(r) {
  const pd = $('#podium');
  const sorted = [...r.players].sort((a, b) => b.score - a.score);
  const medals = ['🥇', '🥈', '🥉'];
  const myRank = sorted.findIndex((p) => p.id === state.me.id) + 1;
  pd.replaceChildren(el('div', { class: 'card board podium-card' },
    el('h2', {}, '¡Gracias por jugar!'),
    el('div', { class: 'podium' }, [1, 0, 2].map((i) => sorted[i] ? el('div', { class: `step step-${i + 1}` }, el('span', { class: 'medal' }, medals[i]), el('span', { class: 'nm' }, sorted[i].name), el('b', {}, sorted[i].score)) : null)),
    el('p', { class: 'hint' }, `Quedaste en el lugar ${myRank} de ${sorted.length}. ¡Muy bien!`),
    el('button', { class: 'btn btn-moon', onclick: () => pd.classList.add('hidden') }, 'Ver la plataforma'),
  ));
  pd.classList.remove('hidden');
  confetti(document.body);
  sound.play('start');
}

// gestos
function emote(i) {
  if (i < 0 || i >= EMOTES.length) return;
  net.send({ t: 'emote', e: i });
}
$$('[data-emote]').forEach((b) => b.addEventListener('click', () => emote(Number(b.dataset.emote))));
