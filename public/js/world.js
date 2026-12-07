import * as THREE from 'three';
import { ARENA_HALF, TILE_STYLES, tileRects } from '/shared/constants.js';

const TILE_DEPTH = 0.7;
const NEUTRAL = ['#b9b3e8', '#cfc9f5', '#cfc9f5', '#b9b3e8'];

// Dibuja la figura de cada losa (círculo, cuadro, triángulo, estrella)
function drawShape(g, shape, cx, cy, r) {
  g.beginPath();
  if (shape === 'círculo') g.arc(cx, cy, r, 0, Math.PI * 2);
  else if (shape === 'cuadro') g.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7);
  else if (shape === 'triángulo') { g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.95, cy + r * 0.75); g.lineTo(cx - r * 0.95, cy + r * 0.75); g.closePath(); }
  else {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath();
  }
}
export { drawShape };

function tileTopTexture(style, w, d) {
  const c = document.createElement('canvas');
  const px = 64;
  c.width = Math.round(w * px); c.height = Math.round(d * px);
  const g = c.getContext('2d');
  g.fillStyle = style ? style.color : '#cfc9f5';
  g.fillRect(0, 0, c.width, c.height);
  // borde claro
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 10;
  g.strokeRect(5, 5, c.width - 10, c.height - 10);
  if (style) {
    const r = Math.min(c.width, c.height) * 0.22;
    g.fillStyle = 'rgba(255,255,255,0.92)';
    drawShape(g, style.shape, c.width / 2, c.height / 2, r);
    g.fill();
    g.fillStyle = style.color;
    g.font = `900 ${Math.round(r * 1.05)}px Nunito, "Trebuchet MS", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(style.letter, c.width / 2, c.height / 2 + r * (style.shape === 'triángulo' ? 0.2 : 0.06));
  } else {
    // patrón suave de lunas cuando no hay pregunta
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = px; x < c.width; x += px * 2) for (let y = px; y < c.height; y += px * 2) {
      g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeSign(text, style) {
  // cartel flotante con la respuesta, para leerla desde lejos
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const W = 512;
  const font = 'bold 46px Nunito, "Trebuchet MS", sans-serif';
  g.font = font;
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > W - 130 && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  const L = lines.slice(0, 3);
  const H = 40 + L.length * 54;
  c.width = W; c.height = H;
  g.fillStyle = '#ffffff';
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 26); g.fill();
  g.lineWidth = 8; g.strokeStyle = style.color; g.stroke();
  g.fillStyle = style.color;
  g.beginPath(); g.arc(56, H / 2, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.font = '900 40px Nunito, "Trebuchet MS", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(style.letter, 56, H / 2 + 2);
  g.fillStyle = '#1d1b2e';
  g.font = font;
  g.textAlign = 'left';
  L.forEach((l, i) => g.fillText(l, 104, 20 + 27 + i * 54));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const scale = 4.2;
  s.scale.set(scale, (H / W) * scale, 1);
  return s;
}

export class World {
  constructor(scene, { lowPower = false } = {}) {
    this.scene = scene;
    this.tiles = [];
    this.signs = [];
    this.n = 0;
    this.styled = false;
    this.dropAt = 0;
    this.wrong = [];
    this.correct = -1;

    // cielo de MoonLut: degradado nocturno
    const sky = document.createElement('canvas');
    sky.width = 2; sky.height = 256;
    const sg = sky.getContext('2d');
    const grad = sg.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#1b1446');
    grad.addColorStop(0.45, '#4b3a9c');
    grad.addColorStop(0.75, '#c06fc0');
    grad.addColorStop(1, '#ffc6a8');
    sg.fillStyle = grad; sg.fillRect(0, 0, 2, 256);
    const skyTex = new THREE.CanvasTexture(sky);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = skyTex;
    scene.fog = new THREE.Fog('#9a6bc0', 40, 110);

    scene.add(new THREE.HemisphereLight('#e8e4ff', '#5a3d7a', 1.6));
    const sun = new THREE.DirectionalLight('#fff3e0', 1.6);
    sun.position.set(8, 20, 10);
    scene.add(sun);

    // estrellas
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < (lowPower ? 250 : 600); i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.45;
      const r = 90;
      pts.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.8 + 5, Math.sin(th) * Math.sin(ph) * r);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.6, fog: false })));

    // luna
    const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff4c2', fog: false }));
    moon.position.set(-30, 30, -60);
    scene.add(moon);

    // nubes debajo de la plataforma
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#f6e9ff' });
    const puff = new THREE.SphereGeometry(1, 10, 8);
    this.clouds = new THREE.Group();
    for (let i = 0; i < (lowPower ? 10 : 22); i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(puff, cloudMat);
        m.position.set(k * 1.6 - 2.4, Math.random() * 0.8, Math.random() * 1.2);
        const s = 1.4 + Math.random() * 1.2;
        m.scale.set(s, s * 0.7, s);
        c.add(m);
      }
      const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 35;
      c.position.set(Math.cos(a) * r, -9 - Math.random() * 8, Math.sin(a) * r);
      c.userData.speed = 0.2 + Math.random() * 0.4;
      this.clouds.add(c);
    }
    scene.add(this.clouds);

    // base de la plataforma
    const base = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_HALF * 0.9, ARENA_HALF * 0.4, 3, 8), new THREE.MeshLambertMaterial({ color: '#6b5aa8' }));
    base.position.y = -TILE_DEPTH - 1.6;
    base.rotation.y = Math.PI / 8;
    this.base = base;
    scene.add(base);

    // barandal bajo: muestra que de la orilla no te caes
    const railMat = new THREE.MeshLambertMaterial({ color: '#fff4c2', emissive: '#6b4d00', emissiveIntensity: 0.25 });
    const H = ARENA_HALF;
    for (const [x, z, w, d] of [[0, -H - 0.15, 2 * H + 0.6, 0.3], [0, H + 0.15, 2 * H + 0.6, 0.3], [-H - 0.15, 0, 0.3, 2 * H], [H + 0.15, 0, 0.3, 2 * H]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), railMat);
      rail.position.set(x, 0.17, z);
      scene.add(rail);
    }

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), new THREE.MeshBasicMaterial({ visible: false }));
    this.ground.rotation.x = -Math.PI / 2;
    scene.add(this.ground);

    this.setTiles(4, null);
  }

  // n: número de opciones; options: textos (null = sin pregunta)
  setTiles(n, options) {
    const key = n + '|' + (options ? options.join('¦') : '');
    if (this.key === key) return;
    this.key = key;
    for (const t of this.tiles) { this.scene.remove(t.mesh); t.mesh.geometry.dispose(); t.top.map?.dispose(); }
    for (const s of this.signs) { this.scene.remove(s); s.material.map.dispose(); s.material.dispose(); }
    this.tiles = [];
    this.signs = [];
    this.n = n;
    this.styled = !!options;
    this.dropAt = 0;
    this.wrong = [];
    this.correct = -1;
    const rects = tileRects(n);
    const sideMat = new THREE.MeshLambertMaterial({ color: '#8f84d6' });
    rects.forEach((r, i) => {
      const w = r.x1 - r.x0 - 0.08, d = r.z1 - r.z0 - 0.08;
      const style = options ? TILE_STYLES[i] : null;
      const top = new THREE.MeshLambertMaterial({ map: tileTopTexture(style, w, d) });
      if (!style) top.color = new THREE.Color(NEUTRAL[i % 4]).lerp(new THREE.Color('#ffffff'), 0.4);
      const side = style ? new THREE.MeshLambertMaterial({ color: new THREE.Color(style.color).multiplyScalar(0.7) }) : sideMat;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, TILE_DEPTH, d), [side, side, top, side, side, side]);
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      mesh.position.set(cx, -TILE_DEPTH / 2, cz);
      this.scene.add(mesh);
      this.tiles.push({ mesh, top, cx, cz, vy: 0, y: -TILE_DEPTH / 2 });
      if (options && options[i]) {
        const sign = makeSign(options[i], style);
        sign.position.set(cx, 3.4, cz);
        this.scene.add(sign);
        this.signs.push(sign);
      }
    });
  }

  // revela: las losas incorrectas tiemblan y luego caen (dropAt en hora local)
  revealDrop(correct, wrong, dropAt) {
    if (this.dropAt) return;
    this.correct = correct;
    this.wrong = wrong;
    this.dropAt = dropAt;
  }

  update(dt, now) {
    for (const c of this.clouds.children) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 45) c.position.x = -45;
    }
    if (!this.dropAt) return;
    const since = now - this.dropAt; // ms desde que empiezan a caer
    this.tiles.forEach((t, i) => {
      if (i === this.correct) {
        const glow = 0.25 + Math.sin(now / 150) * 0.2;
        t.top.emissive.set('#ffffff');
        t.top.emissiveIntensity = glow;
        return;
      }
      if (!this.wrong.includes(i)) return;
      if (since < 0) {
        // tiembla durante el segundo previo
        const k = Math.min(1, (since + 1000) / 1000);
        t.mesh.position.x = t.cx + (Math.random() - 0.5) * 0.12 * k;
        t.mesh.position.z = t.cz + (Math.random() - 0.5) * 0.12 * k;
      } else {
        t.vy -= 25 * dt;
        t.y += t.vy * dt;
        t.mesh.position.set(t.cx, t.y, t.cz);
        t.mesh.rotation.x += dt * 0.6 * (i % 2 ? 1 : -1);
        if (this.signs[i]) this.signs[i].material.opacity = Math.max(0, 1 - since / 600);
      }
    });
  }
}
