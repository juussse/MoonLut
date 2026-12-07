// Imitación mínima de Three.js para probar la interfaz sin WebGL (solo pruebas automáticas).
export const SRGBColorSpace = 'srgb';
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { return this.set(s, s, s); }
  lerp(v, k) { this.x += (v.x - this.x) * k; this.y += (v.y - this.y) * k; this.z += (v.z - this.z) * k; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
}
export class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
export class Color {
  constructor(c) { this.c = c; }
  set(c) { this.c = c; return this; }
  setRGB() { return this; }
  lerp() { return this; }
  multiplyScalar() { return this; }
}
class Obj {
  get isSprite() { return this instanceof Sprite; }
  constructor() { this.position = new Vector3(); this.rotation = new Vector3(); this.renderOrder = 0; this.scale = new Vector3(1, 1, 1); this.children = []; this.parent = null; this.visible = true; this.userData = {}; }
  add(...o) { for (const c of o) { c.parent = this; this.children.push(c); } return this; }
  remove(o) { this.children = this.children.filter((c) => c !== o); o.parent = null; return this; }
  removeFromParent() { this.parent?.remove(this); }
  clear() { this.children = []; }
  traverse(f) { f(this); this.children.forEach((c) => c.traverse(f)); }
  lookAt() {}
}
export class Object3D extends Obj {}
export class Group extends Obj {}
export class Scene extends Obj {}
export class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g || new BufferGeometry(); this.material = m || new MeshBasicMaterial(); this.isMesh = true; } }
export class Points extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
export class Sprite extends Obj { constructor(m) { super(); this.material = m; } }
export class HemisphereLight extends Obj {}
export class DirectionalLight extends Obj {}
export class PerspectiveCamera extends Obj { constructor(fov, aspect) { super(); this.fov = fov; this.aspect = aspect; } updateProjectionMatrix() {} }
export class BufferGeometry { setAttribute() {} dispose() {} }
export class BoxGeometry extends BufferGeometry {}
export class CylinderGeometry extends BufferGeometry {}
export class ConeGeometry extends BufferGeometry {}
export class SphereGeometry extends BufferGeometry {}
export class OctahedronGeometry extends BufferGeometry {}
export class PlaneGeometry extends BufferGeometry {}
export class CircleGeometry extends BufferGeometry {}
export class RingGeometry extends BufferGeometry {}
export class Float32BufferAttribute {}
class Mat { constructor(o = {}) { Object.assign(this, o); this.color = new Color(o.color); this.emissive = new Color(o.emissive); this.opacity = o.opacity ?? 1; } clone() { const m = new this.constructor(); Object.assign(m, this); return m; } dispose() {} }
export class MeshLambertMaterial extends Mat {}
export class MeshBasicMaterial extends Mat {}
export class PointsMaterial extends Mat {}
export class SpriteMaterial extends Mat {}
export class CanvasTexture { constructor(c) { this.image = c; this.repeat = new Vector2(); this.offset = new Vector2(); this.repeat.set = () => {}; this.offset.set = () => {}; } clone() { return new CanvasTexture(this.image); } dispose() {} }
export class Fog {}
export class WebGLRenderer {
  constructor() { this.pr = 1; window.__renders = 0; }
  setPixelRatio(p) { this.pr = p; }
  getPixelRatio() { return this.pr; }
  setSize() {}
  render() { window.__renders++; }
  dispose() {}
}
export class Raycaster {
  setFromCamera() {}
  intersectObject() { return [{ point: { x: 3, y: 0, z: -3 } }]; }
}
export const DoubleSide = 2;
export const DynamicDrawUsage = 35048;
export const RepeatWrapping = 1000;
export class IcosahedronGeometry extends BufferGeometry {}
export class Matrix4 { makeScale() { return this; } compose() { return this; } }
export class Quaternion { setFromEuler() { return this; } }
export class Euler { set() { return this; } }
export class InstancedMesh extends Obj {
  constructor(g, m, n) { super(); this.geometry = g; this.material = m; this.count = n; this.instanceMatrix = { setUsage() {}, needsUpdate: false }; this.instanceColor = { needsUpdate: false }; }
  setColorAt() {} setMatrixAt() {}
}
export class TorusGeometry extends BufferGeometry {}
export class PointLight extends Obj {}
