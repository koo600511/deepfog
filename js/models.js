// 角色模型：由 art/characters.py（Blender）產生的 GLB，關節在這裡用程式驅動
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { flatMat } from './geo.js';
const lib = {}, NAMES = ['survivor_a', 'survivor_b', 'weapons'];
export async function loadModels(lite) {
  const L = new GLTFLoader(), get = async (key, file) => { const g = await L.loadAsync(`models/${file}.glb`), o = lib[key] = {}; g.scene.updateMatrixWorld(true); g.scene.traverse(m => { if (m.isMesh) o[m.name.replace(/[._]?\d+$/, '')] = { geo: m.geometry, p: m.getWorldPosition(new THREE.Vector3()) }; }); };
  await Promise.all([...NAMES.map(n => get(n, n)), get('zombie', lite ? 'zombie_lo' : 'zombie')]);
}
const mesh = geo => { const m = new THREE.Mesh(geo, flatMat); m.castShadow = true; m.receiveShadow = true; return m; };
export const pistol = () => mesh(lib.weapons.pistol.geo);
export const bat = () => mesh(lib.weapons.bat.geo);
const PARENT = { head: 'torso', uarmL: 'torso', uarmR: 'torso', farmL: 'uarmL', farmR: 'uarmR', shinL: 'thighL', shinR: 'thighR' };
export function survivor(set) {
  const P = lib[set], m = { g: new THREE.Group(), swing: 0 }, sway = m.root = new THREE.Group(); m.g.add(sway);
  for (const n in P) { m[n] = mesh(P[n].geo); }
  for (const n in P) { const q = PARENT[n]; m[n].position.copy(P[n].p); if (q) m[n].position.sub(P[q].p); (q ? m[q] : sway).add(m[n]); }
  m.guns = [pistol(), bat()]; for (const w of m.guns) { w.position.set(.012, -.325, -.02); w.rotation.x = -Math.PI / 2; m.farmR.add(w); }
  return m;
}
export function poseSurvivor(m, s, dt) {
  const k = Math.min(1, dt * 14), down = s.down || s.dead, w = Math.min(1, s.sp / 3), run = s.run ? 1 : 0, ph = s.phase, c = s.crouch && !down ? 1 : 0;
  const L = (o, p, v) => { o[p] += (v - o[p]) * k; }, R = (n, x, y = 0, z = 0) => { const r = m[n].rotation; L(r, 'x', x); L(r, 'y', y); L(r, 'z', z); };
  m.g.position.x = s.x; m.g.position.z = s.z; m.g.rotation.y = s.yaw; L(m.g.rotation, 'x', down ? 1.5 : 0); L(m.g.position, 'y', down ? .16 : 0);
  L(m.root.position, 'y', c ? -.36 : -Math.abs(Math.cos(ph)) * .035 * w); const lean = c ? -.32 : -run * .22 - w * .04;
  const breathe = Math.sin(performance.now() * .0018) * .012, p = s.pitch;
  R('torso', lean + p * .25 + breathe, Math.sin(ph) * .08 * w); R('head', p * .55 - lean * .8);
  const A = (run ? .85 : .55) * w;
  for (const [S, d] of [['L', 1], ['R', -1]]) { const a = Math.sin(ph) * d, f = Math.max(0, Math.cos(ph) * d); R('thigh' + S, (c ? 1.05 : .04) + a * A * (c ? .5 : 1), 0, d * -.03); R('shin' + S, (c ? -1.55 : -.08) - f * (run ? 1.35 : .8) * w); }
  m.swing = Math.max(0, m.swing - dt * 2.4); const sw = Math.sin(ph) * A, up = 1.08 + p * .75 - lean;
  if (down) { R('uarmL', .3, 0, -.6); R('uarmR', .2, 0, .5); R('farmL', .4); R('farmR', .3); }
  else if (s.w === 0 && !(s.run && !s.aim)) { R('uarmR', up, 0, -.16); R('farmR', .48, 0, -.05); R('uarmL', up - .02, 0, .52); R('farmL', .55, 0, .28); }
  else if (s.w === 0) { R('uarmL', sw, 0, -.1); R('farmL', 1.25); R('uarmR', -sw, 0, .1); R('farmR', 1.25); }
  else {
    R('uarmL', -sw * .8 + .15, 0, -.08); R('farmL', .5);
    if (m.swing > 0) { const t = 1 - m.swing, h = t < .3 ? t / .3 : 1 - (t - .3) / .7; m.uarmR.rotation.set(t < .3 ? .6 + h * 1.9 : 2.5 - (1 - h) * 2.1, 0, t < .3 ? .35 * h : -.75 * (1 - h)); m.farmR.rotation.set(t < .3 ? .9 * h + .3 : .25, 0, 0); m.torso.rotation.y = t < .3 ? -.4 * h : .5 * (1 - h); }
    else { R('uarmR', .35 + sw * .4, 0, .1); R('farmR', 1.35); }
  }
  m.guns.forEach((g, i) => { g.visible = i === s.w && !down; });
}
// ---- 殭屍：每個部位一個 InstancedMesh，60 隻只需 11 次繪製 ----
const CAP = 100, E = new THREE.Euler(), Q = new THREE.Quaternion(), P0 = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), SC = new THREE.Vector3(), M = new THREE.Matrix4(), COL = new THREE.Color();
const TINT = [0xffffff, 0xdfeae0, 0xccd8e6, 0xe8dcc6, 0xc6d4ca];
export function makeHorde(scene) {
  const Z = lib.zombie, parts = {};
  for (const n in Z) {
    const eye = n === 'eyes', m = new THREE.InstancedMesh(Z[n].geo, eye ? new THREE.MeshBasicMaterial({ color: 0xffd36b }) : flatMat, CAP), q = n === 'eyes' ? 'head' : PARENT[n];
    m.castShadow = !eye; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (!eye) m.setColorAt(0, COL); m.count = 0; scene.add(m);
    parts[n] = { m, off: q && !eye ? Z[n].p.clone().sub(Z[q].p) : eye ? new THREE.Vector3() : Z[n].p.clone(), w: new THREE.Matrix4() };
  }
  const root = new THREE.Matrix4(), order = ['torso', 'head', 'uarmL', 'farmL', 'uarmR', 'farmR', 'thighL', 'shinL', 'thighR', 'shinR'];
  let n = 0;
  const set = (name, x, y, z) => { const p = parts[name], q = PARENT[name]; M.compose(p.off, Q.setFromEuler(E.set(x, y, z, 'XYZ')), S1); p.w.multiplyMatrices(q ? parts[q].w : root, M); p.m.setMatrixAt(n, p.w); p.m.setColorAt(n, COL); };
  return (list, dt, time) => {
    n = 0; let e = 0;
    for (const z of list) {
      if (n >= CAP) break;
      const sp = Math.hypot(z.x - (z.px ?? z.x), z.z - (z.pz ?? z.z)) / Math.max(dt, .001); z.px = z.x; z.pz = z.z; z.vis = (z.vis || 0) + (Math.min(sp, 5) - (z.vis || 0)) * .15; z.ph = (z.ph || z.id) + z.vis * dt * 2.9;
      z.flash = Math.max(0, (z.flash || 0) - dt * 6); z.cl = (z.cl || 0) + ((z.climb ? .75 : 0) - (z.cl || 0)) * Math.min(1, dt * 8);
      const dead = z.dead > 0, f = dead ? Math.min(1, z.dead * 2.4) : 0, w = Math.min(1, z.vis / 1.1), s = Math.sin(z.ph), c = Math.cos(z.ph), id = z.id, ch = z.ch = (z.ch || 0) + ((z.s >= 2 ? 1 : 0) - (z.ch || 0)) * Math.min(1, dt * 5), hit = z.s === 3 && !dead ? Math.sin(time * 7 + id) : 0, lim = id % 3 ? 1 : .6, live = 1 - f, cb = z.cl / .75;
      COL.setHex(TINT[id % 5]); if (z.flash) COL.multiplyScalar(1 + z.flash * 1.6);
      P0.set(z.x, z.cl + (dead ? f * .14 - Math.max(0, z.dead - 4) * .5 : -.02 - Math.abs(c) * .04 * w), z.z); SC.setScalar(.95 + (id % 7) * .02);
      root.compose(P0, Q.setFromEuler(E.set(dead ? f * f * 1.5 * (z.fall || 1) : 0, z.yaw, s * .07 * w * live, 'YXZ')), SC);
      set('torso', (-.16 - ch * .16) * live - hit * .1, s * .16 * w * live, Math.sin(time * .9 + id) * .04); set('head', (.12 + ch * .2) * live, Math.sin(time * .7 + id * 2) * .22 * (1 - ch), Math.sin(time * .5 + id) * .22);
      set('uarmL', (.12 + ch * 1.05 + s * .3 * w + hit * .5) * live + f * .5, 0, -.10 - f * .8); set('farmL', .35 + ch * .25 + Math.sin(time * 2 + id) * .1 - hit * .3, 0, 0);
      set('uarmR', (.1 + ch * .8 - s * .35 * w - hit * .7) * live, 0, .12 + f * .9); set('farmR', .25 + ch * .4 + Math.sin(time * 2.3 + id) * .22, 0, Math.sin(time * 1.7 + id) * .16);
      set('thighL', (.10 + s * .5 * w) * live + cb * .7, 0, -.04 - f * .15); set('shinL', -.18 - Math.max(0, c) * .75 * w * live - cb * .9, 0, 0);
      set('thighR', (.06 - s * .5 * w * lim) * live, 0, .05 + f * .2); set('shinR', -.14 - Math.max(0, -c) * .6 * w * lim * live, 0, 0);
      if (!dead) parts.eyes.m.setMatrixAt(e++, parts.head.w); n++;
    }
    for (const k of order) { const m = parts[k].m; m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } parts.eyes.m.count = e; parts.eyes.m.instanceMatrix.needsUpdate = true;
  };
}
