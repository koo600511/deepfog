// 地圖、碰撞、射線、尋路
import * as THREE from 'three';
import { Parts, rnd, flatMat } from './geo.js';
export const HALF = 58, N = 121, OFF = 60;
export const solids = [];   // {a:[x,y,z], b:[x,y,z], k:'solid'|'sill'|'door', g}
export const gates = [];    // 門與窗
export const houses = [];
export const HOME = { x: 0, z: 0, w: 12, d: 10 };
export const AMMO = { x: -4.9, z: 3.2 }, MED = { x: 4.9, z: 3.6 }, BED = { x: 3.6, z: -3.3 };

const addSolid = (x0, y0, z0, x1, y1, z1, k = 'solid', g = null) => {
  const s = { a: [Math.min(x0, x1), y0, Math.min(z0, z1)], b: [Math.max(x0, x1), y1, Math.max(z0, z1)], k, g };
  solids.push(s); return s;
};
export const gateClosed = g => g.hp > 0 && !(g.kind === 'door' && g.open);
const solidOn = (s, zombie) => s.k === 'solid' || (s.k === 'door' ? gateClosed(s.g) : !(zombie && s.g.hp <= 0));
export const inHouse = (x, z) => houses.find(h => Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2) || null;

export function resolve(p, r, zombie) {
  for (let pass = 0; pass < 2; pass++) for (const s of solids) {
    if (s.a[1] > 1.6 || p.x < s.a[0] - r || p.x > s.b[0] + r || p.z < s.a[2] - r || p.z > s.b[2] + r || !solidOn(s, zombie)) continue;
    const cx = Math.max(s.a[0], Math.min(p.x, s.b[0])), cz = Math.max(s.a[2], Math.min(p.z, s.b[2]));
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    else {
      const e = [p.x - s.a[0], s.b[0] - p.x, p.z - s.a[2], s.b[2] - p.z], m = Math.min(...e), i = e.indexOf(m);
      if (i === 0) p.x = s.a[0] - r; else if (i === 1) p.x = s.b[0] + r; else if (i === 2) p.z = s.a[2] - r; else p.z = s.b[2] + r;
    }
  }
  p.x = Math.max(-HALF, Math.min(HALF, p.x)); p.z = Math.max(-HALF, Math.min(HALF, p.z));
}
export function rayBox(o, d, a, b) {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) { if (o[i] < a[i] || o[i] > b[i]) return Infinity; continue; }
    let u = (a[i] - o[i]) / d[i], v = (b[i] - o[i]) / d[i];
    if (u > v) { const t = u; u = v; v = t; }
    if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return Infinity;
  }
  return t0;
}
export function raycast(o, d, max) {
  let best = max;
  for (const s of solids) {
    if (s.k === 'door' && !gateClosed(s.g)) continue;
    const t = rayBox(o, d, s.a, s.b); if (t < best) best = t;
  }
  if (d[1] < 0) { const t = -o[1] / d[1]; if (t < best) best = t; }
  return best;
}
export function clear(x0, y0, z0, x1, y1, z1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dy, dz) || 1;
  return raycast([x0, y0, z0], [dx / l, dy / l, dz / l], l) >= l - 0.01;
}

