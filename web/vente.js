/* La Besace : lit l'onglet Vente d'un hôtel de vente (Dofus 3). Repères pour une fenêtre large de 785 px, comme en 1440p. */
(function (root, make) { root.Vente = make(); })(globalThis, function () {
  const WIDE = 785, TALL = 792, LEFT = 252, LOTS = [1, 10, 100, 1000];
  const data = (src, x, y, w, h) => { x = Math.round(x); y = Math.round(y); w = Math.min(Math.round(w), src.width - x); h = Math.min(Math.round(h), src.height - y); return x < 0 || y < 0 || w < 1 || h < 1 ? null : { w, h, d: src.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data }; };
  // « achat », « vente » ou vide si la fenêtre n'est pas là : bandeau rouge, puis trait vert sous l'onglet choisi.
  function tab(src, b) {
    const u = b.w / WIDE, t = data(src, b.x + 20 * u, b.y + 8 * u, 200 * u, 20 * u); if (!t) return ''; let red = 0; for (let i = 0; i < t.d.length; i += 4) red += t.d[i] > 95 && t.d[i] - t.d[i + 1] > 45 && t.d[i] - t.d[i + 2] > 50; if (red < t.w * t.h * .6) return '';
    const g = data(src, b.x + 300 * u, b.y + 76 * u, 185 * u, 18 * u); if (!g) return ''; let best = [0, 0];
    for (let y = 0; y < g.h; y++) { const n = [0, 0]; for (let x = 0; x < g.w; x++) { const i = (y * g.w + x) * 4; if (g.d[i + 1] > 170 && g.d[i + 1] - g.d[i + 2] > 70 && g.d[i + 1] >= g.d[i]) n[x < g.w / 2 ? 0 : 1]++; } if (n[0] + n[1] > best[0] + best[1]) best = n; }
    return best[1] > 60 * u && best[0] < 12 * u ? 'vente' : best[0] > 60 * u && best[1] < 12 * u ? 'achat' : '';
  }
  // Les symboles jaunes des kamas : ils disent où sont les montants.
  function coins(src, x, y, w, h, u) {
    const t = data(src, x, y, w, h), out = []; if (!t) return out; let cur = null;
    for (let j = 0; j <= t.h; j++) {
      let a = -1, z = -1, n = 0; if (j < t.h) for (let i = 0; i < t.w; i++) { const k = (j * t.w + i) * 4; if (t.d[k] > 165 && t.d[k + 1] > 120 && t.d[k] - t.d[k + 2] > 95 && t.d[k] >= t.d[k + 1]) { if (a < 0) a = i; z = i; n++; } }
      if (n > 2 * u) { if (cur && j - cur.z <= 2) { cur.z = j; cur.l = Math.min(cur.l, a); cur.r = Math.max(cur.r, z); } else { if (cur) out.push(cur); cur = { a: j, z: j, l: a, r: z }; } } else if (cur && j - cur.z > 2) { out.push(cur); cur = null; }
    }
    if (cur) out.push(cur);
    return out.filter(c => c.z - c.a > 7 * u && c.z - c.a < 16 * u && c.r - c.l > 8 * u && c.r - c.l < 20 * u).map(c => ({ x: x + c.l, y: y + (c.a + c.z + 1) / 2 }));
  }
  // Où sont les choses à gauche ; null si aucun objet n'est choisi. Le tableau se repère à ses propres symboles, tout à droite de la colonne.
  function parts(src, b) {
    const u = b.w / WIDE, f = coins(src, b.x + 140 * u, b.y + 168 * u, 60 * u, 110 * u, u)[0]; if (!f) return null; const y0 = f.y + 150 * u;
    const rows = coins(src, b.x + 200 * u, y0, 46 * u, b.y + TALL * u - y0, u).map(c => ({ lot: { x: b.x + 52 * u, y: c.y - 12 * u, w: 47 * u, h: 22 * u }, price: { x: b.x + 99 * u, y: c.y - 13 * u, w: c.x - b.x - 101 * u, h: 24 * u }, y: c.y }));
    return { u, field: f.y, price: { x: b.x + 19 * u, y: f.y - 10 * u, w: 134 * u, h: 20 * u }, qty: { x: b.x + 20 * u, y: f.y + 54 * u, w: 90 * u, h: 18 * u }, list: rows[0] ? rows[0].y - 20 * u : f.y + 262 * u, rows };
  }
  // Empreinte d'une zone : part de texte clair par petite case. Le décor qui bouge derrière la fenêtre ne la change pas.
  function print(src, z) { const t = data(src, z.x, z.y, z.w, z.h); if (!t) return ''; const n = 6, c = new Uint8Array(Math.ceil(t.w / n) * Math.ceil(t.h / n)), W = Math.ceil(t.w / n); for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const i = (y * t.w + x) * 4; if (Math.max(t.d[i], t.d[i + 1], t.d[i + 2]) > 125) c[(y / n | 0) * W + (x / n | 0)]++; } return c; }
  const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; let d = 0, m = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); d += e; if (e > m) m = e; } return m < 9 && d < 14 + a.length * .02; };
  // Ce qui compte pour le prix : nom, quantité, tableau « Actuellement en vente ». Pas le prix tapé, ni la taxe qui en dépend.
  function look(src, b, p) { const u = p.u; return { name: print(src, { x: b.x + 8 * u, y: b.y + 96 * u, w: 240 * u, h: p.field - b.y - 116 * u }), qty: print(src, p.qty), list: print(src, { x: b.x + 52 * u, y: p.list, w: 192 * u, h: Math.max(10, b.y + (TALL - 6) * u - p.list) }) }; }
  const sameLook = (a, b) => !!a && !!b && same(a.name, b.name) && same(a.qty, b.qty) && same(a.list, b.list);
  // num(zone, u) lit un nombre sûr ou renvoie null.
  async function read(src, b, p, num) {
    let qty = await num(src, p.qty, p.u); const blank = qty === null && print(src, p.qty).reduce((a, v) => a + v, 0) < 5, o = { qty: LOTS.includes(qty) ? qty : null, min: null, doubt: false, n: p.rows.length };
    if (blank) { for (const r of p.rows) if (await num(src, r.lot, p.u) !== 1) return o; o.qty = 1; } if (!o.qty) return o; // pas de quantité affichée : vente à l'unité
    let odd = Infinity; // ligne à la taille illisible : sans effet, sauf si elle est moins chère
    for (const r of p.rows) { const l = await num(src, r.lot, p.u); if (!LOTS.includes(l)) { odd = Math.min(odd, await num(src, r.price, p.u) ?? 0); continue; } if (l !== o.qty) continue; const v = await num(src, r.price, p.u); if (v === null) o.doubt = true; else if (o.min === null || v < o.min) o.min = v; }
    if (odd < (o.min ?? Infinity)) o.doubt = true; return o;
  }
  // Mes lots visibles à droite : un lot de même taille au même prix veut dire que le moins cher, c'est moi.
  async function mine(src, b, qty, price, num) {
    const u = b.w / WIDE; for (const c of coins(src, b.x + 700 * u, b.y + 165 * u, 45 * u, 580 * u, u)) { const v = await num(src, { x: b.x + 590 * u, y: c.y - 13 * u, w: c.x - b.x - 592 * u, h: 24 * u }, u); if (v !== price) continue; if (await num(src, { x: b.x + 529 * u, y: c.y - 12 * u, w: 57 * u, h: 22 * u }, u) === qty) return true; }
    return false;
  }
  // Prix proposé. gap : kamas en moins. Seul le tableau « Actuellement en vente » compte.
  function offer(o, own, gap) {
    if (!o.qty) return { why: 'Je n\'arrive pas à lire la quantité.' }; if (o.min === null) return { why: o.doubt ? 'Je n\'arrive pas à lire le prix du moins cher.' : 'Aucun lot de cette taille en vente.', none: !o.doubt }; if (o.doubt) return { why: 'Une ligne du tableau est illisible.' };
    return { price: own ? o.min : Math.max(1, o.min - gap) };
  }
  // La fenêtre, cherchée dans toute l'image parmi les bandeaux rouges. Un décor rouge peut fausser un bord : on essaie aussi la largeur habituelle depuis chaque côté.
  const find = (src, bands) => { const W = Math.round(WIDE * src.height / 1440), wide = b => b.w > 380 && b.w / b.h > 13 && b.w / b.h < 40; for (const b of bands) if (wide(b) && b.w / b.h < 27 && tab(src, b)) return b; for (const b of bands) for (const x of [b.x, b.x + b.w - W]) { const c = { ...b, x, w: W }; if (x >= 0 && b.w > W * .6 && tab(src, c)) return c; } return null; };
  return { WIDE, TALL, tab, parts, look, sameLook, same, read, mine, offer, find };
});
