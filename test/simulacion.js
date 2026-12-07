// Prueba de extremo a extremo: un anfitrión y 15 participantes simulados.
// Uso: inicia el servidor (npm start) y en otra terminal: npm test
import WebSocket from 'ws';
import { subTiles, doorCenters, BUMPERS, cuadroHalf } from '../shared/constants.js';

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
host.send({ t: 'host_create', questions: [...questions, { text: 'mala', options: ['x'], correct: 0 }], settings: { mode: 'todos', push: true, obstacles: false } });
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
A.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [-3, 2.5] });
B.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [-1.5, 2.5] });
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
check('Caminar contra alguien lo desplaza', pb[1] > startB + 0.4, `(B pasó de x=${startB} a x=${pb[1]})`);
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
const q1 = bots[0].room.question;
check('La pregunta trae losas agrietadas en cada zona', Array.isArray(q1.cracked) && q1.cracked.length > 0, `(${q1.cracked?.length} agrietadas)`);
const subs = subTiles(2);
const center = (k) => [(subs[k].x0 + subs[k].x1) / 2, (subs[k].z0 + subs[k].z1) / 2];
const safeRight = subs.map((x, k) => k).filter((k) => subs[k].q === 1 && !q1.cracked.includes(k));
const crackedRight = q1.cracked.filter((k) => subs[k].q === 1);
const left = subs.map((x, k) => k).filter((k) => subs[k].q === 0);
// 7 en losas firmes de la respuesta correcta, 1 en losa agrietada de la correcta, 7 en la incorrecta
bots.forEach((b, i) => {
  const k = i < 7 ? safeRight[i % safeRight.length] : i === 7 ? crackedRight[0] : left[(i * 2) % left.length];
  const [x, z] = center(k);
  const jitter = (i % 3 - 1) * 0.35;
  b.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: b === A ? 1 : 0, ts: 2 + i, tg: [x + jitter, z + jitter * 0.5] });
});
await sleep(5600);
check('Al acabar el tiempo se revela la respuesta', host.room.phase === 'reveal' && host.room.reveal.correct === 1);
const gains = host.room.reveal.gains;
const right = bots.slice(0, 7).filter((b) => gains[b.joined.id] >= 100).length;
const wrong = bots.slice(8).filter((b) => gains[b.joined.id] === 0).length;
check('Quien está en una losa firme de la respuesta correcta gana puntos', right === 7, `(${right}/7)`);
check('Una losa agrietada no cuenta aunque esté en la respuesta correcta', gains[bots[7].joined.id] === 0);
check('Quien está en la zona incorrecta no gana', wrong === 7, `(${wrong}/7)`);
await sleep(1600);
const fallen = bots.slice(7).filter((b) => { const s = pos(host, b.joined.id); return !s || (s[5] & 8) || s[2] < -0.5; }).length;
check('Las losas caen con quienes estaban encima', fallen === 8, `(${fallen}/8)`);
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

// Obstáculos: otra sala con la barra giratoria y los resortes
const h2 = client(); await h2.open;
h2.send({ t: 'host_create', questions, settings: { obstacles: true } });
const ok2 = await h2.wait((m) => m.t === 'host_ok');
const ob = client(); await ob.open;
ob.send({ t: 'join', code: ok2.code });
const obj = await ob.wait((m) => m.t === 'joined');
h2.send({ t: 'host', cmd: 'start' });
await sleep(11000);
const sw1 = h2.snap.sw; await sleep(1000); const sw2 = h2.snap.sw;
check('La barra giratoria se mueve', sw1 !== sw2, `(${sw1} → ${sw2})`);
ob.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [BUMPERS[3].x, BUMPERS[3].z + 0.01] });
const bumped = await h2.wait((m) => m.t === 's' && m.ev?.some((e) => e.k === 'bump' && e.b === obj.id), 6000);
check('Pisar un resorte te lanza por el aire', !!bumped);
const sweepHit = await h2.wait((m) => m.t === 's' && m.ev?.some((e) => e.k === 'sweep'), 14000);
check('La barra giratoria empuja a quien no salta', !!sweepHit);

