import * as THREE from 'three';
import * as W from './world.js';
import { loadModels, survivor, poseSurvivor, makeHorde, pistol, bat } from './models.js';
import { initAudio, play, listener, setVol } from './audio.js';
import { net, send, host, join, leave, netTick } from './net.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), R = Math.random;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// ---- 設定 ----
let touch = matchMedia('(pointer:coarse)').matches;
const DEF = { sens: 1, vol: .7, assist: touch ? 2 : 0, gfx: 'auto', blood: true };
let cfg = { ...DEF }; try { cfg = { ...DEF, ...JSON.parse(localStorage.getItem('deepfog_cfg') || '{}') }; } catch {}
const saveCfg = () => { try { localStorage.setItem('deepfog_cfg', JSON.stringify(cfg)); } catch {} };
document.body.classList.toggle('istouch', touch);

// ---- 場景 ----
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !touch, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, .06, 420); cam.rotation.order = 'YXZ'; scene.add(cam);
const FOG = new THREE.Color(0x6d8583); scene.fog = new THREE.FogExp2(FOG, .024); scene.background = FOG;
const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 20, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { f: { value: FOG } },
  vertexShader: 'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying float h;uniform vec3 f;void main(){vec3 t=vec3(.035,.09,.11);gl_FragColor=vec4(mix(f,t,smoothstep(.02,.65,h)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); scene.add(sky);
scene.add(new THREE.HemisphereLight(0xb4cdd0, 0x6a6d58, 2.3));
const sun = new THREE.DirectionalLight(0xffd9a0, 2.3); sun.castShadow = true; sun.shadow.camera.left = sun.shadow.camera.bottom = -26; sun.shadow.camera.right = sun.shadow.camera.top = 26; sun.shadow.camera.far = 90; sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; sun.shadow.mapSize.setScalar(touch ? 1024 : 2048); scene.add(sun, sun.target);
const lamp = new THREE.PointLight(0xffb45a, 26, 11, 1.7); lamp.position.set(0, 2.3, 0); scene.add(lamp);
const flash = new THREE.PointLight(0xffc877, 0, 12, 1.6); scene.add(flash);
W.buildWorld(scene);
await loadModels(touch);
const horde = makeHorde(scene), models = { me: survivor('survivor_a'), mate: survivor('survivor_b') }; scene.add(models.me.g, models.mate.g); models.me.g.visible = models.mate.g.visible = false;
const view = [pistol(), bat()]; view.forEach(v => { cam.add(v); v.visible = false; }); view[0].scale.setScalar(1);
// 碎屑與彈道
const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .06, .06), new THREE.MeshLambertMaterial(), 160); bits.frustumCulled = false; scene.add(bits);
const bit = Array.from({ length: 160 }, () => ({ l: 0, p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3() })); let bi = 0; const BC = new THREE.Color(), BO = new THREE.Object3D();
function burst(x, y, z, c, n, s = 2.5) { for (let i = 0; i < n; i++) { const b = bit[bi]; b.l = .5 + R() * .5; b.p.set(x, y, z); b.v.set((R() - .5) * s, R() * s, (R() - .5) * s); bits.setColorAt(bi, BC.setHex(c)); bi = (bi + 1) % 160; } if (bits.instanceColor) bits.instanceColor.needsUpdate = true; }
const blood = (x, y, z, n) => { if (cfg.blood) burst(x, y, z, 0x5e2430, n); };
const tracer = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true })); tracer.frustumCulled = false; scene.add(tracer); let trT = 0;
function trace(a, b) { const p = tracer.geometry.attributes.position; p.setXYZ(0, ...a); p.setXYZ(1, ...b); p.needsUpdate = true; trT = .07; }

// ---- 狀態 ----
const WPN = [{ dmg: 36, cd: .24, mag: 12, rl: 1.5 }, { dmg: 55, cd: .62 }];
const mk = () => ({ x: W.BED.x, z: W.BED.z, yaw: 0, pitch: 0, hp: 100, st: 100, crouch: false, run: false, aim: false, peek: -1, down: 0, dead: 0, inv: 0, w: 0, sp: 0, phase: 0, hurtT: 9, mag: 12, res: 60, rl: 0, cd: 0, stepD: 0, spread: 0 });
let me = mk(), mate = null, Z = [], kills = 0, time = 0, zid = 1, spawnT = 0, playing = false, menuOpen = false, medCd = 0, simT = 0, sendT = 0, snapT = 0, sensT = 0, guestTouch = false;
const inp = { mx: 0, my: 0, fire: false, fired: false, aim: false, run: false, use: false }, keys = {};
const isHost = () => net.role !== 'guest';
let quests = [], qi = 0;
const Q = () => [
  { t: '從窗口觀察外面', f: () => me.peek >= 0 }, { t: '擊倒 5 隻殭屍', f: () => kills >= 5, n: () => `${Math.min(kills, 5)}/5` },
  { t: '修補一扇門或窗', f: () => stats.fix > 0 }, { t: '不開槍，用球棒擊倒 1 隻', f: () => stats.bat > 0 }, { t: '擊倒 30 隻殭屍', f: () => kills >= 30, n: () => `${Math.min(kills, 30)}/30` }];
let stats = { fix: 0, bat: 0 };

// ---- 介面 ----
let toastT; const toast = s => { $('toast').textContent = s; $('toast').style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => $('toast').style.opacity = 0, 2600); };
const cache = {}; const txt = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } }, bar = (id, v) => { v = clamp(v, 0, 1).toFixed(3); if (cache[id] !== v) { cache[id] = v; $(id).style.transform = `scaleX(${v})`; } }, show = (id, v) => { if ($(id).hidden === v) $(id).hidden = !v; };

