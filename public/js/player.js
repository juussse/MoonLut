import { Net } from './net.js';
import { GameView } from './view.js';
import { Controls } from './controls.js';
import { Preview } from './preview.js';
import { $, $$, el, toast, shapeSVG, sound, speak, confetti, MOON_LOGO, ICONS } from './ui.js';
import { gameLabel, SKIN_COLORS, CLOTH_COLORS, HATS, BACKS, FACES, TILE_STYLES, ANIMALS, EMOTES, MAX_NAME_LEN, CUSTOMIZE_SECONDS, randomLook } from '/shared/constants.js';

$$('[data-logo]').forEach((e) => { e.innerHTML = MOON_LOGO; });
$('#dice').innerHTML = ICONS.dice;
$('#speak').innerHTML = ICONS.speak;
const paintMute = () => { $('#mute').innerHTML = sound.muted ? ICONS.mute : ICONS.sound; };
paintMute();
$('#mute').addEventListener('click', () => { sound.toggle(); paintMute(); });

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('is-touch', isTouch);

// En computadora se mueve con las flechas; el botón cambia a joystick para usarlo con el ratón
let useJoy = localStorage.getItem('moonlut-joy') === '1';
const paintJoy = () => {
  document.body.classList.toggle('use-joy', useJoy);
  const b = $('#joy-toggle');
  b.innerHTML = useJoy ? ICONS.keyboard : ICONS.joystick;
  b.classList.toggle('on', useJoy);
  b.title = useJoy ? 'Usar flechas' : 'Usar joystick';
  b.setAttribute('aria-label', b.title);
};
paintJoy();
// los botones no se quedan con el foco: así Espacio siempre salta
document.addEventListener('click', (e) => e.target.closest?.('button')?.blur());
$('#joy-toggle').addEventListener('click', () => { useJoy = !useJoy; localStorage.setItem('moonlut-joy', useJoy ? '1' : '0'); paintJoy(); sound.play('pop'); });

const SESSION_KEY = 'moonlut-sesion';
const state = {
  me: null, room: null, preview: null, look: randomLook(),
  pendingJoin: null, screen: 'join', lastPhase: null, lastQ: -1, lastTick: -1, kicked: false, lastScore: 0,
};

const net = new Net({ onMessage, onStatus });
net.onOpen = () => {
  if (state.me) net.send({ t: 'join', code: state.me.code, resume: { id: state.me.id, token: state.me.token } });
  else if (state.pendingJoin) sendJoin(state.pendingJoin);
};
net.connect();

// La plataforma se ve detrás desde la pantalla de inicio
const view = new GameView($('#game'), { net });
const controls = new Controls({ view, net, root: $('#hud'), onEmote: emote });
controls.setEnabled(false);
controls.onPush = () => sound.play('pop');
view.onEvent = onGameEvent;

function onStatus(s) {
  $('#conn').classList.toggle('hidden', s === 'open' || !state.me || state.kicked);
}

// ---------- entrar ----------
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
  if (code.length !== 4) { $('#join-error').textContent = 'Son 4 letras'; return; }
  $('#join').disabled = true;
  sound.play('pop');
  state.pendingJoin = code;
  if (net.ws?.readyState === 1) sendJoin(code);
}

function sendJoin(code) {
  const s = savedSession(code);
  net.send({ t: 'join', code, resume: s ? { id: s.id, token: s.token } : undefined });
}

if (fromLink && savedSession(fromLink)) join();
else if (!isTouch) codeInput.focus();

// ---------- mensajes ----------
function onMessage(m) {
  switch (m.t) {
    case 'joined':
      state.me = { id: m.id, token: m.token, code: m.code };
      state.pendingJoin = null;
      localStorage.setItem(SESSION_KEY, JSON.stringify(state.me));
      history.replaceState(null, '', `/?sala=${m.code}`);
      view.setMyId(m.id);
      buildCustomizer();
      break;
    case 'error':
      $('#join').disabled = false;
      if (state.me) { localStorage.removeItem(SESSION_KEY); showMessage(m.msg); return; }
      state.pendingJoin = null;
      if (savedSession(codeInput.value)) localStorage.removeItem(SESSION_KEY);
      $('#join-error').textContent = m.msg;
      break;
    case 'room':
      state.room = m;
      onRoom(m);
      break;
    case 's':
      view.onSnapshot(m);
      break;
    case 'toast':
      toast(m.msg);
      break;
    case 'kicked':
    case 'closed':
      state.kicked = true;
      localStorage.removeItem(SESSION_KEY);
      net.close();
      showMessage(m.t === 'closed' ? 'La sala terminó.' : (m.reason || 'Saliste de la sala.'));
      break;
  }
}

