// 暫代音效：全部即時合成，之後可換成錄音檔
let ac, master, noiseBuf, wind;
export const audio = { vol: 0.7 };
export function initAudio() {
  if (ac) { ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = audio.vol; const cp = ac.createDynamicsCompressor(); master.connect(cp); cp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = .6;
    wind = ac.createGain(); wind.gain.value = .05; const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .09; lg.gain.value = .025; l.connect(lg); lg.connect(wind.gain); l.start();
    s.connect(f); f.connect(wind); wind.connect(master); s.start();
  } catch (e) { console.error(e); ac = null; }
}
export function setVol(v) { audio.vol = v; if (master) master.gain.value = v; }
export function listener(x, y, z, fx, fz) {
  if (!ac) return; const l = ac.listener;
  if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; }
  else { l.setPosition(x, y, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
}
function out(pos, ref = 4) {
  if (!pos) return master; const p = ac.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.3;
  p.positionX ? (p.positionX.value = pos.x, p.positionY.value = 1.4, p.positionZ.value = pos.z) : p.setPosition(pos.x, 1.4, pos.z); p.connect(master); return p;
}
function noise(o, type, f0, f1, dur, g, q = .7) {
  const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noiseBuf; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f); f.connect(v); v.connect(o); s.start(t, Math.random()); s.stop(t + dur);
}
function tone(o, type, f0, f1, dur, g, delay = 0) {
  const t = ac.currentTime + delay, s = ac.createOscillator(), v = ac.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + dur);
  v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + .012); v.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(v); v.connect(o); s.start(t); s.stop(t + dur + .02);
}
const S = {
  shot(o) { noise(o, 'lowpass', 6500, 260, .32, 1.1); tone(o, 'triangle', 190, 42, .18, .9); noise(o, 'bandpass', 900, 300, .8, .12); },
  empty(o) { noise(o, 'highpass', 3000, 2500, .04, .3); }, swing(o) { noise(o, 'bandpass', 500, 1500, .2, .35, 1.4); },
  hit(o) { noise(o, 'lowpass', 900, 120, .16, .9); tone(o, 'sine', 130, 50, .14, .6); }, head(o) { noise(o, 'bandpass', 1900, 400, .14, .9); tone(o, 'square', 820, 420, .06, .12); },
  step(o) { noise(o, 'lowpass', 520, 130, .09, .28); }, wood(o) { noise(o, 'bandpass', 420, 140, .2, 1.3, 1.6); tone(o, 'triangle', 115, 55, .16, .7); },
  smash(o) { noise(o, 'lowpass', 3200, 180, .55, 1.3); tone(o, 'triangle', 90, 35, .4, .8); }, door(o) { tone(o, 'sawtooth', 210, 130, .28, .05); noise(o, 'lowpass', 600, 150, .15, .5); },
  reload(o) { noise(o, 'highpass', 2200, 1800, .05, .35); setTimeout(() => ac && noise(o, 'highpass', 1500, 2600, .07, .45), 900); }, pick(o) { tone(o, 'triangle', 420, 640, .1, .22); tone(o, 'triangle', 640, 880, .12, .2, .08); },
  hurt(o) { noise(o, 'lowpass', 700, 160, .2, .7); tone(o, 'sawtooth', 160, 80, .18, .25); }, done(o) { [392, 494, 587].forEach((f, i) => tone(o, 'triangle', f, f, .3, .18, i * .11)); },
  growl(o) {
    const t = ac.currentTime, d = .8 + Math.random() * .8, b = 48 + Math.random() * 35, s = ac.createOscillator(), m = ac.createOscillator(), mg = ac.createGain(), f = ac.createBiquadFilter(), v = ac.createGain();
    s.type = 'sawtooth'; s.frequency.setValueAtTime(b * 1.3, t); s.frequency.linearRampToValueAtTime(b * .8, t + d); m.frequency.value = 19 + Math.random() * 12; mg.gain.value = 28; m.connect(mg); mg.connect(s.frequency);
    f.type = 'bandpass'; f.Q.value = 2.5; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + d * .4); f.frequency.linearRampToValueAtTime(220, t + d);
    v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(.9, t + .15); v.gain.linearRampToValueAtTime(.0001, t + d); s.connect(f); f.connect(v); v.connect(o); s.start(); m.start(); s.stop(t + d); m.stop(t + d); noise(o, 'bandpass', 500, 300, d, .16);
  }
};
export function play(n, pos) { if (!ac || ac.state !== 'running') return; try { S[n](out(pos, n === 'shot' ? 12 : 4)); } catch (e) { console.error(e); } }