// ---- 玩家行動 ----
const eyeY = p => p.peek >= 0 ? 1.55 : p.down ? .4 : p.crouch ? .9 : 1.6;
const camP = new THREE.Vector3(), camF = new THREE.Vector3(); let camD = 2.7, fov = 68, shake = 0;
function noise(x, z, r) { if (!isHost()) return; for (const q of Z) if (!q.dead && q.s < 2 && Math.hypot(q.x - x, q.z - z) < r) { q.s = 1; q.gx = Math.round(x / 2) * 2; q.gz = Math.round(z / 2) * 2; q.until = time + 16; } }
function hurt(d, x, z) {
  if (me.down || me.dead || me.inv > 0) return; me.hp -= d; me.hurtT = 0; shake = .25; play('hurt'); $('vig').style.opacity = .9;
  if (me.hp <= 0) { me.hp = 0; me.peek = -1; me.aim = false; me.crouch = false; if (net.up && mate && !mate.down && !mate.dead) { me.down = 30; } else me.dead = 4; }
}
function respawn() { const k = { mag: me.mag, res: Math.max(me.res, 24), w: me.w }; me = Object.assign(mk(), k); me.inv = 4; }
function damageZ(z, d, head, dx, dz, by, w) {
  if (z.dead) return; z.hp -= d; z.flash = 1; const l = Math.hypot(dx, dz) || 1; if (w === 1) { z.kx = dx / l * 6; z.kz = dz / l * 6; z.stun = .6; } else z.stun = Math.max(z.stun, head ? .4 : .12);
  if (z.s < 2) { z.s = 1; const p = by === 'me' ? me : mate || me; z.gx = p.x; z.gz = p.z; z.until = time + 14; }
  if (z.hp <= 0) { kills++; killFx(z); send({ t: 'k', id: z.id, n: kills, by, w }); if (by === 'me' && w === 1) stats.bat++; }
}
function killFx(z) { z.dead = .001; z.fall = R() > .5 ? 1 : -1; blood(z.x, 1.2, z.z, 12); play('hit', z); }
function hitZ(z, d, head, dx, dz, w) {
  const h = $('hitm'); h.className = head ? 'head' : ''; h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 90); play(head ? 'head' : 'hit', z); blood(z.x, head ? 1.6 : 1.2, z.z, head ? 8 : 4);
  if (isHost()) damageZ(z, d, head, dx, dz, 'me', w); else { z.flash = 1; send({ t: 'h', id: z.id, d, hd: head, dx, dz, w }); }
}
function rayZ(o, d, max) {
  let best = null, bt = max, head = false;
  for (const z of Z) {
    if (z.dead) continue; const y = z.cl || 0, ox = o[0] - z.x, oz = o[2] - z.z; if (ox * d[0] + oz * d[2] > 1) continue;
    const hx = z.x - Math.sin(z.yaw) * .13, hz = z.z - Math.cos(z.yaw) * .13, lx = hx - o[0], ly = 1.58 + y - o[1], lz = hz - o[2], b = lx * d[0] + ly * d[1] + lz * d[2], q = lx * lx + ly * ly + lz * lz - b * b;
    if (b > 0 && q < .05 && b < bt) { bt = b; best = z; head = true; }
    const t = W.rayBox(o, d, [z.x - .3, y, z.z - .3], [z.x + .3, 1.42 + y, z.z + .3]); if (t < bt) { bt = t; best = z; head = false; }
  } return { z: best, t: bt, head };
}
function fire() {
  if (me.cd > 0 || me.rl > 0 || me.down || me.dead) return; const w = WPN[me.w];
  if (me.w === 0) {
    if (me.mag <= 0) { if (inp.fired) { play('empty'); reload(); } return; }
    me.mag--; me.cd = w.cd; const s = (me.aim ? .004 : .022) + me.spread * .02, d = camF.clone(); d.x += (R() - .5) * s; d.y += (R() - .5) * s; d.z += (R() - .5) * s; d.normalize();
    const D = [d.x, d.y, d.z], skip = me.peek >= 0 ? 0 : camP.distanceTo(new THREE.Vector3(me.x, camP.y, me.z)), o = [camP.x + d.x * skip, camP.y + d.y * skip, camP.z + d.z * skip];
    let wall = W.raycast(o, D, 90), h = rayZ(o, D, wall), end = [o[0] + D[0] * h.t, o[1] + D[1] * h.t, o[2] + D[2] * h.t];
    const mz = [me.x + Math.cos(me.yaw) * .28 - Math.sin(me.yaw) * .4, eyeY(me) - .15, me.z - Math.sin(me.yaw) * .28 - Math.cos(me.yaw) * .4];
    if (me.peek < 0) { const v = end.map((e, i) => e - mz[i]), L = Math.hypot(...v), u = v.map(a => a / L), t = W.raycast(mz, u, L); if (t < L - .25) { h = { z: null }; end = mz.map((m, i) => m + u[i] * t); } }
    if (h.z) hitZ(h.z, h.head ? w.dmg * 3 : w.dmg, h.head, D[0], D[2], 0); else burst(end[0], end[1], end[2], 0x8f8a78, 4, 1.6);
    trace(me.peek >= 0 ? [camP.x + D[0], camP.y - .12 + D[1], camP.z + D[2]] : mz, end); flash.position.set(mz[0], mz[1], mz[2]); flash.intensity = 30; play('shot'); me.pitch = clamp(me.pitch + .014, -1.2, 1.2); me.yaw += (R() - .5) * .01; me.spread = Math.min(2, me.spread + .5); me.loud = 1;
    noise(me.x, me.z, 46); send({ t: 'f', a: mz, b: end });
    if (me.mag === 0) reload();
  } else {
    if (me.st < 8) return; me.st -= 10; me.cd = w.cd; models.me.swing = 1; view[1].userData.s = 1; play('swing'); send({ t: 'w' });
    setTimeout(() => { if (!playing || me.down || me.dead) return; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), c = Z.filter(z => !z.dead && dist(z, me) < 2.1 && ((z.x - me.x) * fx + (z.z - me.z) * fz) / (dist(z, me) || 1) > .45 && W.clear(me.x, 1.35, me.z, z.x, 1.35, z.z)).sort((a, b) => dist(a, me) - dist(b, me)).slice(0, 3); for (const z of c) hitZ(z, w.dmg, false, z.x - me.x, z.z - me.z, 1); if (c.length) { shake = .1; noise(me.x, me.z, 7); } }, 170);
  }
}
function reload() { if (me.w === 0 && !me.rl && me.mag < 12 && !me.down && !me.dead) { if (me.res <= 0) { toast('沒有備用子彈，到安全屋的彈藥箱補給'); return; } me.rl = 1.5; play('reload'); } }
function weapon(i) { if (me.w !== i) { me.w = i; me.rl = 0; me.cd = .25; } }
// ---- 門窗與互動 ----
function gateHit(g, d) { if (g.hp <= 0) return; g.hp = Math.max(0, g.hp - d); play(g.hp ? 'wood' : 'smash', g); burst(g.x, 1.4, g.z, 0x8a6a45, g.hp ? 5 : 22); if (!g.hp) W.clearFields(); }
function gateAct(g, k) { if (k === 'door') { if (g.hp <= 0) return; g.open = !g.open; play('door', g); noise(g.x, g.z, 6); } else { g.hp = Math.min(g.max, g.hp + 45); play('wood', g); noise(g.x, g.z, 13); } W.clearFields(); }
const act = (g, k) => { if (k === 'fix') stats.fix++; if (isHost()) gateAct(g, k); else send({ t: 'a', i: g.id, k }); };
function findUse() {
  if (me.down || me.dead) return null; if (me.peek >= 0) return { key: 'leave', tap: () => { me.peek = -1; }, label: '離開窗口' };
  if (mate && mate.down && dist(mate, me) < 2.2) return { key: 'rev', hold: () => { send({ t: 'rv' }); toast('救起隊友了'); }, ht: 3, label: '長按救起隊友' };
  let g = null, gd = 1.75; for (const q of W.gates) { const d = dist(q, me); if (d < gd) { gd = d; g = q; } }
  if (g) {
    const inside = W.inHouse(me.x, me.z) === g.house, fix = g.hp < g.max ? { hold: () => act(g, 'fix'), ht: 1.8 } : {}, hurtTxt = g.hp < g.max ? '，長按修補' : '';
    if (g.kind === 'door') return g.hp <= 0 ? { key: 'g' + g.id, ...fix, label: '長按修門' } : { key: 'g' + g.id, tap: () => act(g, 'door'), ...fix, label: (g.open ? '關門' : '開門') + hurtTxt };
    if (g.hp <= 0) return { key: 'g' + g.id, ...fix, label: '長按封窗' };
    if (inside) return { key: 'g' + g.id, tap: () => { me.peek = g.id; me.aim = inp.aim = false; me.x = g.x - g.nx * .5; me.z = g.z - g.nz * .5; me.yaw = Math.atan2(-g.nx, -g.nz); me.pitch = 0; }, ...fix, label: '從窗口觀察' + hurtTxt };
    if (fix.hold) return { key: 'g' + g.id, ...fix, label: '長按修補木板' };
  }
  if (dist(W.AMMO, me) < 1.9) return { key: 'am', tap: () => { me.res = 60; play('pick'); toast('子彈已補滿'); }, label: '補充子彈' };
  if (dist(W.MED, me) < 1.7) return medCd > 0 ? { key: 'md', label: `醫療箱整理中，剩 ${Math.ceil(medCd)} 秒` } : me.hp < 100 ? { key: 'md', hold: () => { me.hp = Math.min(100, me.hp + 60); medCd = 45; play('done'); }, ht: 2, label: '長按包紮' } : null;
  return null;
}
let use = null, useT = -1, useKey = '';
function useDown() { if (useT < 0 && use) { if (use.tap && !use.hold) { use.tap(); useT = 99; } else { useT = 0; useKey = use.key; } } }
function useUp() { if (useT >= 0 && useT < .3 && use && use.tap && use.key === useKey) use.tap(); useT = -1; }
function tickUse(dt) {
  use = findUse(); let f = 0;
  if (useT >= 0 && useT < 90) { if (!use || use.key !== useKey) useT = -1; else { useT += dt; if (use.hold) { f = useT / use.ht; if (f >= 1) { use.hold(); useT = 99; f = 0; } } } }
  show('prompt', !!use); show('tuse', !!use && !!(use.tap || use.hold)); if (use) { txt('ptxt', (touch || !(use.tap || use.hold) ? '' : 'E　') + use.label); txt('tuse', use.key === 'leave' ? '離開' : use.tap ? (use.key[0] === 'g' ? use.label.split('，')[0].replace('從窗口', '') : '補充') : '長按'); } bar('pfill', f);
}

