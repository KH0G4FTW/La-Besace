const G = require('../web/guide.js'), D = require('../web/data-guide.json'), E = require('../web/data-elevage.json'), I = new Map(require('../web/data-dofus3.json').items.map(i => [i.i, i.n])), assert = require('assert');
const X = G.make(D), x0 = { done: new Set(), cur: new Set(), lvl: 24 };
const t = Date.now();
for (const [id] of G.DOFUS) { const d = X.dofus(id, x0), pos = new Map(d.l.map((i, n) => [i, n])); // ordre : un prérequis obligatoire vient toujours avant
  for (const i of d.l) for (const m of X.Q.get(i).k.split(/[()|]/).length > 1 ? [] : X.Q.get(i).k.matchAll(/Qf=(\d+)/g)) if (X.Q.has(+m[1])) assert(pos.get(+m[1]) < pos.get(i), I.get(id) + ' ' + i);
  console.log(I.get(id).padEnd(26), String(d.l.length).padStart(4), 'quêtes', d.min + '-' + d.max, d.src.note ? '(note)' : '', d.src.a.map(a => X.A.get(a).n).join(', ')); }
console.log('temps', Date.now() - t, 'ms');
const cur = [894, 1958, 1992, 1993, 1998, 718, 1994], x = { done: X.infer([], cur), cur: new Set(cur), lvl: 24 }; console.log('déduites des 7 en cours :', [...x.done].map(i => X.Q.get(i).n));
const em = X.dofus(737, x); console.log(em.left.slice(0, 6).map(i => X.Q.get(i).n + ' ' + X.state(i, x)));
// tout faire dans l'ordre doit débloquer chaque quête à son tour
for (const [id] of G.DOFUS) { const y = { done: new Set(), cur: new Set(), lvl: 200 }; let ko = []; for (const i of X.dofus(id, y).l) { if (X.test(X.Q.get(i).t, y) === false) ko.push(i); y.done.add(i); } if (ko.length) console.log('bloquées', I.get(id), ko.length, ko.slice(0, 4).map(i => i + ' ' + X.Q.get(i).n + ' : ' + X.Q.get(i).k.slice(0, 120))); }
// élevage : comparaison avec une simulation
const L = E.L; for (const l of L) assert(!l[2].length === (l[1] === 1));
const sure = { lvl: 200, opti: true, clone: false }, at = n => L.findIndex(l => l[0] === n); assert(G.chance(200, true) === 1 && Math.abs(G.chance(200) - .9) < 1e-9 && G.chance(167, true) === 1);
const deep = i => L[i][2].length ? L[i][2][0].reduce((s, p) => s + deep(p), 0) : 1, mat = i => L[i][2].length ? 1 + L[i][2][0].reduce((s, p) => s + mat(p), 0) : 0;
for (let i = 0; i < L.length; i++) { const p = G.plan(L, i, sure); assert.equal(p.catch, deep(i)); assert.equal(p.mates, mat(i)); }
for (const clone of [true]) for (let i = 0; i < L.length; i++) { const p = G.plan(L, i, { lvl: 200, opti: true, clone }); // rejoue le plan : fertiles, stériles, clones
  const F = {}, S = {}; for (const r of p.rows) { F[r.i] = r.own + r.make; S[r.i] = 0; } let made = {};
  const use = q => { if (!F[q]) { assert(S[q] >= 2, 'plus de monture fertile'); S[q] -= 1; S[q] -= 1; F[q] = 1; } F[q]--; S[q]++; };
  for (const r of p.rows) for (let k = 0; k < r.mates; k++) L[r.i][2][0].forEach(use); }
for (const n of ['Dorée et Rousse', 'Ébène', 'Pourpre', 'Prune', 'Prune et Émeraude'].filter(n => at(n) >= 0)) for (const o of [{ lvl: 1 }, { lvl: 100, opti: 1, clone: 1 }, { lvl: 200, opti: 1, clone: 1 }]) { const p = G.plan(L, at(n), o); console.log(n.padEnd(20), JSON.stringify(o).padEnd(38), 'chance', Math.round(p.p * 1000) / 10, '% captures', p.catch, 'accouplements', p.mates, 'clonages', p.clones); }
console.log(L.filter(l => l[1] > 8).map(l => l[0]).join(', ')); console.log('guide et élevage : ok');
