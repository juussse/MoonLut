// Prueba de extremo a extremo: un anfitrión y 15 participantes simulados.
// Uso: inicia el servidor (npm start) y en otra terminal: npm test
import WebSocket from 'ws';

const URL = process.env.URL || 'ws://localhost:3000/ws';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'OK ' : 'FALLA'}  ${name} ${extra}`); };

function client() {
  const ws = new WebSocket(URL);
  const c = { ws, msgs: [], room: null, snap: null, toasts: [] };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    c.msgs.push(m);
    if (m.t === 'room') c.room = m;
    if (m.t === 's') c.snap = m;
    if (m.t === 'toast') c.toasts.push(m.msg);
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.open = new Promise((r) => ws.on('open', r));
  c.wait = async (pred, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const m = c.msgs.find(pred); if (m) return m; await sleep(20); }
    return null;
  };
  return c;
}

const questions = [
  { text: '¿Es seguro compartir tu contraseña con un amigo?', options: ['Sí', 'No'], correct: 1, time: 5, explanation: 'Tu contraseña es solo tuya.' },
  { text: '¿Cuál es una contraseña más fuerte?', options: ['123456', 'MiPerro', 'Luna-Verde-27!', 'contraseña'], correct: 2, time: 5 },
];

const host = client();
await host.open;
host.send({ t: 'host_create', questions: [...questions, { text: 'mala', options: ['x'], correct: 0 }], settings: { mode: 'todos', push: true } });
const ok = await host.wait((m) => m.t === 'host_ok');
check('El anfitrión crea la sala con código de 4 letras', !!ok && /^[A-Z]{4}$/.test(ok.code), ok?.code);
const code = ok.code;
await sleep(300);
check('Se descartan preguntas inválidas del Excel', host.room?.qTotal === 2, `(${host.room?.qTotal})`);

const bad = client(); await bad.open;
bad.send({ t: 'join', code: 'ZZZZ' });
check('Código incorrecto muestra error', !!(await bad.wait((m) => m.t === 'error')));
bad.ws.close();

const bots = [];
for (let i = 0; i < 15; i++) {
  const b = client(); await b.open;
  b.send({ t: 'join', code });
  b.joined = await b.wait((m) => m.t === 'joined');
  bots.push(b);
}
check('Entran 15 participantes solo con el código', bots.every((b) => b.joined), `(${bots.filter((b) => b.joined).length}/15)`);
await sleep(400);

bots[0].send({ t: 'custom', look: { skin: 2, shirt: 3, pants: 4, hat: 2, hatColor: 1, face: 3 }, name: 'Luna' });
bots[1].send({ t: 'custom', look: {}, name: 'pendejo' });
await sleep(400);
const me0 = host.room.players.find((p) => p.id === bots[0].joined.id);
check('La personalización llega al anfitrión', me0?.name === 'Luna' && me0.look.hat === 2 && me0.look.face === 3);
check('Apodos groseros se rechazan', bots[1].toasts.some((t) => t.includes('no se puede')));

host.send({ t: 'host', cmd: 'start' });
await sleep(300);
check('Al empezar hay 10 s para personalizar', host.room.phase === 'starting' && Math.abs(host.room.endsAt - host.room.now - 10000) < 400);
await sleep(5000);
bots[2].send({ t: 'custom', look: { shirt: 7 } });
await sleep(300);
check('Todavía se puede personalizar durante esos 10 s', host.room.players.find((p) => p.id === bots[2].joined.id).look.shirt === 7);
await sleep(5200);
check('Al acabar los 10 s todos entran a la plataforma', host.room.phase === 'waiting' && host.room.players.every((p) => p.inArena));
bots[3].send({ t: 'custom', look: { shirt: 9 } });
await sleep(300);
check('Después de los 10 s ya no se puede personalizar', bots[3].toasts.some((t) => t.includes('terminó')));

// Llega alguien tarde: también tiene 10 s
const late = client(); await late.open;
late.send({ t: 'join', code });
const lj = await late.wait((m) => m.t === 'joined');
await sleep(300);
const lp = host.room.players.find((p) => p.id === lj.id);
check('Quien llega tarde recibe sus propios 10 s', lp && lp.cust > 0 && !lp.inArena);

// Colisiones: dos bots caminan uno contra otro
await sleep(1000); // terminan de caer al spawnear
const pos = (c, id) => c.snap.p.find((x) => x[0] === id);
const A = bots[4], B = bots[5];
const aId = A.joined.id, bId = B.joined.id;
let pa = pos(host, aId), pb = pos(host, bId);
// los llevo a puntos cercanos usando "tocar para moverse"
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [-3, 5] });
B.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [-1.5, 5] });
for (const b of bots) if (b !== A && b !== B) b.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [4, -4] });
await sleep(3000);
pa = pos(host, aId); pb = pos(host, bId);
const startB = pb[1];
// A camina hacia la derecha, directo contra B
A.send({ t: 'in', mx: 1, mz: 0, jc: 0, pc: 0, ts: 1 });
let minDist = 99;
const t0 = Date.now();
while (Date.now() - t0 < 1200) {
  const a = pos(host, aId), b = pos(host, bId);
  minDist = Math.min(minDist, Math.hypot(a[1] - b[1], a[3] - b[3]));
  await sleep(50);
}
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1 });
await sleep(300);
pb = pos(host, bId);
check('Los personajes chocan y no se atraviesan', minDist >= 0.8, `(distancia mínima ${minDist.toFixed(2)})`);
check('Caminar contra alguien lo desplaza', pb[1] > startB + 1, `(B pasó de x=${startB} a x=${pb[1]})`);
// A se acomoda justo detrás de B, mirando hacia B, y empuja
pa = pos(host, aId);
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 9, tg: [pb[1] - 1.6, pb[3]] });
await sleep(1500);
A.send({ t: 'in', mx: 1, mz: 0, jc: 0, pc: 0, ts: 9 });
await sleep(120);
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 9 });
await sleep(300);
const before = pos(host, bId);
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 1, ts: 9 }); // botón empujar
await sleep(900);
const after = pos(host, bId);
const moved = Math.hypot(after[1] - before[1], after[3] - before[3]);
check('El botón de empujar lanza al otro personaje', moved > 1.2, `(se movió ${moved.toFixed(2)}; A=${JSON.stringify(pos(host, aId))} B antes=${JSON.stringify(before)} B después=${JSON.stringify(after)})`);
check('El empujón llega como evento', host.msgs.some((m) => m.t === 's' && m.ev?.some((e) => e.k === 'push' && e.a === aId && e.b === bId)));

// Pregunta 1 (verdadero/falso): la mitad a la derecha (correcta), la mitad a la izquierda
host.send({ t: 'host', cmd: 'next' });
await sleep(300);
check('La pregunta llega a participantes sin revelar la respuesta', bots[0].room.phase === 'question' && bots[0].room.question.options.length === 2 && bots[0].room.question.correct === undefined);
bots.forEach((b, i) => b.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: b === A ? 1 : 0, ts: 2 + i, tg: i < 8 ? [3 + (i % 3), -4 + i] : [-3 - (i % 3), -4 + (i - 8)] }));
await sleep(5600);
check('Al acabar el tiempo se revela la respuesta', host.room.phase === 'reveal' && host.room.reveal.correct === 1);
const gains = host.room.reveal.gains;
const right = bots.slice(0, 8).filter((b) => gains[b.joined.id] >= 100).length;
const wrong = bots.slice(8).filter((b) => gains[b.joined.id] === 0).length;
check('Quien está en la losa correcta gana puntos', right === 8, `(${right}/8)`);
check('Quien está en la losa incorrecta no gana', wrong === 7, `(${wrong}/7)`);
await sleep(1600);
const fallen = bots.slice(8).filter((b) => { const s = pos(host, b.joined.id); return !s || (s[5] & 8) || s[2] < -0.5; }).length;
check('Las losas incorrectas caen con quienes estaban encima', fallen === 7, `(${fallen}/7)`);
await sleep(2200);
check('Después se muestra el marcador', host.room.phase === 'results');
await sleep(5200);
check('Todos reaparecen en modo "Todos juegan"', host.room.phase === 'waiting' && host.snap.p.length >= 15, `(${host.snap.p.length} en la plataforma)`);

host.send({ t: 'host', cmd: 'next' });
await sleep(300);
check('Pregunta de 4 opciones', host.room.question.options.length === 4);
host.send({ t: 'host', cmd: 'endTime' });
await sleep(300);
check('El anfitrión puede terminar el tiempo antes', host.room.phase === 'reveal');
await sleep(3500 + 5200);
check('Al terminar las preguntas aparece el podio', host.room.phase === 'podium');

// Reconexión
const r0 = bots[0];
const { id, token } = r0.joined;
r0.ws.terminate();
await sleep(400);
const again = client(); await again.open;
again.send({ t: 'join', code, resume: { id, token } });
const rj = await again.wait((m) => m.t === 'joined');
await sleep(300);
const rp = host.room.players.find((p) => p.id === id);
check('Al reconectarse recupera apodo y puntos', rj?.resumed && rp.name === 'Luna' && rp.connected && rp.score > 0);

host.send({ t: 'host', cmd: 'kick', id: bots[6].joined.id });
check('El anfitrión puede sacar a alguien', !!(await bots[6].wait((m) => m.t === 'kicked')));

const fails = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - fails}/${results.length} pruebas pasaron`);
process.exit(fails ? 1 : 0);
