/* La Besace : statistiques, conversion des données et moteur de calcul.
   Ce fichier tourne dans la fenêtre de l'app et dans Node (construction des données, tests). */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Core = make(); })(this, function () {
  // id : [libellé, groupe, élément, poids de forgemagie]
  const STATS = {
    12: ['PA', 0, '', 100], 8: ['PM', 0, '', 90], 31: ['Portée', 0, '', 51], 28: ['Invocations', 0, '', 30],
    9: ['Vitalité', 1, '', .2], 1005: ['Vie', 1, ''], 10: ['Sagesse', 1, '', 3], 45: ['Force', 1, 'terre', 1], 13: ['Intelligence', 1, 'feu', 1],
    22: ['Chance', 1, 'eau', 1], 36: ['Agilité', 1, 'air', 1], 32: ['Puissance', 1, '', 2], 1002: ['% Dommages', 1, '', 2],
    29: ['% Critique', 2, '', 10], 1001: ['Coups critiques', 2, '', 30], 1004: ['Échecs critiques', 2, ''], 30: ['Dommages', 2, '', 20], 49: ['Dommages Neutre', 2, 'neutre', 5],
    48: ['Dommages Terre', 2, 'terre', 5], 61: ['Dommages Feu', 2, 'feu', 5], 27: ['Dommages Eau', 2, 'eau', 5], 47: ['Dommages Air', 2, 'air', 5],
    38: ['Dommages Critiques', 2, '', 5], 62: ['Dommages Poussée', 2, '', 5], 40: ['% Dommages mêlée', 2, '', 15], 71: ['% Dommages distance', 2, '', 15],
    93: ['% Dommages aux sorts', 2, '', 15], 41: ["% Dommages d'armes", 2, '', 15], 112: ['Dommages Pièges', 2, '', 5], 106: ['Puissance Pièges', 2, '', 2],
    1003: ['% Dommages aux pièges', 2, '', 2], 249: ['Dommages Renvoyés', 2, '', 10], 121: ['Soins', 2, '', 10],
    34: ['% Résistance Neutre', 3, 'neutre', 6], 63: ['% Résistance Terre', 3, 'terre', 6], 37: ['% Résistance Feu', 3, 'feu', 6], 17: ['% Résistance Eau', 3, 'eau', 6], 16: ['% Résistance Air', 3, 'air', 6],
    33: ['Résistance Neutre', 3, 'neutre', 2], 15: ['Résistance Terre', 3, 'terre', 2], 14: ['Résistance Feu', 3, 'feu', 2], 82: ['Résistance Eau', 3, 'eau', 2], 60: ['Résistance Air', 3, 'air', 2],
    46: ['Résistance Critiques', 3, '', 2], 70: ['Résistance Poussée', 3, '', 2], 65: ['% Résistance mêlée', 3, '', 15], 108: ['% Résistance distance', 3, '', 15],
    1006: ['Réduction physique', 3, ''], 1007: ['Réduction magique', 3, ''],
    1020: ['% Rés. Neutre (combattants)', 3, 'neutre'], 1021: ['% Rés. Terre (combattants)', 3, 'terre'], 1022: ['% Rés. Feu (combattants)', 3, 'feu'], 1023: ['% Rés. Eau (combattants)', 3, 'eau'], 1024: ['% Rés. Air (combattants)', 3, 'air'],
    1025: ['Rés. Neutre (combattants)', 3, 'neutre'], 1026: ['Rés. Terre (combattants)', 3, 'terre'], 1027: ['Rés. Feu (combattants)', 3, 'feu'], 1028: ['Rés. Eau (combattants)', 3, 'eau'], 1029: ['Rés. Air (combattants)', 3, 'air'],
    24: ['Initiative', 4, '', .1], 25: ['Prospection', 4, '', 3], 26: ['Tacle', 4, '', 4], 59: ['Fuite', 4, '', 4], 75: ['Esquive PA', 4, '', 7], 39: ['Esquive PM', 4, '', 7],
    64: ['Retrait PA', 4, '', 7], 50: ['Retrait PM', 4, '', 7], 220: ['Pods', 4, '', .25]
  };
  const GROUPS = ['Essentiel', 'Caractéristiques', 'Dégâts et soins', 'Résistances', 'Utilitaire'];
  const ORDER = Object.create(null);
  [12, 8, 31, 28, 9, 1005, 10, 45, 13, 22, 36, 32, 1002, 29, 1001, 1004, 30, 49, 48, 61, 27, 47, 38, 62, 40, 71, 93, 41, 112, 106, 1003, 249, 121, 34, 63, 37, 17, 16, 33, 15, 14, 82, 60, 46, 70, 65, 108, 1006, 1007, 1020, 1021, 1022, 1023, 1024, 1025, 1026, 1027, 1028, 1029, 24, 25, 26, 59, 75, 39, 64, 50, 220].forEach((k, i) => ORDER[k] = i);

  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9%]+/g, ' ').trim();
  const isCustom = k => String(k).startsWith('c:');
  const label = k => isCustom(k) ? String(k).slice(2) : (STATS[k] ? STATS[k][0] : 'Stat ' + k);
  const group = k => STATS[k] ? STATS[k][1] : 4;
  const elem = k => STATS[k] ? STATS[k][2] : '';
  const isPct = k => label(k).startsWith('%');
  const sortKeys = a => a.sort((x, y) => (ORDER[x] ?? 999) - (ORDER[y] ?? 999) || label(x).localeCompare(label(y), 'fr'));
  function fmt(k, v, sign) {
    const n = Math.round(v * 100) / 100, s = (n > 0 && sign !== false ? '+' : '') + n.toLocaleString('fr-FR');
    return isPct(k) ? s + ' %' + label(k).slice(1) : s + ' ' + label(k);
  }

  // ---- lecture d'effets tapés à la main : « 10 Force », « -5% résistance feu », « 1 PA »
  const ALIAS = Object.create(null);
  for (const k in STATS) ALIAS[norm(STATS[k][0]).replace(/s\b/g, '')] = k;
  const al = (k, ...n) => n.forEach(x => ALIAS[norm(x).replace(/s\b/g, '')] = String(k));
  al(31, 'PO', 'portee'); al(9, 'vita'); al(45, 'fo', 'terre'); al(13, 'int', 'intel'); al(22, 'cha'); al(36, 'agi'); al(10, 'sa', 'sasa'); al(32, 'pui');
  al(29, '% cc', '% coup critique', '% critiques', 'critique'); al(30, 'do', 'dommage'); al(121, 'soin'); al(25, 'pp', 'prospe'); al(24, 'ini', 'init');
  al(28, 'invocation', 'invo', 'creature invocable', 'crea invocable'); al(38, 'do cri'); al(62, 'do pou'); al(27, 'do eau'); al(61, 'do feu'); al(48, 'do terre'); al(47, 'do air'); al(49, 'do neutre');
  al(46, 're cri'); al(70, 're pou'); al(64, 'ret pa'); al(50, 'ret pm'); al(75, 'esq pa', 're pa'); al(39, 'esq pm', 're pm'); al(220, 'pod'); al(1001, 'cc', 'coup critique'); al(1002, '% dommage');
  al(249, 'renvoi', 'renvoie', 'renvoi de dommage');
  for (const [e, p, f] of [['neutre', 34, 33], ['terre', 63, 15], ['feu', 37, 14], ['eau', 17, 82], ['air', 16, 60]]) { al(p, '% re ' + e, '% res ' + e, '% resistance ' + e, '% ' + e); al(f, 're ' + e, 'res ' + e); }
  function parseLine(t) {
    const m = String(t).trim().replace(/[−–]/g, '-').match(/^([+-]?\s*\d+(?:[.,]\d+)?)\s*(?:(?:à|a|-)\s*([+-]?\d+(?:[.,]\d+)?)\s*)?(%?)\s*(?:de\s+|en\s+|d')?(.+)$/i);
    if (!m) return null;
    const num = s => parseFloat(s.replace(/\s/g, '').replace(',', '.'));
    const nm = m[4].trim(), pct = m[3] || nm.startsWith('%') ? '% ' : '', bare = nm.replace(/^%\s*/, '');
    const k = ALIAS[norm(pct + bare).replace(/s\b/g, '')];
    const a = num(m[1]), b = m[2] === undefined ? a : num(m[2]);
    return { k: k || 'c:' + pct + bare, min: Math.min(a, b), max: Math.max(a, b), known: !!k };
  }
  const parseEffects = txt => String(txt || '').split(/[\n;]|,(?!\d)|(?<!\d),/).map(s => s.trim()).filter(Boolean).map(s => parseLine(s) || { bad: s });

  // ---- conversion des données Dofus 3 (API dofusdude) vers le format compact de l'app
  const SLOT_OF = { 27: 'chapeau', 43: 'cape', 33: 'amulette', 17: 'anneau', 58: 'ceinture', 45: 'bottes', 87: 'bouclier', 1: 'familier', 180: 'familier', 247: 'familier', 242: 'familier', 245: 'familier', 177: 'dofus', 23: 'dofus', 124: 'dofus' };
  [80, 42, 125, 93, 65, 39, 73, 52, 105, 111, 163, 182, 199].forEach(t => SLOT_OF[t] = 'arme');
  const SKIP_TXT = new Set([0, 81, 84, 262, 191, 123]);
  function effects(list) {
    const st = new Map(), txt = [], dmg = [];
    for (const e of list || []) {
      const id = e.type.id;
      if (e.type.is_active) { dmg.push(e.formatted); continue; }
      const m = STATS[id] && id < 1000 && e.formatted.match(/^(-?\d+)(?:\s*à\s*(-?\d+))?(?!\d)/);
      if (m) {
        const a = +m[1], b = m[2] === undefined ? a : +m[2], o = st.get(id) || [0, 0];
        st.set(id, [o[0] + Math.min(a, b), o[1] + Math.max(a, b)]);
      } else if (!SKIP_TXT.has(id)) txt.push(e.formatted.replace(/\{\{[^{}]*?::([^{}]*)\}\}/g, '$1').replace(/<[^>]+>/g, '').trim());
    }
    return { s: [...st].map(([k, v]) => [k, v[0], v[1]]), t: txt, d: dmg };
  }
  function condText(c) {
    if (!c) return '';
    if (c.is_operand) return `${c.condition.element.name} ${c.condition.operator} ${c.condition.int_value}`;
    return (c.children || []).map(x => x.is_operand ? condText(x) : '(' + condText(x) + ')').join(c.relation === 'or' ? ' ou ' : ' et ');
  }
  function fromDofusdude(raw) {
    const names = {}, need = new Set(), items = [];
    for (const i of raw.equipment) {
      const slot = SLOT_OF[i.type.id]; if (!slot) continue;
      const f = effects(i.effects), o = { i: i.ankama_id, n: i.name, y: i.type.name, o: slot, l: i.level, s: f.s };
      if (i.parent_set) o.p = i.parent_set.id;
      if (f.t.length) o.t = f.t; if (f.d.length) o.d = f.d;
      const c = condText(i.conditions); if (c) o.c = c;
      if (i.recipe && i.recipe.length) { o.r = i.recipe.map(r => [r.item_ankama_id, r.quantity]); i.recipe.forEach(r => need.add(r.item_ankama_id)); }
      const g = i.image_urls && (i.image_urls.icon || '').match(/item\/(\d+)-/); if (g) o.g = +g[1];
      items.push(o);
    }
    for (const l of [raw.resources, raw.consumables, raw.equipment]) for (const r of l || []) if (need.has(r.ankama_id)) names[r.ankama_id] = r.name;
    const sets = raw.sets.filter(s => !s.contains_cosmetics_only).map(s => {
      const b = {};
      for (const n in s.effects || {}) if (s.effects[n]) { const f = effects(s.effects[n]); b[n] = { s: f.s.map(x => [x[0], x[2]]) }; if (f.t.length) b[n].t = f.t; }
      return { i: s.ankama_id, n: s.name, l: s.level, e: s.equipment_ids, b };
    });
    return { v: raw.version || '', items, sets, names };
  }

  // ---- moteur : ce que donne un équipement
  const ROLL = { max: l => l[2], min: l => l[1], moy: l => Math.round((l[1] + l[2]) / 2) };
  function itemStats(item, eq, roll) {
    const out = new Map(), add = (k, v) => { if (v) out.set(String(k), (out.get(String(k)) || 0) + v); };
    for (const l of item.s) { const o = eq.v && eq.v[l[0]]; add(l[0], o === undefined || o === null || o === '' ? ROLL[roll || 'max'](l) : +o); }
    for (const x of eq.x || []) add(x[0], +x[1]);
    return out;
  }
  const bonusAt = (set, n) => { for (let i = n; i > 0; i--) if (set.b[i]) return set.b[i]; return null; };
  function compute(build, itemById, setById) {
    const R = { perItem: [], sets: [], items: new Map(), setsTotal: new Map(), total: new Map(), texts: [], assumed: 0, warnings: [] };
    const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v), seen = new Map();
    for (const slot in build.slots) {
      const eq = build.slots[slot], it = eq && itemById(eq.id); if (!it) continue;
      const st = itemStats(it, eq, build.roll);
      R.perItem.push({ slot, it, st });
      if (it.s.some(l => l[1] !== l[2] && (!eq.v || eq.v[l[0]] === undefined || eq.v[l[0]] === ''))) R.assumed++;
      st.forEach((v, k) => { add(R.items, k, v); add(R.total, k, v); });
      (it.t || []).forEach(t => R.texts.push([it.n, t]));
      if (it.u && !(eq.x || []).length) R.warnings.push(`${it.n} : ses bonus propres manquent dans les données. Ouvre l'objet pour les ajouter.`);
      if (it.p !== undefined) { if (!seen.has(it.p)) seen.set(it.p, new Map()); const m = seen.get(it.p); if (m.has(it.i)) R.warnings.push(`${it.n} est équipé deux fois : il ne compte qu'une fois pour la panoplie.`); m.set(it.i, it); }
    }
    for (const [sid, pieces] of seen) {
      const set = setById(sid); if (!set) continue;
      const n = pieces.size, cur = bonusAt(set, n), nxtN = Object.keys(set.b).map(Number).filter(x => x > n).sort((a, b) => a - b)[0];
      const st = new Map(); if (cur) cur.s.forEach(([k, v]) => add(st, String(k), v));
      st.forEach((v, k) => { add(R.setsTotal, k, v); add(R.total, k, v); });
      ((cur && cur.t) || []).forEach(t => R.texts.push([set.n, t]));
      let next = null;
      if (nxtN) { next = { n: nxtN, d: new Map() }; set.b[nxtN].s.forEach(([k, v]) => add(next.d, String(k), v)); st.forEach((v, k) => add(next.d, k, -v)); next.d.forEach((v, k) => { if (!v) next.d.delete(k); }); }
      R.sets.push({ set, n, max: set.e.length, pieces: [...pieces.values()], st, next });
    }
    R.sets.sort((a, b) => b.n - a.n || a.set.n.localeCompare(b.set.n, 'fr'));
    return R;
  }
  const weight = (k, v, W) => { const w = (W && W[k] !== undefined ? +W[k] : (STATS[k] || [])[3]) || 0; return v < 0 ? v * w / 2 : v * w; };
  return { STATS, GROUPS, norm, label, group, elem, isPct, isCustom, sortKeys, fmt, parseLine, parseEffects, fromDofusdude, itemStats, bonusAt, compute, weight, SLOT_OF };
});