function showMessage(text) { $('#msg-text').textContent = text; show('msg'); }

function show(screen) {
  state.screen = screen;
  $('#screen-join').classList.toggle('hidden', screen !== 'join');
  $('#screen-custom').classList.toggle('hidden', screen !== 'custom');
  $('#hud').classList.toggle('hidden', screen !== 'hud');
  $('#screen-msg').classList.toggle('hidden', screen !== 'msg');
  controls.setEnabled(screen === 'hud');
  if (screen === 'hud') view.resize();
}

const myPlayer = () => state.room?.players.find((p) => p.id === state.me?.id);
const nameOf = (id) => state.room?.players.find((p) => p.id === id)?.name || '';

// ---------- personalización ----------
const TABS = [
  { id: 'skin', label: 'Piel' }, { id: 'shirt', label: 'Playera' }, { id: 'pants', label: 'Pantalón' },
  { id: 'hat', label: 'Cabeza' }, { id: 'back', label: 'Espalda' }, { id: 'face', label: 'Cara' },
];
let activeTab = 'skin';
let customTimer = null;
let nameDirty = false;

function buildCustomizer() {
  if (state.preview) return;
  state.preview = new Preview($('#preview'), state.look, { joystick: $('.joy-preview') });
  const tabs = $('#tabs');
  const renderTabs = () => tabs.replaceChildren(...TABS.map((t) => el('button', {
    class: 'tab' + (t.id === activeTab ? ' active' : ''), role: 'tab', 'aria-selected': t.id === activeTab ? 'true' : 'false',
    onclick: () => { activeTab = t.id; renderTabs(); renderOptions(); sound.play('pop'); },
  }, t.label)));
  renderTabs();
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
    state.preview?.celebrate();
    sound.play('good');
  });
}

const swatches = (colors, key) => el('div', { class: 'swatches' }, colors.map((c, i) => el('button', {
  class: 'swatch' + (state.look[key] === i ? ' on' : ''), style: `background:${c}`, 'aria-label': `Color ${i + 1}`, 'aria-pressed': state.look[key] === i ? 'true' : 'false',
  onclick: () => setLook(key, i),
})));
const choices = (list, key) => el('div', { class: 'choices' }, list.map((h, i) => el('button', { class: 'choice' + (state.look[key] === i ? ' on' : ''), 'aria-pressed': state.look[key] === i ? 'true' : 'false', onclick: () => setLook(key, i) }, h.label)));

function renderOptions() {
  const L = state.look;
  let content;
  if (activeTab === 'skin') content = [swatches(SKIN_COLORS, 'skin')];
  else if (activeTab === 'shirt') content = [swatches(CLOTH_COLORS, 'shirt')];
  else if (activeTab === 'pants') content = [swatches(CLOTH_COLORS, 'pants')];
  else if (activeTab === 'hat') content = [choices(HATS, 'hat'), L.hat > 0 ? swatches(CLOTH_COLORS, 'hatColor') : null];
  else if (activeTab === 'back') content = [choices(BACKS, 'back'), L.back > 0 ? swatches(CLOTH_COLORS, 'backColor') : null];
  else content = [choices(FACES, 'face')];
  $('#opts').replaceChildren(...content.filter(Boolean));
}