// ---- 玩家更新 ----
function tickMe(dt) {
  me.cd = Math.max(0, me.cd - dt); me.inv = Math.max(0, me.inv - dt); me.spread = Math.max(0, me.spread - dt * 3); me.hurtT += dt; medCd = Math.max(0, medCd - dt);
  if (me.rl > 0 && (me.rl -= dt) <= 0) { me.rl = 0; const n = Math.min(12 - me.mag, me.res); me.mag += n; me.res -= n; }
  if (me.dead > 0) { me.dead -= dt; if (me.dead <= 0) respawn(); me.sp = 0; return; }
  if (me.down > 0) { me.down -= dt; if (!net.up || !mate || mate.down || mate.dead) me.down = Math.min(me.down, 4); if (me.down <= 0) respawn(); me.sp = 0; return; }
  const lock = menuOpen; let mx = lock ? 0 : inp.mx + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), my = lock ? 0 : inp.my + (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0); const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  me.aim = !lock && inp.aim && me.w === 0;
  if (me.peek >= 0) { const g = W.gates[me.peek]; if (g.hp <= 0) { me.peek = -1; hurt(8, g.x, g.z); toast('窗口被打破了'); } me.sp = 0; me.run = false; }
  else {
    const wantRun = (keys.ShiftLeft || inp.run) && my > .3 && !me.aim && l > 0; if (wantRun && me.crouch) me.crouch = false;
    me.run = wantRun && me.st > (me.run ? 0 : 15); const v = me.crouch ? 1.6 : me.run ? 5.3 : me.aim ? 2 : 3.2, s = Math.sin(me.yaw), c = Math.cos(me.yaw), ox = me.x, oz = me.z;
    me.x += (mx * c - my * s) * v * dt; me.z += (-mx * s - my * c) * v * dt; W.resolve(me, .32, false);
    const m = Math.hypot(me.x - ox, me.z - oz) / dt; me.sp += (m - me.sp) * Math.min(1, dt * 12);
  }
  me.st = clamp(me.st + (me.run ? -14 : me.sp > .5 ? 9 : 18) * dt, 0, 100); me.phase += me.sp * dt * 2.6;
  me.stepD += me.sp * dt; if (me.stepD > (me.run ? 2 : 1.45)) { me.stepD = 0; if (!me.crouch) { play('step', me); noise(me.x, me.z, me.run ? 11 : 4.5); } }
  if (W.inHouse(me.x, me.z) === W.houses[0] && me.hurtT > 5) me.hp = Math.min(100, me.hp + 3 * dt);
  if (!lock && inp.fire && (me.w === 0 ? true : true)) fire(); inp.fired = false;
}
function assist(dt) {
  if (!cfg.assist || me.w !== 0 || menuOpen || me.down || me.dead) return 1; let b = null, bd = me.aim ? .1 : .13;
  for (const z of Z) { if (z.dead) continue; const d = dist(z, me); if (d > 32 || d < 1) continue; const dx = z.x - camP.x, dz = z.z - camP.z, ty = 1.35 + (z.cl || 0), py = Math.atan2(ty - camP.y, Math.hypot(dx, dz)), a = wrap(Math.atan2(-dx, -dz) - me.yaw), p = py - me.pitch, q = Math.hypot(a, p * .7); if (q < bd && W.clear(camP.x, camP.y, camP.z, z.x, ty, z.z)) { bd = q; b = [a, p]; } }
  if (!b) return 1; if (inp.fire || me.aim || inp.looking) { const k = Math.min(1, dt * cfg.assist * (me.aim ? 2 : 1.3)); me.yaw += b[0] * k; if (Math.abs(b[1]) > .05) me.pitch += b[1] * k * .7; } return 1 - cfg.assist * .15;
}
let slow = 1;
function look(dx, dy) { if (!playing || menuOpen || me.dead) return; const k = cfg.sens * slow * (fov / 68); me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.2, 1.2); if (me.peek >= 0) { const g = W.gates[me.peek], c = Math.atan2(-g.nx, -g.nz); me.yaw = c + clamp(wrap(me.yaw - c), -1.15, 1.15); me.pitch = clamp(me.pitch, -.7, .6); } }
function tickCam(dt) {
  const f = new THREE.Vector3(-Math.sin(me.yaw) * Math.cos(me.pitch), Math.sin(me.pitch), -Math.cos(me.yaw) * Math.cos(me.pitch)); camF.copy(f); let fp = me.peek >= 0;
  fov += ((fp ? (me.aim ? 40 : 66) : me.aim ? 46 : me.run ? 73 : 68) - fov) * Math.min(1, dt * 12);
  if (fp) { const g = W.gates[me.peek]; camP.set(g.x - g.nx * .16, 1.56, g.z - g.nz * .16); }
  else {
    const h = eyeY(me) + .05, rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw), so = Math.max(0, W.raycast([me.x, h, me.z], [rx, 0, rz], .3 + .62 * Math.min(1, cam.aspect / 1.3)) - .22), px = me.x + rx * so, pz = me.z + rz * so, want = me.aim ? 1.35 : 2.7, d = Math.max(.25, W.raycast([px, h, pz], [-f.x, -f.y, -f.z], want + .25) - .25);
    camD = d < camD ? d : camD + (d - camD) * Math.min(1, dt * 7); camP.set(px - f.x * camD, h - f.y * camD, pz - f.z * camD);
  }
  shake = Math.max(0, shake - dt); cam.position.copy(camP); cam.rotation.set(me.pitch + (R() - .5) * shake * .06, me.yaw + (R() - .5) * shake * .06, 0); if (Math.abs(cam.fov - fov) > .05) { cam.fov = fov; cam.updateProjectionMatrix(); }
  models.me.g.visible = !fp && camD > .75;
  view.forEach((v, i) => { v.visible = fp && me.w === i; const k = me.rl > 0 ? .16 : 0; v.userData.s = Math.max(0, (v.userData.s || 0) - dt * 2.5); v.position.set(me.aim ? 0 : .17, (me.aim ? -.115 : -.17) - k, i ? -.35 : -.42 + (flash.intensity > 5 ? .03 : 0)); v.rotation.x = i ? .5 - v.userData.s * 1.4 : flash.intensity > 5 ? .1 : 0; });
  listener(camP.x, camP.y, camP.z, f.x, f.z);
}

