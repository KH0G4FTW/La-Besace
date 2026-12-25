/* La Besace : pastilles des sorts. Tourne à part de la fenêtre : chercher la barre dans l'image demande beaucoup de calcul. */
'use strict';
importScripts('sorts.js');
let SD = null, SR = null, TOKEN = '', busy = false, S = null, alive = false; const B = { grid: null, cells: new Map(), msg: '', cls: 0, sent: '', look: 0, wait: 3000, ok: 0, zone: null };
const post = m => postMessage(m), H = () => ({ 'X-Besace': TOKEN }), tagsOf = k => S.sorts.fix[SD.s[k][0]] || SD.s[k][3], ckey = (c, r) => c + ',' + r, tick = ms => new Promise(r => setTimeout(r, ms));
const putBadges = (z, body) => fetch('/api/pastilles?z=' + z.map(Math.round).join(), { method: 'PUT', headers: H(), body }).then(r => r.json());
async function shot(z) { // z : zone [x, y, l, h], sinon toute la fenêtre
  const r = await fetch('/api/shot' + (z ? '?r=' + z.map(Math.round).join() : ''), { headers: H() }); if (!r.ok) throw new Error((await r.text()).trim());
  const [w, h] = r.headers.get('X-Size').split(' ').map(Number), b = new Uint8ClampedArray(await r.arrayBuffer()); for (let i = 0; i < b.length; i += 4) { const t = b[i]; b[i] = b[i + 2]; b[i + 2] = t; b[i + 3] = 255; }
  const c = new OffscreenCanvas(w, h); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(b, w, h), 0, 0); c.full = r.headers.get('X-Full')?.split(' ').map(Number) || [w, h]; return c;
}
function setGrid(f, w, h) { const c0 = Math.min(...f.cells.map(c => c.c)), r0 = Math.min(...f.cells.map(c => c.r)); B.grid = { x: f.x + c0 * f.p, y: f.y + r0 * f.p, p: f.p, z: f.z, w, h, c1: Math.max(...f.cells.map(c => c.c)) - c0, r1: Math.max(...f.cells.map(c => c.r)) - r0, c0: 0, r0: 0 }; B.cells = new Map(); f.cells.forEach(c => B.cells.set(ckey(c.c - c0, c.r - r0), { k: c.k, miss: 0 })); S.sorts.grid = { ...B.grid }; post({ grid: S.sorts.grid }); }
// Une lecture : seules les cases dont l'image a changé sont reconnues de nouveau.
function readBar(src, ox, oy, now) {
  const g = B.grid, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height).data, W = src.width, known = [...B.cells.values()].filter(c => c.k >= 0), by = {}; known.forEach(c => { const q = SD.s[c.k][1]; if (q !== 19) by[q] = (by[q] || 0) + 1; }); const [cls, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0] || [0, 0]; if (n >= 2) B.cls = +cls;
  const pool = n >= 2 ? SD.s.map((s, i) => i).filter(i => SD.s[i][1] === +cls || SD.s[i][1] === 19) : null; let gone = 0, clear = 0, heavy = 0;
  for (let r = g.r1 - 2; r <= g.r0 + 2; r++) for (let c = g.c1 - 11; c <= g.c0 + 11; c++) {
    const x = g.x + c * g.p - ox, y = g.y + r * g.p - oy, z = g.z; if (x < 0 || y < 0 || x + z > W || y + z > src.height) continue;
    const key = ckey(c, r), o = B.cells.get(key) || { k: -1, miss: 0, sig: null, next: 0, pause: 600 }, sig = []; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const q = ((y + z * (.14 + j * .1) | 0) * W + (x + z * (.14 + i * .1) | 0)) * 4; sig.push(d[q] + d[q + 1] + d[q + 2]); }
    const diff = o.sig ? sig.reduce((s, v, i) => s + Math.abs(v - o.sig[i]), 0) / 64 : 99; if (diff < 12 && o.done) continue; if (o.k < 0 && (now < (o.next || 0) || heavy > 6)) continue;
    const m = SR.cell(src, x, y, z, o.k, pool); if (m.how !== 'vide') heavy++; o.sig = sig; o.done = true;
    if (m.k >= 0) { if (m.k !== o.k) clear++; o.k = m.k; o.miss = 0; o.pause = 600; g.c0 = Math.min(g.c0, c); g.c1 = Math.max(g.c1, c); g.r0 = Math.min(g.r0, r); g.r1 = Math.max(g.r1, r); }
    else if (o.k >= 0) { gone++; if (++o.miss > 1 || m.how === 'vide') { o.k = -1; o.miss = 0; } else o.done = false; } else { o.next = now + (o.pause = Math.min(6000, (o.pause || 600) * 1.6)); }
    B.cells.set(key, o);
  }
  if (gone > 2 && gone >= known.length * .6) B.cells.forEach(o => { if (o.miss) { o.k = -1; o.miss = 0; } }); // page changée, ou barre recouverte
  if (gone || clear) B.cells.forEach(o => { if (o.k < 0) { o.next = 0; o.pause = 600; o.done = o.done && !gone; } });
  return [...B.cells.values()].filter(c => c.k >= 0).length;
}
async function drawBadges() {
  const g = B.grid, on = g ? [...B.cells].filter(([, c]) => c.k >= 0).map(([k, c]) => [...k.split(',').map(Number), tagsOf(c.k).filter(Boolean)]).filter(c => c[2].length) : [], o = { size: S.sorts.size / 100, shapes: S.sorts.shapes }, sig = JSON.stringify([on, g && [g.x, g.y, g.p], o]);
  if (!on.length) { if (B.zone || B.sent !== sig) await putBadges([0, 0, 0, 0]); B.zone = null; B.sent = sig; return; } if (sig === B.sent) return putBadges(B.zone);
  const m = Math.ceil(g.z * .3), cs = on.map(c => c[0]), rs = on.map(c => c[1]), x = Math.floor(g.x + Math.min(...cs) * g.p) - m, y = Math.floor(g.y + Math.min(...rs) * g.p) - m, w = Math.ceil((Math.max(...cs) - Math.min(...cs)) * g.p + g.z) + 2 * m, h = Math.ceil((Math.max(...rs) - Math.min(...rs)) * g.p + g.z) + 2 * m;
  const c = new OffscreenCanvas(w, h); const q = c.getContext('2d', { willReadFrequently: true }); on.forEach(([cc, r, t]) => Sorts.draw(q, t, g.x + cc * g.p - x, g.y + r * g.p - y, g.z, o));
  const d = q.getImageData(0, 0, w, h).data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255, t = d[i]; d[i] = d[i + 2] * a; d[i + 1] *= a; d[i + 2] = t * a; } B.zone = [x, y, w, h]; await putBadges(B.zone, d); B.sent = sig;
}
async function sortStep(now) {
  if (S.game !== 'dofus3') { B.msg = 'Les pastilles fonctionnent avec Dofus 3.'; B.cells.clear(); return drawBadges(); }
  if (busy) return drawBadges();
  if (!B.grid) {
    if (now - B.look < B.wait) return; B.look = now; const s = S.sorts.grid, full = await shot(); let ok = 0; // d'abord la place de la dernière fois
    if (s && s.w === full.width && s.h === full.height) { B.grid = { ...s }; B.cells = new Map(); ok = readBar(full, 0, 0, now); if (ok < 2) { B.grid = null; B.cells = new Map(); } }
    if (!B.grid) { const f = SR.find(full); if (f && f.n > 1) setGrid(f, full.width, full.height); } if (!B.grid) { B.wait = Math.min(12000, B.wait * 1.4); B.msg = 'Je ne vois pas ta barre de sorts. Affiche-la dans Dofus (l\'onglet Sorts, pas Objets).'; return drawBadges(); }
    B.wait = 3000; B.ok = now;
  }
  const g = B.grid, x = Math.max(0, Math.floor(g.x + (g.c1 - 11) * g.p) - 2), y = Math.max(0, Math.floor(g.y + (g.r1 - 2) * g.p) - 2), w = Math.ceil((g.c0 + 11 - g.c1 + 11) * g.p + g.z) + 6, h = Math.ceil((g.r0 + 2 - g.r1 + 2) * g.p + g.z) + 6;
  const src = await shot([x, y, w, h]); if (src.full[0] !== g.w || src.full[1] !== g.h) { B.grid = null; B.cells = new Map(); B.look = 0; return drawBadges(); }
  const n = readBar(src, x, y, now); if (n) { B.ok = now; B.wait = 3000; B.msg = `${n} sort${n > 1 ? 's' : ''} reconnu${n > 1 ? 's' : ''}` + (B.cls ? `, classe ${SD.c[B.cls]}.` : '.'); } else { B.msg = 'Barre de sorts masquée ou vide.'; if (now - B.ok > 3000 && now - B.look > B.wait) { B.look = now; const f = SR.find(await shot()); if (f && f.n > 1) { setGrid(f, g.w, g.h); B.ok = now; } else B.wait = Math.min(30000, B.wait * 1.5); } } return drawBadges();
}
async function run() {
  if (alive) return; alive = true; let last = '';
  try {
    if (!SD) { const [d, im] = await Promise.all([fetch('data-sorts.json').then(r => r.json()), fetch('sorts.webp').then(r => r.blob()).then(createImageBitmap)]); SD = d; SR = Sorts.make(im, d); }
    while (S.sorts.on) { const t = performance.now(); try { await sortStep(Date.now()); } catch (e) { B.msg = e.message.replace(/^./, m => m.toUpperCase()); B.sent = ''; await tick(1500); } const k = B.msg + B.cls; if (k !== last) { last = k; post({ msg: B.msg, cls: B.cls }); } const d = performance.now() - t; await tick(Math.max(B.grid ? 300 : 1000, d)); } // jamais plus de la moitié d'un cœur
    await putBadges([0, 0, 0, 0]).catch(() => { });
  } finally { alive = false; }
}
onmessage = e => { const m = e.data; TOKEN = m.token; busy = m.busy; const was = S; S = { game: m.game, sorts: { ...m.sorts, grid: was?.sorts.grid || m.sorts.grid } }; if (S.sorts.on && !alive) { Object.assign(B, { grid: null, cells: new Map(), msg: 'Je cherche ta barre de sorts…', sent: '', look: 0, wait: 3000, ok: 0, zone: null }); run().catch(x => post({ msg: 'Pastilles impossibles : ' + x.message })); } };
