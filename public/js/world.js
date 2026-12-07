import * as THREE from 'three';
import {
  ARENA_HALF, TILE_STYLES, tileRects, subTiles, SWEEPER, POSTS, BUMPERS, MURO, doorCenters,
  CUADRO_WALL, LAVA, lavaLayout,
} from '/shared/constants.js';

const TILE_DEPTH = 0.6;
const FONT = '"Space Grotesk", "Segoe UI", sans-serif';

// ---------- texturas dibujadas en canvas ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function drawShape(g, shape, cx, cy, r) {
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

// Cara superior de una zona de respuesta: color, figura grande y letra
function zoneTexture(style, w, d) {
  const px = 72;
  return canvasTex(Math.round(w * px), Math.round(d * px), (g, W, H) => {
    g.fillStyle = style.color;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 14;
    for (let x = -H; x < W; x += 46) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); }
    const r = Math.min(W, H) * 0.2;
    g.fillStyle = 'rgba(255,255,255,0.9)';
    drawShape(g, style.shape, W / 2, H / 2, r);
    g.fill();
    g.fillStyle = style.color;
    g.font = `700 ${Math.round(r * 0.95)}px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(style.letter, W / 2, H / 2 + r * (style.shape === 'triángulo' ? 0.2 : 0.05));
  });
}

const neutralTex = canvasTex(128, 128, (g, W, H) => {
  g.fillStyle = '#b8b1ea'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#c7c1f1'; g.fillRect(6, 6, W - 12, H - 12);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
  g.strokeRect(22, 22, W - 44, H - 44);
});

const crackTex = canvasTex(256, 256, (g) => {
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'square';
  const branch = (x, y, a, len, w) => {
    if (len < 10 || w < 1) return;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    branch(x2, y2, a + (Math.random() - 0.5) * 1.1, len * 0.72, w * 0.7);
    if (Math.random() < 0.55) branch(x2, y2, a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.5), len * 0.55, w * 0.6);
  };
  for (let k = 0; k < 5; k++) branch(128, 128, (k / 5) * Math.PI * 2 + Math.random() * 0.5, 46 + Math.random() * 20, 7);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.fillRect(118, 118, 20, 20);
});

const stripeTex = canvasTex(256, 32, (g, W, H) => {
  g.fillStyle = '#1d1838'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd84d';
  for (let x = -H; x < W + H; x += 40) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 20, H); g.lineTo(x + 20 + H, 0); g.lineTo(x + H, 0); g.closePath(); g.fill(); }
});
stripeTex.wrapS = THREE.RepeatWrapping;

const glowTex = canvasTex(128, 128, (g, W) => {
  const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  gr.addColorStop(0, 'rgba(255,244,194,1)');
  gr.addColorStop(0.35, 'rgba(255,216,77,0.45)');
  gr.addColorStop(1, 'rgba(255,216,77,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, W);
});

// Cartel flotante (rectángulo recto) con la respuesta
export function makeSign(text, style, scale = 5) {
  const W = 560;
  const probe = document.createElement('canvas').getContext('2d');
  const font = `600 44px ${FONT}`;
  probe.font = font;
  const lines = [];
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (probe.measureText(t).width > W - 150 && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  const L = lines.slice(0, 3);
  const H = 44 + L.length * 52;
  const tex = canvasTex(W, H, (g) => {
    g.fillStyle = 'rgba(15,12,41,0.92)'; g.fillRect(0, 0, W, H);
    g.fillStyle = style.color; g.fillRect(0, 0, 92, H);
    g.fillRect(0, H - 6, W, 6);
    g.fillStyle = '#fff';
    g.font = `700 52px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(style.letter, 46, H / 2 + 2);
    g.font = font; g.textAlign = 'left';
    L.forEach((l, i) => g.fillText(l, 116, 22 + 26 + i * 52));
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(scale, (H / W) * scale, 1);
  s.renderOrder = 5;
  return s;
}

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const easeOut = (t) => 1 - (1 - t) ** 3;

export class World {
  constructor(scene, { lowPower = false } = {}) {
    this.scene = scene;
    this.low = lowPower;
    this.game = 'piso';
    this.t = 0;
    this.tiles = [];
    this.doors = [];
    this.buildEnvironment();
    this.piso = new THREE.Group();
    this.muro = new THREE.Group();
    this.cuadroG = new THREE.Group();
    this.lavaG = new THREE.Group();
    scene.add(this.piso, this.muro, this.cuadroG, this.lavaG);
    this.cTiles = [];
    this.plats = [];
    this.buildPiso();
    this.buildMuro();
    this.buildLavaBase();
    this.setGame('piso');
    this.setQuestion(4, null, []);
  }

