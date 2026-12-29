// 房間碼連線（PeerJS / WebRTC）。房主負責運算殭屍與門窗。
const PREFIX = 'deepfog-tw-v1-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
export const net = { role: 'solo', code: '', up: false, on: () => {}, status: () => {} };
let peer, conn, last = 0, retry, tries = 0, gen = 0;
const loadLib = () => window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB; s.onload = ok; s.onerror = () => no(new Error('無法載入連線元件，請檢查網路後再試。')); document.head.append(s); });
const newPeer = id => new Promise((ok, no) => {
  const p = id ? new window.Peer(id) : new window.Peer(), t = setTimeout(() => { p.destroy(); no(new Error('配對服務沒有回應，請稍後再試。')); }, 12000);
  p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', e => { clearTimeout(t); no(e); });
});
export const send = m => { if (conn && conn.open) { if (m.t === 's' && conn.dataChannel && conn.dataChannel.bufferedAmount > 60000) return; conn.send(m); } };
function setUp(v) { if (net.up === v) return; net.up = v; net.status(v); }
function bind(c, g) {
  c.on('data', m => { if (g !== gen || c !== conn) return; last = performance.now(); if (m.t === 'full') { net.fatal && net.fatal('這個房間已經有兩個人了。'); return; } if (m.t !== 'ka') net.on(m); });
  c.on('close', () => { if (c === conn && g === gen) drop(); });
}
function drop() { const c = conn; conn = null; try { c && c.close(); } catch {} setUp(false); if (net.role === 'guest') rejoin(); }
export async function host() {
  const g = ++gen; await loadLib(); let e;
  for (let i = 0; i < 4; i++) {
    const code = Array.from({ length: 5 }, () => ABC[Math.random() * ABC.length | 0]).join('');
    try { peer = await newPeer(PREFIX + code); net.code = code; break; } catch (x) { e = x; if (x.type !== 'unavailable-id') throw x; }
  }
  if (!peer) throw e; if (g !== gen) { peer.destroy(); return; }
  net.role = 'host';
  peer.on('connection', c => c.on('open', () => {
    if (g !== gen) return c.close();
    if (conn && conn.open && performance.now() - last < 5000) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); return; }
    try { conn && conn.close(); } catch {} conn = c; last = performance.now(); bind(c, g); setUp(true);
  }));
  peer.on('disconnected', () => setTimeout(() => { if (g === gen && peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000)); peer.on('error', x => console.warn('peer', x.type));
}
function dial(g) {
  return new Promise((ok, no) => {
    const c = peer.connect(PREFIX + net.code, { serialization: 'json', reliable: true });
    const end = m => { clearTimeout(t); peer.off('error', er); no(new Error(m)); };
    const t = setTimeout(() => { c.close(); end('連不上房主。請確認對方仍在遊戲中，或換一個網路再試。'); }, 14000);
    const er = e => { if (e.type === 'peer-unavailable') end('找不到這個房間，請檢查房間碼。'); }; peer.on('error', er);
    c.on('open', () => { clearTimeout(t); peer.off('error', er); if (g !== gen) { c.close(); return; } conn = c; last = performance.now(); bind(c, g); setUp(true); ok(); });
  });
}
export async function join(code) {
  const g = ++gen; await loadLib(); peer = await newPeer(); peer.on('error', e => console.warn('peer', e.type)); net.code = code; net.role = 'guest'; tries = 0;
  try { await dial(g); } catch (e) { leave(); throw e; }
}
function rejoin() {
  const g = gen; clearTimeout(retry); if (++tries > 12) { net.fatal && net.fatal('與房主失去連線。可用同一組房間碼重新加入。'); return; }
  retry = setTimeout(async () => { if (g !== gen) return; try { if (!peer || peer.destroyed || peer.disconnected) { try { peer.destroy(); } catch {} peer = await newPeer(); peer.on('error', () => {}); } await dial(g); tries = 0; } catch { if (g === gen) rejoin(); } }, 2500);
}
export function leave() { gen++; clearTimeout(retry); net.up = false; const c = conn, p = peer; conn = peer = null; try { c && c.close(); } catch {} setTimeout(() => { try { p && p.destroy(); } catch {} }, 200); net.role = 'solo'; net.code = ''; tries = 0; }
let ka = 0; export function netTick(now) { if (net.up) { if (now - ka > 1000) { ka = now; send({ t: 'ka' }); } if (now - last > 8000) drop(); } }
