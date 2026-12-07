// Prueba de la interfaz en Chrome sin WebGL (Three.js simulado). Uso:
//   MOONLUT_STUB_THREE=1 PORT=3100 node server/index.js &   y luego   node test/navegador.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const results = [];
const check = (n, ok, x = '') => { results.push(ok); console.log(`${ok ? 'OK ' : 'FALLA'}  ${n} ${x}`); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function page(opts = {}) {
  const ctx = await browser.newContext(opts);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`[${opts.label || 'page'}] ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('fonts.g') && !m.text().includes('ERR_FAILED')) errors.push(`[${opts.label || 'page'}] ${m.text()}`); });
  return p;
}

const questions = [
  { text: '¿Es seguro compartir tu contraseña?', options: ['Sí', 'No'], correct: 1, time: 5, explanation: 'Tu contraseña es solo tuya.' },
  { text: '¿Cuál contraseña es más fuerte?', options: ['123456', 'MiPerro', 'Luna-Verde-27!', 'hola'], correct: 2, time: 5 },
];

const host = await page({ label: 'anfitrión', viewport: { width: 1366, height: 860 } });
await host.goto(`${BASE}/anfitrion`);
await host.evaluate((q) => localStorage.setItem('moonlut-anfitrion', JSON.stringify({ questions: q })), questions);
await host.reload();
await host.waitForSelector('#qtable tbody tr');
check('El panel muestra la vista previa de preguntas', (await host.locator('#qtable tbody tr').count()) === 2);
await host.click('#create');
await host.waitForSelector('#live:not(.hidden)');
const code = (await host.textContent('#code')).trim();
check('Se crea la sala y se ve el código', /^[A-Z]{4}$/.test(code), code);
await host.screenshot({ path: '/tmp/host-lobby.png' });

const players = [];
const vps = [{ width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 1280, height: 720 }, { width: 412, height: 915, isMobile: true, hasTouch: true }];
for (let i = 0; i < 3; i++) {
  const p = await page({ label: `jugador${i + 1}`, viewport: { width: vps[i].width, height: vps[i].height }, isMobile: vps[i].isMobile, hasTouch: vps[i].hasTouch });
  await p.goto(`${BASE}/`);
  await p.fill('#code', code.toLowerCase());
  await p.click('#join');
  await p.waitForSelector('#screen-custom:not(.hidden)', { timeout: 5000 });
  players.push(p);
}
check('3 participantes entran solo con el código', players.length === 3);
const p1 = players[0];
await p1.fill('#name', 'Luna');
await p1.press('#name', 'Enter');
await p1.click('.tab:has-text("Sombrero")');
await p1.click('.choice:has-text("Corona")');
await p1.click('.tab:has-text("Cara")');
await p1.click('.choice:has-text("Gatito")');
await p1.click('#ready');
await sleep(600);
await p1.screenshot({ path: '/tmp/player-custom-mobile.png' });
const hostSees = await host.textContent('#plist');
check('El anfitrión ve el apodo y que está listo', hostSees.includes('Luna') && /listo/i.test(hostSees));

await players[1].fill('#name', 'pendejo');
await players[1].press('#name', 'Enter');
await sleep(500);
check('El apodo grosero se rechaza en pantalla', (await players[1].textContent('#toast')).includes('no se puede'));

await host.click('#actions button:has-text("Empezar")');
await sleep(800);
const banner = await p1.textContent('#countdown');
check('Aparece la cuenta de 10 s para personalizar', /Empieza en(9|10)/.test(banner), `"${banner}"`);
await p1.click('.tab:has-text("Playera")');
await p1.click('.swatch >> nth=5');
await p1.screenshot({ path: '/tmp/player-countdown.png' });
await sleep(10000);
const inHud = await Promise.all(players.map((p) => p.isVisible('#hud')));
check('Al terminar los 10 s todos pasan al juego', inHud.every(Boolean));
await players[1].screenshot({ path: '/tmp/player-hud-desktop.png' });

// moverse con teclado y con toque
await players[1].keyboard.down('ArrowRight');
await sleep(500);
await players[1].keyboard.up('ArrowRight');
await p1.tap('#game', { position: { x: 200, y: 500 } });
await sleep(300);

await host.click('#actions button:has-text("Pregunta 1")');
await sleep(700);
check('La pregunta aparece en el celular', (await p1.textContent('#qtext')).includes('contraseña'));
check('Se ven las respuestas con letra', (await p1.locator('#answers .ans').count()) === 2);
await p1.screenshot({ path: '/tmp/player-question-mobile.png' });
await host.screenshot({ path: '/tmp/host-question.png' });
await sleep(5200);
const msg = await p1.textContent('#flash-host');
check('Al revelar aparece un mensaje para cada quien', /Correcto|Casi/.test(msg), `"${msg}"`);
await p1.screenshot({ path: '/tmp/player-reveal-mobile.png' });
await sleep(3600);
check('Aparece el marcador', await p1.isVisible('#scoreboard .board'));
await players[1].screenshot({ path: '/tmp/player-scoreboard.png' });
await sleep(5200);
await host.click('#actions button:has-text("Pregunta 2")');
await sleep(600);
check('Pregunta de 4 respuestas', (await players[2].locator('#answers .ans').count()) === 4);
await host.click('#actions button:has-text("Terminar tiempo")');
await sleep(3700 + 5300);
check('Se muestra el podio', await p1.isVisible('#podium .podium'));
await p1.screenshot({ path: '/tmp/player-podium.png' });
await host.screenshot({ path: '/tmp/host-podium.png' });

// recargar la página no saca a nadie
await players[2].reload();
await sleep(1500);
check('Al recargar vuelve solo a su partida', await players[2].isVisible('#hud'));

const renders = await p1.evaluate(() => window.__renders);
check('El ciclo de dibujo corre', renders > 50, `(${renders} cuadros)`);

console.log(errors.length ? `\nErrores en la consola:\n${errors.join('\n')}` : '\nSin errores en la consola');
await browser.close();
const fails = results.filter((x) => !x).length + (errors.length ? 1 : 0);
console.log(`${results.filter(Boolean).length}/${results.length} pruebas pasaron`);
process.exit(fails ? 1 : 0);
