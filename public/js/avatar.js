import * as THREE from 'three';
import { SKIN_COLORS, CLOTH_COLORS, HATS, FACES } from '/shared/constants.js';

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

function buildHat(id, color) {
  const g = new THREE.Group();
  const m = mat(color);
  switch (id) {
    case 'gorra': {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.35, 0.2, 16), m);
      cap.position.y = 0.1;
      const visor = new THREE.Mesh(box(0.56, 0.05, 0.3), m);
      visor.position.set(0, 0.02, 0.36);
      g.add(cap, visor);
      break;
    }
    case 'corona': {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 12, 1, true), m);
      ring.material = mat(color);
      ring.position.y = 0.08;
      g.add(ring);
      for (let i = 0; i < 6; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), m);
        const a = (i / 6) * Math.PI * 2;
        spike.position.set(Math.sin(a) * 0.27, 0.24, Math.cos(a) * 0.27);
        g.add(spike);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), mat('#ff5fa2'));
      gem.position.set(0, 0.09, 0.31);
      g.add(gem);
      break;
    }
    case 'sombrero': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 20), m);
      brim.position.y = 0.03;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.3, 16), m);
      top.position.y = 0.2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.07, 16), mat('#3a3a46'));
      band.position.y = 0.09;
      g.add(brim, top, band);
      break;
    }
    case 'orejas': {
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 4), m);
        ear.position.set(s * 0.2, 0.12, 0);
        ear.rotation.y = Math.PI / 4;
        g.add(ear);
      }
      break;
    }
    case 'antena': {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 6), mat('#3a3a46'));
      stick.position.y = 0.16;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), m);
      ball.position.y = 0.36;
      g.add(stick, ball);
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

    this.body.add(this.hipL, this.hipR, this.torso, this.shL, this.shR, this.headG);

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
