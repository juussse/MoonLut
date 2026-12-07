import * as THREE from 'three';
import { Avatar } from './avatar.js';

// Vista del vestidor: tu personaje girando sobre una base.
export class Preview {
  constructor(canvas, look) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.camera.position.set(0, 1.9, 8.6);
    this.camera.lookAt(0, 1.05, 0);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#6b5aa8', 2));
    const d = new THREE.DirectionalLight('#fff3e0', 1.4);
    d.position.set(3, 5, 4);
    this.scene.add(d);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.25, 32), new THREE.MeshLambertMaterial({ color: '#cfc9f5' }));
    base.position.y = -0.13;
    this.scene.add(base);
    this.avatar = new Avatar(look, '', false);
    this.scene.add(this.avatar.root);
    this.dragging = false;
    this.rot = 0.4;
    this.spin = 0.5;
    canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.px = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.dragging) { this.rot += (e.clientX - this.px) * 0.015; this.px = e.clientX; } });
    canvas.addEventListener('pointerup', () => { this.dragging = false; });
    this.last = performance.now();
    this.emote = -1;
    this.emoteUntil = 0;
    this.running = true;
    const loop = (t) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.size();
      if (!this.dragging) this.rot += dt * this.spin;
      this.avatar.body.rotation.y = this.rot;
      const a = this.emoteUntil > performance.now() ? (this.emote + 1) << 5 : 0;
      this.avatar.update(dt, a);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  }

  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLook(look) { this.avatar.setLook(look); }
  celebrate() { this.emote = 3; this.emoteUntil = performance.now() + 1200; }
  stop() { this.running = false; this.renderer.dispose(); }
}