// ---- 殭屍（只在房主運算）----
const players = () => { const a = [me]; if (net.up && mate) a.push(mate); return a; }, alive = p => !p.down && !p.dead;
function spawn() {
  const ps = players(); for (let i = 0; i < 30; i++) { const x = (R() - .5) * 112, z = (R() - .5) * 112; if (W.isBlocked(x, z) || W.inHouse(x, z) || Math.hypot(x, z) < 20 || ps.some(p => Math.hypot(p.x - x, p.z - z) < 30)) continue; Z.push({ id: zid++, x, z, yaw: R() * 6.28, hp: 100, v: 1.7 + R() * 1.3, s: 0, until: 0, stun: 0, atk: 0, wt: 0, seen: -9, gr: time + R() * 9 }); return; }
}
function sense(z) {
  let b = null, bd = 99; for (const p of players()) {
    if (!alive(p) || p.inv > 0) continue; const d = dist(p, z); let r = p.crouch ? 8 : 17; if (W.inHouse(p.x, p.z)) r *= W.inHouse(z.x, z.z) ? .9 : .5; if (p.peek >= 0) r = 4.5; if (p.run) r *= 1.2;
    const a = Math.abs(wrap(Math.atan2(-(p.x - z.x), -(p.z - z.z)) - z.yaw)); if (a > 1.2 && z.s < 2) r *= .3; if (d < r && d < bd && W.clear(z.x, 1.5, z.z, p.x, eyeY(p), p.z)) { b = p; bd = d; }
  } if (b) { if (z.s < 2) { play('growl', z); send({ t: 'g', x: z.x, z: z.z }); } z.s = Math.max(2, z.s); z.tg = b; z.seen = time; }
}
function tickZ(z, dt) {
  if ((z.nx_ = (z.nx_ || R() * .3) - dt) < 0) { z.nx_ = .28; sense(z); }
  z.stun = Math.max(0, z.stun - dt); z.atk = Math.max(0, z.atk - dt); if (z.kx || z.kz) { z.x += z.kx * dt; z.z += z.kz * dt; const k = Math.exp(-dt * 8); z.kx *= k; z.kz *= k; if (Math.abs(z.kx) + Math.abs(z.kz) < .1) z.kx = z.kz = 0; }
  if (z.s >= 2) { if (!z.tg || !players().includes(z.tg) || !alive(z.tg)) { z.s = 0; z.wt = 0; } else if (time - z.seen > 5) { z.s = 1; z.gx = z.tg.x; z.gz = z.tg.z; z.until = time + 9; } }
  if (z.s === 1 && (time > z.until || Math.hypot(z.x - z.gx, z.z - z.gz) < 1.6)) { z.s = 0; z.wt = 0; }
  let tx, tz, v = 0; const zh = W.inHouse(z.x, z.z);
  if (z.s === 0) { if ((z.wt -= dt) < 0) { z.wt = 3 + R() * 6; z.wa = R() < .35 ? null : R() * 6.28; if (zh && zh === W.houses[0]) { z.s = 1; z.gx = z.gz = 24; z.until = time + 20; } } if (z.wa != null) { tx = z.x - Math.sin(z.wa) * 3; tz = z.z - Math.cos(z.wa) * 3; v = .65; } }
  else {
    const gx = z.s === 1 ? z.gx : z.tg.x, gz = z.s === 1 ? z.gz : z.tg.z, d = Math.hypot(gx - z.x, gz - z.z), gh = W.inHouse(gx, gz); v = z.s === 1 ? Math.min(z.v, 1.8) : z.v;
    let g = null; if (gh !== zh) for (const q of W.gates) if (W.gateClosed(q) && (q.house === gh || q.house === zh) && dist(q, z) < 1.25) { g = q; break; }
    if (g) { z.s === 2 && (z.s = 3); face(z, g.x, g.z, dt); if (!z.stun && z.atk <= 0) { z.atk = 1.1 + R() * .3; gateHit(g, 9); } sep(z, dt); return; }
    if (z.s >= 2) { const p = z.tg; if (d < 1.35 && W.clear(z.x, 1.35, z.z, p.x, 1.35, p.z)) { z.s = 3; face(z, p.x, p.z, dt); if (!z.stun) { if (z.wind == null) z.wind = .45; else if ((z.wind -= dt) <= 0) { z.wind = .85; if (p === me) hurt(12, z.x, z.z); else send({ t: 'dm', d: 12, x: z.x, z: z.z }); } } sep(z, dt); return; } z.wind = null; z.s = 2; }
    if (d < 6 && W.clear(z.x, .4, z.z, gx, .4, gz)) { tx = gx; tz = gz; } else { const n = W.nextStep(W.field(W.cellOf(gx, gz)), z.x, z.z); tx = n[0]; tz = n[1]; }
  }
  z.climb = W.gates.some(g => g.kind === 'window' && g.hp <= 0 && Math.abs(z.x - g.x) < (g.nx ? .55 : .8) && Math.abs(z.z - g.z) < (g.nz ? .55 : .8));
  if (v && !z.stun) { face(z, tx, tz, dt); const dx = tx - z.x, dz = tz - z.z, l = Math.hypot(dx, dz); if (l > .05) { const m = Math.min(l, v * (z.climb ? .5 : 1) * dt); z.x += dx / l * m; z.z += dz / l * m; } }
  sep(z, dt); if (time > z.gr) { z.gr = time + 6 + R() * 14; play('growl', z); }
}
function face(z, x, y, dt) { z.yaw += wrap(Math.atan2(-(x - z.x), -(y - z.z)) - z.yaw) * Math.min(1, dt * 7); }
function sep(z, dt) { for (const o of Z) { if (o === z || o.dead) continue; const dx = z.x - o.x, dz = z.z - o.z, d = dx * dx + dz * dz; if (d < .42 && d > 1e-6) { const l = Math.sqrt(d), k = (.65 - l) * Math.min(1, dt * 8) / l; z.x += dx * k; z.z += dz * k; } } const ox = z.x, oz = z.z; W.resolve(z, .3, true); if (z.s === 0 && Math.hypot(ox - z.x, oz - z.z) > .001) z.wt = Math.min(z.wt, .4); }
function tickHost(dt) {
  const cap = touch ? 30 : 60, want = Math.min(cap, Math.floor((8 + time / 14) * (net.up ? 1.4 : 1))); if ((spawnT -= dt) < 0) { spawnT = .5; if (Z.filter(z => !z.dead).length < want) spawn(); }
  for (const z of Z) if (!z.dead) tickZ(z, dt);
  if (mate && net.up && alive(mate)) { mate.nd = (mate.nd || 0) + mate.sp * dt; if (mate.nd > 1.6) { mate.nd = 0; if (!mate.crouch) noise(mate.x, mate.z, mate.run ? 11 : 4.5); } }
}
// ---- 連線訊息 ----
const r2 = v => Math.round(v * 100) / 100;
const pack = () => ({ x: r2(me.x), z: r2(me.z), y: r2(wrap(me.yaw)), p: r2(me.pitch), hp: Math.round(me.hp), w: me.w, s: r2(me.sp), k: me.peek, c: +me.crouch, r: +me.run, a: +me.aim, d: r2(me.down), e: r2(me.dead), i: +(me.inv > 0) });
function applyP(p) { if (!mate) { mate = mk(); mate.x = p.x; mate.z = p.z; } Object.assign(mate, { tx: p.x, tz: p.z, ty: p.y, pitch: p.p, hp: p.hp, w: p.w, tsp: p.s, peek: p.k, crouch: !!p.c, run: !!p.r, aim: !!p.a, down: p.d, dead: p.e, inv: p.i }); if (Math.hypot(mate.x - p.x, mate.z - p.z) > 6) { mate.x = p.x; mate.z = p.z; } }
net.on = m => {
  if (!playing) return;
  if (m.t === 'p') applyP(m.p);
  else if (m.t === 'f') { trace(m.a, m.b); play('shot', { x: m.a[0], z: m.a[2] }); flash.position.set(...m.a); flash.intensity = 30; noise(m.a[0], m.a[2], 46); }
  else if (m.t === 'w') { models.mate.swing = 1; play('swing', mate); } else if (m.t === 'rv') { if (me.down > 0) { me.down = 0; me.hp = 40; me.inv = 2; play('done'); toast('隊友把你救起來了'); } }
  else if (isHost()) { if (m.t === 'h') { const z = Z.find(z => z.id === m.id); if (z) { damageZ(z, m.d, m.hd, m.dx, m.dz, 'mate', m.w); if (m.w) noise(mate ? mate.x : 0, mate ? mate.z : 0, 7); } } else if (m.t === 'a') { const g = W.gates[m.i]; if (g) gateAct(g, m.k); } }
  else if (m.t === 's') {
    kills = m.n; const seen = new Set(); for (const [id, x, z, y, s, c] of m.z) { seen.add(id); let q = Z.find(o => o.id === id); if (!q) Z.push(q = { id, x: x / 50, z: z / 50, yaw: y / 50, hp: 100, dead: 0 }); q.tx = x / 50; q.tz = z / 50; q.ty = y / 50; q.s = s; q.climb = c; }
    Z = Z.filter(q => q.dead || seen.has(q.id)); m.g.forEach(([hp, o], i) => { const g = W.gates[i]; if (hp < g.hp) { play(hp ? 'wood' : 'smash', g); burst(g.x, 1.4, g.z, 0x8a6a45, hp ? 5 : 22); } else if (hp > g.hp) play('wood', g); if (!!o !== g.open) play('door', g); g.hp = hp; g.open = !!o; });
  } else if (m.t === 'k') { const z = Z.find(z => z.id === m.id); if (z && !z.dead) killFx(z); kills = m.n; if (m.by === 'mate' && m.w === 1) stats.bat++; } else if (m.t === 'dm') hurt(m.d, m.x, m.z); else if (m.t === 'g') play('growl', m);
};
net.status = up => { if (!playing && !up) return; if (up) toast(net.role === 'host' ? '隊友加入了' : '已連上房主'); else { mate = null; models.mate.g.visible = false; toast(net.role === 'host' ? '隊友離線了，可用同一組房間碼回來' : '連線中斷，正在重新連線'); } };
net.fatal = s => { quit(); $('msg').textContent = s; };
const lerpNet = (o, k) => { if (o.tx == null) return; o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.yaw += wrap(o.ty - o.yaw) * k; };