  // ================= ambiente =================
  buildEnvironment() {
    const scene = this.scene;
    scene.background = canvasTex(4, 512, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#0d0a26'); gr.addColorStop(0.4, '#2b2170'); gr.addColorStop(0.72, '#8a4fa6'); gr.addColorStop(0.9, '#f0959d'); gr.addColorStop(1, '#ffc9a3');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    });
    scene.fog = new THREE.Fog('#7a4b9e', 45, 130);

    scene.add(new THREE.HemisphereLight('#eae6ff', '#4a2f6e', 1.55));
    const sun = new THREE.DirectionalLight('#fff1dc', 1.7);
    sun.position.set(10, 22, 12);
    scene.add(sun);
    const rim = new THREE.DirectionalLight('#9fb4ff', 0.6);
    rim.position.set(-14, 8, -18);
    scene.add(rim);

    // estrellas en dos capas que titilan
    this.stars = [];
    for (let layer = 0; layer < 2; layer++) {
      const pts = [];
      const N = this.low ? 220 : 520;
      for (let i = 0; i < N; i++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
        const r = 100 + layer * 10;
        pts.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.75 + 6, Math.sin(th) * Math.sin(ph) * r);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.PointsMaterial({ color: '#ffffff', size: layer ? 0.9 : 0.55, fog: false, transparent: true });
      const p = new THREE.Points(geo, m);
      scene.add(p);
      this.stars.push(p);
    }

    // luna con halo
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 2), new THREE.MeshBasicMaterial({ color: '#fff3c4', fog: false }));
    moon.position.set(-34, 34, -70);
    scene.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false, opacity: 0.55 }));
    halo.scale.set(40, 40, 1);
    halo.position.copy(moon.position);
    scene.add(halo);

    // planeta con anillo
    const planet = new THREE.Group();
    planet.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 1), lam('#ff9ec7', { flatShading: true })));
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.3, 5.6, 32), new THREE.MeshBasicMaterial({ color: '#ffd84d', side: THREE.DoubleSide, transparent: true, opacity: 0.7 }));
    ring.rotation.x = Math.PI / 2.6;
    planet.add(ring);
    planet.position.set(48, 18, -48);
    scene.add(planet);
    this.planet = planet;

    // islas flotantes con árboles
    this.islands = [];
    const rockMat = lam('#5b4a8f', { flatShading: true });
    const grassMat = lam('#7ad69a', { flatShading: true });
    const trunkMat = lam('#6b4a3a');
    const leafMats = [lam('#3fbf7f', { flatShading: true }), lam('#2fa3a3', { flatShading: true }), lam('#9be37a', { flatShading: true })];
    const spots = [[-33, -5, -22], [34, -7, -17], [-38, -9, 14], [31, -4, 27], [0, -11, -42], [45, -13, 2], [-46, -7, -34]];
    for (const [x, y, z] of spots.slice(0, this.low ? 4 : spots.length)) {
      const isl = new THREE.Group();
      const s = 1.4 + Math.random() * 1.6;
      const rock = new THREE.Mesh(new THREE.ConeGeometry(2.4 * s, 3.2 * s, 6), rockMat);
      rock.rotation.x = Math.PI; rock.position.y = -1.6 * s;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(2.4 * s, 2.4 * s, 0.4 * s, 6), grassMat);
      isl.add(rock, top);
      const trees = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < trees; k++) {
        const tr = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.25 * s, 0.9 * s, 0.25 * s), trunkMat);
        trunk.position.y = 0.45 * s;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.75 * s, 1.6 * s, 5), leafMats[k % 3]);
        leaf.position.y = 1.5 * s;
        tr.add(trunk, leaf);
        tr.position.set((Math.random() - 0.5) * 2.4 * s, 0.2 * s, (Math.random() - 0.5) * 2.4 * s);
        isl.add(tr);
      }
      isl.position.set(x, y, z);
      isl.userData = { base: y, ph: Math.random() * 6 };
      scene.add(isl);
      this.islands.push(isl);
    }

    // cristales flotando cerca
    this.crystals = [];
    const crysMat = new THREE.MeshLambertMaterial({ color: '#8fd1ff', emissive: '#3a6cff', emissiveIntensity: 0.5, flatShading: true });
    for (let i = 0; i < (this.low ? 4 : 9); i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.35 + Math.random() * 0.3), crysMat);
      const a = (i / 9) * Math.PI * 2, r = 15 + Math.random() * 6;
      c.position.set(Math.cos(a) * r, 1 + Math.random() * 4, Math.sin(a) * r);
      c.userData = { base: c.position.y, ph: Math.random() * 6 };
      scene.add(c);
      this.crystals.push(c);
    }

    // nubes abajo
    const cloudMat = lam('#f3e6ff', { flatShading: true });
    const puff = new THREE.IcosahedronGeometry(1, 0);
    this.clouds = new THREE.Group();
    for (let i = 0; i < (this.low ? 10 : 24); i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(puff, cloudMat);
        m.position.set(k * 1.5 - 2.2, Math.random() * 0.7, Math.random() * 1.1);
        const sc = 1.3 + Math.random() * 1.2;
        m.scale.set(sc, sc * 0.65, sc);
        c.add(m);
      }
      const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 40;
      c.position.set(Math.cos(a) * r, -11 - Math.random() * 9, Math.sin(a) * r);
      c.userData.speed = 0.25 + Math.random() * 0.4;
      this.clouds.add(c);
    }
    scene.add(this.clouds);

    // estrella fugaz
    this.shooting = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, fog: false }));
    this.shooting.userData = { vx: 0, vy: 0 };
    scene.add(this.shooting);
    this.nextShoot = 3;
  }

  // ================= juego 1: piso que se cae =================
  buildPiso() {
    const g = this.piso;
    const H = ARENA_HALF;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(H * 1.05, H * 0.25, 5, 4, 1), lam('#4a3a8a', { flatShading: true }));
    base.rotation.y = Math.PI / 4;
    base.position.y = -TILE_DEPTH - 2.5;
    g.add(base);
    const rimMat = new THREE.MeshBasicMaterial({ color: '#ffd84d' });
    for (const [x, z, w, d] of [[0, -H - 0.3, 2 * H + 0.9, 0.12], [0, H + 0.3, 2 * H + 0.9, 0.12], [-H - 0.3, 0, 0.12, 2 * H + 0.6], [H + 0.3, 0, 0.12, 2 * H + 0.6]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), rimMat);
      r.position.set(x, -TILE_DEPTH - 0.06, z);
      g.add(r);
    }
    const railMat = lam('#2b2363');
    for (const [x, z, w, d] of [[0, -H - 0.18, 2 * H + 0.5, 0.25], [0, H + 0.18, 2 * H + 0.5, 0.25], [-H - 0.18, 0, 0.25, 2 * H], [H + 0.18, 0, 0.25, 2 * H]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), railMat);
      rail.position.set(x, 0.2, z);
      g.add(rail);
    }
    this.lamps = [];
    for (const [x, z] of [[-H - 0.2, -H - 0.2], [H + 0.2, -H - 0.2], [-H - 0.2, H + 0.2], [H + 0.2, H + 0.2]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.4, 0.32), railMat);
      post.position.set(x, 1.2, z);
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: '#fff1b0' }));
      light.position.set(x, 2.65, z);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
      glow.scale.set(2.6, 2.6, 1);
      glow.position.copy(light.position);
      g.add(post, light, glow);
      this.lamps.push(light);
    }
    this.tilesGroup = new THREE.Group();
    g.add(this.tilesGroup);
    this.signsGroup = new THREE.Group();
    g.add(this.signsGroup);

    // obstáculos
    this.obstacles = new THREE.Group();
    g.add(this.obstacles);
    const post = POSTS[0];
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(post.r, post.r * 1.1, 1.3, 8), lam('#2b2363'));
    pole.position.y = 0.65;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(post.r * 1.15, post.r * 1.15, 0.18, 8), new THREE.MeshBasicMaterial({ color: '#ffd84d' }));
    cap.position.y = 1.35;
    this.obstacles.add(pole, cap);
    this.sweeper = new THREE.Group();
    const armLen = SWEEPER.length - 0.35;
    const armTex = stripeTex.clone();
    armTex.needsUpdate = true;
    armTex.repeat.set(armLen / 1.2, 1);
    const stripe = new THREE.MeshLambertMaterial({ map: armTex });
    const dark = lam('#1d1838');
    const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.42, 0.42), [dark, dark, stripe, dark, stripe, stripe]);
    arm.position.set(0.35 + armLen / 2, 0.48, 0);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: '#ff5f7a' }));
    tip.position.set(SWEEPER.length, 0.48, 0);
    this.sweeper.add(arm, tip);
    this.obstacles.add(this.sweeper);
    this.bumpers = BUMPERS.map((b) => {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.1, 0.16, 12), lam('#2b2363'));
      ring.position.y = 0.08;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.82, b.r * 0.82, 0.16, 12), new THREE.MeshLambertMaterial({ color: '#ff5fa2', emissive: '#ff2f7a', emissiveIntensity: 0.35 }));
      pad.position.y = 0.2;
      grp.add(ring, pad);
      grp.position.set(b.x, 0, b.z);
      grp.userData = { pad, hit: -10 };
      this.obstacles.add(grp);
      return grp;
    });

    this.groundPiso = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), new THREE.MeshBasicMaterial({ visible: false }));
    this.groundPiso.rotation.x = -Math.PI / 2;
    g.add(this.groundPiso);
  }

  buildTiles(n, options, cracked) {
    for (const t of this.tiles) t.mesh.geometry.dispose();
    this.tilesGroup.clear();
    this.signsGroup.children.forEach((s) => { s.material.map.dispose(); s.material.dispose(); });
    this.signsGroup.clear();
    this.tiles = [];
    const rects = tileRects(n);
    const zoneTex = options ? rects.map((r, q) => zoneTexture(TILE_STYLES[q], r.x1 - r.x0, r.z1 - r.z0)) : null;
    const sideMats = TILE_STYLES.map((s) => lam(new THREE.Color(s.color).multiplyScalar(0.62)));
    const neutralSide = lam('#7d71c4');
    const crackSet = new Set(cracked || []);
    const gap = 0.07;
    subTiles(n).forEach((s, k) => {
      const w = s.x1 - s.x0 - gap, d = s.z1 - s.z0 - gap;
      let top;
      if (zoneTex) {
        const tex = zoneTex[s.q].clone();
        tex.needsUpdate = true;
        tex.repeat.set(1 / s.cols, 1 / s.rows);
        tex.offset.set(s.i / s.cols, 1 - (s.j + 1) / s.rows);
        top = new THREE.MeshLambertMaterial({ map: tex });
      } else {
        top = new THREE.MeshLambertMaterial({ map: neutralTex, color: (s.i + s.j) % 2 ? '#ffffff' : '#eeeaff' });
      }
      const side = zoneTex ? sideMats[s.q] : neutralSide;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, TILE_DEPTH, d), [side, side, top, side, side, side]);
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      mesh.position.set(cx, -TILE_DEPTH / 2, cz);
      this.tilesGroup.add(mesh);
      const isCracked = crackSet.has(k);
      if (isCracked) {
        const crack = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, d * 0.95), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false }));
        crack.rotation.x = -Math.PI / 2;
        crack.rotation.z = Math.random() * Math.PI;
        crack.position.y = TILE_DEPTH / 2 + 0.01;
        mesh.add(crack);
        top.color = new THREE.Color('#7e7896');
      }
      const dist = Math.hypot(cx, cz);
      this.tiles.push({ mesh, top, cx, cz, k, cracked: isCracked, vy: 0, y: -TILE_DEPTH / 2, popDelay: dist * 0.045, fall: 0 });
    });
    this.popAt = Date.now(); // tiempo real: no se atora si la pestaña estuvo en segundo plano
    if (options) {
      rects.forEach((r, q) => {
        if (!options[q]) return;
        const sign = makeSign(options[q], TILE_STYLES[q]);
        sign.position.set((r.x0 + r.x1) / 2, 4, (r.z0 + r.z1) / 2);
        this.signsGroup.add(sign);
      });
    }
  }

  // ================= juego 2: muro que avanza =================
  buildMuro() {
    const g = this.muro;
    const { halfW, zFront, zBack } = MURO;
    const len = zBack - zFront;
    const cz = (zFront + zBack) / 2;
    const floorTex = canvasTex(256, 512, (c, W, H) => {
      c.fillStyle = '#bdb6ee'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#c9c3f3';
      for (let y = 0; y < H; y += 32) c.fillRect(0, y, W, 16);
      c.fillStyle = 'rgba(255,255,255,0.4)';
      c.fillRect(0, 0, 6, H); c.fillRect(W - 6, 0, 6, H);
    });
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(1, 2);
    const side = lam('#6f63b8');
    const floor = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, TILE_DEPTH, len), [side, side, new THREE.MeshLambertMaterial({ map: floorTex }), side, side, side]);
    floor.position.set(0, -TILE_DEPTH / 2, cz);
    g.add(floor);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.4, 2.2, len * 0.9), lam('#3d3080', { flatShading: true }));
    keel.position.set(0, -TILE_DEPTH - 1.1, cz);
    g.add(keel);
    const edgeTex = stripeTex.clone();
    edgeTex.needsUpdate = true;
    edgeTex.repeat.set((halfW * 2) / 1.2, 1);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, 0.5), new THREE.MeshBasicMaterial({ map: edgeTex }));
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.012, zBack - 0.25);
    g.add(edge);
    const railMat = lam('#2b2363');
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.45, len), railMat);
      rail.position.set(s * (halfW + 0.13), 0.22, cz);
      g.add(rail);
    }
    const front = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.5, 0.45, 0.25), railMat);
    front.position.set(0, 0.22, zFront - 0.13);
    g.add(front);

    this.lanes = new THREE.Group();
    g.add(this.lanes);
    this.wall = new THREE.Group();
    g.add(this.wall);
    this.wall.position.z = MURO.startZ;

    this.groundMuro = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, len), new THREE.MeshBasicMaterial({ visible: false }));
    this.groundMuro.rotation.x = -Math.PI / 2;
    this.groundMuro.position.z = cz;
    g.add(this.groundMuro);
  }

  buildWall(n, options) {
    this.wall.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
    this.wall.clear();
    this.lanes.clear();
    this.doors = [];
    const { halfW, wallHalf, wallHeight, doorW } = MURO;
    const T = wallHalf * 2;
    const doorH = 2.3;
    const centers = doorCenters(n);
    const stone = lam('#2b2363', { flatShading: true });
    const stoneDark = lam('#1d1838');
    const edges = [-halfW - 0.3];
    centers.forEach((c) => edges.push(c - doorW / 2, c + doorW / 2));
    edges.push(halfW + 0.3);
    for (let i = 0; i < edges.length; i += 2) {
      const x0 = edges[i], x1 = edges[i + 1];
      if (x1 - x0 < 0.01) continue;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, wallHeight, T), stone);
      seg.position.set((x0 + x1) / 2, wallHeight / 2, 0);
      this.wall.add(seg);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.6, wallHeight - doorH, T + 0.04), stoneDark);
    lintel.position.set(0, doorH + (wallHeight - doorH) / 2, 0);
    this.wall.add(lintel);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.7, 0.12, T + 0.1), new THREE.MeshBasicMaterial({ color: '#ffd84d' }));
    trim.position.y = wallHeight;
    this.wall.add(trim);

    centers.forEach((c, i) => {
      const style = TILE_STYLES[i];
      const color = options ? style.color : '#8a82c9';
      const frameMat = new THREE.MeshBasicMaterial({ color });
      for (const s of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.14, doorH, T + 0.12), frameMat);
        jamb.position.set(c + s * (doorW / 2 + 0.02), doorH / 2, 0);
        this.wall.add(jamb);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.3, 0.16, T + 0.12), frameMat);
      head.position.set(c, doorH + 0.02, 0);
      this.wall.add(head);
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      curtain.position.set(c, doorH / 2, 0.02);
      this.wall.add(curtain);
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, T * 0.8), lam('#14112e'));
      shutter.position.set(c, doorH * 1.5 + 0.2, 0);
      shutter.visible = false;
      this.wall.add(shutter);
      let sign = null;
      if (options && options[i]) {
        sign = makeSign(options[i], style, 3.4);
        sign.position.set(c, wallHeight + 1.1, 0);
        this.wall.add(sign);
        const lane = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.3, MURO.zBack - MURO.stopZ - 0.8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(c, 0.01, (MURO.stopZ + MURO.zBack) / 2 - 0.2);
        this.lanes.add(lane);
      }
      this.doors.push({ c, frameMat, curtain, shutter, sign, color });
    });
  }

  // ================= API =================
  setGame(game) {
    if (this.game === game && this.ground) return;
    this.game = game;
    this.piso.visible = game === 'piso';
    this.muro.visible = game === 'muro';
    this.cuadroG.visible = game === 'cuadro';
    this.lavaG.visible = game === 'lava';
    this.ground = { muro: this.groundMuro, lava: this.groundLava }[game] || this.groundPiso;
    this.key = null;
  }

  setObstacles(on) { this.obstacles.visible = on; }

  setQuestion(n, options, cracked, layout) {
    const key = `${this.game}|${n}|${options ? options.join('¦') : ''}|${(cracked || []).join(',')}|${layout ? JSON.stringify(layout) : ''}`;
    if (this.key === key) return;
    this.key = key;
    this.reveal = null;
    if (this.game === 'piso') this.buildTiles(n, options, cracked);
    else if (this.game === 'cuadro') this.buildCuadro(n, options, layout || { half: 4, walls: [] });
    else if (this.game === 'lava') this.buildLava(n, options);
    else this.buildWall(n, options);
  }

  // ================= juego 3: cuadro apretado =================
  buildCuadro(n, options, layout) {
    const g = this.cuadroG;
    g.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
    g.clear();
    this.cTiles = [];
    const H = layout.half;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2 * H + 0.5, 1.4, 2 * H + 0.5), lam('#3d3080', { flatShading: true }));
    base.position.y = -TILE_DEPTH - 0.7;
    const under = new THREE.Mesh(new THREE.ConeGeometry(H * 1.1, 3.2, 4), lam('#2b2363', { flatShading: true }));
    under.rotation.set(Math.PI, Math.PI / 4, 0);
    under.position.y = -TILE_DEPTH - 3;
    g.add(base, under);
    const railMat = lam('#2b2363');
    const trim = new THREE.MeshBasicMaterial({ color: '#ffd84d' });
    for (const [x, z, w, d] of [[0, -H - 0.13, 2 * H + 0.5, 0.25], [0, H + 0.13, 2 * H + 0.5, 0.25], [-H - 0.13, 0, 0.25, 2 * H], [H + 0.13, 0, 0.25, 2 * H]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), railMat);
      rail.position.set(x, 0.25, z);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), trim);
      top.position.set(x, 0.53, z);
      g.add(rail, top);
    }
    // zonas divididas en losas pequeñas (solo para que se vea con detalle)
    const rects = tileRects(n, H);
    const sideMats = TILE_STYLES.map((st) => lam(new THREE.Color(st.color).multiplyScalar(0.62)));
    rects.forEach((r, q) => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      const cols = Math.max(1, Math.round(w / 1.15)), rows = Math.max(1, Math.round(d / 1.15));
      const zt = options ? zoneTexture(TILE_STYLES[q], w, d) : null;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        let top;
        if (zt) {
          const t = zt.clone(); t.needsUpdate = true;
          t.repeat.set(1 / cols, 1 / rows); t.offset.set(i / cols, 1 - (j + 1) / rows);
          top = new THREE.MeshLambertMaterial({ map: t });
        } else top = new THREE.MeshLambertMaterial({ map: neutralTex, color: (i + j) % 2 ? '#ffffff' : '#eeeaff' });
        const side = zt ? sideMats[q] : lam('#7d71c4');
        const cw = w / cols - 0.05, cd = d / rows - 0.05;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(cw, TILE_DEPTH, cd), [side, side, top, side, side, side]);
        const cx = r.x0 + (i + 0.5) * (w / cols), cz = r.z0 + (j + 0.5) * (d / rows);
        mesh.position.set(cx, -TILE_DEPTH / 2, cz);
        g.add(mesh);
        this.cTiles.push({ mesh, top, cx, cz, q, y: -TILE_DEPTH / 2, vy: 0, fall: 0, k: this.cTiles.length });
      }
      if (options && options[q]) {
        const sign = makeSign(options[q], TILE_STYLES[q], 3.6);
        sign.position.set((r.x0 + r.x1) / 2, 3.2, (r.z0 + r.z1) / 2);
        g.add(sign);
      }
    });
    // paredes que estorban
    const wallMat = lam('#2b2363', { flatShading: true });
    for (const w of layout.walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w.hw * 2, CUADRO_WALL.height, w.hd * 2), wallMat);
      wall.position.set(w.x, CUADRO_WALL.height / 2, w.z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w.hw * 2 + 0.04, 0.08, w.hd * 2 + 0.04), trim);
      cap.position.set(w.x, CUADRO_WALL.height, w.z);
      g.add(wall, cap);
    }
    this.groundCuadro = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2 * H), new THREE.MeshBasicMaterial({ visible: false }));
    this.groundCuadro.rotation.x = -Math.PI / 2;
    g.add(this.groundCuadro);
    this.ground = this.groundCuadro;
  }

  updateCuadro(dt, now) {
    const R = this.reveal;
    const since = R ? now - R.at : -Infinity;
    for (const tl of this.cTiles) {
      if (R && R.holes.has(tl.q)) {
        if (since < 0) {
          const s = Math.min(1, (since + 1000) / 1000) * 0.08;
          tl.mesh.position.set(tl.cx + (Math.random() - 0.5) * s, tl.y, tl.cz + (Math.random() - 0.5) * s);
        } else if (since > (tl.k % 9) * 30) {
          if (!tl.fall) { tl.fall = 1; tl.vy = 1.2; tl.spin = (Math.random() - 0.5) * 2; if (tl.k % 2 === 0) this.onTileFall?.(tl.cx, tl.cz, false); }
          tl.vy -= 26 * dt; tl.y += tl.vy * dt;
          tl.mesh.position.set(tl.cx, tl.y, tl.cz);
          tl.mesh.rotation.x += dt * tl.spin;
        }
      } else if (R && since > 0) { tl.top.emissive.setRGB(1, 1, 1); tl.top.emissiveIntensity = 0.16 + Math.sin(this.t * 6) * 0.1; }
    }
  }

  // ================= juego 4: piso de lava =================
  buildLavaBase() {
    const g = this.lavaG;
    this.lavaTex = canvasTex(256, 256, (c, W, H) => {
      const gr = c.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, '#ff5a1f'); gr.addColorStop(0.5, '#ff8a2a'); gr.addColorStop(1, '#e8301c');
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 70; i++) {
        c.fillStyle = Math.random() < 0.5 ? 'rgba(255,216,77,0.55)' : 'rgba(150,20,10,0.45)';
        const x = Math.random() * W, y = Math.random() * H, r = 6 + Math.random() * 22;
        c.beginPath(); c.ellipse(x, y, r, r * 0.6, Math.random() * 3, 0, Math.PI * 2); c.fill();
      }
    });
    this.lavaTex.wrapS = this.lavaTex.wrapT = THREE.RepeatWrapping;
    this.lavaTex.repeat.set(5, 5);
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(LAVA.half * 2 + 10, LAVA.half * 2 + 10), new THREE.MeshBasicMaterial({ map: this.lavaTex }));
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = LAVA.level;
    g.add(lava);
    const H = LAVA.half + 0.3;
    const rock = lam('#3a2a4a', { flatShading: true });
    for (const [x, z, w, d] of [[0, -H - 0.6, 2 * H + 2.4, 1.2], [0, H + 0.6, 2 * H + 2.4, 1.2], [-H - 0.6, 0, 1.2, 2 * H], [H + 0.6, 0, 1.2, 2 * H]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, d), rock);
      wall.position.set(x, LAVA.level + 0.5, z);
      g.add(wall);
    }
    const glowL = new THREE.PointLight('#ff6a2a', 30, 30, 1.5);
    glowL.position.set(0, -0.5, 0);
    g.add(glowL);
    this.platG = new THREE.Group();
    g.add(this.platG);
    this.groundLava = new THREE.Mesh(new THREE.PlaneGeometry(LAVA.half * 2, LAVA.half * 2), new THREE.MeshBasicMaterial({ visible: false }));
    this.groundLava.rotation.x = -Math.PI / 2;
    g.add(this.groundLava);
  }

  buildLava(n, options) {
    const g = this.platG;
    g.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
    g.clear();
    this.plats = [];
    const rockMat = lam('#4a3a5e', { flatShading: true });
    lavaLayout(n).forEach((p, i) => {
      const grp = new THREE.Group();
      const colH = 3;
      const col = new THREE.Mesh(new THREE.BoxGeometry(p.hw * 2 * 0.92, colH, p.hd * 2 * 0.92), rockMat);
      col.position.y = -TILE_DEPTH - colH / 2 + 0.1;
      let top;
      if (p.kind === 'ledge' && options) {
        const st = TILE_STYLES[p.q];
        top = new THREE.MeshLambertMaterial({ map: zoneTexture(st, p.hw * 2, p.hd * 2) });
        const side = lam(new THREE.Color(st.color).multiplyScalar(0.62));
        grp.add(new THREE.Mesh(new THREE.BoxGeometry(p.hw * 2, TILE_DEPTH, p.hd * 2), [side, side, top, side, side, side]));
        if (options[p.q]) {
          const sign = makeSign(options[p.q], st, 3.4);
          sign.position.y = 3;
          grp.add(sign);
        }
      } else {
        top = new THREE.MeshLambertMaterial({ map: neutralTex, color: p.kind === 'stone' ? '#b9b3d6' : '#ffffff' });
        const side = lam(p.kind === 'stone' ? '#6f6a8a' : '#7d71c4');
        grp.add(new THREE.Mesh(new THREE.BoxGeometry(p.hw * 2, TILE_DEPTH, p.hd * 2), [side, side, top, side, side, side]));
      }
      grp.children[0].position.y = -TILE_DEPTH / 2;
      grp.add(col);
      grp.position.set(p.x, 0, p.z);
      g.add(grp);
      this.plats.push({ grp, top, i, y: 0, ph: Math.random() * 6 });
    });
  }

  updateLava(dt, now) {
    this.lavaTex.offset.x += dt * 0.02;
    this.lavaTex.offset.y += dt * 0.012;
    if (Math.random() < dt * 3) {
      const x = (Math.random() * 2 - 1) * LAVA.half, z = (Math.random() * 2 - 1) * LAVA.half;
      this.onBubble?.(x, LAVA.level + 0.05, z);
    }
    const R = this.reveal;
    const since = R ? now - R.at : -Infinity;
    for (const pl of this.plats) {
      if (R && R.holes.has(pl.i) && since > 0) {
        pl.y = Math.max(-6, pl.y - dt * (1.5 + since / 800));
        if (!pl.sank && pl.y < LAVA.level + 0.4) { pl.sank = true; this.onBubble?.(pl.grp.position.x, LAVA.level + 0.1, pl.grp.position.z, true); }
      } else if (R && R.holes.has(pl.i) && since > -1000) {
        pl.grp.position.x += (Math.random() - 0.5) * 0.04 * Math.min(1, (since + 1000) / 1000);
      }
      pl.grp.position.y = pl.y + Math.sin(this.t * 1.3 + pl.ph) * 0.03;
      if (R && !R.holes.has(pl.i) && since > 0) { pl.top.emissive.setRGB(1, 1, 1); pl.top.emissiveIntensity = 0.16 + Math.sin(this.t * 6) * 0.1; }
    }
    // las plataformas regresan a su lugar al temblar
    for (const pl of this.plats) { const L = lavaLayout(this.plats.length === 5 ? 2 : this.plats.length === 7 ? 3 : 4)[pl.i]; if (L) pl.grp.position.x += (L.x - pl.grp.position.x) * 0.3; }
  }

  // revela la respuesta (at = hora local en que empiezan a caer / cerrarse)
  revealAnswer(correct, holes, at) {
    if (this.reveal) return;
    this.reveal = { correct, holes: new Set(holes || []), at };
  }

  setSweeper(a) { this.sweeper.rotation.y = -a; }
  setWall(z) { this.wall.position.z = z; }

  bump(i) {
    const b = this.bumpers[i];
    if (b) b.userData.hit = this.t;
  }

  update(dt, now) {
    this.t += dt;
    const t = this.t;
    for (const c of this.clouds.children) { c.position.x += c.userData.speed * dt; if (c.position.x > 50) c.position.x = -50; }
    for (const isl of this.islands) isl.position.y = isl.userData.base + Math.sin(t * 0.5 + isl.userData.ph) * 0.4;
    for (const c of this.crystals) { c.rotation.y += dt * 0.8; c.position.y = c.userData.base + Math.sin(t * 1.2 + c.userData.ph) * 0.3; }
    this.stars[0].material.opacity = 0.65 + Math.sin(t * 1.7) * 0.3;
    this.stars[1].material.opacity = 0.65 + Math.sin(t * 1.3 + 2) * 0.3;
    this.planet.rotation.y += dt * 0.05;
    for (const l of this.lamps) l.rotation.y += dt;

    this.nextShoot -= dt;
    const sh = this.shooting;
    if (this.nextShoot <= 0 && sh.material.opacity <= 0) {
      sh.position.set(-40 + Math.random() * 40, 30 + Math.random() * 12, -60 - Math.random() * 10);
      sh.userData = { vx: 34, vy: -12 };
      sh.rotation.z = Math.atan2(-12, 34);
      sh.material.opacity = 1;
      this.nextShoot = 5 + Math.random() * 8;
    }
    if (sh.material.opacity > 0) {
      sh.position.x += sh.userData.vx * dt; sh.position.y += sh.userData.vy * dt;
      sh.material.opacity = Math.max(0, sh.material.opacity - dt * 1.1);
    }

    for (const b of this.bumpers) {
      const k = t - b.userData.hit;
      b.userData.pad.scale.y = k < 0.4 ? 1 - Math.sin((k / 0.4) * Math.PI) * 0.5 : 1;
      b.userData.pad.material.emissiveIntensity = k < 0.4 ? 1 : 0.35 + Math.sin(t * 3) * 0.1;
    }

    if (this.game === 'piso') this.updateTiles(dt, now);
    else if (this.game === 'cuadro') this.updateCuadro(dt, now);
    else if (this.game === 'lava') this.updateLava(dt, now);
    else this.updateWall(now);
  }

  updateTiles(dt, now) {
    const R = this.reveal;
    const since = R ? now - R.at : -Infinity;
    for (const tl of this.tiles) {
      const pk = ((now - this.popAt) / 1000 - tl.popDelay) / 0.35;
      const pop = pk >= 1 ? 1 : pk <= 0 ? 0 : easeOut(pk);
      const baseY = -TILE_DEPTH / 2 - (1 - pop) * 1.2;
      if (R && R.holes.has(tl.k)) {
        if (since < 0) {
          const s = Math.min(1, (since + 1000) / 1000) * 0.09;
          tl.mesh.position.set(tl.cx + (Math.random() - 0.5) * s, baseY, tl.cz + (Math.random() - 0.5) * s);
        } else if (since < (tl.k % 7) * 25) {
          tl.mesh.position.set(tl.cx, baseY, tl.cz);
        } else {
          if (!tl.fall) { tl.fall = 1; tl.y = baseY; tl.vy = 1.5; tl.spin = (Math.random() - 0.5) * 2; this.onTileFall?.(tl.cx, tl.cz, tl.cracked); }
          tl.vy -= 26 * dt;
          tl.y += tl.vy * dt;
          tl.mesh.position.set(tl.cx, tl.y, tl.cz);
          tl.mesh.rotation.x += dt * tl.spin;
          tl.mesh.rotation.z += dt * tl.spin * 0.6;
        }
      } else {
        tl.mesh.position.set(tl.cx, baseY, tl.cz);
        if (tl.cracked && !R) tl.mesh.position.x += Math.sin(this.t * 30 + tl.k) * 0.006;
        if (R && since > 0) { tl.top.emissive.setRGB(1, 1, 1); tl.top.emissiveIntensity = 0.16 + Math.sin(this.t * 6) * 0.1; }
      }
    }
    for (const s of this.signsGroup.children) {
      s.position.y = 4 + Math.sin(this.t * 2 + s.position.x) * 0.08;
      if (R && since > 0) s.material.opacity = Math.max(0.15, 1 - since / 700);
    }
  }

  updateWall(now) {
    const R = this.reveal;
    this.doors.forEach((d, i) => {
      if (!R) { d.curtain.material.opacity = 0.28 + Math.sin(this.t * 4 + i) * 0.1; return; }
      const since = now - R.at;
      if (i === R.correct) {
        d.curtain.material.opacity = Math.max(0, 0.35 - since / 300);
        d.frameMat.color.set(Math.floor(this.t * 8) % 2 ? '#ffffff' : d.color);
      } else {
        d.shutter.visible = true;
        const k = Math.min(1, Math.max(0, since / 220));
        d.shutter.position.y = 2.3 * 1.5 + 0.2 - k * 2.5;
        d.curtain.material.opacity = 0;
        if (d.sign) d.sign.material.opacity = 0.35;
      }
    });
  }
}