// ---- 尋路：從目標往外擴散的距離場，同一目標的殭屍共用 ----
const blocked = new Uint8Array(N * N), gateAt = new Array(N * N).fill(null);
export const cellOf = (x, z) => Math.max(0, Math.min(N - 1, Math.round(z) + OFF)) * N + Math.max(0, Math.min(N - 1, Math.round(x) + OFF));
const fields = new Map(), DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const clearFields = () => fields.clear();
function freeCell(c) {
  if (!blocked[c]) return c;
  const x = c % N, z = c / N | 0;
  for (let r = 1; r < 5; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const X = x + i, Z = z + j; if (X >= 0 && Z >= 0 && X < N && Z < N && !blocked[Z * N + X]) return Z * N + X;
  }
  return c;
}
export function field(goal) {
  goal = freeCell(goal);
  let f = fields.get(goal); if (f) return f;
  if (fields.size > 24) fields.delete(fields.keys().next().value);
  f = new Float32Array(N * N).fill(1e9); f[goal] = 0;
  const buckets = [[goal]]; // 成本放大 10 倍的整數桶
  for (let b = 0; b < buckets.length; b++) {
    const q = buckets[b]; if (!q) continue;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi]; if (f[c] < b) continue;
      const x = c % N, z = c / N | 0;
      for (let k = 0; k < 8; k++) {
        const X = x + DIRS[k][0], Z = z + DIRS[k][1];
        if (X < 1 || Z < 1 || X >= N - 1 || Z >= N - 1) continue;
        const n = Z * N + X; if (blocked[n]) continue;
        if (k > 3 && (blocked[z * N + X] || blocked[Z * N + x])) continue;
        const g = gateAt[n], w = (k > 3 ? 14 : 10) + (g ? (gateClosed(g) ? 60 : g.kind === 'window' ? 25 : 0) : 0), t = b + w;
        if (t < f[n]) { f[n] = t; (buckets[t] ||= []).push(n); }
      }
    }
  }
  fields.set(goal, f); return f;
}
export function nextStep(f, x, z) {
  const c = cellOf(x, z), cx = c % N, cz = c / N | 0; let best = f[c], bx = cx, bz = cz;
  for (let k = 0; k < 8; k++) {
    const X = cx + DIRS[k][0], Z = cz + DIRS[k][1]; if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
    if (k > 3 && !blocked[c] && (blocked[cz * N + X] || blocked[Z * N + cx])) continue;
    const v = f[Z * N + X]; if (v < best) { best = v; bx = X; bz = Z; }
  }
  return [bx - OFF, bz - OFF];
}
export const isBlocked = (x, z) => !!blocked[cellOf(x, z)];