function setLook(key, i) {
  const p = myPlayer();
  if (p && !canCustomize(p)) return;
  state.look = { ...state.look, [key]: i };
  state.preview?.setLook(state.look);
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

// ---------- estado de la sala ----------
function onRoom(r) {
  const p = myPlayer();
  if (!p) return;
  view.onRoom(r);
  document.body.classList.toggle('no-push', !r.settings.push);
  controls.pushAllowed = r.settings.push;

  if (!state.lookSynced) {
    state.lookSynced = true;
    state.look = { ...p.look };
    state.preview?.setLook(state.look);
    renderOptions();
  }
  if (document.activeElement !== $('#name') && !nameDirty) $('#name').value = p.name;
  $('#me-name').textContent = p.name;
  if (p.score !== state.lastScore) {
    const sc = $('#me-score');
    sc.textContent = p.score;
    sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump');
    state.lastScore = p.score;
  }

  const customizing = canCustomize(p) && !p.inArena;
  if (customizing) { if (state.screen !== 'custom') show('custom'); }
  else if (state.screen !== 'hud') {
    show('hud');
    sound.play('start');
    if (state.preview) { state.preview.stop(); state.preview = null; }
  }

  const total = r.players.length;
  $('#lobby-count').textContent = `${total} en la sala`;
  $('#ready').textContent = r.phase === 'lobby' && p.ready ? 'Esperando' : 'Listo';

  if (r.phase !== state.lastPhase || r.qIndex !== state.lastQ) {
    onPhaseChange(r, p, state.lastPhase);
    state.lastPhase = r.phase;
    state.lastQ = r.qIndex;
  }
  renderQuestion(r);
  renderRank(r);
  if (r.phase === 'results') renderScoreboard(r);
}

function onPhaseChange(r, p, prev) {
  $('#scoreboard').classList.add('hidden');
  $('#podium').classList.add('hidden');
  if (r.phase === 'question') { sound.play('go'); if (localStorage.getItem('moonlut-leer') === '1') speakQuestion(); }
  if (r.phase === 'reveal' && r.reveal) {
    const gain = r.reveal.gains[p.id];
    if (gain > 0) { flash(`+${gain}`, 'good', 'Correcto'); sound.play('good'); }
    else if (gain === 0) { flash('Casi', 'bad'); setTimeout(() => sound.play('fall'), r.arena === 'muro' ? 400 : 1000); }
  }
  if (r.phase === 'results' && p.eliminated) flash('Espectador', 'info');
  const arenaName = gameLabel(r.arena);
  if (r.arena !== state.lastArena && ['waiting', 'question'].includes(r.phase)) { flash(arenaName, 'info'); state.lastArena = r.arena; }
  if (r.phase === 'podium') renderPodium(r);
}

function flash(text, kind, sub) {
  const host = $('#flash-host');
  host.replaceChildren(el('div', { class: `flash ${kind}` }, sub ? el('small', {}, sub) : null, text));
}

function speakQuestion() {
  const q = state.room?.question;
  if (q) speak(`${q.text}. ${q.options.map((o, i) => `${TILE_STYLES[i].letter}: ${o}`).join('. ')}`);
}
$('#speak').addEventListener('click', () => { localStorage.setItem('moonlut-leer', '1'); speakQuestion(); });

function renderQuestion(r) {
  const q = r.question;
  const card = $('#qcard');
  const showQ = q && (r.phase === 'question' || r.phase === 'reveal');
  if (!showQ) { card.classList.add('hidden'); card.dataset.key = ''; return; }
  const key = `${r.qIndex}|${r.phase}`;
  if (card.dataset.key === key) return;
  const entering = card.classList.contains('hidden');
  card.dataset.key = key;
  card.classList.remove('hidden');
  if (entering) { card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter'); }
  $('#qnum').textContent = `${String(r.qIndex + 1).padStart(2, '0')} / ${String(r.qTotal).padStart(2, '0')}`;
  $('#qtext').textContent = q.text;
  const rev = r.reveal;
  const ans = $('#answers');
  ans.style.setProperty('--n', q.options.length);
  ans.replaceChildren(...q.options.map((o, i) => {
    const s = TILE_STYLES[i];
    const cls = rev ? (i === rev.correct ? 'ans correct' : 'ans dim') : 'ans';
    return el('div', { class: cls, style: `--c:${s.color}` }, el('span', { class: 'lt' }, s.letter, shapeSVG(s.shape, '#fff', 11)), el('span', {}, o));
  }));
  const ex = $('#explain');
  if (rev && rev.explanation) { ex.textContent = rev.explanation; ex.classList.remove('hidden'); } else ex.classList.add('hidden');
}

function renderRank(r) {
  const sorted = [...r.players].filter((p) => p.inArena || p.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  $('#rank').replaceChildren(...sorted.map((p, i) => el('li', { class: p.id === state.me.id ? 'me' : '' }, el('span', { class: 'n' }, i + 1), el('span', { class: 'nm' }, p.name), el('span', {}, p.score))));
}

// avisos de lo que pasa en la plataforma
function onGameEvent(ev) {
  const feed = $('#feed');
  let line = null;
  if (ev.k === 'push') line = [el('b', {}, nameOf(ev.a)), ' empujó a ', el('b', {}, nameOf(ev.b))];
  else if (ev.k === 'bump') line = [el('b', {}, nameOf(ev.b)), ' salió volando'];
  if (ev.b === state.me?.id && (ev.k === 'push' || ev.k === 'sweep' || ev.k === 'bump')) sound.play('pop');
  if (!line || !feed) return;
  feed.prepend(el('p', {}, ...line));
  while (feed.children.length > 3) feed.lastChild.remove();
  setTimeout(() => feed.lastChild && feed.lastChild.remove(), 4200);
}

// relojes
setInterval(() => {
  const r = state.room;
  if (!r) return;
  const now = net.serverNow();
  const p = myPlayer();
  const cd = $('#countdown');
  let secs = -1, label = '', total = CUSTOMIZE_SECONDS * 1000, left = 0;
  if (r.phase === 'starting') { left = r.endsAt - now; label = 'Empieza en'; }
  else if (p && p.cust > now && !p.inArena) { left = p.cust - now; label = 'Entras en'; }
  if (left > 0) secs = Math.ceil(left / 1000);
  cd.classList.toggle('hidden', secs < 0);
  if (secs >= 0) {
    cd.replaceChildren(label, el('b', {}, secs));
    cd.style.setProperty('--p', Math.max(0, left / total).toFixed(3));
    cd.classList.toggle('urgent', secs <= 3);
    if (secs <= 3 && secs !== state.lastTick) { state.lastTick = secs; if (secs > 0) sound.play('tick'); }
  }

  if (r.phase === 'question' && r.question) {
    const tot = r.question.time * 1000;
    const rem = Math.max(0, r.endsAt - now);
    const s = Math.ceil(rem / 1000);
    $('#qtime').textContent = s;
    $('#qtime').classList.toggle('urgent', s <= 3);
    $('#qbar').style.setProperty('--p', (rem / tot).toFixed(3));
    $('#qbar').classList.toggle('urgent', s <= 3);
    if (s <= 3 && s > 0 && s !== state.qTick) { state.qTick = s; sound.play('tick'); }
  } else if (r.phase === 'reveal') {
    $('#qtime').textContent = '';
    $('#qbar').style.setProperty('--p', 0);
  }

  const st = $('#status');
  if (r.phase === 'waiting') {
    st.classList.remove('hidden');
    if (r.endsAt) st.replaceChildren('Siguiente en ', el('b', {}, Math.max(0, Math.ceil((r.endsAt - now) / 1000))));
    else st.replaceChildren(`Pregunta ${r.qIndex + 2} de ${r.qTotal}`);
  } else st.classList.add('hidden');
}, 150);

function renderScoreboard(r) {
  const sb = $('#scoreboard');
  if (!sb.classList.contains('hidden')) return;
  const sorted = [...r.players].filter((p) => p.inArena || p.score > 0).sort((a, b) => b.score - a.score);
  const myRank = sorted.findIndex((p) => p.id === state.me.id) + 1;
  sb.replaceChildren(el('div', { class: 'board panel cut' },
    el('h2', {}, `Pregunta ${r.qIndex + 1} de ${r.qTotal}`),
    el('ol', {}, sorted.slice(0, 6).map((p, i) => el('li', { class: p.id === state.me.id ? 'me' : '' },
      el('span', { class: 'r' }, i + 1), el('span', { class: 'nm' }, p.name), el('span', { class: 'g' }, p.gain > 0 ? `+${p.gain}` : ''), el('span', { class: 's' }, p.score)))),
    myRank > 6 ? el('p', { class: 'foot' }, `${myRank}. ${myPlayer().name} — ${myPlayer().score}`) : null,
  ));
  sb.classList.remove('hidden');
}

function renderPodium(r) {
  const pd = $('#podium');
  const sorted = [...r.players].sort((a, b) => b.score - a.score);
  const myRank = sorted.findIndex((p) => p.id === state.me.id) + 1;
  pd.replaceChildren(el('div', { class: 'board panel cut' },
    el('h2', {}, 'Resultado final'),
    el('div', { class: 'podium' }, [1, 0, 2].map((i) => sorted[i]
      ? el('div', { class: `step p${i + 1}` }, el('span', { class: 'pos' }, i + 1), el('span', { class: 'nm' }, sorted[i].name), el('span', { class: 's' }, sorted[i].score))
      : el('div', {}))),
    el('p', { class: 'foot' }, `Tu lugar: ${myRank} de ${sorted.length}`),
    el('button', { class: 'btn btn-big btn-moon', onclick: () => pd.classList.add('hidden') }, 'Cerrar'),
  ));
  pd.classList.remove('hidden');
  confetti(document.body);
  sound.play('start');
}

function emote(i) {
  if (i < 0 || i >= EMOTES.length) return;
  net.send({ t: 'emote', e: i });
}
$$('[data-emote]').forEach((b) => b.addEventListener('click', () => emote(Number(b.dataset.emote))));