// ---- 主迴圈 ----
function sim(dt) {
  time += dt; tickMe(dt);
  if (isHost()) tickHost(dt); else { const k = Math.min(1, dt * 11); for (const z of Z) if (!z.dead) lerpNet(z, k); }
  for (const z of Z) if (z.dead) z.dead += dt; if (Z.some(z => z.dead > 5.5)) Z = Z.filter(z => !(z.dead > 5.5));
  if (mate) { lerpNet(mate, Math.min(1, dt * 13)); mate.sp += ((mate.tsp || 0) - mate.sp) * Math.min(1, dt * 10); mate.phase += mate.sp * dt * 2.6; }
  if (net.up) { if ((sendT -= dt) <= 0) { sendT = .055; send({ t: 'p', p: pack() }); } if (net.role === 'host' && (snapT -= dt) <= 0) { snapT = .085; send({ t: 's', n: kills, z: Z.filter(z => !z.dead).map(z => [z.id, Math.round(z.x * 50), Math.round(z.z * 50), Math.round(wrap(z.yaw) * 50), z.s, z.climb ? 1 : 0]), g: W.gates.map(g => [Math.round(g.hp), g.open ? 1 : 0]) }); } }
  const q = quests[qi]; if (q && q.f()) { qi++; play('done'); toast('完成：' + q.t); }
}
const V = new THREE.Vector3();
function hud() {
  bar('hp', me.hp / 100); txt('hpt', String(Math.ceil(me.hp))); bar('sp', me.st / 100); txt('mag', me.w ? '' : me.rl > 0 ? '…' : String(me.mag)); txt('res', me.w ? '' : String(me.res));
  document.querySelectorAll('#slots button').forEach((b, i) => { if (b.classList.contains('on') !== (i === me.w)) b.classList.toggle('on', i === me.w); });
  const v = +$('vig').style.opacity || 0, lo = me.hp < 30 ? .35 : 0; if (v > lo) $('vig').style.opacity = Math.max(lo, v - .03); else if (lo && v < lo) $('vig').style.opacity = lo;
  const q = quests[qi]; txt('quest', q ? q.t + (q.n ? ' ' + q.n() : '') : `測試任務完成，已擊倒 ${kills} 隻`); txt('room', net.role === 'solo' ? '' : net.up ? `房間 ${net.code}` : net.role === 'host' ? `房間碼 ${net.code}，等待隊友` : '重新連線中');
  show('mate', !!mate); if (mate) { bar('mhp', mate.hp / 100); txt('mname', mate.down ? '隊友倒地了' : mate.dead ? '隊友重生中' : '隊友'); }
  const cr = (me.w || me.peek >= 0 && me.aim ? 5 : me.aim ? 3 : 9) + me.spread * 6 + me.sp * 1.5; $('cross').style.setProperty('--g', cr.toFixed(1) + 'px'); $('cross').classList.toggle('hot', !!rayZ([camP.x, camP.y, camP.z], [camF.x, camF.y, camF.z], me.w ? 4.5 : W.raycast([camP.x + camF.x * camD, camP.y + camF.y * camD, camP.z + camF.z * camD], [camF.x, camF.y, camF.z], 60) + camD).z);
  show('downed', me.down > 0 || me.dead > 0); if (me.down > 0) { txt('dh', '你倒下了'); txt('dp', `等隊友來救你，剩 ${Math.ceil(me.down)} 秒`); } else if (me.dead > 0) { txt('dh', '你倒下了'); txt('dp', `${Math.ceil(me.dead)} 秒後在安全屋醒來`); }
  let ar = false; if (mate) { V.set(mate.x, 2.1, mate.z).project(cam); const back = V.z > 1, off = back || Math.abs(V.x) > .94 || Math.abs(V.y) > .9, d = dist(mate, me); if (off || d > 14 || mate.down) { ar = true; let x = V.x, y = V.y; if (back) { x = -x; y = -.85; if (Math.abs(x) < .9) x = x < 0 ? -.9 : .9; } $('arrow').style.left = (clamp(x, -.9, .9) * 50 + 50) + '%'; $('arrow').style.top = (50 - clamp(y, -.6, .8) * 50) + '%'; txt('arrow', (mate.down ? '救援 ' : '隊友 ') + Math.round(d) + ' 公尺'); } } show('arrow', ar);
}
let last = performance.now(), lastFrame = last, fpsN = 0, fpsT = 0, lowered = 0, orbit = 0;
function tick(dt, draw) {
  netTick(performance.now()); const run = playing && !(menuOpen && net.role === 'solo');
  if (run) { slow = assist(dt); let d = dt; while (d > .0001) { const s = Math.min(.04, d); sim(s); d -= s; } tickUse(dt); }
  if (!draw) return; orbit += dt; W.beam.rotation.y = orbit * .35; for (const g of W.gates) W.syncGate(g, dt);
  if (playing) { tickCam(dt); poseSurvivor(models.me, me, dt); models.mate.g.visible = !!mate; if (mate) poseSurvivor(models.mate, mate, dt); hud(); }
  else { const a = .55 + Math.sin(orbit * .06) * .22; cam.position.set(-Math.sin(a) * 19, 3.4, Math.cos(a) * 21); cam.lookAt(5.5, 3.3, 0); cam.rotateY(.2); if (cam.fov !== 55) { cam.fov = fov = 55; cam.updateProjectionMatrix(); } }
  const c = playing ? me : { x: 0, z: 2 }; sun.target.position.set(Math.round(c.x), 0, Math.round(c.z)); sun.position.set(sun.target.position.x - 24, 26, sun.target.position.z + 20); sky.position.copy(cam.position);
  horde(Z, dt, orbit); flash.intensity *= Math.exp(-dt * 26); lamp.intensity = 25 + Math.sin(orbit * 7) * 1.2 + Math.sin(orbit * 17) * .8;
  bit.forEach((b, i) => { if (b.l > 0) { b.l -= dt; b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < .03) { b.p.y = .03; b.v.set(0, 0, 0); } } BO.position.copy(b.p); BO.scale.setScalar(b.l > 0 ? Math.min(1, b.l * 3) : 0); BO.updateMatrix(); bits.setMatrixAt(i, BO.matrix); }); bits.instanceMatrix.needsUpdate = true;
  trT -= dt; tracer.visible = trT > 0; renderer.render(scene, cam);
}
function loop(now) { requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; lastFrame = performance.now(); try { tick(clamp(raw, .001, .1), true); } catch (e) { console.error(e); } if (cfg.gfx === 'auto' && playing && raw < .5) { fpsN++; fpsT += raw; if (fpsT > 4) { if (fpsN / fpsT < 34 && lowered < 2) { lowered++; quality(); } fpsN = fpsT = 0; } } }
// 分頁切到背景時由 Worker 計時，避免房主切視窗後隊友畫面停住
try { const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)']))); let wl = performance.now(); wk.onmessage = () => { const n = performance.now(), d = (n - wl) / 1000; wl = n; if (n - lastFrame > 250 && playing && net.role !== "solo") { try { tick(Math.min(d, .2), false); } catch (e) { console.error(e); } last = n; } }; } catch (e) { console.warn(e); }