// Juego 2: Muro que avanza
const h3 = client(); await h3.open;
h3.send({ t: 'host_create', questions: [{ text: '¿2 + 2?', options: ['3', '4', '5', '22'], correct: 1, time: 5 }], settings: { game: 'muro' } });
const ok3 = await h3.wait((m) => m.t === 'host_ok');
const mb = [];
for (let i = 0; i < 4; i++) { const c = client(); await c.open; c.send({ t: 'join', code: ok3.code }); c.joined = await c.wait((m) => m.t === 'joined'); mb.push(c); }
h3.send({ t: 'host', cmd: 'start' });
await sleep(11500);
check('En el muro todos aparecen en la plataforma delgada', h3.snap.p.length === 4 && h3.snap.wz !== undefined);
h3.send({ t: 'host', cmd: 'next' });
await sleep(300);
const dc = doorCenters(4);
mb.forEach((c, i) => c.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [i < 2 ? dc[1] + (i ? 0.3 : -0.3) : dc[i === 2 ? 0 : 3], 2.5] }));
await sleep(2500);
const midWall = h3.snap.wz;
check('El muro avanza durante la pregunta', midWall > -9 && midWall < -1, `(z=${midWall})`);
await sleep(3000);
const rev = h3.room?.reveal;
check('Quien está frente a la puerta correcta gana', rev && rev.gains[mb[0].joined.id] > 0 && rev.gains[mb[1].joined.id] > 0);
await sleep(3300);
const st = (c) => h3.msgs.filter((m) => m.t === 's').flatMap((m) => m.p.filter((x) => x[0] === c.joined.id));
const fellWrong = [mb[2], mb[3]].every((c) => st(c).some((x) => x[5] & 8));
const keptRight = [mb[0], mb[1]].every((c) => !st(c).some((x) => x[5] & 8));
check('El muro empuja al abismo a quien eligió otra puerta', fellWrong);
check('Quien eligió la puerta correcta pasa y no cae', keptRight);

// Escenario por pregunta (columna Escenario del Excel)
const h4 = client(); await h4.open;
h4.send({ t: 'host_create', questions: [
  { text: 'Uno', options: ['a', 'b'], correct: 0, time: 5, game: 'muro' },
  { text: 'Dos', options: ['a', 'b'], correct: 0, time: 5, game: 'piso' },
], settings: { game: 'piso', obstacles: false } });
const ok4 = await h4.wait((m) => m.t === 'host_ok');
const e1 = client(); await e1.open; e1.send({ t: 'join', code: ok4.code }); await e1.wait((m) => m.t === 'joined');
h4.send({ t: 'host', cmd: 'start' });
await sleep(11000);
check('La primera pregunta abre con su escenario (muro)', h4.room.arena === 'muro');
h4.send({ t: 'host', cmd: 'next' });
await sleep(300);
h4.send({ t: 'host', cmd: 'endTime' });
await sleep(3500 + 5300);
check('Al terminar, cambia al escenario de la siguiente (piso)', h4.room.arena === 'piso' && h4.room.phase === 'waiting');

