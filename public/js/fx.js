import * as THREE from 'three';

// Partículas ligeras (un solo InstancedMesh) para polvo, chispas y escombros.
export class Fx {
  constructor(scene, max = 320) {
    this.max = max;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.items = [];
    this.free = [];
    for (let i = 0; i < max; i++) { this.free.push(i); this.mesh.setColorAt(i, new THREE.Color('#ffffff')); }
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.zero);
    scene.add(this.mesh);
    this.color = new THREE.Color();
  }

  // opts: count, color(s), speed, up, size, life, gravity, spread
  burst(x, y, z, o = {}) {
    const count = o.count || 12;
    const colors = Array.isArray(o.color) ? o.color : [o.color || '#ffffff'];
    for (let n = 0; n < count && this.free.length; n++) {
      const i = this.free.pop();
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 3) * (0.4 + Math.random() * 0.8);
      const sx = o.spread ?? 0.3;
      this.items.push({
        i, x: x + (Math.random() - 0.5) * sx, y: y + Math.random() * 0.2, z: z + (Math.random() - 0.5) * sx,
        vx: Math.cos(a) * sp, vy: (o.up ?? 3) * (0.5 + Math.random()), vz: Math.sin(a) * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, spin: (Math.random() - 0.5) * 10,
        size: (o.size || 0.12) * (0.6 + Math.random() * 0.8), life: (o.life || 0.8) * (0.7 + Math.random() * 0.6), t: 0,
        g: o.gravity ?? 9,
      });
      this.mesh.setColorAt(i, this.color.set(colors[n % colors.length]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    if (!this.items.length) return;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const p = this.items[k];
      p.t += dt;
      if (p.t >= p.life) {
        this.mesh.setMatrixAt(p.i, this.zero);
        this.free.push(p.i);
        this.items.splice(k, 1);
        continue;
      }
      p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spin * dt; p.ry += p.spin * dt;
      const s = p.size * (1 - p.t / p.life);
      this.q.setFromEuler(this.e.set(p.rx, p.ry, 0));
      this.m.compose(new THREE.Vector3(p.x, p.y, p.z), this.q, new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(p.i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