// ---- 尺寸與畫質 ----
let sw = 0, sh = 0;
function quality() { const l = cfg.gfx === 'low' ? 2 : cfg.gfx === 'high' ? 0 : lowered, sd = l < 2; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, [touch && cfg.gfx !== 'high' ? 1.5 : 2, 1.1, .85][l])); if (renderer.shadowMap.enabled !== sd) { renderer.shadowMap.enabled = sd; sun.castShadow = sd; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } sw = 0; size(); }
function size() { const d = document.documentElement, vv = window.visualViewport, w = Math.max(d.clientWidth, innerWidth, vv && vv.scale === 1 ? vv.width : 0), h = Math.max(d.clientHeight, innerHeight, vv && vv.scale === 1 ? vv.height : 0); if (w === sw && h === sh || !w || !h) return; sw = w; sh = h; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', size); addEventListener('orientationchange', () => { setTimeout(size, 150); setTimeout(size, 600); }); window.visualViewport && visualViewport.addEventListener('resize', size); addEventListener('pageshow', size); setInterval(size, 700);

// ---- 選單流程 ----
const cv = $('c'); let locked = false, busy = false;
const grab = () => { if (!touch && playing && !menuOpen) { try { const p = cv.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch {} } };
function start() {
  dress(); me = mk(); if (!isHost()) me.x -= 1.4; mate = null; Z = []; kills = 0; time = 0; zid = 1; medCd = 0; stats = { fix: 0, bat: 0 }; quests = Q(); qi = 0; useT = -1; for (const g of W.gates) { g.hp = g.max; g.open = false; } W.clearFields(); clearInput(); playing = true; menuOpen = false; $('menu').hidden = true; $('hud').hidden = false; show('pause', false); grab();
  if (touch) { try { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); p && p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch {} }
}
function dress() { const a = net.role !== 'guest'; if (dress.a === a) return; dress.a = a; scene.remove(models.me.g, models.mate.g); models.me = survivor(a ? 'survivor_a' : 'survivor_b'); models.mate = survivor(a ? 'survivor_b' : 'survivor_a'); scene.add(models.me.g, models.mate.g); models.mate.g.visible = false; } dress.a = true;
function quit() { leave(); playing = false; menuOpen = false; mate = null; Z = []; models.me.g.visible = models.mate.g.visible = false; view.forEach(v => v.visible = false); $('hud').hidden = true; show('pause', false); $('menu').hidden = false; $('msg').textContent = ''; if (document.pointerLockElement) document.exitPointerLock(); }
function pause(v) { if (!playing || menuOpen === v) return; menuOpen = v; clearInput(); show('pause', v); if (v) { $('pt').textContent = net.role === 'solo' ? '暫停' : '選單'; $('pinfo').textContent = net.role === 'solo' ? '' : `房間碼 ${net.code}。雙人遊戲不會暫停，請先躲好。`; show('bcopy', net.role !== 'solo'); if (document.pointerLockElement) document.exitPointerLock(); } else grab(); }
function clearInput() { for (const k in keys) keys[k] = false; inp.mx = inp.my = 0; inp.fire = inp.aim = inp.run = inp.looking = false; useT = -1; }
const errText = e => e.type === 'network' || e.type === 'server-error' ? '連不上配對服務，請檢查網路後再試。' : e.type === 'browser-incompatible' ? '這個瀏覽器不支援連線遊玩，請改用新版 Chrome 或 Safari。' : e.type ? '連線失敗，請稍後再試。' : e.message;
async function online(f, wait) { if (busy) return; busy = true; initAudio(); $('msg').textContent = wait; try { await f(); start(); } catch (e) { console.warn(e); leave(); $('msg').textContent = errText(e); } busy = false; }
$('bsolo').onclick = () => { if (busy) return; initAudio(); leave(); start(); };
$('bhost').onclick = () => online(host, '正在建立房間');
$('fjoin').onsubmit = e => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); $('code').blur(); if (c.length !== 5) { $('msg').textContent = '請輸入 5 碼房間碼。'; return; } online(() => join(c), '正在加入房間'); };
$('bres').onclick = () => pause(false); $('bquit').onclick = quit; $('bpause').onpointerdown = e => { e.preventDefault(); pause(true); };
$('bcopy').onclick = async () => { const u = location.origin + location.pathname + '?room=' + net.code; try { await navigator.clipboard.writeText(u); $('pinfo').textContent = '已複製邀請連結，傳給隊友就能加入。'; } catch { $('pinfo').textContent = u; } };
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => $(b.dataset.open).hidden = false); document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('.sheet').hidden = true);
const rc = new URLSearchParams(location.search).get('room'); if (rc) { $('code').value = rc.slice(0, 5).toUpperCase(); $('msg').textContent = '按「加入房間」和隊友會合。'; }
for (const k of ['sens', 'vol', 'assist', 'gfx']) { const e = $('s_' + k); e.value = cfg[k]; e.oninput = () => { cfg[k] = k === 'gfx' ? e.value : +e.value; if (k === 'vol') setVol(cfg.vol); if (k === 'gfx') { lowered = 0; quality(); } saveCfg(); }; } $('s_blood').checked = cfg.blood; $('s_blood').onchange = () => { cfg.blood = $('s_blood').checked; saveCfg(); }; setVol(cfg.vol);

