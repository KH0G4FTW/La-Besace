/* La Besace : guide des Dofus (quêtes, prérequis, succès) et arbres d'élevage. Tourne aussi dans Node pour les tests. */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Guide = make(); })(this, function () {
  // Dofus : id d'objet, et ce qui le donne quand les données ne le disent pas directement
  const DOFUS = [[19629], [7113], [34577, { q: [2574] }], [972, { q: [835] }], [17078], [737], [16061], [8072, { note: "Pas de série de quêtes : il est donné à la victoire contre Skeunk, au Repaire de Skeunk. Entrée en [-20,10], parle à Kakolak (Vallée de la Morh'Kitu). Niveau conseillé : 120." }],
    [15235], [694], [23237], [23408], [739], [7754, { q: [439], a: [5220] }], [7043], [8698], [18043], [7112], [19398], [7115], [7114], [6980], [20286], [26066], [29136], [31794], [10907], [13344], [20987, { q: [2058], note: "Lié à l'événement de l'île de Pwâk : les quêtes ne sont prenables que pendant l'événement." }]];

  function parse(s) { // « Qf=1&(PL>9|Qa=2) » en arbre
    s = String(s || '').replace(/\s/g, ''); let p = 0;
    const or = () => { const l = [and()]; while (s[p] === '|') { p++; l.push(and()); } return l.length > 1 ? { op: '|', c: l } : l[0]; };
    const and = () => { const l = [atom()]; while (s[p] === '&') { p++; l.push(atom()); } return l.length > 1 ? { op: '&', c: l } : l[0]; };
    const atom = () => { if (s[p] === '(') { p++; const r = or(); if (s[p] === ')') p++; return r; } const m = /^([A-Za-z]{2})([=!<>]+)([^&|()]*)/.exec(s.slice(p)); if (!m) { while (p < s.length && !/[&|)]/.test(s[p])) p++; return { op: '&', c: [] }; } p += m[0].length; return { k: m[1], o: m[2][0], v: m[3], n: parseInt(m[3]) }; };
    return s ? or() : { op: '&', c: [] };
  }
  function make(D) {
    const Q = new Map(D.q.map(q => [q[0], { i: q[0], n: q[1], c: q[2], l: q[3], k: q[4], p: q[5], f: q[6], nd: q[7], s: q[8], t: parse(q[4]) }]));
    const A = new Map(D.a.map(a => [a[0], { i: a[0], n: a[1], c: a[2], l: a[3], d: a[4], o: a[5].map(x => ({ n: x[0], t: parse(x[1]) })), w: a[6] }])), cats = new Map(D.cats);
    // quêtes certainement faites si celle-ci est faite : ses prérequis obligatoires
    const sure = t => t.op === '&' ? t.c.flatMap(sure) : t.op ? [] : t.k === 'Qf' && t.o === '=' ? [t.n] : t.k === 'OA' && t.o === '=' && A.has(t.n) ? A.get(t.n).o.flatMap(o => sure(o.t)) : [];
    function infer(done, cur) { const all = new Set(done), st = [...done, ...cur]; const seen = new Set(); while (st.length) { const i = st.pop(); if (seen.has(i)) continue; seen.add(i); const q = Q.get(i); if (q) for (const r of sure(q.t)) { all.add(r); st.push(r); } } return all; }
    // vrai, faux, ou null quand la Besace ne peut pas savoir
    function test(t, x) {
      if (t.op === '&') { let r = true; for (const c of t.c) { const v = test(c, x); if (v === false) return false; if (v === null) r = null; } return r; }
      if (t.op === '|') { let r = false; for (const c of t.c) { const v = test(c, x); if (v) return true; if (v === null) r = null; } return r; }
      const eq = t.o === '=';
      switch (t.k) {
        case 'Qf': return x.done.has(t.n) === eq; case 'Qa': return eq ? x.cur.has(t.n) || x.done.has(t.n) : !x.cur.has(t.n);
        case 'PL': return !x.lvl ? null : t.o === '>' ? x.lvl > t.n : t.o === '<' ? x.lvl < t.n : x.lvl === t.n;
        case 'OA': return A.has(t.n) && A.get(t.n).o.length ? (ach(A.get(t.n), x).ok ? eq : ach(A.get(t.n), x).unk ? null : !eq) : null;
        default: return null;
      }
    }
    function ach(a, x, deep = 0) { const r = a.o.map(o => deep > 6 ? null : test(o.t, x)); return { done: r.filter(v => v === true).length, n: r.length, unk: r.some(v => v === null), ok: r.length > 0 && r.every(v => v === true), r }; }
    // conditions que le joueur doit vérifier lui-même
    function notes(q) {
      const out = new Set(), walk = (t, or) => { if (t.op) return t.c.forEach(c => walk(c, or || t.op === '|')); const eq = t.o === '=';
        if (t.k === 'Ps' && eq) out.add(['Être neutre', 'Être aligné Bonta', 'Être aligné Brâkmar', 'Être mercenaire'][t.n] || 'Alignement particulier'); if (t.k === 'Pa') out.add("Niveau d'alignement " + (t.o === '>' ? t.n + 1 : t.n)); if (t.k === 'PG' && eq) out.add('Quête réservée à certaines classes');
        if (/^P[Jj]$/.test(t.k)) out.add('Un métier à un certain niveau'); if (t.k === 'PO' && t.o !== '!') out.add('Avoir un objet précis'); if (/^D[DHM]$/.test(t.k)) out.add('Disponible à certaines dates'); }; walk(q.t);
      if ([26, 28, 44].includes(q.c)) out.add('Quête événementielle'); if (q.f & 1) out.add('Donjon'); if (q.f & 2) out.add('Combat en groupe conseillé'); return [...out];
    }
    // prérequis d'un arbre ; pour un « ou », la branche la plus courte
    function reqs(t, x, visit) {
      if (t.op === '&') return t.c.flatMap(c => reqs(c, x, visit));
      if (t.op === '|') { if (test(t, x)) return []; const o = t.c.map(c => { const l = reqs(c, x, visit); return [visit(l), l]; }).filter(c => c[1].length).sort((p, q) => p[0] - q[0]); return o.length ? o[0][1] : []; }
      if (t.o !== '=') return []; if (t.k === 'Qf' || t.k === 'Qa') return Q.has(t.n) ? [t.n] : []; if (t.k === 'OA' && A.has(t.n)) return A.get(t.n).o.flatMap(o => reqs(o.t, x, visit)); return [];
    }
    function chain(targets, x) { // toutes les quêtes à faire, dans un ordre faisable
      const out = [], st = new Map(), size = (l, seen = new Set()) => { let n = 0; for (const i of l) { if (seen.has(i) || st.has(i) || x.done.has(i)) continue; seen.add(i); n += 1 + size(sure(Q.get(i)?.t || { op: '&', c: [] }), seen); } return n; };
      const go = i => { if (st.has(i)) return; const q = Q.get(i); if (!q) return; st.set(i, 1); for (const r of reqs(q.t, x, size)) go(r); out.push(i); }; targets.forEach(go); return out;
    }
    const byItem = id => { const c = DOFUS.find(d => d[0] === id)?.[1] || {}; return { q: [...D.q.filter(q => q[9].includes(id)).map(q => q[0]), ...(c.q || [])], a: [...[...A.values()].filter(a => a.w.includes(id)).map(a => a.i), ...(c.a || [])], note: c.note || '' }; };
    const src = new Map(DOFUS.map(d => [d[0], byItem(d[0])]));
    const targets = id => { const s = src.get(id); return [...s.a.flatMap(a => A.get(a).o.flatMap(o => reqs(o.t, { done: new Set(), cur: new Set(), lvl: 0 }, l => l.length))), ...s.q]; };
    const state = (i, x) => { const q = Q.get(i); if (x.done.has(i)) return 'fait'; if (x.cur.has(i)) return 'cours'; if (x.lvl && lvMin(q.t) > x.lvl) return 'niveau'; return test(q.t, x) === false ? 'bloque' : 'dispo'; };
    const lvMin = t => t.op === '&' ? Math.max(0, ...t.c.map(lvMin)) : t.op ? 0 : t.k === 'PL' && t.o === '>' ? t.n + 1 : 0;
    function dofus(id, x) { const l = chain(targets(id), x), left = l.filter(i => !x.done.has(i)), lv = l.map(i => Q.get(i).l).filter(Boolean); return { id, l, left, src: src.get(id), done: l.length - left.length, min: lv.length ? Math.min(...lv) : 0, max: lv.length ? Math.max(...lv) : 0 }; }
    const needs = l => { const m = new Map(); l.forEach(i => (Q.get(i).nd || []).forEach(([n, q]) => m.set(n, (m.get(n) || 0) + (q || 1)))); return [...m].sort((a, b) => a[0].localeCompare(b[0], 'fr')); };
    return { Q, A, cats, infer, test, ach, notes, chain, dofus, state, needs, lvMin, DOFUS };
  }

  // ---- suivi : où est l'objectif par rapport au joueur. Z : data-suivi.json
  function track(Z) {
    const flat = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''), zs = new Map(Z.z.map(z => [z[0], z])), W = Z.w, names = Z.z.flatMap(z => [[flat(z[2] + z[1]), z], [flat(z[1]), z]]), memo = new Map();
    const lev = (a, b, m) => { if (Math.abs(a.length - b.length) > m) return m + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let l = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, l + (a[i - 1] === b[j - 1] ? 0 : 1)); l = t; } } return p[b.length]; };
    function zone(text) { // zone lue à l'écran : « Incarnam (Lac) »
      const cut = String(text || '').replace(/\)[^)]*$/, ')'), f = flat(cut); if (f.length < 4) return null; if (memo.has(f)) return memo.get(f); let r = null, best = Math.max(1, f.length * .22);
      for (const [n, z] of names) { const d = n === f ? -1 : lev(f, n, Math.floor(best)); if (d < best) { best = d; r = z; } }
      if (!r) { const a = flat(cut.split('(')[0]), z = a.length > 3 && Z.z.find(z => flat(z[2]) === a); if (z) r = z; } if (memo.size > 300) memo.clear(); memo.set(f, r); return r;
    }
    const target = (id, n) => (Z.o[id] || []).flat()[n] || null;
    // here : {x, y, zone}. Renvoie de quoi remplir le panneau.
    function aim(q, id, n, here) {
      const goals = q.s.flat(), g = goals[n], t = target(id, n), z = here && zone(here.zone), out = { goal: g ? g[0] : '', mode: '', dx: 0, dy: 0, where: '', steps: '', far: 1e9 };
      if (!t) { let p = n - 1; while (p >= 0 && !target(id, p)) p--; const l = p >= 0 ? target(id, p) : null; out.where = 'Lieu non indiqué dans la base de données.'; if (l && !l[4]) out.steps = `Étape précédente : [${l[0]},${l[1]}]`; return out; }
      const [x, y, w, s, about] = t, zn = zs.get(s), place = zn ? (zn[2] !== zn[1] && zn[2] !== '?' ? `${zn[1]}, ${zn[2]}` : zn[1]) : ''; const inside = g && g[2] ? g[2] : '';
      out.to = [x, y]; out.where = about ? `Zone : ${place}, autour de [${x},${y}]` : `[${x},${y}] ${place}`; if (!here) { out.steps = 'Position du personnage pas encore lue.'; return out; }
      if (w && z && z[3] !== w) { out.steps = `Dans un autre monde : ${String(W[w] || place).trim()}`; out.far = 1e6; return out; }
      const dx = x - here.x, dy = y - here.y; out.far = Math.abs(dx) + Math.abs(dy); out.dx = dx; out.dy = dy;
      if (!dx && !dy) { out.mode = 'ici'; out.steps = about ? 'Tu es dans la zone.' : inside && !flat(here.zone).includes(flat(inside)) ? `Tu y es. Entre ici : ${inside}` : "C'est sur cette carte."; return out; }
      const h = dx ? `${Math.abs(dx)} carte${Math.abs(dx) > 1 ? 's' : ''} à ${dx > 0 ? 'droite' : 'gauche'}` : '', v = dy ? `${Math.abs(dy)} ${dx ? '' : 'carte' + (Math.abs(dy) > 1 ? 's ' : ' ')}vers le ${dy > 0 ? 'bas' : 'haut'}` : '';
      out.mode = 'fleche'; out.steps = [h, v].filter(Boolean).join(', '); return out;
    }
    return { zone, target, aim };
  }

  // Ordre de passage le plus court. pts : [[x, y]], here : [x, y]. via(i) : longueur du trajet complet qui commence par i, from(i) : cet ordre.
  function route(pts, here) {
    const D = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), by = new Map(); pts.forEach((p, i) => { const k = p.join(); by.has(k) ? by.get(k).push(i) : by.set(k, [i]); });
    const all = [...by.values()].sort((a, b) => D(here, pts[a[0]]) - D(here, pts[b[0]])), near = all.slice(0, 12), late = all.slice(12), P = near.map(g => pts[g[0]]), n = P.length; // au-delà de 12 lieux, les plus lointains passent à la fin
    if (!n) return { order: [], total: 0, via: () => 0, from: () => [] };
    const F = 1 << n, f = new Float64Array(F * n).fill(Infinity), nx = new Int8Array(F * n).fill(-1); // f[lieux restants, départ] : trajet minimal
    for (let i = 0; i < n; i++) f[(1 << i) * n + i] = 0;
    for (let m = 1; m < F; m++) for (let i = 0; i < n; i++) { if (!(m >> i & 1)) continue; const r = m ^ 1 << i; if (!r) continue; for (let j = 0; j < n; j++) if (r >> j & 1) { const c = D(P[i], P[j]) + f[r * n + j]; if (c < f[m * n + i]) { f[m * n + i] = c; nx[m * n + i] = j; } } }
    const at = i => near.findIndex(g => g.includes(i)), cost = a => D(here, P[a]) + f[(F - 1) * n + a]; let a0 = 0; for (let a = 1; a < n; a++) if (cost(a) < cost(a0)) a0 = a;
    const walk = a => { const o = []; let m = F - 1; while (a >= 0) { o.push(near[a]); const b = nx[m * n + a]; m ^= 1 << a; a = b; } let e = pts[o[o.length - 1][0]]; const l = [...late]; while (l.length) { let k = 0; l.forEach((g, i) => { if (D(e, pts[g[0]]) < D(e, pts[l[k][0]])) k = i; }); o.push(l[k]); e = pts[l[k][0]]; l.splice(k, 1); } return o.flat(); };
    return { order: walk(a0), total: cost(a0), via: i => { const a = at(i); return a < 0 ? Infinity : cost(a); }, from: i => { const o = walk(at(i)); return [i, ...o.filter(j => j !== i)]; } };
  }

  // ---- élevage. L : [nom, génération, [[parent, parent]], id d'objet]
  const chance = (lvl, opti) => Math.min(1, .3 + .0015 * 2 * lvl + (opti ? .2 : 0));
  function ancestors(L, t) { const s = new Set(), go = i => { if (s.has(i)) return; s.add(i); (L[i][2][0] || []).forEach(go); }; go(t); return s; }
  function plan(L, t, o) { // o : {qty, lvl, opti, clone, own:{index:n}}
    const need = new Map([[t, o.qty || 1]]), use = new Map(), out = [], p = chance(o.lvl, o.opti), order = [...ancestors(L, t)].sort((a, b) => L[b][1] - L[a][1]);
    for (const i of order) {
      const [, g, par] = L[i], u = use.get(i) || 0; // chaque accouplement use la monture ; deux stériles clonées en rendent une fertile
      const want = (need.get(i) || 0) + (u ? (o.clone ? Math.ceil((u + 1) / 2) : u) : 0), own = Math.min(want, o.own?.[i] || 0), make = want - own;
      const mates = par.length ? Math.ceil(make / p - 1e-9) : 0; for (const q of par[0] || []) use.set(q, (use.get(q) || 0) + mates);
      out.push({ i, g, want, own, make, mates, uses: u, clones: u && o.clone ? Math.max(0, u - (want - (need.get(i) || 0))) : 0, base: !par.length });
    }
    const mates = out.reduce((s, r) => s + r.mates, 0), by = new Map(); out.forEach(r => { if (r.mates) by.set(r.g, (by.get(r.g) || 0) + r.mates); });
    return { p, rows: out.reverse(), mates, catch: out.filter(r => r.base).reduce((s, r) => s + r.make, 0), clones: out.reduce((s, r) => s + r.clones, 0), byGen: by };
  }
  function parts(plan, mak) { const m = new Map(), k = new Map(); plan.byGen.forEach((n, g) => { const r = mak[g]; if (!r) return; k.set(g, n); r.r.forEach(([i, q]) => m.set(i, (m.get(i) || 0) + q * n)); }); return { makinas: [...k].sort((a, b) => a[0] - b[0]), items: [...m] }; }
  return { DOFUS, parse, make, track, route, chance, ancestors, plan, parts };
});
