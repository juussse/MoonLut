import * as THREE from 'three';
import { SKIN_COLORS, CLOTH_COLORS, HATS, BACKS, FACES } from '/shared/constants.js';

// Personaje de bloques con diseño propio de MoonLut.

// Navegadores viejos de celular no tienen roundRect
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(typeof r === 'number' ? r : 0, w / 2, h / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
const mats = new Map();
function mat(color) {
  if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
  return mats.get(color);
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const G = {
  leg: box(0.32, 0.7, 0.34),
  torso: box(0.84, 0.76, 0.44),
  arm: box(0.26, 0.72, 0.28),
  hand: box(0.27, 0.16, 0.29),
  head: box(0.64, 0.62, 0.62),
  shoe: box(0.34, 0.14, 0.42),
};

const faceTextures = new Map();
function faceTexture(id) {
  if (faceTextures.has(id)) return faceTextures.get(id);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1d1b2e';
  g.strokeStyle = '#1d1b2e';
  g.lineWidth = 7;
  g.lineCap = 'round';
  const eye = (x, y, r = 9) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 3, y - 3, 3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#1d1b2e'; };
  const blush = () => { g.fillStyle = 'rgba(255,110,140,0.45)'; g.beginPath(); g.ellipse(26, 80, 11, 7, 0, 0, 7); g.ellipse(102, 80, 11, 7, 0, 0, 7); g.fill(); g.fillStyle = '#1d1b2e'; };
  switch (id) {
    case 'risa':
      g.beginPath(); g.arc(40, 56, 10, Math.PI, 0); g.stroke();
      g.beginPath(); g.arc(88, 56, 10, Math.PI, 0); g.stroke();
      g.beginPath(); g.moveTo(40, 78); g.lineTo(88, 78); g.arc(64, 78, 24, 0, Math.PI); g.closePath(); g.fill();
      g.fillStyle = '#ff7a8a'; g.beginPath(); g.arc(64, 94, 9, 0, Math.PI * 2); g.fill();
      blush();
      break;
    case 'guino':
      eye(40, 54);
      g.beginPath(); g.moveTo(78, 56); g.lineTo(98, 52); g.stroke();
      g.beginPath(); g.arc(64, 80, 18, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      blush();
      break;
    case 'sorpresa':
      eye(40, 52, 11); eye(88, 52, 11);
      g.beginPath(); g.ellipse(64, 88, 9, 13, 0, 0, Math.PI * 2); g.fill();
      break;
    case 'lentes':
      g.lineWidth = 6;
      g.strokeRect(22, 40, 34, 26); g.strokeRect(72, 40, 34, 26);
      g.beginPath(); g.moveTo(56, 50); g.lineTo(72, 50); g.stroke();
      eye(39, 53, 6); eye(89, 53, 6);
      g.lineWidth = 7;
      g.beginPath(); g.arc(64, 82, 16, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
      break;
    case 'gato':
      eye(40, 54); eye(88, 54);
      g.beginPath(); g.moveTo(58, 74); g.lineTo(70, 74); g.lineTo(64, 81); g.closePath(); g.fill();
      g.lineWidth = 5;
      g.beginPath(); g.arc(57, 84, 7, 0, Math.PI); g.stroke();
      g.beginPath(); g.arc(71, 84, 7, 0, Math.PI); g.stroke();
      g.lineWidth = 3;
      [[18, 72, 44, 76], [18, 84, 44, 82], [110, 72, 84, 76], [110, 84, 84, 82]].forEach(([a, b, c2, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c2, d); g.stroke(); });
      break;
    default: // feliz
      eye(40, 54); eye(88, 54);
      g.beginPath(); g.arc(64, 74, 20, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      blush();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  faceTextures.set(id, tex);
  return tex;
}

// ---------- complementos ----------
const gold = () => new THREE.MeshLambertMaterial({ color: '#ffcf33', emissive: '#7a5200', emissiveIntensity: 0.35 });
const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
const darker = (c, k = 0.6) => new THREE.Color(c).multiplyScalar(k);

// Sombreros: el grupo se coloca arriba de la cabeza (y = 0 es la coronilla; el centro de la cabeza está en y = -0.31)
function buildHat(id, color) {
  const g = new THREE.Group();
  const m = mat(color);
  switch (id) {
    case 'gorra': { // cachucha con visera, botón y parche
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m);
      dome.scale.set(1, 0.62, 1.05);
      dome.position.y = -0.03;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.36), new THREE.MeshLambertMaterial({ color: darker(color, 0.75) }));
      visor.position.set(0, -0.02, 0.42);
      visor.rotation.x = 0.12;
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshLambertMaterial({ color: darker(color, 0.6) }));
      button.position.y = 0.2;
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.02), glow('#ffffff'));
      patch.position.set(0, 0.08, 0.34);
      patch.rotation.x = -0.45;
      g.add(dome, visor, button, patch);
      break;
    }
    case 'corona': { // aro dorado, picos con bolitas y gemas
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 16, 1, true), gold());
      band.material.side = THREE.DoubleSide;
      band.position.y = 0.06;
      g.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), gold());
        spike.position.set(Math.sin(a) * 0.3, 0.26, Math.cos(a) * 0.3);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), gold());
        ball.position.set(Math.sin(a) * 0.3, 0.4, Math.cos(a) * 0.3);
        g.add(spike, ball);
      }
      ['#ff3b6b', '#3d7bfd', '#2ecc71'].forEach((c, i) => {
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), glow(c));
        const a = (i - 1) * 0.7;
        gem.position.set(Math.sin(a) * 0.335, 0.06, Math.cos(a) * 0.335);
        g.add(gem);
      });
      break;
    }
    case 'vaquero': { // sombrero vaquero: ala curva, copa con hendidura y cinta
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.05, 24), m);
      brim.scale.set(1, 1, 0.82);
      brim.position.y = 0.02;
      g.add(brim);
      for (const sgn of [-1, 1]) {
        const curl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.6), m);
        curl.position.set(sgn * 0.6, 0.09, 0);
        curl.rotation.z = sgn * 0.7;
        g.add(curl);
      }
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.34, 12), m);
      crown.position.y = 0.2;
      const dent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.42), new THREE.MeshLambertMaterial({ color: darker(color, 0.7) }));
      dent.position.y = 0.37;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.07, 12), mat('#3a2a1e'));
      band.position.y = 0.08;
      g.add(crown, dent, band);
      break;
    }
    case 'gato': { // orejas de gato con interior rosa
      for (const sgn of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 3), m);
        ear.position.set(sgn * 0.2, 0.12, -0.02);
        ear.rotation.z = -sgn * 0.18;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 3), glow('#ff9ec7'));
        inner.position.set(sgn * 0.2, 0.1, 0.05);
        inner.rotation.z = -sgn * 0.18;
        g.add(ear, inner);
      }
      break;
    }
    case 'antenas': { // dos antenas con luces
      for (const sgn of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 6), mat('#2b2838'));
        stalk.position.set(sgn * 0.14, 0.2, 0);
        stalk.rotation.z = -sgn * 0.35;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), glow(color));
        bulb.position.set(sgn * 0.21, 0.42, 0);
        bulb.userData.bob = sgn;
        g.add(stalk, bulb);
      }
      break;
    }
    case 'audifonos': { // diadema y dos almohadillas a los lados
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.045, 6, 20, Math.PI), mat('#2b2838'));
      band.position.y = -0.3;
      g.add(band);
      for (const sgn of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 16), m);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(sgn * 0.37, -0.32, 0);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.13, 12), glow('#ffffff'));
        pad.rotation.z = Math.PI / 2;
        pad.position.set(sgn * 0.39, -0.32, 0);
        g.add(cup, pad);
      }
      break;
    }
    case 'gorro': { // gorro tejido con doblez y pompón
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.34, 0.3, 14), m);
      body.position.y = 0.1;
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 14), new THREE.MeshLambertMaterial({ color: darker(color, 0.78) }));
      fold.position.y = -0.02;
      const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), glow('#ffffff'));
      pom.position.y = 0.32;
      g.add(body, fold, pom);
      break;
    }
    case 'casco': { // casco espacial: burbuja transparente y cuello
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14), new THREE.MeshLambertMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.28, depthWrite: false }));
      glass.position.y = -0.31;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 20), m);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.66;
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.06), glow('#ffd84d'));
      light.position.set(0, 0.16, 0.38);
      g.add(glass, collar, light);
      break;
    }
    case 'mono': { // moño de lado
      const bow = new THREE.Group();
      for (const sgn of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 4), m);
        wing.rotation.z = sgn * Math.PI / 2;
        wing.position.x = sgn * 0.13;
        bow.add(wing);
      }
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), new THREE.MeshLambertMaterial({ color: darker(color, 0.75) }));
      bow.add(knot);
      bow.position.set(0.18, 0.03, 0.05);
      bow.rotation.z = 0.3;
      g.add(bow);
      break;
    }
  }
  return g;
}

