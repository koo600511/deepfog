// 低多邊形模型工具：把許多小零件合併成一個有頂點色的模型
import * as THREE from 'three';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
let seed = 7;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
export class Parts {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, jitter = 0.06) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S));
    const c = new THREE.Color(color), p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 9) {
      const j = 1 + (rnd() - 0.5) * 2 * jitter;
      for (let k = 0; k < 9; k++) { this.pos.push(p[i + k]); this.nor.push(n[i + k]); }
      for (let k = 0; k < 3; k++) this.col.push(c.r * j, c.g * j, c.b * j);
    }
    g.dispose(); geo.dispose();
    return this;
  }
  box(w, h, d, c, x, y, z, rx, ry, rz, j) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz, j); }
  cyl(r1, r2, h, s, c, x, y, z, rx, ry, rz, j) { return this.add(new THREE.CylinderGeometry(r1, r2, h, s), c, x, y, z, rx, ry, rz, j); }
  ball(r, c, x, y, z, d = 0, j) { return this.add(new THREE.IcosahedronGeometry(r, d), c, x, y, z, 0, 0, 0, j); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
export const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true });