// ---- 鍵盤滑鼠 ----
addEventListener('keydown', e => {
  if (!playing || e.target.matches && e.target.matches('input,select')) return; if (e.code === 'Escape' && !e.repeat) { pause(!menuOpen); return; } if (menuOpen) return; if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'KeyE') useDown(); else if (e.code === 'KeyR') reload(); else if (e.code === 'KeyC') me.crouch = !me.crouch; else if (e.code === 'Digit1') weapon(0); else if (e.code === 'Digit2') weapon(1);
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyE') useUp(); }); addEventListener('blur', clearInput); addEventListener('contextmenu', e => e.preventDefault());
let drag = false;
cv.addEventListener('mousedown', e => { if (touch || !playing || menuOpen) return; initAudio(); if (!locked) grab(); drag = true; if (e.button === 0) inp.fire = inp.fired = true; if (e.button === 2) inp.aim = true; });
addEventListener('mouseup', e => { if (touch) return; drag = false; if (e.button === 0) inp.fire = false; if (e.button === 2) inp.aim = false; });
addEventListener('mousemove', e => { if (!touch && (locked || drag)) look(clamp(e.movementX, -250, 250) * .0022, clamp(e.movementY, -250, 250) * .0022); });
addEventListener('wheel', () => { if (playing && !menuOpen) weapon(1 - me.w); }, { passive: true });
document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === cv; if (locked && !l && playing && !menuOpen) pause(true); locked = l; });
// ---- 觸控 ----
addEventListener('touchstart', () => { if (!touch) { touch = true; document.body.classList.add('istouch'); if (!localStorage.getItem('deepfog_cfg')) { cfg.assist = 2; $('s_assist').value = 2; } quality(); } }, { passive: true });
let jid = null, lid = null, jx = 0, jy = 0, lx = 0, ly = 0; const joy = $('joy'), knob = $('knob');
const lookMove = (e) => { look((e.clientX - lx) * .0052, (e.clientY - ly) * .0045); lx = e.clientX; ly = e.clientY; };
cv.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || !playing || menuOpen) return; e.preventDefault(); initAudio(); try { cv.setPointerCapture(e.pointerId); } catch {}
  if (e.clientX < sw * .42) { if (jid !== null) return; jid = e.pointerId; jx = clamp(e.clientX, 66, sw); jy = clamp(e.clientY, 60, sh - 60); joy.style.left = jx - 60 + 'px'; joy.style.top = jy - 60 + 'px'; joy.style.bottom = 'auto'; } else if (lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; inp.looking = true; } });