// Complementos de espalda (se pegan atrás del torso)
function buildBack(id, color) {
  const g = new THREE.Group();
  const m = mat(color);
  switch (id) {
    case 'mochila': {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 0.28), m);
      bag.position.set(0, 1.1, -0.36);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.08), new THREE.MeshLambertMaterial({ color: darker(color, 0.75) }));
      pocket.position.set(0, 0.95, -0.53);
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.02), glow('#ffd84d'));
      zip.position.set(0, 1.09, -0.575);
      for (const sgn of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.5), mat('#2b2838'));
        strap.position.set(sgn * 0.22, 1.47, -0.05);
        g.add(strap);
      }
      g.add(bag, pocket, zip);
      break;
    }
    case 'capa': {
      const pivot = new THREE.Group();
      pivot.position.set(0, 1.47, -0.3);
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.15, 0.04), m);
      cape.position.set(0, -0.575, -0.02);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 0.05), gold());
      trim.position.y = -1.13;
      pivot.add(cape, trim);
      pivot.userData.cape = true;
      g.add(pivot);
      break;
    }
    case 'alas': {
      for (const sgn of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sgn * 0.15, 1.3, -0.26);
        for (let k = 0; k < 3; k++) {
          const feather = new THREE.Mesh(new THREE.BoxGeometry(0.62 - k * 0.14, 0.14, 0.04), k ? glow('#ffffff') : m);
          feather.position.set(sgn * (0.33 - k * 0.04), 0.16 - k * 0.15, -0.02 * k);
          feather.rotation.z = sgn * (0.35 + k * 0.12);
          pivot.add(feather);
        }
        pivot.userData.wing = sgn;
        g.add(pivot);
      }
      break;
    }
    case 'cohete': {
      for (const sgn of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.58, 12), m);
        tank.position.set(sgn * 0.17, 1.12, -0.36);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.18, 12), mat('#d9d4ee'));
        cap.position.set(sgn * 0.17, 1.5, -0.36);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.1, 10), mat('#2b2838'));
        nozzle.position.set(sgn * 0.17, 0.78, -0.36);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), glow('#ff8a2a'));
        flame.rotation.x = Math.PI;
        flame.position.set(sgn * 0.17, 0.58, -0.36);
        flame.userData.flame = true;
        g.add(tank, cap, nozzle, flame);
      }
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), mat('#2b2838'));
      plate.position.set(0, 1.12, -0.25);
      g.add(plate);
      break;
    }
  }
  return g;
}