// Juego 3: Cuadro apretado
const h5 = client(); await h5.open;
h5.send({ t: 'host_create', questions: [{ text: 'Cuadro', options: ['a', 'b'], correct: 1, time: 5 }], settings: { game: 'cuadro' } });
const ok5 = await h5.wait((m) => m.t === 'host_ok');
const cb = [];
for (let i = 0; i < 6; i++) { const c = client(); await c.open; c.send({ t: 'join', code: ok5.code }); c.joined = await c.wait((m) => m.t === 'joined'); cb.push(c); }
h5.send({ t: 'host', cmd: 'start' });
await sleep(11300);
const cu = h5.room.cuadro;
check('El cuadro se ajusta al número de personas', cu && cu.half === cuadroHalf(6), `(medio lado ${cu?.half})`);
check('El cuadro tiene paredes que estorban', cu && cu.walls.length >= 2, `(${cu?.walls.length} paredes)`);
const inside = h5.snap.p.every((x) => Math.abs(x[1]) <= cu.half && Math.abs(x[3]) <= cu.half);
check('Todos caben dentro del cuadro', inside);
h5.send({ t: 'host', cmd: 'next' });
await sleep(400);
const H5 = h5.room.cuadro.half;
cb.forEach((c, i) => c.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1, tg: [i < 3 ? H5 * 0.6 : -H5 * 0.6, (i % 3 - 1) * H5 * 0.5] }));
await sleep(5400);
const g5 = h5.room.reveal?.gains || {};
const rightC = cb.slice(0, 3).filter((c) => g5[c.joined.id] > 0).length;
check('En el cuadro, el lado correcto gana', rightC >= 2, `(${rightC}/3; empujarse entre paredes puede sacar a alguien)`);
await sleep(1700);
const losersC = cb.filter((c) => g5[c.joined.id] === 0);
const fellC = losersC.filter((c) => { const x = h5.snap.p.find((y) => y[0] === c.joined.id); return !x || (x[5] & 8); }).length;
check('En el cuadro, quien quedó del lado incorrecto se cae', losersC.length > 0 && fellC === losersC.length, `(${fellC}/${losersC.length})`);

// Juego 4: Piso de lava
const h6 = client(); await h6.open;
h6.send({ t: 'host_create', questions: [{ text: 'Lava', options: ['a', 'b'], correct: 0, time: 10 }], settings: { game: 'lava' } });
const ok6 = await h6.wait((m) => m.t === 'host_ok');
const lv = client(); await lv.open; lv.send({ t: 'join', code: ok6.code }); const lj6 = await lv.wait((m) => m.t === 'joined');
h6.send({ t: 'host', cmd: 'start' });
await sleep(11500);
lv.send({ t: 'in', mx: 0, mz: 1, jc: 0, pc: 0, ts: 1 }); // camina hacia la lava sin saltar
const burned = await h6.wait((m) => m.t === 's' && m.ev?.some((e) => e.k === 'burn' && e.b === lj6.id), 4000);
check('Caminar fuera de la isla te tira a la lava', !!burned);
lv.send({ t: 'in', mx: 0, mz: 0, jc: 0, pc: 0, ts: 1 });
await sleep(2200);
const back = h6.snap.p.find((x) => x[0] === lj6.id);
check('Después de quemarse vuelve a la isla', back && Math.abs(back[1]) <= 2 && Math.abs(back[3]) <= 2 && !(back[5] & 8));
// salto desde la orilla de la isla hasta la repisa A (izquierda), ya con la pregunta
h6.send({ t: 'host', cmd: 'next' });
await sleep(1500);
lv.send({ t: 'in', mx: -1, mz: 0, jc: 0, pc: 0, ts: 1 });
for (let k = 0; k < 100; k++) { await sleep(15); const me = h6.snap.p.find((x) => x[0] === lj6.id); if (me && me[1] <= -1.6) { lv.send({ t: 'in', mx: -1, mz: 0, jc: 1, pc: 0, ts: 1 }); break; } }
await sleep(700);
lv.send({ t: 'in', mx: 0, mz: 0, jc: 1, pc: 0, ts: 1 });
await sleep(400);
const onLedge = h6.snap.p.find((x) => x[0] === lj6.id);
check('Saltando se llega a la repisa de la respuesta', onLedge && onLedge[1] < -5.3 && !(onLedge[5] & 8), `(x=${onLedge?.[1]})`);
await sleep(9000);
check('Quien está en la repisa correcta gana', (h6.room.reveal?.gains || {})[lj6.id] > 0);

const fails = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - fails}/${results.length} pruebas pasaron`);
process.exit(fails ? 1 : 0);
