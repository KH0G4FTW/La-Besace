/* La Besace : cherche le meilleur équipement pour un niveau et des éléments, panoplies comprises. */
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./core.js')); else root.Opti = make(root.Core); })(this, function (C) {
  const DIM = [12, 8, 31, 28, 9, 10, 45, 13, 22, 36, 32, 29, 30, 49, 48, 61, 27, 47, 38, 62, 93, 71, 40, 41, 121, 34, 63, 37, 17, 16, 33, 15, 14, 82, 60, 46, 70, 65, 108, 24, 25, 26, 59, 75, 39, 64, 50, 249, 220, 106, 112], AT = {}; DIM.forEach((k, i) => AT[k] = i); const N = DIM.length;
  const ELEM = { terre: [45, 48], feu: [13, 61], eau: [22, 27], air: [36, 47] }, NAME = { terre: 'Terre', feu: 'Feu', eau: 'Eau', air: 'Air' };
  const SLOTS = ['chapeau', 'cape', 'amulette', 'anneau1', 'anneau2', 'ceinture', 'bottes', 'arme', 'bouclier', 'familier', 'dofus1', 'dofus2', 'dofus3', 'dofus4', 'dofus5', 'dofus6'], KIND = SLOTS.map(s => s.replace(/\d$/, ''));
  const STYLE = { degats: ['Dégâts', 1, .3], equilibre: ['Équilibré', 1, .75], tank: ['Résistant', .55, 1] };
  // points de caractéristique : 5 par niveau, 1 point pour 1 jusqu'à 100, puis 2, 3 et 4
  const invest = p => { let s = 0; for (const c of [1, 2, 3]) { const u = Math.min(100, Math.floor(p / c)); s += u; p -= u * c; if (u < 100) return s; } return s + Math.floor(p / 4); };
  function vec(l) { const v = new Float64Array(N); for (const [k, x] of l) if (AT[k] !== undefined) v[AT[k]] += x; return v; }

  // « (Force > 99 et PA < 12) ou … » → fonction du total ; null si la condition ne dépend pas de l'équipement
  const NAMES = { force: 45, intelligence: 13, chance: 22, agilite: 36, vitalite: 9, sagesse: 10, pa: 12, pm: 8 };
  function cond(txt, level) {
    let i = 0; const s = txt, ws = () => { while (s[i] === ' ') i++; };
    const atom = () => { ws(); if (s[i] === '(') { i++; const r = expr(); ws(); i++; return r; } const m = /^(.+?)\s*(!=|<|>|=)\s*(-?\d+)/.exec(s.slice(i)); if (!m) { i = s.length; return () => false; } i += m[0].length; const n = C.norm(m[1]), v = +m[3], op = m[2], cmp = x => op === '<' ? x < v : op === '>' ? x > v : op === '=' ? x === v : x !== v;
      if (NAMES[n] !== undefined) { const k = AT[NAMES[n]]; return t => cmp(t.v[k]); } if (n === 'bonus de panoplies') return t => cmp(t.pk); if (n.startsWith('etre niveau')) return () => cmp(level); if (n === 'etre abonne' || n === 'kamas') return () => true; return () => false; };
    const expr = () => { let a = atom(); for (;;) { ws(); const m = /^(et|ou)\s/.exec(s.slice(i)); if (!m) return a; i += 3; const l = a, r = atom(); a = m[1] === 'et' ? t => l(t) && r(t) : t => l(t) || r(t); } };
    return expr();
  }

  /* ---------- classe : meilleur tour possible pour un nombre de PA et de points d'invocation, avec les vrais dégâts des sorts ---------- */
  const LET = { terre: 't', feu: 'f', eau: 'e', air: 'a' }, LAST = 3, ALIVE = .8; // une invocation est payée une fois et compte pour 3 tours, en tapant 4 fois sur 5
  const at = (l, L) => { let b = null; for (const x of l) if (x[0] <= L) b = x; return b; };
  function kit(K, L, el, own) {
    const refs = [[1, 1, 1], [1.35, .5, .4], [.7, 1.5, 1.6]].map(([s, f, c]) => ({ st: (own + 2.8 * L) * s, fl: .42 * L * f, cc: (.05 + .0018 * L) * c, dc: .2 * L * c }));
    const coef = (h, c0, E) => { const o = { A: 0, B: 0, N: 0, K: 0, C: 0, tr: 0 }; for (const [e, a, c, n, t] of h) { if (e !== E && e !== 'm' && !(e === 'n' && E === 't')) continue; const q = c0 / 100; o.A += a + q * (c - a); o.B += c0 ? c - a : 0; o.N += n; o.K += n * q; o.C += c0 ? n : 0; o.tr ||= t; } return o; };
    const val = (o, R, r = 1, base = 0) => { const P = 1 + (base + r * R.st) / 100, C = r * R.cc; return (o.A + C * o.B) * P + o.N * r * R.fl + (o.K + C * o.C) * r * R.dc; };
    // meilleur enchaînement pour chaque nombre de PA ; un sort et sa variante s'excluent
    const chain = (list, max, R, r, base) => { const by = new Map(); list.forEach(x => by.has(x.p) ? by.get(x.p).push(x) : by.set(x.p, [x])); let T = Array.from({ length: max + 1 }, () => ({ v: 0, l: [] })); for (const g of by.values()) { const N = T.slice(); for (const x of g) { const w = val(x.o, R, r, base) / x.cd; for (let k = 1; k <= x.lim && k * x.ap <= max; k++) for (let a = k * x.ap; a <= max; a++) { const q = T[a - k * x.ap], v = q.v + k * w; if (v > N[a].v + 1e-9) N[a] = { v, l: [...q.l, [x, k]] }; } } T = N; } for (let a = 1; a <= max; a++) if (T[a - 1].v > T[a].v) T[a] = T[a - 1]; return T; };
    const lim = (a, b) => Math.min(a || 9, b || 9), plans = {}; let any = false;
    for (const E of el.map(e => LET[e])) {
      let sp = K.s.map(([n, p, l]) => { const x = at(l, L); return x && { n, p, ap: Math.max(1, x[1]), lim: lim(x[3], x[4]), cd: 1, cool: x[5], bo: x[6], d: x[7], o: coef(x[8], x[2], E) }; }).filter(x => x && x.o.A > 0); const quick = sp.filter(x => x.cool < 2); if (quick.length) sp = quick; else sp.forEach(x => { x.cd = Math.max(1, x.cool); });
      const su = K.i.map(([n, cost, l]) => { const x = at(l, L); if (!x) return null; const [, ap, cd, pa, r, ci, base, atk] = x, b = base[{ t: 45, f: 13, e: 22, a: 36 }[E]] || 0, best = r ? null : Math.max(0, ...Object.values(base)); const list = atk.map((q, i) => ({ p: i, ap: q[0], lim: lim(q[2], q[3]), cd: 1, d: q[4], o: coef(q[5].map(h => r ? h : ['m', ...h.slice(1)]), q[1], E) })).filter(q => q.o.A > 0); return list.length ? { n, cost, ap, max: cost && r ? Math.max(1, Math.ceil(LAST / cd)) : 1, pa, r, ci, b: r ? b : best, list } : null; }).filter(Boolean);
      if (!sp.length && !su.length) return null; any = true;
      const grid = [], seen = new Map(), summ = R => su.map(q => ({ q, t: chain(q.list, q.pa, R, q.r, q.b)[q.pa] }));
      const cooked = refs.map(R => ({ R, rot: chain(sp, 12, R, 1, 0), su: summ(R) }));
      const sets = []; (function go(i, cur, pi, ap, zero) { if (i === su.length) { sets.push({ cur, pi, ap }); return; } for (let k = 0; k <= su[i].max; k++) { if (pi + k * su[i].cost > 6 || (!su[i].cost && zero + k > 2)) break; go(i + 1, k ? [...cur, [i, k]] : cur, pi + k * su[i].cost, ap + k * su[i].ap / LAST, zero + (su[i].cost ? 0 : k)); } })(0, [], 0, 0, 0);
      for (let a = 0; a <= 12; a++) { grid[a] = []; for (let P = 0; P <= (su.length ? 6 : 0); P++) {
        const out = []; for (const k of cooked) {
          let b = null; for (const s of sets) { if (s.pi > P || s.ap > a) continue; const left = a - s.ap, lo = Math.floor(left), f = left - lo, rv = k.rot[lo].v * (1 - f) + k.rot[Math.min(12, lo + 1)].v * f, v = rv + s.cur.reduce((z, [i, n]) => z + k.su[i].t.v * n * ALIVE, 0); if (!b || v > b.v + 1e-9) b = { v, s, lo, f }; }
          if (!b) continue; const rot = [[k.rot[b.lo], 1 - b.f], [k.rot[Math.min(12, b.lo + 1)], b.f]].filter(q => q[1] > 0), id = JSON.stringify([rot.map(([q, w]) => [q.l.map(([x, n]) => [x.p, x.n, n]), w]), b.s.cur]); let pl = seen.get(id); if (!pl) { pl = pack(rot, a - b.s.ap, b.s.cur.map(([i, n]) => [k.su[i], n])); seen.set(id, pl); } if (!out.includes(pl)) out.push(pl);
        } grid[a][P] = out; } }
      plans[E] = grid;
    }
    return any ? plans : null;
  }
  // Un tour réduit à quelques nombres par groupe (le personnage, ses pièges, chaque famille d'invocations), pour noter très vite.
  function pack(rot, ap, su) {
    const G = new Map(), add = (key, r, ci, b, tr, o, w, d) => { let g = G.get(key); if (!g) G.set(key, g = { r, ci, b, tr, A: 0, B: 0, N: 0, K: 0, C: 0, D: 0 }); for (const k of 'ABNKC') g[k] += o[k] * w; g.D += o.A * w * d; };
    let bo = 0, me = 0, tot = 0; for (const [t, w] of rot) { const used = t.l.reduce((s, [x, n]) => s + x.ap * n, 0), more = used ? 1 + .5 * Math.max(0, ap - used) / used : 1; for (const [x, n] of t.l) { const z = n * w * Math.min(more, 1.5) / x.cd; add('p' + x.o.tr, 1, 1, 0, x.o.tr, x.o, z, x.d); tot += x.o.A * z; if (x.bo) bo += x.o.A * z; if (!x.d) me += x.o.A * z; } }
    for (const [s, n] of su) for (const [x, k] of s.t.l) add(['i', s.q.r, s.q.ci, s.q.b].join(), s.q.r, s.q.ci, s.q.b, 0, x.o, k * n * ALIVE, x.d);
    return { g: [...G.values()].map(g => ({ ...g, D: g.A ? g.D / g.A : .5 })), bo: tot ? bo / tot : 0, me: tot ? me / tot : 0, spells: (rot.sort((a, b) => b[1] - a[1])[0]?.[0].l || []).map(([x, n]) => [x.n, n]), summons: su.map(([s, n]) => [s.q.n, n]) };
  }

  function model(o) { // o : { level, elements, style }
    const L = o.level, el = o.elements, [, ea, eb] = STYLE[o.style] || STYLE.equilibre, own = invest(5 * (L - 1) / el.length | 0), base = vec([[12, L >= 100 ? 7 : 6], [8, 3], [28, 1], [25, 100], ...el.map(e => [ELEM[e][0], own]), ...(o.scroll ? [45, 13, 22, 36].map(k => [k, 100]) : [])]);
    const spell = 9 + .125 * L, life = 50 + 5 * L, foe = 22 + L, ES = el.map(e => ELEM[e].map(k => AT[k])), a = k => AT[k], RES = [34, 63, 37, 17, 16].map(a), FIX = [33, 15, 14, 82, 60].map(a);
    const Z = o.kit ? kit(o.kit, L, el, own) : null, ltr = el.map(e => LET[e]), TP = AT[106], TF = AT[112];
    const [PA, PM, PO, INV, VI, SA, PU, CR, DO, DC, SO, DI, ME, HE, IN, PP, TA, FU, EA, EM, RA, RM, RC, RP, RD, RZ, PW] = [12, 8, 31, 28, 9, 10, 32, 29, 30, 38, 93, 71, 40, 121, 24, 25, 26, 59, 75, 39, 64, 50, 46, 70, 108, 65, 62].map(a);
    // dégâts d'un tour, moyenne des éléments choisis qui pénalise un élément laissé de côté
    const planOf = (v, i) => { // le meilleur tour pour cet élément, avec ces caractéristiques
      const [st, fl] = ES[i], row = Z[ltr[i]][Math.max(0, Math.min(12, Math.round(v[PA])))], l = row[Math.max(0, Math.min(row.length - 1, Math.round(v[INV])))], S = Math.max(0, v[st] + v[PU]), F = v[DO] + v[fl], CC = Math.max(0, v[CR]) / 100, so = v[SO], di = v[DI], me = v[ME]; let bv = 0, bp = null;
      for (const p of l) { let s = 0; for (const g of p.g) { const P = 1 + (g.b + g.r * (S + (g.tr ? v[TP] : 0))) / 100, c = g.ci ? Math.min(.9, g.r * CC) : 0; s += ((g.A + c * g.B) * P + g.N * g.r * (F + (g.tr ? v[TF] : 0)) + (g.K + c * g.C) * g.r * v[DC]) * (1 + g.r * (so + di * g.D + me * (1 - g.D)) / 100); } if (s > bv) { bv = s; bp = p; } }
      return [bv, bp];
    };
    const damageK = v => { let s = 0; for (let i = 0; i < ltr.length; i++) s += 1 / Math.max(.5, planOf(v, i)[0]); return ltr.length / s; };
    const damage0 = v => { const c = Math.max(0, Math.min(1, .1 + v[CR] / 100)), m = 1 + (v[SO] + .5 * v[DI] + .5 * v[ME]) / 100; let s = 0; for (const [st, fl] of ES) { const p = 1 + Math.max(0, v[st] + v[PU]) / 100, d = Math.max(1, ((1 - c) * spell * p + c * (1.2 * spell * p + v[DC]) + v[DO] + v[fl]) * m); s += 1 / d; } return ES.length / s * Math.max(1, Math.min(12, v[PA])) / 3.5; };
    const damage = Z ? damageK : damage0;
    const tough = v => { let s = 0; for (let i = 0; i < 5; i++) s += (1 - Math.min(50, v[RES[i]]) / 100) * Math.max(.3, 1 - v[FIX[i]] / foe); s = s / 5 * (1 - (v[RD] + v[RZ]) / 200); return Math.max(20, life + v[VI]) / s; };
    // poids du reste : tacle au contact, portée si elle sert aux sorts, retraits, soins et poussée si la classe en a
    const W = { po: .025, pm: .06, ta: .25, fu: .25, ra: .12, rm: .12, he: .1, pw: .08, inv: 2, pa: 0 };
    if (Z) { const ps = ltr.map(e => { const r = Z[e][Math.min(12, L >= 100 ? 11 : 7)]; return r[Math.min(r.length - 1, 1)][0]; }).filter(Boolean), avg = k => ps.length ? ps.reduce((s, p) => s + p[k], 0) / ps.length : .5, bo = avg('bo'), me = avg('me'), w = [0, 1, 2, 3].map(i => (o.kit.w.x?.[i] || 0) + ltr.reduce((s, e) => s + (o.kit.w[e]?.[i] || 0), 0) / ltr.length); W.pa = .025; W.po = .008 + .03 * bo; W.pm = .055 + .025 * me; W.ta = .12 + .3 * me; W.fu = .32 - .15 * me; W.ra = .02 + .035 * Math.min(6, w[0]); W.rm = .02 + .035 * Math.min(6, w[1]); W.he = .02 + .025 * Math.min(8, w[2]); W.pw = .02 + .02 * Math.min(6, w[3]); W.inv = .3; }
    const lvl = 60 + L, score = v => Math.pow(damage(v), ea) * Math.pow(tough(v), eb) * (1 + W.pa * Math.max(0, Math.min(6, v[PA] - 6))) * (1 + W.pm * Math.max(0, Math.min(6, v[PM]))) * (1 + W.po * Math.max(-3, Math.min(6, v[PO]))) * (1 + (W.ta * v[TA] + W.fu * v[FU] + .2 * (v[EA] + v[EM]) + W.ra * v[RA] + W.rm * v[RM] + W.he * v[HE] + .06 * v[SA] + .04 * v[PP] + .06 * (v[RC] + v[RP]) + W.pw * v[PW] + .004 * v[IN] + W.inv * v[INV]) / 10 / lvl);
    const plan = v => Z ? ltr.map((e, i) => { const p = planOf(v, i)[1]; return p && { el: el[i], spells: p.spells, summons: p.summons }; }).filter(Boolean) : null;
    return { base, damage, tough, score, own, plan, kit: !!Z };
  }

  // Prépare la recherche. db : { items, sets } ; o : { level, elements, style, dofus, roll }
  function make(db, o) {
    const M = model(o), roll = { max: l => l[2], min: l => l[1], moy: l => Math.round((l[1] + l[2]) / 2) }[o.roll || 'moy'], items = [], setIx = new Map(), sets = [], by = {};
    const setOf = new Map(db.sets.map(s => [s.i, s]));
    for (const it of db.items) {
      if (it.l > o.level || (db.src && db.src[it.i] === -1) || it.n.includes('(MJ)') || it.u || !it.s.length || (it.y === 'Dofus' && !o.dofus) || (it.y === 'Dofus' && o.level < 6)) continue; const kd = it.o; if (!KIND.includes(kd)) continue;
      let si = -1; if (it.p !== undefined && setOf.has(it.p)) { if (!setIx.has(it.p)) { const s = setOf.get(it.p), b = [null, null]; let cur = null; for (let n = 1; n <= Math.max(s.e.length, 8); n++) { if (s.b[n]) cur = vec(s.b[n].s); b[n] = cur; } setIx.set(it.p, sets.length); sets.push({ s, b, m: [] }); } si = setIx.get(it.p); }
      const c = it.c ? cond(it.c, o.level) : null, x = { it, v: vec(it.s.map(l => [l[0], roll(l)])), s: si, c, k: kd, z: it.y === 'Prysmaradite' }; items.push(x); (by[kd] ||= []).push(x); if (si >= 0) sets[si].m.push(x);
    }
    const big = sets.filter(S => S.m.length > 1), slotsOf = {}; KIND.forEach((k, i) => (slotsOf[k] ||= []).push(i));
    const T = { v: new Float64Array(N), pk: 0 }, buf = T.v;
    // Note d'un équipement complet ; les conditions non remplies la font chuter, le résultat final n'en garde aucune.
    const cnt = new Int8Array(sets.length);
    function total(p) { buf.set(M.base); T.pk = 0; const used = []; for (const x of p) if (x) { const v = x.v; for (let i = 0; i < N; i++) buf[i] += v[i]; if (x.s >= 0 && cnt[x.s]++ === 0) used.push(x.s); } for (const s of used) { const n = cnt[s], b = sets[s].b[n]; cnt[s] = 0; if (n > 1) T.pk += n - 1; if (b) for (let i = 0; i < N; i++) buf[i] += b[i]; } return T; }
    const bad = p => { let n = 0; for (const x of p) if (x && x.c && !x.c(T)) n++; return n; };
    const rate = p => { total(p); const s = M.score(buf); let n = 0; for (const x of p) if (x && x.c && !x.c(T)) n++; return n ? s * Math.pow(.8, n) : s; };
    const dup = (p, x, at) => { for (let i = 0; i < p.length; i++) if (i !== at && p[i] && (p[i] === x || (x.z && p[i].z))) return true; return false; };
    // présélection par emplacement : ce qui rapporte le plus autour d'un équipement donné, plus les pièces de panoplies utiles
    let pool = {}; function prune(p, keep) {
      pool = {}; const s0 = rate(p); for (const k in by) { const i = slotsOf[k][0], old = p[i], l = by[k].map(x => { p[i] = x; const r = rate(p); return [r, x]; }); p[i] = old; l.sort((a, b) => b[0] - a[0]); pool[k] = l.slice(0, keep).map(q => q[1]); } return s0;
    }
    // Essaie toutes les pièces d'un emplacement sans tout recalculer : le reste de l'équipement est additionné une seule fois.
    const rest = new Float64Array(N), own = new Int8Array(sets.length);
    function bestAt(p, i, list, over) {
      const old = p[i]; p[i] = null; total(p); rest.set(buf); const pk0 = T.pk, conds = [], used = []; for (const x of p) if (x) { if (x.c) conds.push(x.c); if (x.s >= 0) { if (!own[x.s]) used.push(x.s); own[x.s]++; } } let bx = null, bs = over;
      for (const x of list) {
        if (x === old || dup(p, x, i)) continue; const v = x.v; for (let k = 0; k < N; k++) buf[k] = rest[k] + v[k]; T.pk = pk0;
        if (x.s >= 0) { const n = own[x.s]; if (n) { const B = sets[x.s].b, a = B[n], b = B[n + 1]; T.pk++; if (a !== b) for (let k = 0; k < N; k++) buf[k] += (b ? b[k] : 0) - (a ? a[k] : 0); } }
        let r = M.score(buf); if (r <= bs + 1e-9) continue; for (const c of conds) if (!c(T)) r *= .8; if (x.c && !x.c(T)) r *= .8; if (r > bs + 1e-9) { bs = r; bx = x; }
      }
      for (const u of used) own[u] = 0; p[i] = old; return bx ? { x: bx, s: bs } : null;
    }
    // Améliore pièce par pièce ; quand plus rien ne gagne, tente de poser des panoplies entières, puis recommence.
    function climb(p, s, S0) {
      for (let round = 0; round < 80; round++) {
        let hit = true; while (hit) { hit = false; for (let i = 0; i < p.length; i++) { const r = bestAt(p, i, pool[KIND[i]] || [], s); if (r) { p[i] = r.x; s = r.s; hit = true; } } }
        let bp = null, bs = s; for (const S of S0 || big) { const q = putSet(p, S, 9, bs); if (q) { bs = q.s; bp = q.p; } } if (!bp) return s; for (let i = 0; i < p.length; i++) p[i] = bp[i]; s = bs;
      } return s;
    }
    // Pose les pièces d'une panoplie une à une, dans l'ordre le moins coûteux ; renvoie le meilleur palier s'il bat « over ».
    function putSet(p, S, max, over) {
      const q = p.slice(), opt = []; for (const x of S.m) { if (q.includes(x)) continue; let b = -1, bi = -1; for (const i of slotsOf[x.k]) { const old = q[i]; if (old && old.s === x.s) continue; if (dup(q, x, i)) continue; q[i] = x; const r = rate(q); q[i] = old; if (r > b) { b = r; bi = i; } } if (bi >= 0) opt.push([b, x, bi]); }
      opt.sort((a, b) => b[0] - a[0]); let best = null, n = 0; const used = new Set(); for (const [, x, i0] of opt) { if (n >= max) break; let i = i0; if (used.has(i)) { i = slotsOf[x.k].find(j => !used.has(j) && !(q[j] && q[j].s === x.s)); if (i === undefined) continue; } q[i] = x; used.add(i); n++; const r = rate(q); if (r > over) { over = r; best = { p: q.slice(), s: r }; } } return best;
    }
    let seed = o.seed || 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    function* run(ms) { // rend la main souvent ; chaque valeur est l'avancement de 0 à 1
      const start = Date.now(), done = () => (Date.now() - start) / ms, keep = 45, none = SLOTS.map(() => null), elite = [], MAX = 14; let tries = 0;
      // les meilleurs, tenus différents les uns des autres (au moins trois pièces) pour ne pas tourner en rond
      const learn = (p, s) => { const near = elite.filter(e => { let n = 0; for (const x of p) if (x && !e.p.includes(x)) n++; return n < 3; }); if (near.some(e => e.s >= s - 1e-9)) return false; if (!near.length && elite.length >= MAX && s <= elite[elite.length - 1].s) return false; for (const e of near) elite.splice(elite.indexOf(e), 1); elite.push({ p: p.slice(), s }); elite.sort((a, b) => b.s - a.s); if (elite.length > MAX) elite.pop(); return true; };
      const shake = q => { const mode = rnd(4); if (mode === 0 && big.length) { const S = big[rnd(big.length)], r = putSet(q, S, 2 + rnd(Math.min(7, S.m.length)), -1); if (r) r.p.forEach((x, i) => q[i] = x); } else if (mode === 1) for (let n = 2 + rnd(5); n--;) q[rnd(q.length)] = null; else for (let n = 2 + rnd(4); n--;) { const i = rnd(q.length), l = pool[KIND[i]]; if (l?.length) { const x = l[rnd(l.length)]; if (!dup(q, x, i)) q[i] = x; } } };
      let p = none.slice(); prune(p, keep); let s = climb(p, rate(p)); prune(p, keep); s = climb(p, rate(p)); learn(p, s); yield done(); const lead = big.map(S => { const r = putSet(p, S, 9, -1); return [r ? r.s : 0, S]; }).sort((a, b) => b[0] - a[0]).slice(0, 60).map(q => q[1]);
      // 0. assemblage méthodique : on empile les panoplies deux par deux, puis trois, en gardant les 50 mélanges les plus prometteurs
      const sig = p => { const c = {}; for (const x of p) if (x && x.s >= 0) c[x.s] = (c[x.s] || 0) + 1; return Object.keys(c).filter(k => c[k] > 1).join(); }; const solo = none.slice(); prune(solo, keep); for (let i = 0; i < solo.length; i++) { const r = bestAt(solo, i, pool[KIND[i]] || [], rate(solo)); if (r) solo[i] = r.x; }
      let wave = [{ p: solo, s: rate(solo) }, { p: p.slice(), s }]; const mixes = new Map(); for (let deep = 0; deep < 3 && done() < .4; deep++) { const next = new Map(); for (const w of wave) { for (const S of big) { const r = putSet(w.p, S, 9, -1); if (!r) continue; const k = sig(r.p), o = next.get(k); if (k && (!o || o.s < r.s)) next.set(k, r); } yield done(); if (done() > .4) break; } next.forEach((r, k) => { if (!mixes.has(k) || mixes.get(k).s < r.s) mixes.set(k, r); }); wave = [...next.values()].sort((a, b) => b.s - a.s).slice(0, 50); }
      for (const w of [...mixes.values()].sort((a, b) => b.s - a.s).slice(0, 80)) { if (done() > .6) break; const q = w.p.slice(); prune(q, keep); s = climb(q, rate(q), lead); learn(q, s); yield done(); }
      // 1. des départs variés, chacun construit autour de deux ou trois panoplies tirées au sort
      while (done() < .65 && lead.length) { const q = rnd(3) ? none.slice() : elite[0].p.slice(); for (let n = 2 + rnd(2); n--;) { const S = lead[rnd(lead.length)], r = putSet(q, S, 2 + rnd(Math.min(5, S.m.length)), -1); if (r) r.p.forEach((x, i) => q[i] = x); } prune(q, keep); s = climb(q, rate(q), lead); for (let n = 0; n < 6; n++) { const z = q.slice(); shake(z); const r = climb(z, rate(z), lead); tries++; if (r > s) { s = r; for (let i = 0; i < q.length; i++) q[i] = z[i]; } } tries++; learn(q, s); yield done(); }
      // 2. on mélange et on secoue les meilleurs
      while (done() < 1 || !elite.length) {
        const a = elite[Math.min(rnd(elite.length), rnd(elite.length))], q = a.p.slice(); if (tries % 6 === 0) prune(q, keep); tries++;
        if (elite.length > 1 && rnd(3) === 0) { const b = elite[rnd(elite.length)].p; for (let i = 0; i < q.length; i++) if (rnd(2) && !(b[i] && dup(q, b[i], i))) q[i] = b[i]; } else shake(q);
        const r = climb(q, rate(q), tries % 5 ? lead : big); learn(q, r); if (tries % 3 === 0) yield done();
      }
      prune(elite[0].p, 400); p = elite[0].p; climb(p, rate(p));
      // conditions : on retire, au moindre coût, ce qui ne tiendrait pas en jeu
      for (let g = 0; g < 16; g++) { total(p); if (!bad(p)) break; let bi = -1, bs = -1; for (let i = 0; i < p.length; i++) if (p[i]?.c) { total(p); if (p[i].c(T)) continue; const old = p[i]; for (const x of [null, ...(by[KIND[i]] || [])]) { if (x && dup(p, x, i)) continue; p[i] = x; total(p); if (x?.c && !x.c(T)) continue; const r = M.score(buf) * Math.pow(.8, bad(p)); if (r > bs) { bs = r; bi = [i, x]; } } p[i] = old; } if (bi === -1) break; p[bi[0]] = bi[1]; }
      return report(p, tries);
    }
    function report(p, tries) { const t = total(p), v = Float64Array.from(buf), n = bad(p); return { slots: Object.fromEntries(p.map((x, i) => [SLOTS[i], x]).filter(q => q[1]).map(([k, x]) => [k, x.it.i])), damage: M.damage(v), tough: M.tough(v), score: M.score(v), total: Object.fromEntries(DIM.map((k, i) => [k, v[i]])), bad: n, tries, pk: t.pk, own: M.own, plan: M.plan(v), kit: M.kit }; }
    // Note d'un équipement déjà porté, avec ses vrais totaux (Map caractéristique → valeur)
    const grade = m => { const v = Float64Array.from(M.base); m.forEach((x, k) => { if (AT[k] !== undefined) v[AT[k]] += x; }); return { damage: M.damage(v), tough: M.tough(v), score: M.score(v), total: Object.fromEntries(DIM.map((k, i) => [k, v[i]])) }; };
    return { run, grade, rate, items, sets, by, SLOTS, report };
  }
  return { make, model, invest, cond, ELEM, NAME, STYLE, SLOTS };
});
