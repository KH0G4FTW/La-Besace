/* La Besace : reconnaît les sorts de la barre à leur icône, et dessine leurs pastilles. */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Sorts = make(); })(this, function () {
  const N = 32, IN = [], PER = 30, RATIO = 42 / 46; // vignettes de 32 px ; une icône occupe 42 px sur un pas de 46
  // zone comparée : sans le bord ni les coins du bas, où se posent nos pastilles
  for (let y = 3; y < 29; y++) for (let x = 3; x < 29; x++) if (!(y > 18 && (x < 13 || x > 18))) IN.push(y * N + x);
  const OUT = IN.map((q, i) => [q, i]).filter(([q]) => Math.hypot(q % N - 15.5, (q / N | 0) - 15.5) > 10.5).map(([, i]) => i), M = IN.length, canvas = (w, h) => { if (typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, ctx = c => c.getContext('2d', { willReadFrequently: true });
  const norm = a => { let m = 0, e = 0; for (const v of a) m += v; m /= a.length; for (let i = 0; i < a.length; i++) { a[i] -= m; e += a[i] * a[i]; } e = Math.sqrt(e) || 1; for (let i = 0; i < a.length; i++) a[i] /= e; return e / Math.sqrt(a.length); };
  const color = p => { const o = new Float32Array(M * 3); for (let i = 0; i < M; i++) { const q = IN[i] * 4; o[i * 3] = p[q]; o[i * 3 + 1] = p[q + 1]; o[i * 3 + 2] = p[q + 2]; } return o; };
  const grey = p => { const o = new Float32Array(M); for (let i = 0; i < M; i++) { const q = IN[i] * 4; o[i] = p[q] * .3 + p[q + 1] * .59 + p[q + 2] * .11; } return o; };
  const ring = v => { const o = Float32Array.from(OUT, i => v[i]); norm(o); return o; };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  function make(img, data) { // img : planche de vignettes
    const c = canvas(img.width, img.height), g = ctx(c); g.drawImage(img, 0, 0); const T = data.s.map((s, k) => { const p = g.getImageData(k % PER * N, (k / PER | 0) * N, N, N).data, t = color(p), l = grey(p); norm(t); norm(l); return { t, l, o: ring(l) }; });
    const pc = canvas(N, N), pg = ctx(pc); pg.imageSmoothingQuality = 'high';
    const patch = (src, x, y, z) => { pg.fillStyle = '#000'; pg.fillRect(0, 0, N, N); pg.drawImage(src, x, y, z, z, 0, 0, N, N); return pg.getImageData(0, 0, N, N).data; };
    const top = (v, key, list) => { let a = -1, s = -2, s2 = -2; for (const k of list) { const d = dot(v, T[k][key]); if (d > s) { s2 = s; s = d; a = k; } else if (d > s2) s2 = d; } return { k: a, s, s2 }; }, ALL = T.map((_, k) => k);
    const best = (src, x, y, z, key, list, stop) => { let b = { k: -1, s: -2, s2: -2 }; for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [-1, -1, 2], [1, 1, -2]]) { const u = z / 42, v = (key === 't' ? color : grey)(patch(src, x + dx * u, y + dy * u, z + dz * u)); if (norm(v) < 3) return b; const r = top(v, key, list); if (r.s > b.s) b = r; if (b.s > stop || b.s < .55) break; } return b; };
    // Lit une case. was : sort déjà connu ici. pool : sorts de la classe, pour les icônes grisées.
    function cell(src, x, y, z, was, pool) {
      const v = color(patch(src, x, y, z)), sd = norm(v); if (sd < 7) return { k: -1, how: 'vide' };
      const c = best(src, x, y, z, 't', ALL, .97); if (c.s > .9) return { k: c.k, s: c.s, how: 'net' };
      const list = pool?.length ? pool : ALL, l = best(src, x, y, z, 'l', list, .97), need = pool?.length ? .72 : .85, gap = pool?.length ? .1 : .06;
      if (was >= 0) { const same = best(src, x, y, z, 'l', [was], .97).s; if ((same > .5 || dot(ring(grey(patch(src, x, y, z))), T[was].o) > .8) && !(l.k !== was && l.s > need && l.s - same > gap)) return { k: was, s: same, how: 'gardé' }; }
      if (l.s > need && l.s - l.s2 > gap) return { k: l.k, s: l.s, how: 'grisé' }; return { k: -1, s: Math.max(c.s, l.s), how: 'inconnu' };
    }
    // Cherche la barre n'importe où : des carrés clairs de même taille, alignés, dont l'icône est connue.
    function find(src) {
      const W = src.width, H = src.height, d = ctx(src).getImageData(0, 0, W, H).data;
      for (const th of [82, 105, 66]) {
        const got = squares(d, W, H, th).map(b => { const z = b.z, r = best(src, b.x, b.y, z, 't', ALL, .97); return { ...b, k: r.k, s: r.s }; }).filter(b => b.s > .9); if (!got.length) continue;
        let win = null; for (const a of got) { const p = a.z / RATIO, set = got.filter(b => { const u = (b.x - a.x) / p, v = (b.y - a.y) / p; return Math.abs(b.z / a.z - 1) < .07 && Math.abs(u - Math.round(u)) * p < 1.5 + Math.abs(u) * .35 && Math.abs(v - Math.round(v)) * p < 1.5 + Math.abs(v) * .35 && Math.abs(u) < 13 && Math.abs(v) < 5; }); if (!win || set.length > win.set.length || (set.length === win.set.length && a.y > win.a.y)) win = { a, p, set }; }
        // pas affiné sur les cases les plus éloignées
        let { a, p, set } = win; const far = set.map(b => { const u = Math.round((b.x - a.x) / p), v = Math.round((b.y - a.y) / p); return [Math.abs(u) + Math.abs(v), u, v, b]; }).filter(f => f[0]).sort((x, y) => y[0] - x[0])[0]; if (far) { const [, u, v, b] = far, su = Math.abs(u) >= Math.abs(v); p = su ? (b.x - a.x) / u : (b.y - a.y) / v; }
        const z = p * RATIO, med = l => l.sort((x, y) => x - y)[l.length >> 1], x0 = med(set.map(b => b.x + b.z / 2 - Math.round((b.x - a.x) / p) * p)), y0 = med(set.map(b => b.y + b.z / 2 - Math.round((b.y - a.y) / p) * p));
        return { x: x0 - z / 2, y: y0 - z / 2, p, z, n: set.length, cells: set.map(b => ({ c: Math.round((b.x - a.x) / p), r: Math.round((b.y - a.y) / p), k: b.k, s: b.s })) };
      }
      return null;
    }
    return { cell, find, T };
  }
  function squares(d, W, H, th) { // composantes claires à peu près carrées, de 22 à 100 px
    const par = [], box = [], up = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; let prev = [];
    for (let y = 0; y < H; y++) { const cur = []; let j = 0; for (let x = 0; x < W;) { let i = (y * W + x) * 4; while (x < W && d[i] < th && d[i + 1] < th && d[i + 2] < th) { x++; i += 4; } if (x >= W) break; const a = x; while (x < W && (d[i] >= th || d[i + 1] >= th || d[i + 2] >= th)) { x++; i += 4; } const b = x - 1; if (b - a < 1) continue;
      while (j < prev.length && prev[j][1] < a) j++; let id = -1; for (let q = j; q < prev.length && prev[q][0] <= b; q++) { const r = up(prev[q][2]); if (id < 0) id = r; else if (r !== id) { const A = box[id], B = box[r]; par[r] = id; A[0] = Math.min(A[0], B[0]); A[1] = Math.min(A[1], B[1]); A[2] = Math.max(A[2], B[2]); A[3] = Math.max(A[3], B[3]); A[4] += B[4]; } }
      if (id < 0) { id = par.length; par.push(id); box.push([a, y, b, y, 0]); } const A = box[id]; A[0] = Math.min(A[0], a); A[2] = Math.max(A[2], b); A[3] = y; A[4] += b - a + 1; cur.push([a, b, id]); } prev = cur; }
    const out = []; par.forEach((p, i) => { if (p !== i) return; const [a, b, c, e, n] = box[i], w = c - a + 1, h = e - b + 1; if (w > 21 && h > 21 && w < 101 && h < 101 && Math.abs(w - h) <= Math.max(2, w * .07) && n > w * h * .5) out.push({ x: a, y: b, z: (w + h) / 2 }); }); return out.slice(0, 160);
  }

  // ---- pastilles
  const EL = { f: '#ff6a4d', e: '#5db4ff', a: '#6fd66b', t: '#c98d55', n: '#dfe3e0', m: '#ffffff' };
  const KIND = { pa: ['Retrait PA', '#5db4ff'], pm: ['Retrait PM', '#6fd66b'], soin: ['Soin', '#ff8fc4'], prot: ['Bouclier (PV violets)', '#b48cff'], buff: ['Buff', '#6fd66b'], debuff: ['Debuff', '#ff6a4d'], invoc: ['Invocation', '#ffd24a'], place: ['Placement', '#c3cbd0'] };
  const isDmg = t => t.length === 2 && t[0] === 'd', nameOf = t => isDmg(t) ? 'Dégâts ' + { f: 'Feu', e: 'Eau', a: 'Air', t: 'Terre', n: 'Neutre', m: 'multi ou meilleur élément' }[t[1]] : KIND[t]?.[0] || '';
  const colorOf = t => isDmg(t) ? EL[t[1]] : KIND[t]?.[1] || '#fff', TAGS = [...'tfeanm'].map(e => 'd' + e).concat(Object.keys(KIND));
  function badge(g, t, cx, cy, d, shapes) { // dessiné dans un carré de 24 unités
    const c = colorOf(t); g.save(); g.translate(cx, cy); g.scale(d / 24, d / 24); g.lineJoin = g.lineCap = 'round'; const P = (s, w) => { g.lineWidth = w; g.stroke(new Path2D(s)); };
    const kind = !shapes || isDmg(t) || t === 'soin' || t === 'prot' || t === 'invoc' || t === 'place' ? 0 : t === 'pa' || t === 'pm' ? 1 : 2; g.beginPath(); if (kind === 0) g.arc(0, 0, 10.6, 0, 7); else if (kind === 1) g.roundRect(-10.2, -10.2, 20.4, 20.4, 3.5); else { g.moveTo(0, -12.5); g.lineTo(12.5, 0); g.lineTo(0, 12.5); g.lineTo(-12.5, 0); g.closePath(); }
    g.fillStyle = '#101517'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 3.6; g.stroke(); g.strokeStyle = c; g.lineWidth = 2; g.stroke(); g.fillStyle = c;
    if (isDmg(t)) { P('M5.500 -6L-2.500 2.500', 3.4); P('M-5.200 -.200L.200 5.200', 2.2); P('M-3 3L-5.800 5.800', 2.6); }
    else if (t === 'pa' || t === 'pm') { g.beginPath(); if (kind === 1) g.roundRect(-9.6, -9.6, 19.2, 19.2, 3); else g.arc(0, 0, 10, 0, 7); g.fill(); g.fillStyle = '#0a1013'; g.font = '700 12.500px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.toUpperCase(), 0, .8); const e = kind === 1 ? 8.5 : 7.2; g.strokeStyle = c; P(`M${-e} ${e}L${e} ${-e}`, 3.6); g.strokeStyle = '#fff'; P(`M${-e} ${e}L${e} ${-e}`, 1.9); }
    else if (t === 'soin') { P('M0 -5.500V5.500M-5.500 0H5.500', 3.6); }
    else if (t === 'prot') { g.fill(new Path2D('M0 -6.800L5.800 -4.500V0C5.800 3.600 3 6 0 7.200C-3 6 -5.800 3.600 -5.800 0V-4.500Z')); }
    else if (t === 'buff') { P('M0 5.800V-5M-4.600 -1.200L0 -5.800L4.600 -1.200', 3); }
    else if (t === 'debuff') { P('M0 -5.800V5M-4.600 1.200L0 5.800L4.600 1.200', 3); }
    else if (t === 'invoc') { for (const [x, y, r] of [[-5.4, -1, 1.7], [-2, -4.8, 1.9], [2, -4.8, 1.9], [5.4, -1, 1.7]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fill(new Path2D('M0 -1.500C2.600 -1.500 4.600 2 4.400 4C4.200 6 1.600 5.200 0 5.200C-1.600 5.200 -4.200 6 -4.400 4C-4.600 2 -2.600 -1.500 0 -1.500Z')); }
    else if (t === 'place') { P('M-6 0H6M-3 -3.600L-6.600 0L-3 3.600M3 -3.600L6.600 0L3 3.600', 2.5); }
    g.restore();
  }
  // Pastilles d'une case d'icône : la première à droite, la seconde à gauche.
  function draw(g, tags, x, y, z, o) { const d = z * .45 * (o?.size || 1), q = z - d * .47; tags.slice(0, 2).forEach((t, i) => badge(g, t, x + (i === 0 ? q : z - q), y + q, d, o?.shapes)); }
  return { make, draw, badge, nameOf, colorOf, TAGS, N, PER, RATIO };
});
