/* La Besace : lecture d'une infobulle à partir d'une image. Rien ne vient du jeu lui-même, seulement des pixels. */
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./core.js')); else root.Scan = make(root.Core); })(this, function (C) {
  const flat = s => C.norm(s).replace(/ /g, '');
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { let l = p[0], best = p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, l + (a[i - 1] === b[j - 1] ? 0 : 1)); l = t; if (p[j] < best) best = p[j]; } if (best > max) return max + 1; }
    return p[b.length];
  }
  const sim = (a, b, floor) => { const n = Math.max(a.length, b.length), d = lev(a, b, Math.floor(n * (1 - floor))); return 1 - d / n; };

  // ---- caractéristiques
  const LABELS = [];
  for (const k in C.STATS) if (k < 1000) { const l = C.label(k), pct = l.startsWith('%'), t = flat(l.replace('%', '')); LABELS.push([k, pct, t]); if (/s$/.test(t)) LABELS.push([k, pct, t.replace(/s$/, '')]); if (/^dommages/.test(t)) LABELS.push([k, pct, t.replace(/^dommages/, 'dommage')]); if (/^resistance[^s]/.test(t)) LABELS.push([k, pct, t.replace(/^resistance/, 'resistances')]); }
  const digits = s => s.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  // Lectures possibles d'une ligne : [{k, v, q}] ; q = ressemblance du libellé
  function statLine(text) {
    let t = String(text).replace(/[−–—]/g, '-').replace(/[«»“”"'’`*•·:;()[\]{}]+/g, ' ').replace(/\s+/g, ' ').trim();
    const m = t.match(/^(.{0,6}?)([+-]?\s?[\dOolISB|]{1,4}(?:\s[\dO]{3})?)\s?(%|96|9%|°\/o|º\/o|o\/o)?\s*([A-Za-zÀ-ÿ].*)$/); if (!m) return [];
    if (!/\d/.test(m[2])) return [];
    let lab = m[4].trim();
    if (/^[àaá]\s?-?\d/i.test(lab)) return []; // « 21 à 30 Force » : jet théorique, pas un jet réel
    lab = lab.replace(/\s*[-+]?\d+\s*(?:%\s*)?[àa]\s*-?\d+.*$/i, '').replace(/[\s\d%.,/-]+$/, '');
    const L = flat(lab); if (L.length < 2) return [];
    const neg = /-/.test(m[2]) || /-\s*$/.test(m[1]), raw = digits(m[2].replace(/[+-]/g, '')).trim(), groups = raw.split(/\s+/), out = [];
    const nums = new Set([groups.join('')]); if (groups.length > 1) nums.add(groups[groups.length - 1]);
    let best = 0;
    const hits = LABELS.map(([k, pct, l]) => { const s = L.length <= 3 ? +(l === L) : sim(L, l, .7); if (s > best) best = s; return [k, pct, s]; }).filter(h => h[2] >= .72);
    for (const [k, pct, s] of hits) if (s >= best - .06) for (const n of nums) {
      const push = (v, p, q) => out.push({ k, v: (neg ? -1 : 1) * v, q: q - (p !== pct ? .5 : 0) });
      push(+n, !!m[3], s); if (!m[3] && pct && /(96|9)$/.test(n)) push(+n.replace(/(96|9)$/, '') || 0, true, s - .08);
    }
    return out;
  }

  // ---- objet
  function index(items, sets) { const pn = new Map((sets || []).map(s => [s.i, flat(s.n)])); return items.map(i => ({ it: Object.assign(i, i.p !== undefined && pn.has(i.p) ? { pn: pn.get(i.p) } : {}), f: flat(i.n) })).filter(x => x.f.length > 2); }
  const STOP = /^(niveau|niv|panoplie|bonus|effets?|conditions?|recette|caracteristiques?|poids|categorie|equip)/;
  function findNames(lines, idx) {
    const out = [];
    for (let n = 0; n < lines.length; n++) for (const j of [1, 2]) {
      if (n + j > lines.length) continue;
      if (j === 2) { const a = lines[n].bbox, b = lines[n + 1].bbox; if (a && b && (b.y0 - a.y1 > (a.y1 - a.y0) * 1.3 || Math.abs(a.x0 - b.x0) > 160)) continue; }
      const part = lines.slice(n, n + j).map(l => l.text).join(' ').replace(/\b(niv(eau)?\.?)\s*\d.*$/i, ''), words = part.split(/\s+/);
      if (STOP.test(C.norm(part))) continue;
      // les bords d'une ligne peuvent porter une icône ou un cadre lus comme des lettres
      for (const v of new Set([part, words.slice(1).join(' '), words.slice(0, -1).join(' '), words.slice(1, -1).join(' ')])) {
        const f = flat(v); if (f.length < 4) continue;
        for (const x of idx) { if (Math.abs(x.f.length - f.length) > f.length * .22) continue; const s = sim(f, x.f, .8); if (s >= .8 && (f.length > 6 || s === 1)) out.push({ it: x.it, s: s - (v === part ? 0 : .02), n, j, len: f.length }); }
      }
    }
    return out;
  }
  function read(lines, idx, hint) {
    const names = findNames(lines, idx); if (!names.length) return null;
    const stats = lines.map(l => statLine(l.text)); let best = null;
    const uniq = new Map(); for (const c of names) { const k = c.it.i + ':' + c.n; if (!uniq.has(k) || uniq.get(k).s < c.s) uniq.set(k, c); }
    for (const c of uniq.values()) {
      const it = c.it, exp = new Map(it.s.map(l => [String(l[0]), l])), got = new Map(), x0 = lines[c.n].bbox?.x0;
      for (let n = c.n + c.j; n < lines.length; n++) {
        const t = C.norm(lines[n].text);
        if (got.size && /^(conditions?|recette|description|bonus de (la )?panoplie|panoplie)\b/.test(t)) break;
        if (x0 !== undefined && lines[n].bbox && Math.abs(lines[n].bbox.x0 - x0) > 330) continue;
        let pick = null;
        for (const h of stats[n]) { const l = exp.get(String(h.k)); let q = h.q; if (l) { q += .25; if (h.v >= l[1] && h.v <= l[2]) q += .3; else if (h.v >= Math.min(0, l[1]) && h.v <= Math.max(l[2] * 1.5, l[2] + 3)) q += .1; else q -= .3; } else if (/-|\d{4}/.test(String(h.v))) q -= .15; if (!pick || q > pick.q) pick = { ...h, q, l }; }
        if (!pick || pick.q < .7 || got.has(String(pick.k))) continue;
        got.set(String(pick.k), { k: String(pick.k), v: pick.v, exo: !pick.l, over: !!pick.l && pick.v > pick.l[2], low: !!pick.l && pick.v < pick.l[1] });
      }
      const seen = it.s.filter(l => got.has(String(l[0]))).length, cov = it.s.length ? seen / it.s.length : .3, extra = [...got.values()].filter(g => g.exo).length;
      const score = c.s * 2 + cov * 1.5 - Math.max(0, extra - 1) * .12 + Math.min(c.len, 20) / 100 + (hint ? (it.l === hint.level ? .8 : -.8) + (it.pn && hint.text.some(t => t.length > 6 && sim(t, it.pn, .8) >= .8) ? .4 : 0) + (hint.text.some(t => t.endsWith(flat(it.y))) ? .2 : 0) : 0);
      if (!best || score > best.score) best = { it, score, sim: c.s, cov, line: c.n, got: [...got.values()], miss: it.s.filter(l => !got.has(String(l[0]))).map(l => String(l[0])) };
    }
    return best && (best.cov >= .34 || (!best.it.s.length && best.sim > .93)) ? best : (best && best.sim >= .9 ? { ...best, weak: true } : null);
  }

  // ---- image vers lignes de texte (navigateur seulement)
  let worker, starting;
  async function engine() {
    if (worker) return worker;
    return starting ||= (async () => {
      if (!root_().Tesseract) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => ko(new Error('moteur de lecture introuvable')); document.head.append(s); });
      const base = new URL('ocr/', location.href).href;
      worker = await Tesseract.createWorker('fra', 1, { workerPath: base + 'worker.min.js', workerBlobURL: false, corePath: base + 'core.wasm.js', langPath: base.replace(/\/$/, ''), cacheMethod: 'none', gzip: true });
      return worker;
    })().catch(e => { starting = null; throw e; });
  }
  // Le moteur garde ses réglages d'une lecture à l'autre : une seule lecture à la fois, réglages compris.
  const alone = (() => { let q = Promise.resolve(); return f => { const p = q.then(f); q = p.catch(() => { }); return p; }; })();
  const root_ = () => globalThis;
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  // Texte sombre sur fond clair, agrandi : c'est ce que le moteur lit le mieux.
  function prep(src, r, scale) {
    const c = cv(r.w * scale, r.h * scale), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let sum = 0;
    for (let i = 0; i < p.length; i += 4) { const v = Math.max(p[i], p[i + 1], p[i + 2]); p[i + 3] = v; sum += v; }
    const dark = sum / (p.length / 4) < 128;
    for (let i = 0; i < p.length; i += 4) { let v = p[i + 3]; if (!dark) v = Math.min(p[i], p[i + 1], p[i + 2]); v = dark ? 255 - v : v; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
    g.putImageData(d, 0, 0); return c;
  }
  async function lines(src, r, scale, psm) {
    const w = await engine(), { data } = await alone(async () => { await w.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: '0', user_defined_dpi: '150' }); return w.recognize(prep(src, r, scale), {}, { blocks: true, text: false }); }), out = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) { const t = l.text.trim(); if (t.length > 2) out.push({ text: t, conf: l.confidence, bbox: { x0: r.x + l.bbox.x0 / scale, x1: r.x + l.bbox.x1 / scale, y0: r.y + l.bbox.y0 / scale, y1: r.y + l.bbox.y1 / scale }, words: (l.words || []).map(w => ({ text: w.text, bbox: { x0: r.x + w.bbox.x0 / scale, x1: r.x + w.bbox.x1 / scale, y0: r.y + w.bbox.y0 / scale, y1: r.y + w.bbox.y1 / scale } })) }); }
    return out.sort((a, b) => a.bbox.y0 - b.bbox.y0);
  }
  // Étend le cadre autour du nom tant que le fond de l'infobulle continue.
  function panel(src, b) {
    const W = src.width, H = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, at = (x, y) => (y * W + x) * 4, h = b.y1 - b.y0;
    const hist = new Map(); for (let y = Math.max(0, b.y0 - h * .3 | 0); y < Math.min(H, b.y1 + h * .3); y++) for (let x = b.x0 | 0; x < b.x1; x += 2) { const i = at(x, y), k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; hist.set(k, (hist.get(k) || 0) + 1); }
    let k = 0, n = 0; hist.forEach((v, q) => { if (v > n) { n = v; k = q; } }); const bg = [(k >> 10 << 3) + 4, ((k >> 5 & 31) << 3) + 4, ((k & 31) << 3) + 4];
    const near = (x, y) => { const i = at(x, y); return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 54; };
    let x0 = b.x0 | 0, x1 = b.x1 | 0, y1 = Math.min(H - 1, b.y1 | 0); const cy0 = Math.max(0, b.y0 - 2 | 0), cy1 = Math.min(H - 1, b.y1 + h * 5 | 0);
    const col = x => { let g = 0, t = 0; for (let y = cy0; y <= cy1; y += 3) { t++; g += near(x, y); } return g / t; };
    let bad = 0; for (let x = x0; x > 0 && x0 - x < 200 + 20; x--) { if (col(x) > .5) { x0 = x; bad = 0; } else if (++bad > 6) break; }
    bad = 0; for (let x = x1; x < W && x - b.x0 < 760; x++) { if (col(x) > .5) { x1 = x; bad = 0; } else if (++bad > 6) break; }
    bad = 0; for (let y = y1; y < H; y++) { let g = 0, t = 0; for (let x = x0; x <= x1; x += 4) { t++; g += near(x, y); } if (g / t > .3) { y1 = y; bad = 0; } else if (++bad > 16) break; }
    if (x1 - x0 < 180) { x0 = Math.max(0, b.x0 - 50); x1 = Math.min(W, b.x0 + 480); }
    if (y1 - b.y1 < h * 3) y1 = Math.min(H, b.y1 + 700);
    const y0 = Math.max(0, b.y0 - h * .8 | 0); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // Repère les infobulles de Dofus 3 : un bandeau sombre (« EFFETS ») sur toute la largeur, un en-tête au-dessus, le corps dessous.
  function panels(src) {
    const W = src.width, H = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, at = (x, y) => (y * W + x) * 4;
    const warm = i => { const r = d[i], g = d[i + 1], b = d[i + 2]; return r - b >= 2 && r - b <= 15 && Math.abs(r - g) <= 5; };
    const band = i => d[i] >= 21 && d[i] <= 34 && d[i + 2] >= 16 && warm(i), body = i => d[i] >= 31 && d[i] <= 50 && d[i + 2] >= 23 && warm(i);
    const open = [], done = [];
    for (let y = 0; y < H; y += 2) {
      const runs = []; let a = -1, z = -1;
      for (let x = 0; x < W; x += 2) if (band(at(x, y))) { if (a < 0) a = x; z = x; } else if (a >= 0 && x - z > 14) { if (z - a >= 190) runs.push([a, z]); a = -1; }
      if (a >= 0 && z - a >= 190) runs.push([a, z]);
      for (const r of runs) { const o = open.find(o => o.y1 >= y - 4 && Math.abs(o.x0 - r[0]) <= 8 && Math.abs(o.x1 - r[1]) <= 8); if (o) { o.y1 = y; o.x0 = Math.min(o.x0, r[0]); o.x1 = Math.max(o.x1, r[1]); } else open.push({ x0: r[0], x1: r[1], y0: y, y1: y }); }
      for (let i = open.length; i--;) if (open[i].y1 < y - 4) done.push(...open.splice(i, 1));
    }
    done.push(...open); const out = [];
    for (const b of done.sort((p, q) => p.y0 - q.y0)) {
      let w = b.x1 - b.x0; const h = b.y1 - b.y0; if (w > 1100 || h < w * .035 || h > w * .16) continue;
      const share = (y, f) => { if (y < 0 || y >= H) return 0; let n = 0, t = 0; for (let x = b.x0; x <= b.x1; x += 3) { t++; n += f(at(x, y)); } return n / t; };
      if (share(b.y1 + 5, body) < .7) continue;
      if (out.some(o => Math.abs(o.x0 - b.x0) < 12 && b.y0 < o.bottom)) continue; // autre bandeau de la même infobulle
      const ex = b.x1 - Math.round(w * .02), dark = y => { const i = at(ex, y); return d[i] >= 18 && d[i] <= 62 && Math.abs(d[i] - d[i + 1]) <= 8 && d[i + 2] <= d[i] + 2; };
      for (let x = b.x1 - 4, miss = 0, y = b.y1 + 5; x > b.x0 - 4; x--) { if (body(at(x, y)) || body(at(x, y + 2))) { miss = 0; continue; } if (++miss > 3) { if (b.x1 - x > 180) b.x0 = x + miss; break; } } // bord gauche exact
      w = b.x1 - b.x0;
      let top = b.y0, bottom = b.y1; // de fins filets clairs séparent les zones : on les enjambe
      for (let y = b.y0 - 1, miss = 0; y >= 0 && b.y0 - y < w * .5 && miss < 5; y--) if (dark(y)) { top = y; miss = 0; } else miss++;
      for (let y = b.y1 + 1, miss = 0; y < H && miss < 5; y++) if (dark(y)) { bottom = y; miss = 0; } else miss++;
      if (b.y0 - top < w * .15) continue;
      out.push({ x0: b.x0, x1: b.x1, top, b0: b.y0, b1: b.y1, bottom, w });
    }
    return out;
  }
  // Même recherche, par le mot « EFFETS » à l'échelle de l'interface : marche aussi quand l'infobulle touche ou recouvre une autre fenêtre sombre.
  const TW = 70, TH = 17, WORD = Float32Array.from('2222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222ddddddd6222ddddddd7225ddddddd3229ddddddc228ddddddda2224aefea3222222222fcbbbbb6222fcbbbbb7225fbbbbbb3228fbbbbbb228bbbfbbba223fe98afe322222222f9222222222fa222222225f6222222228f322222222225f6222228f422259222222222f9222222222fa222222225f6222222228f322222222225f6222227f722222222222222fdcccc92222fa999992225f9999972228fccccc2222225f6222222dfeb952222222222fdcccc92222ffeeeec2225feeeee82228fccccc2222225f622222227beffb222222222f9222222222fa222222225f6222222228f322222222225f622222222223af722222222f9222222222fa222222225f6222222228f322222222225f6222227822224f722222222fa888885222fa222222225f6222222228f888888222225f622222bfb657df322222222fffffff6222fa222222225f6222222228ffffffc222225f62222228efffc5222222222222222222222222222222222222222222222222222222222222222223432222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222222', c => parseInt(c, 16));
  function findWord(src, u, TW, TH, WORD, hi, floor, most) {
    const z = Math.min(1, .62 / u), W = Math.round(src.width * z), H = Math.round(src.height * z), c = cv(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, m = new Float32Array(W * H); for (let i = 0; i < m.length; i++) m[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2];
    const make = k => { const w = Math.round(TW * k), h = Math.round(TH * k), t = new Float32Array(w * h); let s = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0, n = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const X = (x + (a + .5) / 4) / k | 0, Y = (y + (b + .5) / 4) / k | 0; if (X < TW && Y < TH) { v += WORD[Y * TW + X]; n++; } } t[y * w + x] = v / n; s += v / n; } s /= t.length; let e = 0; for (let i = 0; i < t.length; i++) { t[i] -= s; e += t[i] * t[i]; } return { w, h, t, e: Math.sqrt(e) }; };
    const hits = [], T = [.985, 1, 1.015].map(q => make(u * z * q)), at = (t, x, y) => { let s = 0, q = 0, p = 0; for (let j = 0; j < t.h; j++) for (let i = 0, o = (y + j) * W + x, k = j * t.w; i < t.w; i++) { const v = m[o + i]; s += v; q += v * v; p += v * t.t[k + i]; } const n = t.w * t.h, va = q - s * s / n; return va < n * 60 ? 0 : p / (Math.sqrt(va) * t.e); };
    const { w, h } = T[1], ok = v => v > 12 && v < hi;
    for (let y = 0; y < H - h - 1; y++) for (let x = 0; x < W - w - 1; x++) { const o = y * W + x; if (!ok(m[o]) || !ok(m[o + w - 1]) || !ok(m[o + (h - 1) * W]) || !ok(m[o + (h - 1) * W + w - 1]) || !ok(m[o + (w >> 1)])) continue; if (Math.abs(m[o] - m[o + w - 1]) > 14) continue; const r = at(T[1], x, y); if (r > .6) hits.push({ x, y, r }); }
    const out = []; for (const q of hits.sort((a, b) => b.r - a.r)) { if (out.some(p => Math.abs(p.x - q.x) < w && Math.abs(p.y - q.y) < h * 2)) continue; let r = q.r; for (const t of T) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (q.x + a >= 0 && q.y + b >= 0 && q.x + a + t.w < W && q.y + b + t.h < H) r = Math.max(r, at(t, q.x + a, q.y + b)); if (r > floor) out.push({ x: q.x / z, y: q.y / z, r }); if (out.length >= most) break; }
    return out;
  }
  function tips(src, u) {
    return findWord(src, u, TW, TH, WORD, 62, .78, 4).map(q => { const { x, y } = q, b1 = y + 19 * u; return { x0: Math.max(0, x - 7 * u), x1: Math.min(src.width, x + 379 * u), top: Math.max(0, y - 121 * u), b0: y - 7 * u, b1, bottom: Math.min(src.height, b1 + 520 * u), w: 386 * u, r: q.r }; });
  }
  async function dofus3(src, idx, p) {
    const sc = Math.max(1.5, Math.min(5, 1160 / p.w)), head = await lines(src, { x: p.x0 + p.w * .27 | 0, y: p.top, w: p.w * .72 | 0, h: p.b0 - p.top }, sc, 6);
    const lv = head.map(l => l.text.match(/n[il1]veau\s*(\d{1,3})/i)).find(Boolean); if (!lv) return null;
    // les icônes des caractéristiques occupent la marge de gauche
    const eff = await lines(src, { x: p.x0 + p.w * .118 | 0, y: p.b1 + 2, w: p.w * .87 | 0, h: Math.min(p.bottom, p.b1 + p.w * 2.6) - p.b1 - 2 }, sc, 6);
    const cut = eff.findIndex(l => /^\W*(poids|prix|lot)\b/i.test(l.text)); const body = cut >= 0 ? eff.slice(0, cut) : eff;
    const ls = [...head, ...body].map(l => ({ text: l.text, conf: l.conf }));
    return { res: read(ls, idx, { level: +lv[1], text: head.map(l => flat(l.text)) }), lines: ls, box: { x: p.x0, y: p.top, w: p.w, h: p.bottom - p.top } };
  }
  // Toutes les infobulles visibles (il y en a deux quand le jeu compare avec l'objet équipé).
  async function all(src, idx, u) {
    const out = [], found = u ? tips(src, u) : []; for (const p of found) { let r = await dofus3(src, idx, p); if (r && !r.res) r = await dofus3(src, idx, { ...p, top: Math.max(0, p.top - 30 * u) }) || r; if (r) out.push(r); }
    if (out.some(r => r.res)) return out;
    for (const p of panels(src).slice(0, 6)) { const r = await dofus3(src, idx, p); if (r) out.push(r); } return out;
  }
  // Lecture complète : on cherche d'abord un nom d'objet, puis on relit l'infobulle agrandie.
  async function image(src, idx) {
    const direct = (await all(src, idx)).find(r => r.res); if (direct) return direct;
    let r = { x: 0, y: 0, w: src.width, h: src.height }; const small = src.width < 700;
    const first = await lines(src, r, small ? 2 : 1.4, small ? 6 : 11), a = read(first, idx);
    if (!a) return { res: null, lines: first };
    const p = small ? r : panel(src, first[a.line].bbox), textH = first[a.line].bbox.y1 - first[a.line].bbox.y0, sc = Math.max(1.6, Math.min(3.2, 42 / Math.max(10, textH)));
    const second = await lines(src, p, sc, 6), b = read(second, idx);
    const res = b && (b.it.i === a.it.i ? b.got.length >= a.got.length : b.score >= a.score) ? b : a;
    if (b && b.it.i === a.it.i) { const o = res === b ? a : b, have = new Set(res.got.map(g => g.k)); o.got.forEach(g => { if (!g.exo && !have.has(g.k)) { res.got.push(g); res.miss = res.miss.filter(m => m !== g.k); } else { const m = res.got.find(z => z.k === g.k); if (m && m.v !== g.v) { m.alt = g.v; if (m.over || m.low) { if (!g.over && !g.low) { m.alt = m.v; m.v = g.v; m.over = m.low = false; } } } } }); }
    return { res, lines: second, box: p };
  }
  // ---- fenêtres du jeu, reconnues à leur titre
  const TITLES = { inventaire: 'inv', caracteristiques: 'car', metiers: 'met', quetes: 'que', monprofil: 'pro' };
  async function title(src, b) {
    const l = await lines(src, { x: b.x + b.w * .12, y: Math.max(0, b.y), w: b.w * .8, h: b.h }, Math.max(1.5, Math.min(4, 60 / b.h * 1.6)), 6), t = l.map(x => flat(x.text)).join(' ');
    for (const k in TITLES) if (t.includes(k) || t.split(' ').some(w => w.length > Math.min(6, k.length - 2) && k.length > 5 && (sim(w, k, .7) >= .7 || sim(w.slice(0, k.length + 1), k, .75) >= .75))) return TITLES[k];
    return '';
  }
  // Un nombre seul dans une zone, chiffres clairs sur fond sombre ; null au moindre doute. u : échelle (1 en 1440p).
  async function digitsAt(src, z, u) {
    // les chiffres un par un : leurs écarts donnent les groupes de trois, ce qui contrôle la lecture
    const k = Math.max(2, 52 / z.h), c = cv(z.w * k, z.h * k), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, z.x, z.y, z.w, z.h, 0, 0, c.width, c.height);
    const p = g.getImageData(0, 0, c.width, c.height).data, cw = c.width, ch = c.height, lum = new Float32Array(cw * ch); let top = 0; for (let i = 0; i < cw * ch; i++) { lum[i] = Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]); if (lum[i] > top) top = lum[i]; }
    const hist = [...lum].sort((a, b) => a - b), bg = hist[hist.length >> 1]; if (top - bg < 45) return null; const col = []; for (let x = 0; x < cw; x++) { let n = 0; for (let y = 0; y < ch; y++) if (lum[y * cw + x] > bg + (top - bg) * .42) n++; col.push(n > 0); }
    const gl = []; for (let x = 0; x < cw; x++) if (col[x]) { const a = x; while (x < cw && col[x]) x++; gl.push([a, x]); } if (!gl.length || gl.length > 13) return null; if (gl[0][0] === 0 || gl[gl.length - 1][1] === cw) return null; // un chiffre coupé par le bord
    const gaps = gl.slice(1).map((q, i) => q[0] - gl[i][1]), sp = 5.2 * u * k, cut = [], lens = []; let run = 1; gaps.forEach((q, i) => { if (q > sp) { lens.push(run); cut.push(i); run = 1; } else run++; }); lens.push(run);
    // chaque chiffre est recopié au net, espacé : le moteur les lit bien mieux ainsi qu'en caractères fins et serrés
    const pad = 16, out = cv(gl.reduce((s, q) => s + q[1] - q[0] + 13, 0) + 2 * pad, ch + 2 * pad), o = out.getContext('2d', { willReadFrequently: true }), im = o.createImageData(out.width, out.height); im.data.fill(255); let at = pad;
    for (const [a, b] of gl) { for (let y = 0; y < ch; y++) for (let x = a; x < b; x++) { const v = 255 - Math.max(0, Math.min(1, (lum[y * cw + x] - bg) / (top - bg))) * 255, i = ((y + pad) * out.width + at + x - a) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; } at += b - a + 13; } o.putImageData(im, 0, 0);
    const e = await engine(), got = []; for (const s of [1, 1.5, .8, 1.25, .65]) { const t = cv(out.width * s, out.height * s), q = t.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, t.width, t.height); q.imageSmoothingQuality = 'high'; q.drawImage(out, 0, 0, t.width, t.height);
      const r = await alone(async () => { await e.setParameters({ tessedit_pageseg_mode: '7', preserve_interword_spaces: '0', user_defined_dpi: '150', tessedit_char_whitelist: '0123456789' }); try { return (await e.recognize(t)).data.text.replace(/\D/g, ''); } finally { await e.setParameters({ tessedit_char_whitelist: '' }); } }); got.push(r); if (got.filter(v => v === r).length > 1 && r.length === gl.length) break; }
    const v = got.find((t, i) => t.length === gl.length && got.indexOf(t) !== i), ok = lens.every((n, i) => i ? n === 3 : n <= 3) || lens.length === 1; digitsAt.last = { got, lens, n: gl.length };
    return v && ok && (v === '0' || v[0] !== '0') ? +v : null;
  }
  // ---- argent du personnage : au pied de l'inventaire, à gauche du symbole vert des kamas
  async function kamas(src, win) { // win : { x, y, u } de l'inventaire ; renvoie un nombre sûr, ou null
    const u = win.u, W = src.width, H = src.height, X = Math.max(0, Math.round(win.x + 868 * u)), w = Math.min(W - X, Math.round(40 * u)), Y = Math.max(0, Math.round(win.y + 690 * u)), h = Math.min(H - Y, Math.round(230 * u)); if (w < 12 || h < 20) return null;
    const d = src.getContext('2d', { willReadFrequently: true }).getImageData(X, Y, w, h).data, rows = []; // le symbole : vert vif, à peu près carré
    for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 1] > 170 && d[i + 1] - d[i + 2] > 70 && d[i] > 120 && d[i + 1] >= d[i]) n++; } rows.push(n > 3 * u ? 1 : 0); }
    let best = null; for (let y = 0; y < h; y++) if (rows[y]) { let e = y; while (e < h && (rows[e] || rows[e + 1] || rows[e + 2])) e++; if (e - y > 10 * u && e - y < 24 * u) best = [y, e]; y = e; } if (!best) return null;
    const cy = Y + (best[0] + best[1]) / 2, z = { x: Math.round(win.x + 690 * u), y: Math.round(cy - 13 * u), w: Math.round(183 * u), h: Math.round(26 * u) }; z.y = Math.max(0, z.y); if (z.y + z.h > H || z.x < 0) return null;
    const v = await digitsAt(src, z, u); kamas.last = digitsAt.last; return v;
  }
  // ---- panneau Caractéristiques. Positions pour une largeur de 462 px.
  const ROWS = { pa: 12, pm: 8, portee: 31, critique: 29, puissance: 32, invocation: 28, pods: 220, prospection: 25, tacle: 26, fuite: 59, retraitpa: 64, retraitpm: 50, esquivepa: 75, esquivepm: 39, initiative: 24, soins: 121, renvoi: 249 };
  const TABLE = { neutre: [49, 33, 34], terre: [48, 15, 63], feu: [61, 14, 37], eau: [27, 82, 17], air: [47, 60, 16], critiques: [38, 46, 0], poussee: [62, 70, 0], sorts: [93, 0, 0], armes: [41, 0, 0], distance: [71, 0, 108], melee: [40, 0, 65] };
  const near = (t, keys) => { let b = '', s = .69; for (const k of keys) { const v = k.length < 4 ? +(t === k) : sim(t, k, .7); if (v > s) { s = v; b = k; } } return b; };
  const nums = t => (digits(t.replace(/(\d)\s(?=\d{3}(\D|$))/g, '$1')).match(/-?\d+/g) || []).map(Number);
  // Chiffres de Dofus : comparés un à un à des modèles pris dans le jeu (plus sûr que la lecture de texte pour « 0 » ou « 5 » isolés).
  const DW = 12, DH = 18; let DIGITS = [[0, 0.702, "01368aa86310038cdccdc84017bdb88bdb723bdb6225adb46dc620016cd78db410004ad99da2000039daad92000028cbad82000028cbad82000028cbad92000028db9da2000039da8db410004bd96dc720026cd74bda6336adb517bdc99cdc72037cddddc84100268aa96310"],[0, 0.808, "0028abba7100027dedded61008dda77bdc802bea3114beb15dd600007ed38db200003cd6aea100001be9bd80000019ebbd80000009ebbd80000009ebbd8000001aeaae9100002be98eb200003cd76dd600006ed42beb3003aeb109dd9669dd80038dedded7200029cccc8100"],[1, 0.461, "124579974210469bcdc952108bdeffda62108bcddeda62105789adda621012469cda631000269cda631000269cda631001269cda631001269cda631001269cda631000269cda621000269cda621001369cda63102347addb7432579aceeca9867bddeefeddc97accccccccb9"],[1, 0.538, "01369aa72000259ceed93000aceeffd93000addcded930006888aed930000125add930000004add930000003ade930000003adea30000003adea300000039dea300000039dea300000039dd9300000039dd930000126aeeb5210579bdeedb975adeeeeeeeeda8bccccccccb8"],[2, 0.669, "1258aaa97411259cddddb84259ddcbccdb739cdb878acd959cb74347bea568742236aea523421137bea511211259cd831101258cda52101248bed73111147bdda4111137bdda6211126bdda63111259deb84322259dedb8766548ceedcbbbba79ceeddddddc979bbbbbbbba7"],[2, 0.663, "0279bbba850027cdedeeda309deca9acee92ceb73127ceb4ab720003bec524200003bec400000005cea30000002add710000016dec30000005beb70000004bdb52000014adc610000059dc71000004bdd830000039eed73111109dffdb877774cefffeeeeedabdddddddddc9"],[3, 0.62, "58aaaaaaaa756acccbceed95579999bdec73123347bdb620000259cb720000159cc841000139ded96310027ceeedb731028bbbbcdc8401577667ada6001111125dd9000000003bdb332000003bdb796210025cc9adb743359eb78bdca99bdc7347bdddddc84113589a986310"],[3, 0.642, "6aaaaaaaaa958deeeeeeeeb55888acefeb51111238cdb610000016bb610000014ab720000014add72000005aefeda610006bdddedb5200256558bdb6000000027cea000000004aeb0000000039eb441000004bebab7310038ce9bec96569cdb65adeeddedb51149cdddc9510"],[4, 0.802, "1111136997411111249cc951111248ceea5111136befea5111259effea511138cfeeea51136beededa51159ddccdda5138ceb8adda516bed969dea629efda9beec96affedcdffeda8deffffffffc6acdddeffeeb555667beec954122249eea623111138cd951311113699741"],[5, 0.631, "36abbbbbba9659ddcccccca66aeb878888757bd8322333328bc7312211009cc855542100addbaaaa84209cddcccdca5269a9889bdd9534643236aec8112100127cda000000015bdb110000015bdb663110127dd9ab853346aeb7adca889bdd847acddcddb841258bbbba7410"],[5, 0.65, "27bbbbbcbba63aeeedddddc75cec977888746dd9321111107dc6100000007dc7322110008eeb888753108deddcddda5149ba878ceea513321026bdda000000015bec0000000029ed0000000029ed341000015bfd9b621015adeabeca889bdeb66bdeeeeeda51149bccca8400"],[6, 0.69, "00026aa7200000049cb620000027cc720000015ada410000038cc953210015bdca98631028dedcccb8525aeedccded947ceb8557bec78dd831138cd9aca5100149dbac94100137cbac94100138cb9db610015ada8cd942248cc85adca879cda6259cdeddda520259bccb9620"],[7, 0.614, "8abbbbbbbba89ccccccccdda78888888acda223322359cc800000015bca600000037cc840000015adb420000138cd920000025bdb610000037cd840000016adb520000028cd931000014adb710000037cd941000015adc620000018dda41000014aeb720000025ab84100000"],[7, 0.621, "8bbbbaaaaaa8beeeeeeeeeeb7aaaaabcefea23222349cec700000016cd9400000018dd610000003beb400000017cd920000004bdb510000017dd820000003aeb510000027cd820000004adb510000006ce9200000028dd710000016bdb40000003aed710000014aca3000000"],[8, 0.682, "0258abba8520149cddcdd95138dda88add946bda52259db67cd720037cc77bd720027cc759ca6446aca516bdcaacdc7315beeddefb6227cdcbbcdc836ada64469cb69dc620025bc9bdb5100139daadc610024ada8dd953248cc85adda88acda6259cddddc9620248bccb9520"],[9, 0.713, "0259bccca631159cdcced9623adc9669cda56cd842249dd88dc510016ce99db300004bea9db410015cea8dc731137dd96ceb7558bec74adecaaceeb5169dddddeda30247999cec720011335bea510000026cd8300000038cb520000005bd9310000039db6200000138b84100"]].map(([d, a, h]) => ({ d, a, v: Float32Array.from(h, c => parseInt(c, 16) / 15) }));
  function glyphs(src, it) { // it : {r, lo, hi}
    const sc = Math.max(1, 48 / it.r.h), w = Math.round(it.r.w * sc), h = Math.round(it.r.h * sc), t = cv(w, h), q = t.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(src, it.r.x, it.r.y, it.r.w, it.r.h, 0, 0, w, h);
    const p = q.getImageData(0, 0, w, h).data, m = new Float32Array(w * h); let top = 0; for (let i = 0; i < w * h; i++) { m[i] = Math.max(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]); if (m[i] > top) top = m[i]; }
    if (top < it.lo + 18) return []; const hi = top, lo = it.base ?? 40; for (let i = 0; i < w * h; i++) m[i] = Math.max(0, Math.min(1, (m[i] - lo) / (hi - lo)));
    const lab = new Int32Array(w * h), out = []; let n = 0;
    for (let s = 0; s < w * h; s++) { if (lab[s] || m[s] < .5) continue; n++; let x0 = w, x1 = 0, y0 = h, y1 = 0, c = 0; const st = [s]; lab[s] = n;
      while (st.length) { const i = st.pop(), x = i % w, y = i / w | 0; c++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, k = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !lab[k] && m[k] >= .5) { lab[k] = n; st.push(k); } } }
      out.push({ x0, x1, y0, y1, c }); }
    const big = Math.max(0, ...out.map(g => g.y1 - g.y0)); if (big < h * .32) return [];
    return out.filter(g => g.y1 - g.y0 > big * .78 && (g.x1 - g.x0) < (g.y1 - g.y0) * 1.15).sort((p, q) => p.x0 - q.x0).map(g => {
      const v = new Float32Array(DW * DH), gw = g.x1 - g.x0 + 1, gh = g.y1 - g.y0 + 1; for (let y = 0; y < DH; y++) for (let x = 0; x < DW; x++) { let s = 0, k = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const X = Math.min(w - 1, g.x0 + (x + (a + .5) / 3) * gw / DW | 0), Y = Math.min(h - 1, g.y0 + (y + (b + .5) / 3) * gh / DH | 0); s += m[Y * w + X]; k++; } v[y * DW + x] = s / k; }
      return { v, a: gw / gh }; });
  }
  function digit(g) { let b = 9, d = null; for (const t of DIGITS) { let e = 0; for (let i = 0; i < g.v.length; i++) e += (g.v[i] - t.v[i]) ** 2; e = Math.sqrt(e / g.v.length) + Math.abs(g.a - t.a) * .7; if (e < b) { b = e; d = t.d; } } return b < .42 ? d : null; }
  function cells(src, list) { const out = {}; for (const it of list) { const g = glyphs(src, it).map(digit); if (g.length && g.length < 6 && g.every(d => d !== null)) out[it.id] = +g.join(''); } return out; }
  async function sheet(src, b) {
    const r = await sheetAt(src, b); if (r.ok) return r; const c = await byTitle(src, b); if (!c) return r; const q = await sheetAt(src, c); return q.ok ? q : r;
  }
  // Décor de la même couleur que le bandeau : on se cale sur le mot « Caractéristiques » lui-même (211 px de large, à 130 px du bord gauche).
  async function byTitle(src, b) {
    const std = src.height / 1440, x0 = Math.max(0, b.x), W = Math.min(b.w, src.width - x0), H = 46 * std, last = Math.max(0, Math.min(b.h, 260 * std) - 38 * std), tops = []; for (let k = 0; k <= last + 1; k += 20 * std) tops.push(b.y - 4 * std + k); if (last > 1) tops.push(b.y + last - 4 * std);
    for (const mode of [11, 6]) for (const y of tops) for (const l of await lines(src, { x: x0, y: Math.max(0, y), w: W, h: H }, Math.max(1.5, Math.min(4, 96 / H)), mode)) for (const w of l.words) { // bande par bande : le titre blanc se perd dans une zone trop haute
      if (sim(flat(w.text), 'caracteristiques', .7) < .75) continue; let u = (w.bbox.x1 - w.bbox.x0) / 211; if (Math.abs(u / std - 1) < .04) u = std;
      const x = Math.round(w.bbox.x0 - 130 * u), mid = Math.round((w.bbox.y0 + w.bbox.y1) / 2), X = Math.round(x + 360 * u), n = Math.round(40 * u); let top = mid - 20 * u;
      if (X + 40 * u < src.width && mid + n < src.height) { const k = Math.max(1, Math.round(40 * u)), p = src.getContext('2d', { willReadFrequently: true }).getImageData(X, mid, k, n).data; for (let j = 0; j < n; j++) { let d = 0; for (let i = 0; i < k; i++) d += p[(j * k + i) * 4] < 95; if (d > k * .8) { top = mid + j - 38 * u; break; } } } // bas du bandeau rouge, exact
      return { x, y: Math.round(top), w: 462 * u, h: 38 * u };
    }
    return null;
  }
  async function sheetAt(src, b) {
    const u = b.w / 462, R = (x, y, w, h) => ({ x: b.x + x * u, y: b.y + y * u, w: w * u, h: h * u }), sc = Math.max(1.5, Math.min(4, 2.6 / u)), out = { st: {}, name: '', level: 0 };
    const head = await lines(src, R(108, 46, 270, 48), sc, 6);
    for (const l of head) { const m = l.text.match(/n[il1]veau\s*(\S{1,3})/i); if (m) { const n = +digits(m[1]).replace(/\D/g, ''); if (n >= 1 && n <= 200) out.level = n; } else if (!out.name) out.name = l.text.replace(/[^\p{L}\p{N}\-' ]/gu, '').trim(); }
    const L = [], add = (id, x, y, w, hex) => L.push({ id, r: R(x, y - (hex ? 10 : 9), w, hex ? 20 : 18), lo: hex ? 120 : 52, base: hex ? 110 : 40 });
    if (!out.level) add('niv', 167, 82, 27); [['pv', 203], [45, 298], [13, 394], [22, 489], [36, 585], [10, 680]].forEach(([k, y]) => add(k, 18, y, 50, true));
    const Y = [126, 151, 177, 231, 286, 311, 337, 362, 388]; [12, 8, 31, 220, 26, 64, 50, 24, 249].forEach((k, i) => add(k, 217, Y[i], 49)); [29, 32, 28, 25, 59, 75, 39, 121].forEach((k, i) => add(k, 401, Y[i], 43));
    Object.values(TABLE).forEach(([d, r, p], i) => { const y = 460 + 25.5 * i; add(d, 271, y, i > 6 ? 32 : 44); if (r) add(r, 346, y, 34); if (p) add(p, 396, y, 32); });
    const got = cells(src, L); if (got.niv >= 1 && got.niv <= 200) out.level = got.niv; delete got.niv;
    // les libellés confirment que c'est bien cette disposition (l'autre onglet du panneau est différent)
    let seen = 0; for (const l of await lines(src, R(127, 113, 141, 288), sc, 6)) { const m = l.text.match(/^\W*([^\d]+)/); if (m && near(flat(m[1].replace(/\s\S?$/, '')), Object.keys(ROWS))) seen++; }
    out.ok = seen >= 4 && Object.keys(got).length >= L.length * .7; if (out.ok) out.st = got; // des libellés sans leurs nombres : panneau mal calé
    return out;
  }
  // ---- panneau Métiers (largeur de référence : 1080)
  async function jobs(src, b, names) {
    const u = b.w / 1080, h = Math.min(src.height - b.y, 850 * u), sc = Math.max(1.4, Math.min(4, 1.9 / u)), out = {}, idx = names.map(n => [n, flat(n)]);
    for (const l of await lines(src, { x: b.x + 78 * u, y: b.y + 92 * u, w: 186 * u, h: h - 92 * u }, sc, 6)) {
      let best = null, s = .74; for (const w of new Set([flat(l.text), ...l.text.split(/\s+/).map(flat)])) for (const [n, f] of idx) { const v = sim(w, f, .7); if (v > s) { s = v; best = n; } }
      if (!best) continue; const y = (l.bbox.y0 + l.bbox.y1) / 2 + 9 * u; if (y + 12 * u > b.y + h - 6 * u) continue;
      const got = cells(src, [{ id: 'n', r: { x: b.x + 418 * u, y: y - 12 * u, w: 44 * u, h: 24 * u }, lo: 110, base: 70 }]); if (got.n >= 1 && got.n <= 200) out[best] = got.n;
    }
    return out;
  }
  // ---- panneau Quêtes (largeur de référence : 1296)
  const questIndex = list => list.map(q => ({ i: q[0], l: q[3], f: flat(q[1]) })); // [id, nom, zone, niveau]
  async function quests(src, b, idx) {
    const u = b.w / 1296, g = src.getContext('2d', { willReadFrequently: true }), tx = Math.round(b.x + 4 * u), ty = Math.round(b.y + 46 * u), tw = Math.round(540 * u), th = Math.round(26 * u), p = g.getImageData(tx, ty, tw, th).data;
    let x0 = tw, x1 = -1; for (let i = 0; i < tw * th; i++) { const r = p[i * 4], v = p[i * 4 + 1], c = p[i * 4 + 2]; if (v > 130 && v - c > 60 && v > r + 8) { const x = i % tw; if (x < x0) x0 = x; if (x > x1) x1 = x; } }
    const out = { tab: '', total: null, ids: [], miss: [], rows: 0 }; if (x1 < 0) return out; // l'onglet ouvert est écrit en vert
    const t = (await lines(src, { x: tx + x0 - 8 * u, y: ty, w: x1 - x0 + 16 * u, h: th }, Math.max(2, 2.6 / u), 7)).map(l => l.text).join(' '), n = t.match(/[(\[{]\s*([\dOoIl|SB]+)/), f = flat(t);
    out.tab = /termin/.test(f) ? 'fin' : /cours|encou/.test(f) ? 'cur' : /masqu/.test(f) ? 'mas' : ''; if (n) out.total = +digits(n[1]); if (!out.tab || out.tab === 'mas') return out;
    const bottom = Math.min(src.height, b.y + 834 * u), ls = await lines(src, { x: b.x + 48 * u, y: b.y + 176 * u, w: 452 * u, h: bottom - b.y - 176 * u }, Math.max(1.4, Math.min(4, 1.9 / u)), 6);
    const rows = ls.map(l => { const m = l.text.match(/\bn[il1]v\.?\s*([\dOoIl|SB]{1,3})\W*$/i); return { y0: l.bbox.y0, y1: l.bbox.y1, x0: l.bbox.x0, l: m ? +digits(m[1]) : 0, t: (m ? l.text.slice(0, m.index) : l.text).trim() }; });
    const seen = new Set(), find = (txt, lv) => { const f = flat(txt); let b = null, s = 0; if (f.length < 4) return null; for (const q of idx) { if (Math.abs(q.f.length - f.length) > f.length * .2) continue; const v = sim(f, q.f, .78) + (lv && q.l === lv ? .04 : 0); if (v > s && v >= .8) { s = v; b = q; } } return b && { q: b, s }; };
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]; if (/[(\[]\s*\d+\s*[)\]]?\W*$/.test(r.t) && !r.l) continue; // nom de zone
      const c = [], add = (k, txt, lv) => { const h = find(txt, lv); if (h) c.push({ ...h, k }); };
      add(1, r.t, r.l); for (let k = 1; k <= 2 && rows[i + k] && rows[i + k].y0 - rows[i + k - 1].y1 < 9 * u + 4; k++) add(k + 1, rows.slice(i, i + k + 1).map(z => z.t).join(' '), rows.slice(i, i + k + 1).reduce((a, z) => a || z.l, 0));
      c.sort((p, q) => q.s - p.s); if (c[0]) { out.rows++; for (const q of idx) if (q.f === c[0].q.f && !seen.has(q.i)) { seen.add(q.i); if (q.i === c[0].q.i) out.ids.push(q.i); } i += c[0].k - 1; } else if (r.l) { out.rows++; out.miss.push(r.t); }
    }
    return out;
  }
  // ---- panneau Mon profil (largeur de référence : 468)
  async function profile(src, b) {
    const u = b.w / 468, sc = Math.max(1.6, Math.min(5, 2.8 / u)), R = (x, y, w, h) => ({ x: b.x + x * u, y: b.y + y * u, w: w * u, h: h * u }), out = { name: '', level: 0, cls: '', points: null };
    const nm = await lines(src, R(110, 118, 250, 32), sc, 7), lv = await lines(src, R(110, 148, 250, 22), sc, 7), pt = cells(src, [{ id: 'p', r: R(20, 290, 78, 22), lo: 110, base: 80 }]);
    out.name = (nm[0]?.text || '').replace(/[^\p{L}\p{N}\-' ]/gu, '').trim(); const m = (lv[0]?.text || '').match(/n[il1]v\.?\s*([\dOoIl|SB]{1,3})\b\W*(.*)$/i);
    if (m) { const n = +digits(m[1]); if (n >= 1 && n <= 200) out.level = n; const w = m[2].match(/[\p{L}'\-]{4,}/u); if (w) out.cls = w[0][0].toUpperCase() + w[0].slice(1).toLowerCase(); } if (pt.p !== undefined) out.points = pt.p; return out;
  }
  // ---- quêtes suivies : le panneau est repéré par son titre, où qu'il soit
  const FW = 121, FH = 17, FOLLOW = Float32Array.from('333333333333333333333333335433333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333338fe6333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333335b57c3333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333337bca63333993333793369999993aaaaaaa83aaaaaa93338bb94333333349bb73339933337933aaaaa3aa433336aa3aaaaa33aaaaaa63349bb8333333bffdffa333cd33338f436fffffd3beeffee93afeeee933bfdcfe4333334efcdfb33cd33338f43befee36f93333af53defeb33dfeeee633dfcdfc3333af9333af833cd33338f436f633333333eb3333af3333335f8336d4333339f5339a33cd33338f4334f8333de3333ec3338f4333db3333338f5338b3333fb33333dd33cd33338f436f633333333eb3333af3333335f83333333333af4333333cd33338f4334f83339f6337f83338f4333db3333339f533333336f7333339f43cd33338f436f999943333eb3333af999a333dfb8433333336fea63333cd33338f4334f83334fb33bf33338f4333dc9998335ffa7333337f6333338f53cd33338f436fffff43333eb3333affffc3335bfff933333337dffe633cd33338f4334f83333bf43fa33338f4333dffff93336dffe73335f833a83af43cd33338f436f633333333eb3333af33333333336cf73333333348fe33cd33338f4334f833336f88f533338f4333db33333333347ef3333ed33cf6fc33af4333bf336f633333333eb3333af333333393334f833333663338f43af5333bf3334f833333edcd333338f4333db333333673337f53337fc65eff6336fd65afa336f666663333eb3333af666653bf9438f633333ee634ce336fd65afa3355f8533339ff8333358f5533db666643df734bf333338fffffb33337efffa3336fffffd3333eb3333afffff933cffffa3333336effff73337efffa333bffff33334ff33333ffffb33dfffff635dffff733333337879f833333674333346666663333663333666666533358853333333337874333333674333366666333336633333666663366666643336874333333333333c53333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333333', c => parseInt(c, 16));
  function followBox(src, us) { // us : échelles à essayer
    for (const u of us) {
      const q = findWord(src, u, FW, FH, FOLLOW, 100, .74, 1)[0]; if (!q) continue;
      // Le titre est centré : on part de la largeur habituelle, puis on suit le fond gris, uni sur chaque ligne, jusqu'aux bords réels.
      const c = q.x + 61 * u, y0 = Math.max(0, Math.round(q.y - 2 * u)), h = Math.min(src.height - y0, Math.round(74 * u)), W = src.width, p = src.getContext('2d', { willReadFrequently: true }).getImageData(0, y0, W, h).data, ref = rows(p, W, h, Math.round(c - 160 * u), Math.round(c + 150 * u));
      const inside = x => { x = Math.round(x); if (x < 0 || x >= W) return false; let n = 0; for (let k = 0; k < h; k++) { const j = (k * W + x) * 4; if (Math.abs(p[j] - ref[k][0]) + Math.abs(p[j + 1] - ref[k][1]) + Math.abs(p[j + 2] - ref[k][2]) < 21) n++; } return n > h * .8; };
      const edge = d => { let last = 0, miss = 0; for (let k = 100; k < 330; k++) { if (inside(c + d * k * u)) { last = k; miss = 0; } else if (last && ++miss > 4 || !last && k > 175) break; } return last; };
      let l = edge(-1), r = edge(1); if (l < 130 || l > 320) l = 169; if (r < 130 || r > 320) r = l; if (Math.abs(l - r) > 14 && c + r * u < W - 4) l = r = Math.abs(l - 169) < Math.abs(r - 169) ? l : r;
      const x0 = Math.max(0, Math.round(c - l * u)), x1 = Math.min(W, Math.round(c + r * u)); return { u, x: x0, y: q.y + 20 * u, w: x1 - x0, r: q.r };
    }
    return null;
  }
  // Couleur dominante (médiane) de chaque ligne entre deux colonnes, et part de la ligne qui la suit
  function rows(p, W, h, a, b) { const out = [], n = []; a = Math.max(0, a); b = Math.min(W, b); for (let k = 0; k < h; k++) { const m = [0, 1, 2].map(o => { n.length = 0; for (let x = a; x < b; x += 3) n.push(p[(k * W + x) * 4 + o]); n.sort((q, w) => q - w); return n[n.length >> 1]; }); let c = 0, t = 0; for (let x = a; x < b; x += 3) { const j = (k * W + x) * 4; t++; if (Math.abs(p[j] - m[0]) + Math.abs(p[j + 1] - m[1]) + Math.abs(p[j + 2] - m[2]) < 21) c++; } out.push([...m, c / t]); } return out; }
  // Bas du panneau : tant que les lignes sont unies, grises et sombres
  function bottomOf(src, b) {
    const x = Math.max(0, Math.round(b.x + 3 * b.u)), y = Math.round(b.y), w = Math.min(src.width - x, Math.round(b.w - 6 * b.u)), h = src.height - y; if (h < 5 || w < 20) return b.y; const l = rows(src.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data, w, h, 0, w); let miss = 0, last = 0;
    for (let i = 0; i < h; i++) { const [r, g, v, c] = l[i], hi = Math.max(r, g, v); if (hi < 92 && hi > 14 && hi - Math.min(r, g, v) < 16 && c > .3) { last = i; miss = 0; } else if (++miss > 22 * b.u) break; } return y + last;
  }
  // Rangées du panneau, regroupées par quête : [{id, name, goals:[{text, n}]}]
  async function follow(src, b, idx, G) {
    const u = b.u, y1 = bottomOf(src, b); if (y1 - b.y < 30 * u) return [];
    const ls = (await lines(src, { x: b.x + 8 * u, y: b.y, w: b.w - 14 * u, h: y1 - b.y }, Math.max(1.4, Math.min(4, 2.2 / u)), 6)).map(l => ({ t: l.text, y0: l.bbox.y0, y1: l.bbox.y1 }));
    const name = t => { const f = flat(t); if (f.length < 4) return null; let b = null, s = .8; for (const q of idx) { if (Math.abs(q.f.length - f.length) > f.length * .2 + 1) continue; const v = sim(f, q.f, .78); if (v > s) { s = v; b = q; } } return b && { q: b, s }; };
    const out = []; for (let i = 0; i < ls.length; i++) {
      const a = name(ls[i].t), c = ls[i + 1] && name(ls[i].t + ' ' + ls[i + 1].t), d = ls[i + 2] && name(ls[i].t + ls[i + 1].t + ls[i + 2].t), w = [[a, 1], [c, 2], [d, 3]].filter(z => z[0]).sort((p, q) => q[0].s - p[0].s)[0];
      if (w) { out.push({ ids: idx.filter(q => q.f === w[0].q.f).map(q => q.i), ls: [] }); i += w[1] - 1; } else if (out.length) out[out.length - 1].ls.push(ls[i]);
    }
    for (const q of out) { // chaque objectif lu est rapproché de ceux de la quête
      let best = null; const clean = t => flat(t.replace(/[(\[]\s*\d+\s*\/\s*\d+\s*[)\]]?/g, ' '));
      for (const id of q.ids) { const goals = G.Q.get(id).s.flat().map((o, n) => ({ n, f: clean(o[0]) })), got = []; let sc = 0;
        for (let i = 0; i < q.ls.length; i++) { let m = null; for (let k = 1; k <= 4 && i + k <= q.ls.length; k++) { const raw = q.ls.slice(i, i + k).map(l => l.t).join(' '), f = clean(raw); for (const cut of [0, 1, 2]) { const h = f.slice(cut); if (h.length < 5) continue; for (const g of goals) { if (Math.abs(g.f.length - h.length) > g.f.length * .25 + 1) continue; const v = sim(h, g.f, .7) - cut * .004; if (v > .74 && (!m || v > m.v)) m = { v, n: g.n, k, raw }; } } }
          if (m) { const c = m.raw.match(/(\d+)\s*\/\s*(\d+)/); if (!got.some(g => g.n === m.n)) got.push({ n: m.n, c: c ? c[1] + '/' + c[2] : '' }); sc += m.v; i += m.k - 1; } }
        if (!best || sc > best.sc) best = { sc, id, got }; }
      q.id = best.id; q.goals = best.got; q.name = G.Q.get(best.id).n; q.raw = q.ls.map(l => l.t).join(' ').replace(/^[^\p{L}]+/u, ''); delete q.ls; delete q.ids;
    }
    return out;
  }
  // ---- position : texte blanc cerné de noir, posé sur le décor. On ne garde que les formes blanches bien cernées.
  function whiteText(src, r, scale) {
    const c = cv(r.w * scale, r.h * scale), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    const W = c.width, H = c.height, im = g.getImageData(0, 0, W, H), p = im.data, on = new Uint8Array(W * H), lab = new Int32Array(W * H); for (let i = 0; i < W * H; i++) { const a = p[i * 4], b = p[i * 4 + 1], d = p[i * 4 + 2], mn = Math.min(a, b, d); on[i] = mn > 178 && Math.max(a, b, d) - mn < 46 ? 1 : 0; }
    const keep = [0], st = [], box = []; let n = 0; const ring = [1.2, 2, 2.8].map(k => Math.round(k * scale)).flatMap(k => [[-k, 0], [k, 0], [0, -k], [0, k]]);
    for (let s = 0; s < W * H; s++) { if (!on[s] || lab[s]) continue; n++; let x0 = W, x1 = 0, y0 = H, y1 = 0, a = 0, dk = 0, t = 0; st.push(s); lab[s] = n;
      while (st.length) { const i = st.pop(), x = i % W, y = i / W | 0; a++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; let edge = 0; for (const [q, w] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const X = x + q, Y = y + w; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (on[j]) { if (!lab[j]) { lab[j] = n; st.push(j); } } else edge = 1; }
        if (edge) { t++; let mn = 255; for (const [q, w] of ring) { const X = x + q, Y = y + w; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = (Y * W + X) * 4; mn = Math.min(mn, .3 * p[j] + .59 * p[j + 1] + .11 * p[j + 2]); } if (mn < 160) dk++; } }
      box.push({ n, x0, x1, y0, y1, a }); keep.push(a >= 3 * scale && y1 - y0 < r.h * scale * .92 && dk / t > .62 ? 1 : 0); }
    let sig = 0, cnt = 0; for (let i = 0; i < W * H; i++) { const v = keep[lab[i]] ? 0 : 255; p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; if (!v) { cnt++; sig = (sig * 31 + i) | 0; } } g.putImageData(im, 0, 0); return { c, sig, cnt, W, H, lab, box: box.filter(b => keep[b.n]).sort((p, q) => p.x0 - q.x0) };
  }
  // Un chiffre du texte de position : forme ramenée à une grille, plus le nombre de trous
  function shape(t, b) {
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1, v = []; for (let y = 0; y < 14; y++) for (let x = 0; x < 10; x++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += t.lab[(b.y0 + ((y + (j + .5) / 4) * h / 14 | 0)) * t.W + b.x0 + ((x + (i + .5) / 4) * w / 10 | 0)] === b.n ? 1 : 0; v.push(s / 16); }
    const W = w + 2, H = h + 2, m = new Uint8Array(W * H), st = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t.lab[(b.y0 + y) * t.W + b.x0 + x] === b.n) m[(y + 1) * W + x + 1] = 1;
    let holes = -1; for (let s = 0; s < W * H; s++) { if (m[s]) continue; let a = 0; m[s] = 2; st.push(s); while (st.length) { const i = st.pop(), x = i % W; a++; for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < W * H && !m[k]) { m[k] = 2; st.push(k); } } if (holes < 0 || a > w * h * .02) holes++; }
    return { v, a: w / h, o: holes };
  }
  const POS = [["0",0.787,1,"002cffa20008fffffe503ffebbfff1afe3004ff8bfb0000efbcf80000afeff800008ffff800008ffcfa0000affbfb0000efc9fe3005ff83fff9bfff108fffffe500049ee9200"],["1",0.378,0,"488888bbedfffffffffffffffffff90008fffff80000fffff80000fffff80000fffff80000fffff80000fffff80000fffff80000fffff80000fffff80000fffff800008effc6"],["5",0.739,0,"0ffffffff60ffffffff80ffb6688620ff80000000ff80000000ffdbba7100fffffffd2024444dffa0000001ffe0000000fff2430002ffecffb88eff9ffffffffc248beffa800"],["5",0.717,0,"8ffffffff48ffffffff68ffb5588708ff40000008ff80000008ffebbb8108fffffffd2010025dffe0000000dff0000000bff8420003effdffb88fffbffffffffc248befea800"],["1",0.378,0,"488888bcfdffffffffffffffffffff00089fffff00004fffff00004fffff00004fffff00004fffff00004fffff00004fffff00004fffff00004fffff00004fffff00002affe9"],["9",0.766,1,"00afffb4005dffffff70dffcbbfff5ffa0003ffdff80000affff800008ffaffbbbbeff1cffffefff00000008ff0000000afe0420003ffa6ffd8afff25ffffffe3002aefb8200"],["0",0.787,1,"002bffb20005effffe702fffbbeff28ff6003ff89ff0000cfcefb00008ffffb00008ffffb00008ffefb0000aff9fe0000cfd7ff6004ff82fff99fff305efffff800049dea400"],["1",0.378,0,"4888889befffffffffffdfffffffff00049fffff00000bffff00000bffff00000bffff00000bffff00000bffff00000bffff00000bffff00000bffff00002dffff000008fffd"],["5",0.717,0,"8ffffffff48ffffffff68ffb5688708ff40000008ff80000008ffebbb8108fffffffd2024045dffe0000000dff0000000bff8420003effeffb88fffbffffffffc248befea800"],["9",0.766,1,"00affeb4004dffffff70dffcbbfff5ffa0003efcff800009ffff800008ffaffbbbbeff1bffffdfff00000008ff0000000afe0420003ffa6ffd8afff25ffffffe3002aefb8200"],["0",0.787,1,"002befb20005effffe702fffbbeff28ff6003ff89fe0000cfcefb00008ffffb00008ffffb00008ffefb0000aff9fe0000cfd7ff6003ff82fff99fff305efffff800049de9400"],["7",0.771,0,"dffffffffefffffffffffffffffffd684445fff9000005fff400000affe000006fff800000affe000001eff9000007fff500000affd000001fffa000006fff600000affe0000"],["2",0.75,0,"16cffffc508ffffffff6bfffffffff9a8446dfff0000008fff000000bfff000005fffa00003effd20005dffd30007fff71002afff94447efffffffffffffffffffeffffffffe"],["3",0.755,0,"29cffffb30afffffffe2bffffffff7998445effa000000dff6002abbfff1004fffffd1004ffffffa000445afff1000004fff9fb957dfffcffffffffbcfffffffd229bcdbb820"],["3",0.792,0,"29cffffb30afffffffc0bffffffff6998445fff8000000fff400188cffd0004fffff80004ffffff7001889effb0000008ffe6a8514cffbbffffffffadfffffffe32dfffffb20"],["6",0.896,1,"005dffff7004fffffff50dfffffff66fff748ed18ff6000120dff5488400ffffffffa0fffffcfff7fffd51affbcff7004fff8ffe648ffe3ffffffff808ffffffe2008efffe30"],["3",0.813,0,"08dffffb204fffffffc04ffffffff43a8445dff4000000bff40019abffb0004fffff80004ffffff6001888dffc0000008fff2c8513bffd8ffffffff8dfffffffd12bfffffb20"],["4",0.745,1,"00000aff6000007fff800001cfff800008f9ff80001fe2ff8001df50ff8009fb00ff802ef300ff80af9001ff80fffffffffeefffffffff144445ffa3000000ff80000000ef60"],["8",0.686,2,"02aeffc8103effffffb1aff913dff7dff4006ff8bff5008ff84efc45efc205ffffff4019ffcdff81cfe6008ff9ff80004fffff90004fffeff922aff95fffffffe304aeffd810"],["4",0.729,1,"000006ee3000003dff400000dfff400006ffff40004ee8ff4000df80ff4006fe00ff405ee400ff40cfd544ff72fffffffffe68888affa6000000ff40000000ff40000000be30"],["8",0.608,2,"027dffc6000effffffb08ff924aff6bff0004ffbbff1004ff82efc55cfd20bffffff804dffddffc1eff3006ffbfff0000ffffff0001fffeff8228ffb3fffffffe103adffd820"],["4",0.815,1,"00006fff300002ffff400008ffff40001fffff4000afb8ff4005fe18ff400cf808ff404fe208ff40df6008ff40ffcbbeffc9ffffffffff8bbbbeffc9000008ff40000007ff30"],["8",0.759,2,"018dffea301dfffffff47fff75dffb8ff8008ffe7ffa008ffa1cffa8efe301efffff201cffdbffe38ffa106ffdeff8000fffeff8001fff9ffe74cffd2efffffff6028dffea30"]].map(([d, a, o, h]) => ({ d, a, o, v: [...h].map(c => parseInt(c, 16) / 15) }));
  function posDigit(t, b) { const g = shape(t, b); let r = []; for (const p of POS) { let e = 0; for (let i = 0; i < 140; i++) e += (g.v[i] - p.v[i]) ** 2; r.push([Math.sqrt(e / 140) + Math.abs(g.a - p.a) * .6 + (g.o === p.o ? 0 : .12), p.d]); } r.sort((p, q) => p[0] - q[0]); const n = r.find(q => q[1] !== r[0][1]); return r[0][0] < .42 && n[0] - r[0][0] > .015 ? r[0][1] : null; }
  // Le tiret est fin et peut disparaître à petite échelle : l'écart avant le chiffre le trahit, et doit confirmer celui qu'on voit.
  function coords(t, k, x0) { // k : hauteur d'un chiffre ; x0 : début normal du texte, en points de l'image agrandie
    const tall = b => b.y1 - b.y0 > k * .72, l = t.box.filter(b => b.y1 - b.y0 < k * 1.35 && b.a > k * k * .004), f = l.findIndex(tall); if (f < 0) return null; const mid = (l[f].y0 + l[f].y1) / 2;
    const dash = b => { const w = b.x1 - b.x0, h = b.y1 - b.y0; return h < k * .34 && w > h * 1.4 && w > k * .2 && Math.abs((b.y0 + b.y1) / 2 - mid) < k * .32; };
    let i = f, from = x0; const num = (lo, hi) => { const seen = l[i - 1] && dash(l[i - 1]), gap = (l[i].x0 - from) / k, neg = gap > hi || (gap > lo && seen); if (seen && !neg || gap > 1.6 || gap < -.4) return null; let d = '', last = null; for (; l[i] && tall(l[i]) && d.length < 3 && (!last || l[i].x0 - last.x1 < k * .42); i++) { const c = posDigit(t, l[i]); if (c === null) return null; d += c; last = l[i]; } from = last.x1; return neg ? -d : +d; };
    const x = num(.25, .42); if (x === null) return null; let sep = null; if (!l[i]) return null; if (l[i].x0 - from < k * .45) while (l[i] && !tall(l[i])) { if (!sep && (l[i].y0 + l[i].y1) / 2 > mid + k * .22) sep = l[i]; i++; } else while (l[i] && dash(l[i])) i++; // virgule effacée à petite échelle : sa place reste
    if (!l[i] || !tall(l[i])) return null; from = sep ? sep.x1 : from + k * .5; const y = num(.75, .95); if (y === null) return null; const e = l[i]; return e && (tall(e) || e.x0 - from > k * .95 || e.x0 - from < k * .28) ? null : [x, y]; // un trou avant la puce : il manque un chiffre
  }
  async function where(src, u, dx = 0, dy = 0, last) { // src peut être un morceau d'écran décalé de (dx, dy)
    const R = (y, h, w) => ({ x: Math.max(0, 2 * u - dx), y: y * u - dy, w: w * u, h: h * u }), s = Math.max(2, 3 / u), a = whiteText(src, R(76, 32, 330), s), p = coords(a, 17 * u * s, (8 * u - R(76, 32, 330).x) * s), b = whiteText(src, R(44, 32, 760), s);
    let zone = last?.zone || ''; if (!last || last.zs !== b.cnt) { const w = await engine(); zone = ((await alone(async () => { await w.setParameters({ tessedit_pageseg_mode: '7', user_defined_dpi: '150' }); return w.recognize(b.c, {}, { text: true }); })).data.text || '').trim(); }
    let guess = null; if (!p && a.cnt > 40) { const w = await engine(); const m = ((await alone(async () => { await w.setParameters({ tessedit_pageseg_mode: '7', user_defined_dpi: '150' }); return w.recognize(a.c, {}, { text: true }); })).data.text || '').trim().replace(/[—–_~]/g, '-').replace(/[oO](?=[\s,.-]|$)/g, '0').match(/^\W?(-?\s?\d{1,3})\s*[,.;]\s*(-?\s?\d{1,3})(?!\d)/); if (m) guess = [+m[1].replace(/\s/g, ''), +m[2].replace(/\s/g, '')]; }
    return { ok: !!p, x: p ? p[0] : 0, y: p ? p[1] : 0, guess, zone, zs: b.cnt };
  }
  return { digitsAt, kamas, followBox, follow, bottomOf, where, whiteText, shape, coords, tips, jobs, quests, questIndex, profile, title, sheet, glyphs, setDigits: d => DIGITS = d, statLine, index, read, image, all, panels, lines, engine, flat, sim };
});