export function makeNameTag(text, highlight = false) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '600 42px "Space Grotesk", "Segoe UI", sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w; c.height = 68;
  g.font = font;
  g.fillStyle = highlight ? 'rgba(255,216,77,0.96)' : 'rgba(15,12,41,0.78)';
  g.fillRect(0, 4, w, 60);
  if (!highlight) { g.fillStyle = '#ffd84d'; g.fillRect(0, 60, w, 4); }
  g.fillStyle = highlight ? '#0f0c29' : '#ffffff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set((w / 68) * 0.42, 0.42, 1);
  sprite.renderOrder = 10;
  return sprite;
}

const shadowGeo = new THREE.CircleGeometry(0.5, 20);
const leaderGeo = new THREE.RingGeometry(0.62, 0.78, 4);
const leaderMat = new THREE.MeshBasicMaterial({ color: '#ffd84d', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false });

export class Avatar {
  constructor(look, name, isMe = false) {
    this.root = new THREE.Group(); // posición en el mundo
    this.body = new THREE.Group(); // rota hacia donde camina
    this.root.add(this.body);
    this.isMe = isMe;
    this.anim = 0;
    this.t = Math.random() * 10;

    this.hipL = new THREE.Group(); this.hipL.position.set(-0.2, 0.72, 0);
    this.hipR = new THREE.Group(); this.hipR.position.set(0.2, 0.72, 0);
    this.legL = new THREE.Mesh(G.leg); this.legL.position.y = -0.35;
    this.legR = new THREE.Mesh(G.leg); this.legR.position.y = -0.35;
    this.shoeL = new THREE.Mesh(G.shoe, mat('#2b2838')); this.shoeL.position.set(0, -0.66, 0.04);
    this.shoeR = new THREE.Mesh(G.shoe, mat('#2b2838')); this.shoeR.position.set(0, -0.66, 0.04);
    this.hipL.add(this.legL, this.shoeL); this.hipR.add(this.legR, this.shoeR);

    this.torso = new THREE.Mesh(G.torso); this.torso.position.y = 1.1;
    this.shL = new THREE.Group(); this.shL.position.set(-0.56, 1.42, 0);
    this.shR = new THREE.Group(); this.shR.position.set(0.56, 1.42, 0);
    this.armL = new THREE.Mesh(G.arm); this.armL.position.y = -0.3;
    this.armR = new THREE.Mesh(G.arm); this.armR.position.y = -0.3;
    this.handL = new THREE.Mesh(G.hand); this.handL.position.y = -0.7;
    this.handR = new THREE.Mesh(G.hand); this.handR.position.y = -0.7;
    this.shL.add(this.armL, this.handL); this.shR.add(this.armR, this.handR);

    this.headG = new THREE.Group(); this.headG.position.y = 1.48;
    this.head = new THREE.Mesh(G.head); this.head.position.y = 0.31;
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.6), new THREE.MeshBasicMaterial({ transparent: true }));
    this.face.position.set(0, 0.31, 0.312);
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = 0.62;
    this.headG.add(this.head, this.face, this.hatSlot);

    this.backSlot = new THREE.Group();
    this.body.add(this.hipL, this.hipR, this.torso, this.shL, this.shR, this.headG, this.backSlot);

    this.shadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.root.add(this.shadow);

    // rombo dorado bajo quien va en primer lugar
    this.leader = new THREE.Mesh(leaderGeo, leaderMat);
    this.leader.rotation.x = -Math.PI / 2;
    this.leader.visible = false;
    this.root.add(this.leader);
    this.squash = 0;
    this.wasAir = false;

    this.setLook(look);
    this.setName(name);
  }

  setLeader(on) { this.leader.visible = on; }
  land() { this.squash = 1; }

  setLook(look) {
    if (this.lookKey === JSON.stringify(look)) return;
    this.lookKey = JSON.stringify(look);
    const skin = SKIN_COLORS[look.skin] || SKIN_COLORS[0];
    const shirt = CLOTH_COLORS[look.shirt] || CLOTH_COLORS[0];
    const pants = CLOTH_COLORS[look.pants] || CLOTH_COLORS[0];
    this.head.material = mat(skin);
    this.handL.material = this.handR.material = mat(skin);
    this.torso.material = mat(shirt);
    this.armL.material = this.armR.material = mat(shirt);
    this.legL.material = this.legR.material = mat(pants);
    this.face.material.map = faceTexture((FACES[look.face] || FACES[0]).id);
    this.face.material.needsUpdate = true;
    this.hatSlot.clear();
    const hat = (HATS[look.hat] || HATS[0]).id;
    if (hat !== 'nada') this.hatSlot.add(buildHat(hat, CLOTH_COLORS[look.hatColor] || '#ffd84d'));
    this.backSlot.clear();
    const back = (BACKS[look.back] || BACKS[0]).id;
    if (back !== 'nada') this.backSlot.add(buildBack(back, CLOTH_COLORS[look.backColor] || '#3d7bfd'));
    this.capes = []; this.wings = []; this.flames = []; this.bulbs = [];
    this.backSlot.traverse((o) => { if (o.userData.cape) this.capes.push(o); if (o.userData.wing) this.wings.push(o); if (o.userData.flame) this.flames.push(o); });
    this.hatSlot.traverse((o) => { if (o.userData.bob) this.bulbs.push(o); });
  }

  setName(name) {
    if (this.name === name) return;
    this.name = name;
    if (this.tag) { this.root.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); }
    if (!name) { this.tag = null; return; }
    this.tag = makeNameTag(name, this.isMe);
    this.tag.position.y = 2.55;
    this.root.add(this.tag);
  }

  setGhost(on) {
    if (this.ghost === on) return;
    this.ghost = on;
    this.body.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = on; o.material.opacity = on ? 0.4 : 1; } });
  }

  // a: bits de animación del servidor (1 camina, 2 en el aire, 4 empuja, 8 cae, 16 desconectado, >>5 gesto)
  update(dt, a, groundY = 0) {
    this.t += dt;
    const t = this.t;
    const moving = a & 1, air = a & 2, push = a & 4, fall = a & 8;
    const emote = (a >> 5) - 1;
    let legSwing = 0, armL = 0, armR = 0, armLz = 0, armRz = 0, bob = 0, spin = 0;
    if (moving && !air) { legSwing = Math.sin(t * 11) * 0.7; armL = -legSwing * 0.8; armR = legSwing * 0.8; bob = Math.abs(Math.sin(t * 11)) * 0.06; }
    else { armL = Math.sin(t * 2) * 0.04; armR = -armL; bob = Math.sin(t * 2) * 0.015; }
    if (air) { armL = -2.6; armR = -2.6; armLz = -0.3; armRz = 0.3; legSwing = 0.3; }
    if (fall) { armL = -2.9 + Math.sin(t * 20) * 0.4; armR = -2.9 - Math.sin(t * 20) * 0.4; legSwing = Math.sin(t * 18) * 0.5; }
    if (push) { armL = -1.5; armR = -1.5; }
    if (emote >= 0 && !moving && !fall) {
      if (emote === 0) { armR = -2.8; armRz = 0.4 + Math.sin(t * 12) * 0.35; }
      if (emote === 1) { spin = Math.sin(t * 6) * 0.6; armL = -1.4 + Math.sin(t * 12) * 0.8; armR = -1.4 - Math.sin(t * 12) * 0.8; bob = Math.abs(Math.sin(t * 12)) * 0.12; legSwing = Math.sin(t * 12) * 0.3; }
      if (emote === 2) { armL = -1.3; armR = -1.3; armLz = -0.4 + Math.sin(t * 16) * 0.35; armRz = 0.4 - Math.sin(t * 16) * 0.35; }
      if (emote === 3) { armL = -2.9; armR = -2.9; armLz = -0.4; armRz = 0.4; bob = Math.abs(Math.sin(t * 9)) * 0.35; }
    }
    this.hipL.rotation.x = legSwing; this.hipR.rotation.x = -legSwing;
    this.shL.rotation.x = armL; this.shR.rotation.x = armR;
    this.shL.rotation.z = armLz; this.shR.rotation.z = armRz;
    this.body.position.y = bob;
    this.body.rotation.z = spin * 0.15;
    // complementos animados
    // la capa se abre hacia atrás (ángulo positivo = lejos de la espalda)
    for (const c of this.capes || []) c.rotation.x = (moving ? 0.5 + Math.sin(t * 14) * 0.08 : 0.12 + Math.sin(t * 2) * 0.03) + (air ? 0.45 : 0);
    for (const w of this.wings || []) w.rotation.y = w.userData.wing * (air ? 0.6 + Math.sin(t * 18) * 0.5 : 0.2 + Math.sin(t * 3) * 0.12);
    for (const f of this.flames || []) { const k = air ? 1.6 : 0.5; f.scale.set(1, k * (0.8 + Math.random() * 0.4), 1); }
    for (const b of this.bulbs || []) b.position.y = 0.42 + Math.sin(t * 4 + b.userData.bob) * 0.03;
    // se aplasta un poquito al caer al piso
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 5);
    const sq = Math.sin(this.squash * Math.PI) * 0.18;
    this.body.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    this.headG.rotation.y = spin;
    // sombra en el piso
    const h = Math.max(0, this.root.position.y - groundY);
    this.shadow.visible = !fall && this.root.position.y > -0.5;
    this.shadow.position.y = -h + 0.02;
    const s = Math.max(0.4, 1 - h * 0.15);
    this.shadow.scale.set(s, s, s);
    if (this.leader.visible) { this.leader.position.y = -h + 0.04; this.leader.rotation.z += dt * 1.5; }
  }

  dispose() {
    if (this.tag) { this.tag.material.map.dispose(); this.tag.material.dispose(); }
    this.root.removeFromParent();
  }
}