// ---- 建造 ----
const boardGeo = new Parts().box(1.62, 0.15, 0.05, 0x8a6a45, 0, 0, 0).build();
function makeGate(scene, kind, house, axis, x, z, nx, nz) {
  const g = { id: gates.length, kind, house, axis, x, z, nx, nz, max: kind === 'door' ? 140 : 90, open: false, meshes: [], ang: 0 };
  g.hp = g.max;
  const root = new THREE.Group(); root.position.set(x, 0, z); root.rotation.y = axis === 'x' ? 0 : Math.PI / 2; scene.add(root);
  if (kind === 'door') {
    const p = new Parts();
    for (let i = 0; i < 5; i++) p.box(0.27, 2.12, 0.07, i % 2 ? 0x6e5236 : 0x7a5c3d, 0.14 + i * 0.28, 1.09, 0);
    p.box(1.36, 0.14, 0.12, 0x4d3a28, 0.7, 0.5, 0).box(1.36, 0.14, 0.12, 0x4d3a28, 0.7, 1.7, 0).ball(0.05, 0xc9a24b, 1.25, 1.05, 0.09).ball(0.05, 0xc9a24b, 1.25, 1.05, -0.09);
    const m = new THREE.Mesh(p.build(), flatMat); m.position.x = -0.7; m.castShadow = m.receiveShadow = true; root.add(m); g.meshes = [m];
  } else {
    const side = axis === 'x' ? nz : nx; // 木板釘在外側
    for (const [y, r] of [[1.1, 0.04], [1.27, -0.05], [1.92, 0.05], [2.05, -0.04]]) {
      const m = new THREE.Mesh(boardGeo, flatMat); m.position.set(0, y, side * 0.19); m.rotation.z = r; m.castShadow = true; root.add(m); g.meshes.push(m);
    }
  }
  gates.push(g); return g;
}
export function syncGate(g, dt) {
  if (g.kind === 'door') {
    const m = g.meshes[0]; m.visible = g.hp > 0;
    g.ang += ((g.open ? 1.75 : 0) - g.ang) * Math.min(1, dt * 9); m.rotation.y = g.ang;
  } else { const n = Math.ceil(g.hp / g.max * 4); g.meshes.forEach((m, i) => m.visible = i < n); }
}
function house(scene, P, o) {
  const { x, z, w, d } = o, h = { x, z, w, d, name: o.name }; houses.push(h);
  const H = 2.9, T = 0.15, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  const seg = (axis, c, a, b, y0, y1, k, g, col = o.color) => {
    if (b - a < 0.02) return;
    axis === 'x' ? addSolid(a, y0, c - T, b, y1, c + T, k, g) : addSolid(c - T, y0, a, c + T, y1, b, k, g);
    if (k === 'door') return;
    const L = b - a, m = (a + b) / 2;
    axis === 'x' ? P.box(L, y1 - y0, T * 2, col, m, (y0 + y1) / 2, c) : P.box(T * 2, y1 - y0, L, col, c, (y0 + y1) / 2, m);
  };
  const side = (axis, c, a, b, n, ops) => {
    let p = a - T;
    for (const [at, kind] of ops) {
      seg(axis, c, p, at - 0.7, 0, H, 'solid');
      const gx = axis === 'x' ? at : c, gz = axis === 'x' ? c : at, nx = axis === 'x' ? 0 : n, nz = axis === 'x' ? n : 0;
      if (kind === 'gap') { seg(axis, c, at - 0.7, at + 0.7, 2.2, H, 'solid'); }
      else {
        const g = makeGate(scene, kind, h, axis, gx, gz, nx, nz);
        if (kind === 'door') { seg(axis, c, at - 0.7, at + 0.7, 0, 2.2, 'door', g); seg(axis, c, at - 0.7, at + 0.7, 2.2, H, 'solid'); }
        else {
          seg(axis, c, at - 0.7, at + 0.7, 0, 1, 'sill', g); seg(axis, c, at - 0.7, at + 0.7, 2.12, H, 'solid');
          axis === 'x' ? P.box(1.6, 0.08, 0.5, 0xc9c2ac, gx, 1.0, gz) : P.box(0.5, 0.08, 1.6, 0xc9c2ac, gx, 1.0, gz);
        }
        gateAt[cellOf(gx, gz)] = g;
      }
      p = at + 0.7;
    }
    seg(axis, c, p, b + T, 0, H, 'solid');
  };
  side('x', z1, x0, x1, 1, o.s || []); side('x', z0, x0, x1, -1, o.n || []);
  side('z', x0, z0, z1, -1, o.w_ || []); side('z', x1, z0, z1, 1, o.e || []);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) P.box(0.42, H, 0.42, o.trim, cx, H / 2, cz);
  for (let i = 0; i < d; i++) P.box(w - 0.3, 0.05, 0.96, i % 2 ? 0x5d4a37 : 0x665240, x, 0.01, z0 + 0.5 + i);
  if (o.roof) {
    addSolid(x0 - 0.3, H, z0 - 0.3, x1 + 0.3, H + 0.15, z1 + 0.3);
    P.box(w + 0.6, 0.15, d + 0.6, 0xa39a84, x, H + 0.08, z);
    const rise = 2.1, half = d / 2 + 0.7, L = Math.hypot(rise, half), a = Math.atan2(rise, half), rows = 6;
    for (const s of [1, -1]) for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows;
      P.box(w + 1.2, 0.12, L / rows + 0.08, i % 2 ? o.roof : new THREE.Color(o.roof).multiplyScalar(0.85), x, H + 0.15 + rise * (1 - f) + 0.05, z + s * half * f, s * (a + 0.05), 0, 0);
    }
    for (const s of [1, -1]) for (let i = 0; i < 6; i++) P.box(0.2, rise / 6 + 0.02, (d + 0.2) * (1 - (i + 0.3) / 6), o.trim, x + s * (w / 2 - 0.05), H + 0.2 + rise / 6 * (i + 0.5), z);
  } else for (let i = 0; i < 9; i++) P.box(0.3 + rnd(), 0.2 + rnd() * 0.25, 0.4, o.color, x0 + rnd() * w, H + 0.1, rnd() > 0.5 ? z0 : z1, 0, 0, rnd() - 0.5);
  return h;
}
function tree(P, x, z, s) {
  addSolid(x - 0.3, 0, z - 0.3, x + 0.3, 5, z + 0.3);
  P.cyl(0.13 * s, 0.3 * s, 3 * s, 6, 0x3f352c, x, 1.5 * s, z);
  for (let i = 0; i < 4; i++) P.cyl(0.02, (1.75 - i * 0.36) * s, 1.7 * s, 7, [0x2d4a40, 0x31503f, 0x375846, 0x3f624c][i], x + (rnd() - .5) * .15, (2 + i * 1.05) * s, z, 0, rnd() * 3, 0, 0.12);
}
function deadTree(P, x, z) {
  addSolid(x - 0.25, 0, z - 0.25, x + 0.25, 5, z + 0.25);
  P.cyl(0.1, 0.28, 4, 5, 0x5a524a, x, 2, z, 0.05, 0, 0.06);
  for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, y = 2 + rnd() * 1.8; P.cyl(0.03, 0.09, 1.7, 4, 0x5a524a, x + Math.cos(a) * 0.6, y + 0.4, z + Math.sin(a) * 0.6, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); }
}
function car(P, x, z, along, c) {
  const b = (w, h, d, col, X, Y, Z) => along ? P.box(d, h, w, col, x + Z, Y, z + X) : P.box(w, h, d, col, x + X, Y, z + Z);
  b(1.8, 0.6, 4.2, c, 0, 0.62, 0); b(1.55, 0.55, 2.1, 0x23343a, 0, 1.18, 0.2); b(1.6, 0.08, 1.9, c, 0, 1.48, 0.2);
  b(1.84, 0.12, 0.2, 0x8d938f, 0, 0.45, 2.1); b(1.84, 0.12, 0.2, 0x8d938f, 0, 0.45, -2.1);
  for (const i of [-0.85, 0.85]) for (const j of [-1.35, 1.35]) P.cyl(0.36, 0.36, 0.24, 9, 0x1c1e1f, x + (along ? j : i), 0.36, z + (along ? i : j), along ? Math.PI / 2 : 0, 0, along ? 0 : Math.PI / 2);
  const hw = along ? 2.1 : 0.9, hd = along ? 0.9 : 2.1; addSolid(x - hw, 0, z - hd, x + hw, 1.5, z + hd);
}
function crate(P, x, z, s, y = 0) {
  P.box(s, s, s, 0x7c6242, x, y + s / 2, z);
  for (const i of [-1, 1]) { P.box(s + .06, .1, s + .06, 0x5c472f, x, y + s / 2 + i * (s / 2 - .06), z); }
  addSolid(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2);
}
export const beam = new THREE.Group();
export function buildWorld(scene) {
  const P = new Parts();
  // 地面
  const g = new THREE.PlaneGeometry(260, 260, 110, 110).toNonIndexed(); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = [], A = new THREE.Color(0x4a5b45), B = new THREE.Color(0x5b5f47), S = new THREE.Color(0x8b8468), C = new THREE.Color();
  const hgt = (x, z) => { const o = Math.max(Math.abs(z), -x) - 63; return x > 66 ? Math.max(-2.5, -(x - 66) * 0.22) : o > 0 ? o * 0.28 + Math.sin(x * .35) * Math.min(1.4, o * .15) + Math.cos(z * .28) * Math.min(1, o * .1) : 0; };
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i), z = p.getZ(i), n = Math.sin(x * .19) * Math.cos(z * .23) * .5 + .5;
    if (x > 61 + Math.sin(z * .2) * 2) C.copy(S); else C.copy(A).lerp(B, n);
    C.multiplyScalar(0.92 + rnd() * 0.16);
    for (let k = 0; k < 3; k++) { p.setY(i + k, hgt(p.getX(i + k), p.getZ(i + k)) - 0.03); col.push(C.r, C.g, C.b); }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const gm = new THREE.Mesh(g, flatMat); gm.receiveShadow = true; scene.add(gm);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 300).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x24464b })); sea.position.set(168, -0.5, 0); scene.add(sea);
  // 道路
  P.box(5.4, 0.02, 122, 0x3d4244, -14, 0, 0, 0, 0, 0, .03); P.box(76, 0.02, 5.4, 0x3d4244, 26, 0.004, 14, 0, 0, 0, .03);
  for (let i = -58; i < 58; i += 5) P.box(0.16, 0.02, 2, 0xb3a878, -14, 0.012, i);
  for (let i = -8; i < 60; i += 5) P.box(2, 0.02, 0.16, 0xb3a878, i, 0.016, 14);
  P.box(1.8, 0.02, 6, 0x6b6a5e, 0, 0.004, 8.3);
  // 安全屋與兩間廢屋
  house(scene, P, { name: '安全屋', x: 0, z: 0, w: 12, d: 10, color: 0xb9b49c, trim: 0x35565a, roof: 0x2f5257,
    s: [[-3, 'window'], [0, 'door'], [3, 'window']], n: [[0, 'window']], w_: [[0, 'window']], e: [[0, 'window']] });
  house(scene, P, { x: -28, z: -20, w: 10, d: 8, color: 0x8d7f6c, trim: 0x574a3d, s: [[-28, 'gap']], e: [[-20, 'gap']], n: [[-30, 'gap']] });
  house(scene, P, { x: 30, z: 26, w: 10, d: 8, color: 0x7f8a86, trim: 0x46504e, roof: 0x6b4238, n: [[30, 'gap']], w_: [[26, 'gap']] });
  // 安全屋內部
  P.box(1.5, 0.75, 0.7, 0x4b5b46, AMMO.x, 0.4, AMMO.z).box(1.54, .08, .74, 0x39463a, AMMO.x, .8, AMMO.z).box(.7, .16, .02, 0xffc766, AMMO.x, .5, AMMO.z + .37).box(.7, .16, .02, 0xffc766, AMMO.x, .5, AMMO.z - .37);
  addSolid(AMMO.x - .75, 0, AMMO.z - .35, AMMO.x + .75, .84, AMMO.z + .35);
  P.box(1.3, 1.5, 0.5, 0xd5dcd4, MED.x, .75, MED.z).box(.5, .14, .54, 0xb3402f, MED.x, 1.05, MED.z).box(.14, .5, .54, 0xb3402f, MED.x, 1.05, MED.z);
  addSolid(MED.x - .65, 0, MED.z - .25, MED.x + .65, 1.5, MED.z + .25);
  P.box(1.3, .35, 2.2, 0x59452f, 5, .25, -3.5).box(1.2, .18, 2.1, 0x9fb0a6, 5, .5, -3.5).box(1, .14, .45, 0xe0e4d8, 5, .65, -4.2); addSolid(4.35, 0, -4.6, 5.65, .6, -2.4);
  P.box(1.6, .08, .9, 0x74593b, -3.4, .8, -3.6); for (const i of [-.7, .7]) for (const j of [-.35, .35]) P.box(.08, .8, .08, 0x59452f, -3.4 + i, .4, -3.6 + j);
  addSolid(-4.2, 0, -4.05, -2.6, .85, -3.15); P.box(.5, .32, .3, 0x4d5c57, -3.6, 1, -3.7).cyl(.01, .01, .6, 4, 0xaaaaaa, -3.4, 1.4, -3.75);
  P.box(3.4, .02, 2.4, 0x7c3f34, 0, .045, .2).box(3, .02, 2, 0x94604a, 0, .05, .2);
  P.cyl(.13, .17, .3, 7, 0x2d3335, 0, 2.55, 0).cyl(.01, .01, .3, 4, 0x222222, 0, 2.8, 0);
  // 外圍掩體
  car(P, -13, 6, false, 0x7a4a3c); car(P, -15.4, -24, false, 0x4d6d74); car(P, 14, 14.8, true, 0x8d8a6b); car(P, 40, 12.6, true, 0x55665c);
  crate(P, 8.5, 6.5, 1); crate(P, 9.7, 6.8, 1); crate(P, 9, 6.6, .8, 1); crate(P, -8.5, -7, 1.1); crate(P, 20, -8, 1.2); crate(P, 21.4, -8.3, 1); crate(P, -30, -18, 1); crate(P, 32, 27, 1);
  for (const [x, z, w, d] of [[-7, 13, 6, .3], [8, -14, .3, 6], [-22, 8, .3, 7], [24, 2, 7, .3]]) {
    addSolid(x - w / 2, 0, z - d / 2, x + w / 2, 1.1, z + d / 2); const L = Math.max(w, d);
    for (let i = 0; i < L; i += .5) P.box(w > d ? .46 : .34, .95 + rnd() * .2, w > d ? .34 : .46, 0x84877c, x + (w > d ? i - L / 2 + .25 : 0), .5, z + (w > d ? 0 : i - L / 2 + .25));
  }
  // 樹
  let n = 0;
  for (let i = 0; i < 900 && n < 74; i++) {
    const x = (rnd() - .5) * 112, z = (rnd() - .5) * 112;
    if (x > 50 || Math.hypot(x, z) < 17 || Math.abs(x + 14) < 5 || (x > -14 && Math.abs(z - 14) < 5) || houses.some(h => Math.abs(x - h.x) < h.w / 2 + 3 && Math.abs(z - h.z) < h.d / 2 + 3) || solids.some(s => Math.hypot(s.a[0] - x, s.a[2] - z) < 2.6)) continue;
    n++; rnd() < .2 ? deadTree(P, x, z) : tree(P, x, z, .85 + rnd() * .6);
  }
  for (let i = 0; i < 110; i++) { const a = -HALF - 2 - rnd() * 16, b = (rnd() - .5) * 130, k = i % 3, s = 1 + rnd() * .8, x = k ? b - 6 : a, z = k ? (k === 1 ? a : -a) : b; const y = hgt(x, z); if (x > 56) continue;
    P.cyl(.02, 1.8 * s, 5.2 * s, 6, 0x2a453d, x, y + 3.2 * s, z, 0, 0, 0, .14).cyl(.2, .25, 2, 5, 0x3f352c, x, y + .7, z); }
  for (let i = 0; i < 60; i++) { const x = 57 + rnd() * 8, z = (rnd() - .5) * 118; P.ball(.3 + rnd() * .7, 0x5f6b69, x, .05, z, 0, .1); }
  // 燈塔
  const lx = 96, lz = -46; P.ball(9, 0x47524f, lx, -3, lz, 1, .15);
  for (let i = 0; i < 5; i++) P.cyl(2.1 - i * .2, 2.3 - i * .2, 4, 10, i % 2 ? 0x9a4a3a : 0xc9cdc0, lx, 6 + i * 4, lz); P.cyl(.2, 2, 2, 10, 0x35565a, lx, 26.8, lz);
  const m = new THREE.Mesh(P.build(), flatMat); m.castShadow = m.receiveShadow = true; scene.add(m);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0, fog: false })); lamp.position.set(lx, 25, lz); scene.add(lamp);
  const cone = new THREE.CylinderGeometry(9, .7, 110, 16, 1, true); cone.translate(0, 55, 0); cone.rotateZ(-Math.PI / 2);
  const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float d;void main(){d=position.x/110.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying float d;void main(){gl_FragColor=vec4(1.,.8,.48,.17*pow(1.-d,1.5));}' });
  for (const r of [0, Math.PI]) { const c = new THREE.Mesh(cone, bm); c.rotation.y = r; beam.add(c); }
  beam.position.copy(lamp.position); scene.add(beam);
  // 草叢
  const tuft = new Parts(); for (let i = 0; i < 4; i++) tuft.add(new THREE.ConeGeometry(.05, .5, 3), 0x6b7a54, (rnd() - .5) * .3, .2, (rnd() - .5) * .3, rnd() * .6 - .3, 0, rnd() * .6 - .3, .2);
  const im = new THREE.InstancedMesh(tuft.build(), flatMat, 700), o = new THREE.Object3D(); let c = 0;
  while (c < 700) { const x = (rnd() - .5) * 114, z = (rnd() - .5) * 114; if (inHouse(x, z) || Math.abs(x + 14) < 3 || (x > -14 && Math.abs(z - 14) < 3)) continue; o.position.set(x, 0, z); o.rotation.y = rnd() * 6; o.scale.setScalar(.6 + rnd()); o.updateMatrix(); im.setMatrixAt(c++, o.matrix); }
  scene.add(im);
  // 尋路格
  for (let z = -OFF; z <= OFF; z++) for (let x = -OFF; x <= OFF; x++) {
    const c = cellOf(x, z); if (Math.abs(x) > HALF || Math.abs(z) > HALF) { blocked[c] = 1; continue; }
    if (gateAt[c]) continue;
    for (const s of solids) if (s.a[1] < 1.6 && x > s.a[0] - .35 && x < s.b[0] + .35 && z > s.a[2] - .35 && z < s.b[2] + .35) { blocked[c] = 1; break; }
  }
}
