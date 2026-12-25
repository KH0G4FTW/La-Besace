/* La Besace : reconnaît les objets équipés à leur icône, sur une capture de l'inventaire ouvert. */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Icons = make(); })(this, function () {
  // centres des emplacements, dans une fenêtre d'inventaire large de 911 px (bandeau rouge du haut = repère)
  const SLOTS = { chapeau: [46, 113], cape: [46, 178], arme: [46, 351], bouclier: [46, 416], familier: [46, 545], amulette: [421, 113], anneau1: [421, 178], anneau2: [421, 242], ceinture: [421, 307], bottes: [421, 372], dofus1: [66, 638], dofus2: [133, 638], dofus3: [200, 638], dofus4: [267, 638], dofus5: [334, 638], dofus6: [401, 638] };
  const N = 32, HALF = 26, SIZES = [48, 50, 52, 54];
  // Le bandeau rouge de la fenêtre : longue ligne continue de rouge brique.
  function findBands(src) {
    const W = src.width, H = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const red = i => d[i] > 95 && d[i] - d[i + 1] > 45 && d[i] - d[i + 2] > 50 && d[i + 1] < 130 && d[i + 1] - d[i + 2] < 36; // le dernier test écarte le bois et la terre, plus jaunes
    // chaque ligne donne un segment ; la fenêtre est celui que le plus de lignes voisines confirment
    const segs = [];
    for (let y = 0; y < H; y++) {
      let a = -1, z = -1; const end = () => { if (a >= 0 && z - a > 240) { const s = segs.find(s => s.y1 >= y - 6 && Math.abs(s.x0 - a) <= 4 && Math.abs(s.x1 - z) <= 4); if (s) { s.n++; s.y1 = y; s.x0 = a; s.x1 = z; s.a.push(a); s.b.push(z); } else segs.push({ x0: a, x1: z, y0: y, y1: y, n: 1, a: [a], b: [z] }); } a = -1; };
      for (let x = 0; x < W; x++) if (red((y * W + x) * 4)) { if (a < 0) a = x; z = x; } else if (a >= 0 && x - z > 40) end();
      end();
    }
    // largeur retenue : celle d'au moins un cinquième des lignes (ni les coins arrondis, ni un décor rouge collé au bord)
    for (const s of segs) { const k = s.n * .2 | 0; s.x0 = s.a.sort((p, q) => p - q)[k]; s.x1 = s.b.sort((p, q) => q - p)[k]; }
    // un décor rouge collé au bandeau l'allonge sur beaucoup de lignes : le corps sombre de la fenêtre, juste dessous, tranche
    const body = (x, y) => { let n = 0, t = 0; for (let j = y; j < Math.min(H, y + 40); j += 2) { const i = (j * W + x) * 4, v = Math.max(d[i], d[i + 1], d[i + 2]); t++; n += v > 14 && v < 84 && Math.abs(d[i] - d[i + 2]) < 26; } return t && n / t > .8; };
    // un portrait ou un titre peut raccourcir le bandeau sur quelques lignes : on rattache ces morceaux au plus large
    const wide = [];
    for (const s of segs.filter(s => s.n >= 3).sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))) {
      const o = wide.find(o => s.x0 >= o.x0 - 5 && s.x1 <= o.x1 + 5 && s.y0 <= o.y1 + 10 && s.y1 >= o.y0 - 10 && (s.x1 - s.x0) > (o.x1 - o.x0) * .5);
      if (!o) wide.push({ ...s, a: [...s.a], b: [...s.b] }); else { o.a.push(...s.a); o.b.push(...s.b); if (o.n < 5 && s.n > o.n * 3 && s.x1 - s.x0 > (o.x1 - o.x0) * .9) { o.x0 = s.x0; o.x1 = s.x1; } o.y0 = Math.min(o.y0, s.y0); o.y1 = Math.max(o.y1, s.y1); o.n += s.n; }
    }
    for (const s of wide) { if (s.n < 5) continue; const w = s.x1 - s.x0, y = s.y1 + 6, near = (l, v) => l.filter(q => Math.abs(q - v) <= 4).sort((p, q) => p - q), min = Math.max(3, s.a.length * .12);
      const side = (from, dir) => { for (let k = 0; k < w * .12; k++) { const x = from - dir * k; let ok = 0; for (let q = 0; q < 8; q++) ok += body(x - dir * (q + 2), y); if (ok >= 7 && !body(x + dir * 5, y)) return x; } return from; };
      const r = side(s.x1, 1), l = side(s.x0, -1), R = near(s.b, r), L = near(s.a, l); if (s.x1 - r > 6 && R.length >= min) s.x1 = R[R.length >> 1]; if (l - s.x0 > 6 && L.length >= min) s.x0 = L[L.length >> 1]; }
    const out = [];
    for (const s of wide.filter(s => s.n >= 5).sort((p, q) => q.n - p.n)) {
      if (out.some(o => Math.abs(o.x - s.x0) < 40 && Math.abs(o.x + o.w - s.x1) < 40 && Math.abs(o.y - s.y0) < 60)) continue;
      const w = s.x1 - s.x0 + 1, cx = s.x0 + (w * .04 | 0); let top = s.y0, bot = s.y1; while (top > 0 && red(((top - 1) * W + cx) * 4)) top--; while (bot < H - 1 && bot - top < w * .12 && red(((bot + 1) * W + cx) * 4)) bot++;
      if (bot - top >= w * .025) out.push({ x: s.x0, y: top, w, h: bot - top + 1, n: s.n });
    }
    return out.slice(0, 8);
  }
  const asInventory = b => ({ x: b.x, y: b.y, u: b.w / 911, n: b.n });
  // La plus large : suffisant quand on sait déjà que l'inventaire est ouvert.
  function findWindow(src, like) {
    const l = findBands(src).map(asInventory); if (like) return l.filter(w => Math.abs(w.u / like.u - 1) < .04).sort((p, q) => Math.hypot(p.x - like.x, p.y - like.y) - Math.hypot(q.x - like.x, q.y - like.y))[0] || null;
    return l.sort((p, q) => q.u - p.u)[0] || null;
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function slotPatch(src, win, key) {
    const [sx, sy] = SLOTS[key], c = canvas(N, N), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.drawImage(src, win.x + (sx - HALF) * win.u, win.y + (sy - HALF) * win.u, HALF * 2 * win.u, HALF * 2 * win.u, 0, 0, N, N); return g.getImageData(0, 0, N, N).data;
  }
  function background(p) { // fond estimé d'après les quatre coins
    const k = (x, y) => { let s = [0, 0, 0]; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = ((y + j) * N + x + i) * 4; for (let c = 0; c < 3; c++) s[c] += p[q + c] / 4; } return s; };
    const a = k(1, 1), b = k(N - 3, 1), c = k(1, N - 3), d = k(N - 3, N - 3), o = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / (N - 1), v = y / (N - 1); for (let q = 0; q < 3; q++) o[(y * N + x) * 3 + q] = (a[q] * (1 - u) + b[q] * u) * (1 - v) + (c[q] * (1 - u) + d[q] * u) * v; }
    return o;
  }
  function iconPatch(img, size) {
    const c = canvas(N, N), g = c.getContext('2d', { willReadFrequently: true }), k = N / (HALF * 2), s = size * k; g.imageSmoothingQuality = 'high'; g.drawImage(img, (N - s) / 2, (N - s) / 2, s, s); return g.getImageData(0, 0, N, N).data;
  }
  // 1 = identique, 0 = rien à voir
  function score(p, bg, ic, dx, dy) {
    let e = 0, ref = 0, w = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x), xx = x - dx, yy = y - dy, q = xx >= 0 && yy >= 0 && xx < N && yy < N ? (yy * N + xx) * 4 : -1, al = q < 0 ? 0 : ic[q + 3] / 255;
      let de = 0, dr = 0, dm = 0; for (let c = 0; c < 3; c++) { const b = bg[i * 3 + c], v = p[i * 4 + c], m = q < 0 ? b : b * (1 - al) + ic[q + c] * al; de += Math.abs(v - m); dr += Math.abs(v - b); dm += Math.abs(m - b); }
      const f = Math.max(dr, dm); if (f > 24) { e += de; ref += dr + dm; w++; }
    }
    return w < N * N * .04 ? 0 : 1 - e / ref;
  }
  const filled = (p, bg) => { let n = 0; for (let i = 0; i < N * N; i++) { let d = 0; for (let c = 0; c < 3; c++) d += Math.abs(p[i * 4 + c] - bg[i * 3 + c]); if (d > 90) n++; } return n / (N * N); };
  // icons : [{g, img}] ; renvoie les meilleurs candidats, du plus ressemblant au moins ressemblant
  function match(p, icons, sizes) {
    const bg = background(p), out = [];
    for (const { g, img } of icons) { let b = -1, bs = 0; for (const s of sizes || SIZES) { const ic = iconPatch(img, s); let t = score(p, bg, ic, 0, 0); if (t > .35) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) t = Math.max(t, score(p, bg, ic, dx, dy)); if (t > b) { b = t; bs = s; } } out.push({ g, s: b, size: bs }); }
    return out.sort((x, y) => y.s - x.s);
  }
  // Un emplacement vide a un fond nettement plus sombre qu'un emplacement occupé.
  const light = bg => { let s = 0; for (let i = 0; i < bg.length; i++) s += bg[i]; return s / bg.length; };
  // Recale la fenêtre au pixel près : le décor derrière le bandeau peut fausser un bord.
  async function refine(src, win, picks) { // picks : [[emplacement, image]]
    if (!picks.length) return win; const total = w => picks.reduce((t, [k, img]) => { const p = slotPatch(src, w, k); return t + score(p, background(p), iconPatch(img, 52), 0, 0); }, 0);
    let best = win, bs = total(win) + .01 * picks.length;
    for (let round = 0, st = 4; round < 4; round++, st /= 2) for (let again = true; again;) { again = false; if (typeof setTimeout === 'function') await new Promise(r => setTimeout(r)); for (const [dx, dy, du] of [[st, 0, 0], [-st, 0, 0], [0, st, 0], [0, -st, 0], [0, 0, st / 911 * 2], [0, 0, -st / 911 * 2]]) { const w = { ...best, x: best.x + dx, y: best.y + dy, u: best.u + du }, t = total(w); if (t > bs + .002) { bs = t; best = w; again = true; } } }
    return best;
  }
  // Emplacement sous le curseur, ou null si la souris est ailleurs (sac, décor…)
  function slotAt(win, x, y) { for (const k in SLOTS) { const [a, b] = SLOTS[k]; if (Math.abs(x - win.x - a * win.u) < 31 * win.u && Math.abs(y - win.y - b * win.u) < 31 * win.u) return k; } return null; }
  return { findBands, asInventory, light, refine, slotAt, SLOTS, findWindow, slotPatch, background, filled, match, N };
});