cv.addEventListener('pointermove', e => { if (e.pointerId === jid) { let dx = (e.clientX - jx) / 52, dy = (e.clientY - jy) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } inp.mx = l < .15 ? 0 : dx; inp.my = l < .15 ? 0 : -dy; inp.run = l > 1.15 && -dy > .5; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; } else if (e.pointerId === lid) lookMove(e); });
const pend = e => { if (e.pointerId === jid) { jid = null; inp.mx = inp.my = 0; inp.run = false; knob.style.transform = ''; joy.style.left = joy.style.top = joy.style.bottom = ''; } if (e.pointerId === lid) { lid = null; inp.looking = false; } }; cv.addEventListener('pointerup', pend); cv.addEventListener('pointercancel', pend);
const tf = $('tfire'); let fid = null; tf.onpointerdown = e => { e.preventDefault(); if (fid !== null) return; fid = e.pointerId; tf.setPointerCapture(fid); lx = e.clientX; ly = e.clientY; inp.fire = inp.fired = true; tf.classList.add('on'); }; tf.onpointermove = e => { if (e.pointerId === fid && lid === null) lookMove(e); }; tf.onpointerup = tf.onpointercancel = e => { if (e.pointerId === fid) { fid = null; inp.fire = false; tf.classList.remove('on'); } };
$('taim').onpointerdown = e => { e.preventDefault(); inp.aim = !inp.aim; }; $('tcrouch').onpointerdown = e => { e.preventDefault(); me.crouch = !me.crouch; }; $('treload').onpointerdown = e => { e.preventDefault(); reload(); };
$('tuse').onpointerdown = e => { e.preventDefault(); useDown(); }; $('tuse').onpointerup = $('tuse').onpointercancel = $('tuse').onpointerleave = () => useUp();
document.querySelectorAll('#slots button').forEach((b, i) => b.onpointerdown = e => { e.preventDefault(); weapon(i); });
setInterval(() => { if (playing) { $('taim').classList.toggle('on', inp.aim); $('tcrouch').classList.toggle('on', me.crouch); txt('tfire', me.w ? '揮擊' : '射擊'); } }, 100);
quality(); requestAnimationFrame(loop); window.__ready = true; if (!rc) $('msg').textContent = ''; document.body.classList.remove('loading');
window.__g = { get me() { return me; }, get mate() { return mate; }, get Z() { return Z; }, set Z(v) { Z = v; }, get kills() { return kills; }, get time() { return time; }, set time(v) { time = v; }, W, net, inp, keys, tick, renderer, hurt, fire, spawn, cam, get use() { return use; }, useDown, useUp, get q() { return qi; }, cfg };
