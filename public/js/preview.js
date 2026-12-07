import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { Joystick, keyAxes } from './controls.js';
import { MOVE_SPEED, JUMP_SPEED, GRAVITY } from '/shared/constants.js';

const FLOOR_R = 3.4;

// Vestidor jugable: tu personaje en una pequeña plataforma donde puedes probar cómo se mueve.
export class Preview {
  constructor(canvas, look, { joystick } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#6b5aa8', 2));
    const d = new THREE.DirectionalLight('#fff3e0', 1.4);
    d.position.set(3, 6, 5);
    this.scene.add(d);

    // plataforma de práctica
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(FLOOR_R + 0.4, FLOOR_R + 0.2, 0.3, 8), new THREE.MeshLambertMaterial({ color: '#cfc9f5', flatShading: true }));
    floor.position.y = -0.15;
    floor.rotation.y = Math.PI / 8;
    const rim = new THREE.Mesh(new THREE.RingGeometry(FLOOR_R + 0.25, FLOOR_R + 0.4, 8), new THREE.MeshBasicMaterial({ color: '#ffd84d', side: THREE.DoubleSide }));
    rim.rotation.set(-Math.PI / 2, 0, Math.PI / 8);
    rim.position.y = 0.01;
    const under = new THREE.Mesh(new THREE.ConeGeometry(FLOOR_R + 0.2, 2.4, 8), new THREE.MeshLambertMaterial({ color: '#4a3a8a', flatShading: true }));
    under.rotation.set(Math.PI, Math.PI / 8, 0);
    under.position.y = -1.5;
    this.scene.add(floor, rim, under);

    this.avatar = new Avatar(look, '', false);
    this.scene.add(this.avatar.root);
    this.pos = { x: 0, y: 0, z: 0, vy: 0 };
    this.ry = 0;
    this.idle = 10;
    this.keys = new Set();
    this.anim = { pushUntil: 0, emote: -1, emoteUntil: 0 };
    this.dragging = false;
    this.camPos = new THREE.Vector3(0, 2.4, 9);
    this.camLook = new THREE.Vector3(0, 1, 0);

    this.onKeyDown = (e) => {
      if (!this.running || e.target.closest?.('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === ' ') this.jump();
      if (k === 'e' || k === 'shift') this.push();
      if (['1', '2', '3', '4'].includes(k)) this.emote(Number(k) - 1);
    };
    this.onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.stick = joystick ? new Joystick(joystick) : null;

    // arrastrar para girar al personaje cuando está quieto
    canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.px = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.dragging) { this.ry += (e.clientX - this.px) * 0.015; this.px = e.clientX; this.idle = 0; this.spun = true; } });
    canvas.addEventListener('pointerup', () => { this.dragging = false; });

    this.last = performance.now();
    this.running = true;
    const loop = (t) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.size();
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  }

  jump() { if (this.pos.y <= 0.001) this.pos.vy = JUMP_SPEED; }
  push() { this.anim.pushUntil = performance.now() + 350; }
  emote(i) { this.anim.emote = i; this.anim.emoteUntil = performance.now() + 2200; }
  celebrate() { this.emote(3); }

  step(dt) {
    let [mx, mz] = keyAxes(this.keys);
    if (this.stick?.active) { mx = this.stick.x; mz = this.stick.y; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const moving = len > 0.15;
    const P = this.pos;
    if (moving) {
      P.x += mx * MOVE_SPEED * 0.75 * dt;
      P.z += mz * MOVE_SPEED * 0.75 * dt;
      const d = Math.hypot(P.x, P.z);
      if (d > FLOOR_R) { P.x *= FLOOR_R / d; P.z *= FLOOR_R / d; }
      this.ry = lerpAngle(this.ry, Math.atan2(mx, mz), Math.min(1, dt * 14));
      this.idle = 0;
      this.spun = false;
    } else {
      this.idle += dt;
      // quieto un rato: voltea a la cámara para lucir la ropa
      if (this.idle > 1.2 && !this.dragging && !this.spun) this.ry = lerpAngle(this.ry, 0, Math.min(1, dt * 3));
    }
    if (P.y > 0 || P.vy > 0) {
      const was = P.y > 0.001;
      P.vy -= GRAVITY * dt;
      P.y += P.vy * dt;
      if (P.y <= 0) { P.y = 0; P.vy = 0; if (was) this.avatar.land(); }
    }
    this.avatar.root.position.set(P.x, P.y, P.z);
    this.avatar.body.rotation.y = this.ry;
    const now = performance.now();
    let a = 0;
    if (moving) a |= 1;
    if (P.y > 0.05) a |= 2;
    if (this.anim.pushUntil > now) a |= 4;
    if (this.anim.emoteUntil > now) a |= (this.anim.emote + 1) << 5;
    this.avatar.update(dt, a);
    // la cámara acompaña un poco
    const k = Math.min(1, dt * 4);
    this.camPos.lerp(new THREE.Vector3(P.x * 0.5, 2.5, 9.2 + P.z * 0.5), k);
    this.camLook.lerp(new THREE.Vector3(P.x * 0.7, 1.0 + P.y * 0.3, P.z * 0.7), k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 46 : 34;
    this.camera.updateProjectionMatrix();
  }

  setLook(look) { this.avatar.setLook(look); }
  stop() {
    this.running = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.dispose();
  }
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
