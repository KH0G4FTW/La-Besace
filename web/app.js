(() => {
'use strict';
const C = Core, $ = s => document.querySelector(s), NATIVE = !/TOKEN/.test(window.BESACE_TOKEN || 'TOKEN');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nb = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR'), uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = v => { const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };

/* ---------- accès à l'app Windows ---------- */
async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'X-Besace': window.BESACE_TOKEN }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.text()).trim() || r.status); const t = await r.text(); return t ? JSON.parse(t) : null;
}
/* ---------- journal : blocages et erreurs, notés dans un fichier sur le PC ---------- */
const J = { q: [], t: 0, last: new Map(), slow: null };
function journal(t) { const k = t.slice(0, 60), n = Date.now(); if (n - (J.last.get(k) || 0) < 60000) return; if (J.last.size > 200) J.last.clear(); J.last.set(k, n); J.q.push(t.slice(0, 500)); if (J.q.length > 40) J.q.shift(); clearTimeout(J.t); J.t = setTimeout(() => { if (NATIVE && J.q.length) api('journal', 'POST', J.q.splice(0)).catch(() => { }); }, 1500); }
addEventListener('error', e => { if (e.message) journal(`erreur : ${e.message} (${String(e.filename).split('/').pop()}:${e.lineno}:${e.colno})`); });
addEventListener('unhandledrejection', e => journal('erreur : ' + (e.reason?.stack || e.reason || '?').toString().split('\n').slice(0, 3).join(' | ')));
const doing = () => [`écran ${S.view}`, UI.dlg && 'boîte ouverte', SC.on && 'scan : ' + (nextStep() || 'fin'), S.suivi.show && !S.suivi.min && 'suivi', S.sorts.on && 'pastilles', document.hidden && 'cachée'].filter(Boolean).join(', ');
try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.duration >= 400) journal(`fenêtre figée ${Math.round(e.duration)} ms (${doing()})${J.slow && Date.now() - J.slow[1] < e.duration + 1500 ? ' pendant : ' + J.slow[0] : ''}`); })).observe({ entryTypes: ['longtask'] }); } catch { }
const timed = (n, f) => { const t = performance.now(), v = f(); const d = performance.now() - t; if (d > 150) J.slow = [`${n} ${Math.round(d)} ms`, Date.now()]; return v; };

/* ---------- état ---------- */
const GAMES = { dofus3: 'Dofus 3', retro: 'Dofus Retro', ekar: 'Ekar' };
const fresh = () => ({ v: 1, game: 'dofus3', view: 'equip', persos: [], perso: {}, nav: [], maj: true, builds: {}, cur: {}, custom: {}, lists: [], curList: '', timers: [], notes: [{ id: 'n1', n: 'Notes', t: '' }], curNote: 'n1', prices: {}, craft: {}, tax: 2, fm: { puits: 0, log: [] }, weights: {}, kamas: { start: 0, log: [], ses: null }, prog: { jobs: {}, goals: [], arch: {} }, alma: null, q: { done: {}, cur: {}, at: '' }, dof: {}, ch: null, sheet: null, keys: {}, suivi: { show: true, min: true, id: 0, placed: false, x: 0, y: 0, size: 100, r: 0, auto: true, copy: true }, sorts: { on: true, shapes: false, size: 100, fix: {}, grid: null, cls: 0 }, opti: { el: [], style: 'equilibre', dofus: false }, steps: { car: true, inv: true, met: true, que: true, jets: false }, av: { tab: 'faire', hide: true, mine: false }, vente: { on: true, gap: 1, safe: true }, el: { t: 'Ébène', qty: 1, lvl: 100, opti: true, clone: true, own: {}, tab: 'but' }, ui: { top: false, op: 100, compact: false } });
let undo = null, undoing = false; // annuler ne vaut que juste après l'action
let S = fresh(), saveT, DB = {}, idx = {}, UI = { det: null, arch: '', miss: false, dlg: null };
const save = () => { if (undo && !undoing) { undo = null; const e = $('#toast'); e.classList.remove('on'); e.style.pointerEvents = ''; } clearTimeout(saveT); saveT = setTimeout(flush, 350); };
async function flush() { clearTimeout(saveT); try { NATIVE ? await api('state', 'PUT', S) : localStorage.setItem('besace', JSON.stringify(S)); } catch (e) { toast("La sauvegarde a échoué : " + e.message); } }
function merge(a, b) { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]); else if (b[k] !== undefined && !['__proto__', 'constructor'].includes(k)) a[k] = b[k]; return a; }
const cust = g => S.custom[g || S.game] ||= { items: [], sets: [] };
function index() {
  const d = DB[S.game] || { items: [], sets: [], names: {}, arch: [] }, c = cust();
  idx = { items: new Map(), sets: new Map(), names: d.names, all: [...c.items, ...d.items], allSets: [...c.sets, ...d.sets], v: d.v };
  idx.all.forEach(i => { i.q ||= C.norm(i.n); idx.items.set(i.i, i); }); idx.allSets.forEach(s => idx.sets.set(s.i, s));
}
/* ---------- personnages : les données affichées sont celles du personnage choisi, les autres attendent dans S.persos ---------- */
const persos = g => S.persos.filter(p => p.g === (g || S.game)), perso = () => S.persos.find(p => p.id === S.perso[S.game]);
const packP = g => ({ b: S.builds[g] || [], c: S.cur[g] || '', sheet: S.sheet, ch: S.ch, lvl: S.lvl || 0, q: S.q, dof: S.dof, kamas: S.kamas, jobs: S.prog.jobs, el: S.opti.el, ocls: S.opti.cls });
function unpackP(g, d) { const f = fresh(); d ||= {}; S.builds[g] = d.b || []; S.cur[g] = d.c || ''; Object.assign(S, { sheet: d.sheet || null, ch: d.ch || null, lvl: d.lvl || 0, q: d.q || f.q, dof: d.dof || {}, kamas: d.kamas || f.kamas }); S.prog.jobs = d.jobs || {}; S.opti.el = d.el || []; S.opti.cls = d.ocls || ''; }
const addP = (g, n) => { const p = { id: uid(), g, n: n || 'Mon personnage', k: n ? [n] : [], d: {} }; S.persos.push(p); return p; };
// Personnage du jeu g : celui choisi, sinon le premier, sinon un nouveau.
const homeP = g => S.persos.find(p => p.g === g && p.id === S.perso[g]) || persos(g)[0] || addP(g);
function setPerso(id) { const p = S.persos.find(x => x.id === id), o = perso(); if (!p || p === o) return; if (o) o.d = packP(S.game); delete S.builds[S.game]; delete S.cur[S.game]; S.game = p.g; S.perso[p.g] = p.id; unpackP(p.g, p.d); p.d = null; UI.det = null; UI.cmp = ''; UI.qo = null; UI.dof = null; }
async function setGame(g) { if (g !== S.game) setPerso(homeP(g).id); await loadGame(); }
// Sauvegarde d'avant les personnages : ce qui existe devient le premier.
function upgrade() {
  S.persos = (S.persos || []).filter(p => p && p.id && GAMES[p.g]); if (!GAMES[S.game]) S.game = 'dofus3';
  if (!S.persos.length) for (const g of Object.keys(GAMES)) if (g === S.game || (S.builds[g] || []).some(b => Object.keys(b.slots || {}).length)) { const p = addP(g, g === 'dofus3' ? S.ch?.name : ''); S.perso[g] = p.id; p.d = g === S.game ? null : structuredClone(packP(g)); }
  if (!perso()) { const p = homeP(S.game); S.perso[S.game] = p.id; if (p.d) unpackP(S.game, p.d); } perso().d = null;
}
const dataP = p => p === perso() ? packP(p.g) : p.d || {}, labelP = p => { const d = dataP(p); return p.n + (d.lvl ? `, ${d.ch?.cls ? d.ch.cls + ' ' : 'niv. '}${d.lvl}` : ''); };
const persoSel = () => { const l = persos(); return `<select data-c="perso" id="perso" class="perso" aria-label="Personnage" title="Personnage affiché">${l.map(p => `<option value="${p.id}"${p === perso() ? ' selected' : ''}>${esc(labelP(p))}</option>`).join('')}<option value="+">Gérer les personnages…</option></select>`; };
const chPerso = t => { if (t.value === '+') { t.value = perso().id; return A.persos(); } setPerso(t.value); up(); };
async function loadGame() { if (S.game !== 'ekar' && !DB[S.game]) DB[S.game] = await (await fetch(`data-${S.game}.json`)).json(); index(); }
const builds = () => { const b = S.builds[S.game] ||= []; if (!b.length) b.push({ id: uid(), n: 'Mon équipement', slots: {}, roll: 'max', base: {} }); return b; };
const build = () => builds().find(b => b.id === S.cur[S.game]) || builds()[0];
const item = id => idx.items.get(id), set = id => idx.sets.get(id);

let toT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toT); toT = setTimeout(() => e.classList.remove('on'), 3200); }

/* ---------- icônes ---------- */
const P = {
  equip: 'M4 4l5-1.500a3 3 0 0 0 6 0L20 4l1.500 5-3.500 1v11H6V10L2.500 9z', listes: 'M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M11.500 6.500H20M11.500 12.500H20M11.500 18.500H20', timers: 'M12 7.500V13l3.500 2M9.500 2.500h5M12 5a8.300 8.300 0 1 0 0 16.600A8.300 8.300 0 0 0 12 5z',
  alma: 'M4 5.500h16V20H4zM4 10h16M8.500 3v4M15.500 3v4', craft: 'M13 6l5 5M3.500 20.500l9-9M10.500 5.500L14 2l8 8-3.500 3.500z', fm: 'M12 2.500l6 6.500-6 12.500L6 9zM6 9h12', kamas: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM9.500 8v8M14.500 8l-5 4.500 5 3.500', prog: 'M5 21V3.500M5 4.500h13l-3 4.200 3 4.300H5', aventure: 'M3 17l6-6 4 4 8-9M15 6h6v6', elevage: 'M5 20c0-6 2-9 6-10l1-5 2 3 5 3-1 3-4 0c-1 3 1 4 1 6M5 20h10M8 20v-3', notes: 'M5 3.500h10l4 4V20.500H5zM8.500 10.500h7M8.500 14.500h7', reglages: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  sorts: 'M12 2.500l2.600 6 6.400.600-4.800 4.300 1.400 6.300L12 16.400l-5.600 3.300 1.400-6.300L3 9.100l6.400-.600z',
  chapeau: 'M3 17h18M6 17c0-7 2-11 6-11s6 4 6 11', cape: 'M8 4h8l4 16H4zM12 4v16', amulette: 'M5 3c0 8 3 11 7 11s7-3 7-11M12 14l3 3.500-3 3.500-3-3.500z', anneau: 'M12 8a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM9 5l3-3 3 3-3 3z', ceinture: 'M2 9h20v6H2zM9 7.500h6v9H9z', bottes: 'M8 3h6v11l6 3v4H8z', arme: 'M19.500 3l1.500 1.500L10 16l-3-3zM5 12l7 7M7.500 16.500L3 21', bouclier: 'M12 2.500l8 3c0 8-2.500 13-8 16-5.500-3-8-8-8-16z', familier: 'M7 11a2 2.500 0 1 0 0-5 2 2.500 0 0 0 0 5zM17 11a2 2.500 0 1 0 0-5 2 2.500 0 0 0 0 5zM12 12c-3 0-6 4-6 6.500S9 21 12 20s6 .5 6-1.500-3-6.500-6-6.500z', dofus: 'M12 2.500c4 0 7 7 7 11.500a7 7 0 0 1-14 0C5 9.500 8 2.500 12 2.500z'
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k] || P.dofus}"/></svg>`;
const seen = new Set(), dead = new Set(); // images déjà chargées ou introuvables, pour éviter les clignotements
const ico = (it, slot) => { const g = it && it.g; return `<span class="ico"${it?.i ? ` data-tip="${it.i}"` : ''}>${g && seen.has(g) ? '' : svg(it ? it.o : slot)}${g && !dead.has(g) ? `<img loading="lazy" alt="" src="https://api.dofusdu.de/dofus3/v1/img/item/${g}-64.png" data-g="${g}">` : ''}</span>`; };
document.addEventListener('load', e => { const t = e.target; if (t.tagName === 'IMG' && t.dataset.g) { seen.add(+t.dataset.g); t.previousElementSibling?.remove(); } }, true);
document.addEventListener('error', e => { const t = e.target; if (t.tagName === 'IMG' && t.dataset.g) { if (navigator.onLine) dead.add(+t.dataset.g); t.remove(); } }, true);

/* ---------- navigation et rendu ---------- */
const VIEWS = [['equip', 'Équipement'], ['aventure', 'Aventure'], ['elevage', 'Élevage'], ['listes', 'Listes'], ['timers', 'Minuteurs'], ['alma', 'Almanax'], ['craft', 'Crafts'], ['fm', 'Forgemagie'], ['kamas', 'Kamas'], ['prog', 'Progression'], ['sorts', 'Sorts'], ['notes', 'Notes'], ['reglages', 'Réglages']];
const V = {}, A = {}, CH = { perso: chPerso }, IN = {};
const gameSel = () => `<select data-c="game" id="game" aria-label="Version du jeu">${Object.entries(GAMES).map(([k, n]) => `<option value="${k}"${S.game === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
const render = () => timed('affichage', draw);
// Ordre du menu choisi par le joueur ; les nouvelles catégories s'ajoutent à la suite, Réglages reste en bas.
const menu = () => { const o = S.nav || [], at = k => k === 'reglages' ? 999 : o.includes(k) ? o.indexOf(k) : 500 + VIEWS.findIndex(v => v[0] === k); return [...VIEWS].sort((a, b) => at(a[0]) - at(b[0])); };
const keepMenu = () => { S.nav = [...document.querySelectorAll('#rail [data-v]')].map(b => b.dataset.v).filter(k => k !== 'reglages'); save(); };
let hold = null; // appui d'une demi-seconde, puis on glisse
document.addEventListener('pointerdown', e => { const b = e.target.closest?.('#rail button[data-v]'); if (!b || e.button || b.dataset.v === 'reglages') return; hold = { b, x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(() => { UI.held = true; b.classList.add('tient'); $('#rail').classList.add('range'); try { b.setPointerCapture(hold.id); } catch { } }, 500) }; });
document.addEventListener('pointermove', e => { if (!hold) return; if (!UI.held) { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) { clearTimeout(hold.t); hold = null; } return; } const row = getComputedStyle($('#rail')).flexDirection === 'row', c = row ? e.clientX : e.clientY; for (const o of document.querySelectorAll('#rail button[data-v]')) { if (o === hold.b || o.dataset.v === 'reglages') continue; const r = o.getBoundingClientRect(), m = row ? r.left + r.width / 2 : r.top + r.height / 2, before = hold.b.compareDocumentPosition(o) & 2; if (before && c < m) { o.before(hold.b); break; } if (!before && c > m) { let last = o; o.after(hold.b); if (last) continue; } } });
const drop = () => { if (!hold) return; clearTimeout(hold.t); if (UI.held) { hold.b.classList.remove('tient'); $('#rail').classList.remove('range'); keepMenu(); UI.drag = true; setTimeout(() => { UI.drag = false; UI.held = false; render(); }); } hold = null; };
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, drop);
document.addEventListener('keydown', e => { const b = e.target.closest?.('#rail button[data-v]'), d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (!b || !d || !e.altKey || b.dataset.v === 'reglages') return; e.preventDefault(); const l = menu().map(v => v[0]).filter(k => k !== 'reglages'), i = l.indexOf(b.dataset.v), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; S.nav = l; up(); document.querySelector(`#rail [data-v="${b.dataset.v}"]`)?.focus(); });
A.navreset = () => { S.nav = []; up(); toast('Menu remis dans l\'ordre d\'origine'); };
function draw() {
  const f = document.activeElement, key = f && (f.id || f.dataset?.f), sel = key && f.selectionStart !== undefined ? [f.selectionStart, f.selectionEnd] : null;
  if (!UI.held) $('#rail').innerHTML = `<div class="marque">La Besace</div>` + menu().map(([k, n]) => `<button data-a="nav" data-v="${k}" title="${n}" aria-label="${n}"${S.view === k ? ' aria-current="page"' : ''}${k === 'reglages' ? ' class="bas"' : ''}>${svg(k)}<span>${n}</span></button>`).join('');
  const [bar, body] = V[S.view]();
  $('#top').innerHTML = `<h1>${VIEWS.find(v => v[0] === S.view)[1]}</h1>${bar}<button data-a="overlay" id="ov" aria-pressed="${S.ui.top}" title="Garder la fenêtre au-dessus du jeu, en format réduit">Overlay</button>${persoSel()}`;
  const mb = $('#maj'), mh = majBar(); if (mb.innerHTML !== mh) mb.innerHTML = mh; mb.hidden = !mh;
  $('#view').innerHTML = body; if (UI.dlg) $('#dlg').innerHTML = UI.dlg();
  $('#dlg').hidden = !UI.dlg; if (S.view === 'elevage' && ED) { trees(); UI.trOn = S.el.t; }
  tipKeep();
  if (key) { const n = document.getElementById(key) || document.querySelector(`[data-f="${CSS.escape(key)}"]`); if (n) { n.focus(); if (sel && sel[0] !== null) try { n.setSelectionRange(...sel); } catch { } } }
}
// Un changement de champ arrive avant que le focus (ou le clic) atteigne l'élément suivant : on redessine juste après.
let late = false, ptr = false, pend = false;
const soon = () => { if (pend && !ptr) { pend = false; render(); } };
const up = () => { save(); if (late) { pend = true; setTimeout(soon, 0); } else render(); };
addEventListener('pointerdown', () => ptr = true, true);
for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { ptr = false; if (pend) setTimeout(soon, 0); }, true);
let back = null;
function dlg(fn) { if (!UI.dlg) back = document.activeElement?.id || document.activeElement?.dataset?.f; UI.dlg = fn; render(); const i = $('#dlg [autofocus]') || $('#dlg button,#dlg input'); i && i.focus(); }
function close() { UI.dlg = null; render(); if (back) (document.getElementById(back) || document.querySelector(`[data-f="${CSS.escape(back)}"]`))?.focus(); }
const boite = (t, b, f = '') => `<div class="boite" role="dialog" aria-modal="true" aria-label="${esc(t)}"><header><h2>${esc(t)}</h2><button data-a="close">Fermer</button></header><div>${b}</div>${f ? `<footer>${f}</footer>` : ''}</div>`;
document.addEventListener('click', e => { if (e.target.id === 'dlg') return close(); const t = e.target.closest('[data-a]'); if (t) A[t.dataset.a]?.(t, e); });
document.addEventListener('change', e => { const t = e.target.closest('[data-c]'); if (t) { late = true; try { CH[t.dataset.c]?.(t, e); } finally { late = false; } } });
document.addEventListener('input', e => { const t = e.target.closest('[data-i]'); if (t) IN[t.dataset.i]?.(t, e); });
document.addEventListener('submit', e => { e.preventDefault(); const t = e.target; A[t.dataset.s]?.(t, Object.fromEntries(new FormData(t))); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && UI.dlg) close();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-a]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Tab' && UI.dlg) { const l = [...$('#dlg').querySelectorAll('button,input,select,textarea,summary')], i = l.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === l.length - 1) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0]?.focus(); } }
});
A.nav = async t => { if (UI.held) return; S.view = t.dataset.v; if (S.view === 'aventure' && S.game !== 'dofus3') await setGame('dofus3'); UI.dlg = null; up(); $('#view').scrollTop = 0; if (S.view === 'alma') loadAlma(); };
A.close = close;
CH.game = async t => { await setGame(t.value); up(); };
A.persos = () => dlg(() => boite('Mes personnages', `<div class="pile"><p>Chaque personnage garde son équipement, son niveau, ses quêtes, ses métiers et ses kamas. Le scan reconnaît tout seul celui qui est à l'écran.</p>${persos().map(p => { const d = dataP(p), n = (d.b || []).reduce((a, b) => Math.max(a, Object.keys(b.slots || {}).length), 0); return `<div class="rang"><input data-c="pname" data-id="${p.id}" id="pn-${p.id}" value="${esc(p.n)}" aria-label="Nom du personnage" style="flex:1;min-width:120px"><span class="gris petit">${[d.ch?.cls, d.lvl && 'niveau ' + d.lvl, n && n + ' objets', d.kamas && balance(d.kamas) && nb(balance(d.kamas)) + ' kamas'].filter(Boolean).map(esc).join(', ') || 'vide'}</span>${p === perso() ? '<span class="gris">Affiché</span>' : `<button data-a="pgo" data-id="${p.id}">Afficher</button>`}<button class="lien" data-a="pdel" data-id="${p.id}"${persos().length < 2 ? ' disabled' : ''}>Supprimer</button></div>`; }).join('')}</div>`, '<button class="plein" data-a="padd">Nouveau personnage</button>'));
CH.pname = t => { const p = S.persos.find(x => x.id === t.dataset.id); p.n = t.value.trim() || 'Sans nom'; up(); };
A.pgo = t => { setPerso(t.dataset.id); UI.dlg = null; up(); }; A.padd = () => { setPerso(addP(S.game, '').id); perso().n = 'Personnage ' + persos().length; up(); $('#pn-' + perso().id)?.select(); };
A.pdel = t => undoable('Personnage supprimé', () => { const id = t.dataset.id; if (perso().id === id) setPerso(persos().find(p => p.id !== id).id); S.persos = S.persos.filter(p => p.id !== id); });
A.open = t => NATIVE ? api('open', 'POST', { url: t.dataset.u }).catch(e => toast(e.message)) : window.open(t.dataset.u);

/* ---------- équipement ---------- */
const SLOTS = [['chapeau', 'Chapeau'], ['cape', 'Cape'], ['amulette', 'Amulette'], ['anneau1', 'Anneau 1'], ['anneau2', 'Anneau 2'], ['ceinture', 'Ceinture'], ['bottes', 'Bottes'], ['arme', 'Arme'], ['bouclier', 'Bouclier'], ['familier', 'Familier ou monture'], ...[1, 2, 3, 4, 5, 6].map(i => ['dofus' + i, 'Dofus ou trophée ' + i])];
const kind = s => s.replace(/\d$/, ''), sname = s => SLOTS.find(x => x[0] === s)[1];
const col = i => `--c:var(--p${i % 6})`;
const li = (st, max) => { const ks = C.sortKeys([...st.keys()]); return ks.slice(0, max || 99).map(k => `<li class="${st.get(k) < 0 ? 'moins' : C.elem(k)}">${esc(C.fmt(k, st.get(k)))}</li>`).join(''); };
const calc = b => C.compute(b, item, set);
V.equip = () => {
  const b = build(), R = calc(b), act = R.sets.filter(s => s.st.size), ci = new Map(R.sets.map((s, i) => [s.set.i, i]));
  const bar = `${gameSel()}<select data-c="build" id="build" aria-label="Équipement">${builds().map(x => `<option value="${x.id}"${x === b ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select><button data-a="bmenu" id="bmenu">Gérer</button>`;
  const cases = SLOTS.map(([k, n]) => {
    const e = b.slots[k], it = e && item(e.id);
    if (!it) return `<button class="case libre" data-a="pick" data-k="${k}" data-f="s-${k}" title="${n}">${ico(null, kind(k))}<span>${n}</span><span></span></button>`;
    const c = it.p !== undefined && ci.has(it.p) ? col(ci.get(it.p)) : '';
    return `<button class="case" style="${c}" data-a="edit" data-k="${k}" data-f="s-${k}">${ico(it, kind(k))}<span><b>${esc(it.n)}</b><small>${it.l ? 'Niv. ' + it.l : sname(k)}${it.p !== undefined && set(it.p) ? ', ' + esc(set(it.p).n) : ''}</small></span><span></span></button>`;
  }).join('');
  const cards = R.sets.map((s, i) => `<article class="pano" style="${col(i)}"><h3>${esc(s.set.n)}</h3><div class="crans" aria-hidden="true">${Array.from({ length: Math.max(s.max, s.n) }, (_, j) => `<i class="${j < s.n ? 'ok' : ''}"></i>`).join('')}</div><span class="gris petit">${s.n} objet${s.n > 1 ? 's' : ''} sur ${s.max}</span>
    <ul>${s.st.size ? li(s.st) : '<li class="gris">Pas encore de bonus</li>'}</ul>${s.next && s.next.d.size ? `<details><summary>Avec ${s.next.n} objets, tu gagnes</summary><ul>${li(s.next.d)}</ul></details>` : ''}${s.n < s.max ? `<button class="lien petit" data-a="setinfo" data-id="${s.set.i}" data-f="si-${s.set.i}">Voir les pièces manquantes</button>` : ''}</article>`).join('');
  const combi = act.length > 1 ? `<article class="pano combi" style="--c:var(--kama)"><h3>${act.length} panoplies combinées</h3><span class="gris petit">Somme des bonus ci-contre</span><ul>${li(R.setsTotal)}</ul></article>` : '';
  const hasBase = Object.values(b.base || {}).some(v => v !== '' && v !== 0 && v != null), cmpB = builds().find(x => x.id === UI.cmp && x !== b), cmp = cmpB && calc(cmpB).total;
  const keys = C.sortKeys([...new Set([...R.items.keys(), ...R.setsTotal.keys(), ...(hasBase ? Object.keys(b.base).filter(k => num(b.base[k])) : []), ...(cmp ? cmp.keys() : [])])]);
  const cell = (v, a = '') => `<td${a}>${v ? `<span class="${v < 0 ? 'moins' : ''}">${v > 0 ? '+' : ''}${nb(v)}</span>` : '<span class="nul">0</span>'}</td>`;
  const span = 2 + act.length + (act.length > 1) + 1 + (hasBase ? 2 : 0) + (cmp ? 1 : 0) - (act.length ? 0 : 1);
  let g = -1;
  const rows = keys.map(k => {
    const t = R.total.get(k) || 0; let h = '';
    if (C.group(k) !== g) { g = C.group(k); h = `<tr class="gr"><td colspan="${span + 1}">${C.GROUPS[g]}</td></tr>`; }
    h += `<tr class="st" tabindex="0" data-a="det" data-k="${esc(k)}" data-f="r-${esc(k)}" aria-expanded="${UI.det === k}"><td class="${C.elem(k)}">${esc(C.label(k))}</td>${act.length ? cell(R.items.get(k) || 0) : ''}${act.map(s => cell(s.st.get(k) || 0, ` style="${col(ci.get(s.set.i))}"`)).join('')}${act.length > 1 ? cell(R.setsTotal.get(k) || 0) : ''}${cell(t, ' class="tot"')}${hasBase ? cell(num(b.base[k])) + cell(num(b.base[k]) + t, ' class="tot"') : ''}${cmp ? cell(t - (cmp.get(k) || 0)) : ''}</tr>`;
    if (UI.det === k) { const src = [...R.perItem.filter(p => p.st.get(k)).map(p => [p.it.n, p.st.get(k)]), ...act.filter(s => s.st.get(k)).map(s => [s.set.n, s.st.get(k)])]; h += `<tr class="det"><td colspan="${span + 1}">${src.map(([n, v]) => `${esc(n)} : <b class="num">${v > 0 ? '+' : ''}${nb(v)}</b>`).join('<br>') || "Rien dans l'équipement actuel."}</td></tr>`; }
    return h;
  }).join('');
  const table = keys.length ? `<div class="grand"><table class="livre"><thead><tr><th>Caractéristique</th>${act.length ? '<th>Objets seuls</th>' : ''}${act.map(s => `<th style="${col(ci.get(s.set.i))}">${esc(s.set.n.replace(/^Panoplie (du |de la |des |de l'|de |d')?/i, '')).replace(/^./, x => x.toUpperCase())}<br><small>${s.n} sur ${s.max}</small></th>`).join('')}${act.length > 1 ? '<th>Panoplies combinées</th>' : ''}<th class="tot">Total équipement</th>${hasBase ? '<th>Ma base</th><th class="tot">Avec ma base</th>' : ''}${cmp ? `<th>Écart avec ${esc(cmpB.n)}</th>` : ''}</tr></thead><tbody>${rows}</tbody></table></div><p class="gris petit" style="margin-top:8px">Clique une ligne pour voir quels objets l'apportent.</p>` : '';
  const empty = S.game === 'ekar'
    ? `<div class="vide"><p>Ekar n'a pas de données publiques que l'app puisse charger. Crée tes objets et tes panoplies à la main (tu peux coller leurs effets, un par ligne), et le calcul marche pareil.</p><p style="margin-top:10px" class="ligne"><button class="plein" data-a="newset">Créer une panoplie</button><button data-a="newitem">Créer un objet</button><button data-a="open" data-u="https://playekar.com/ekarbook">Ouvrir l'Ekarbook officiel</button></p></div>`
    : `<div class="vide"><p>Clique un emplacement pour y mettre l'objet que tu portes, ou équipe une panoplie d'un coup. Les bonus s'affichent ici : objets seuls, chaque panoplie, puis tout combiné.</p><p style="margin-top:10px" class="ligne">${S.game === 'dofus3' ? '<button class="plein" data-a="scan" id="scan0">Scanner mon personnage</button><button data-a="opti" id="opti0">Optimiser mon équipement</button>' : ''}<button data-a="fullset" id="fs0">Équiper une panoplie</button></p></div>`;
  const note = [R.assumed ? `<div class="avis">${R.assumed} objet${R.assumed > 1 ? 's ont' : ' a'} des jets variables que tu n'as pas saisis. Le calcul prend le jet <select data-c="roll" id="roll" aria-label="Jet par défaut">${[['max', 'maximum'], ['moy', 'moyen'], ['min', 'minimum']].map(([k, n]) => `<option value="${k}"${(b.roll || 'max') === k ? ' selected' : ''}>${n}</option>`).join('')}</select>. Scanne ton personnage ou clique un objet pour entrer tes vrais jets et avoir un total exact.</div>` : '', ...R.warnings.map(w => `<div class="avis">${esc(w)}</div>`)].join('');
  const vf = S.game === 'dofus3' && check(b, R.total), chk = !vf ? '' : !vf.out.length ? `<div class="avis" style="border-left-color:var(--air)">Vérifié avec ta fiche en jeu : ${vf.n} caractéristiques sur ${vf.n} concordent.</div>` : `<div class="avis">Écarts avec ta fiche en jeu : ${vf.out.map(([k, a, c]) => `${esc(C.label(k))} (fiche ${nb(a)}, calcul ${nb(c)})`).join(', ')}. ${R.assumed ? 'Normal tant que tous les jets ne sont pas lus.' : "Un jet est sans doute mal lu, ou l'équipement a changé depuis le scan."}</div>`;
  const tx = R.texts.length ? `<h2 style="margin:20px 0 4px">Effets spéciaux</h2><ul class="simple">${R.texts.map(([n, t]) => `<li style="margin-bottom:7px;white-space:pre-line"><b>${esc(n)}</b> <span class="gris">${esc(t)}</span></li>`).join('')}</ul>` : '';
  const tools = `<div class="ligne" style="margin-bottom:12px">${S.game === 'dofus3' ? '<button data-a="scan" id="scan">Scanner mon personnage</button><button data-a="opti" id="opti">Optimiser mon équipement</button>' : ''}<button data-a="fullset" id="fs">Équiper une panoplie</button><button data-a="base" id="base">Ma base</button>${builds().length > 1 ? `<label class="ligne">Comparer à <select data-c="cmp" id="cmp"><option value="">personne</option>${builds().filter(x => x !== b).map(x => `<option value="${x.id}"${UI.cmp === x.id ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label>` : ''}</div>`;
  return [bar, `<div class="equip"><div class="cases">${cases}</div><div class="vue">${R.perItem.length ? tools + chk + note + (cards ? `<div class="panos">${cards}${combi}</div>` : '') + table + tx : empty}</div></div>`];
};
A.det = t => { UI.det = UI.det === t.dataset.k ? null : t.dataset.k; render(); };
CH.build = t => { S.cur[S.game] = t.value; UI.det = null; up(); };
CH.roll = t => { build().roll = t.value; up(); }; CH.cmp = t => { UI.cmp = t.value; render(); };
A.bmenu = () => dlg(() => { const b = build(); return boite('Gérer mes équipements', `<div class="pile"><label class="ligne">Nom <input data-c="bname" id="bname" value="${esc(b.n)}" style="flex:1"></label><div class="ligne"><button data-a="bnew" class="plein">Nouvel équipement</button><button data-a="bdup">Dupliquer</button><button data-a="bclear">Vider</button><button data-a="bdel"${builds().length < 2 ? ' disabled' : ''}>Supprimer</button></div><h3 style="margin-top:10px">Mes objets et panoplies créés à la main</h3>${cust().items.length + cust().sets.length ? [...cust().sets.map(s => `<div class="rang"><span style="flex:1">${esc(s.n)}</span><button data-a="newset" data-id="${s.i}">Modifier</button><button data-a="delcust" data-t="sets" data-id="${s.i}">Supprimer</button></div>`), ...cust().items.map(s => `<div class="rang"><span style="flex:1">${esc(s.n)}</span><button data-a="newitem" data-id="${s.i}">Modifier</button><button data-a="delcust" data-t="items" data-id="${s.i}">Supprimer</button></div>`)].join('') : '<p class="gris">Aucun pour cette version du jeu.</p>'}<div class="ligne"><button data-a="newitem">Créer un objet</button><button data-a="newset">Créer une panoplie</button></div></div>`); });
CH.bname = t => { build().n = t.value.trim() || 'Sans nom'; up(); };
const addB = b => { builds().push(b); S.cur[S.game] = b.id; UI.dlg = null; up(); };
A.bnew = () => addB({ id: uid(), n: 'Équipement ' + (builds().length + 1), slots: {}, roll: 'max', base: { ...build().base } });
A.bdup = () => addB({ ...structuredClone(build()), id: uid(), n: build().n + ' (copie)' });
const undoable = (msg, fn) => { undoing = true; undo = JSON.stringify(S); fn(); up(); undoing = false; const e = $('#toast'); toast(msg); e.innerHTML = esc(msg) + ' <button data-a="undo" style="pointer-events:auto;margin-left:8px;background:none;color:inherit">Annuler</button>'; e.style.pointerEvents = 'auto'; clearTimeout(toT); toT = setTimeout(() => { e.classList.remove('on'); e.style.pointerEvents = ''; }, 6000); };
A.undo = async () => { if (undo) { S = JSON.parse(undo); undo = null; await loadGame(); up(); toast('Rétabli'); } };
A.bclear = () => undoable('Équipement vidé', () => { build().slots = {}; UI.dlg = null; });
A.bdel = () => undoable('Équipement supprimé', () => { const b = build(); S.builds[S.game] = builds().filter(x => x !== b); UI.dlg = null; });
A.delcust = t => undoable('Supprimé', () => { const l = cust(), id = +t.dataset.id; l[t.dataset.t] = l[t.dataset.t].filter(x => x.i !== id); if (t.dataset.t === 'items') { l.sets.forEach(s => s.e = s.e.filter(x => x !== id)); builds().forEach(b => { for (const k in b.slots) if (b.slots[k].id === id) delete b.slots[k]; }); } else l.items.forEach(i => { if (i.p === id) delete i.p; }); index(); });

/* choix d'un objet */
const mini = it => it.u ? 'bonus à saisir' : it.s.slice(0, 5).map(l => C.fmt(l[0], l[2])).join(', ') + (it.s.length > 5 ? '…' : '');
function results(k, q) {
  const kd = kind(k), n = C.norm(q || ''), w = n.split(' ').filter(Boolean);
  let l = idx.all.filter(i => (i.o === kd || i.o === '*') && w.every(x => i.q.includes(x)));
  if (!n) l = l.filter(i => i.o !== '*');
  return l.sort((a, b) => (n ? (b.q.startsWith(n) - a.q.startsWith(n)) : 0) || b.l - a.l || a.n.localeCompare(b.n, 'fr')).slice(0, 60);
}
const resList = (k, q) => results(k, q).map(i => `<button class="res" data-a="equip" data-k="${k}" data-id="${i.i}">${ico(i)}<span>${esc(i.n)}<small>${i.p !== undefined && set(i.p) ? esc(set(i.p).n) + ' ; ' : ''}${esc(mini(i))}</small></span><span class="num gris">${i.l || ''}</span></button>`).join('') || `<p class="gris">Aucun objet trouvé. Vérifie l'orthographe, ou crée-le avec le bouton ci-dessous.</p>`;
A.pick = t => { const k = t.dataset.k; UI.q = ''; dlg(() => boite(sname(k), `<input type="search" id="q" data-i="q" data-k="${k}" autofocus placeholder="Nom de l'objet" value="${esc(UI.q)}" style="width:100%;margin-bottom:10px" autocomplete="off"><div id="res">${resList(k, UI.q)}</div>`, `<button data-a="newitem" data-k="${k}">Créer un objet</button>`)); };
IN.q = t => { UI.q = t.value; $('#res').innerHTML = resList(t.dataset.k, t.value); };
A.equip = t => { const k = t.dataset.k; build().slots[k] = { id: +t.dataset.id }; UI.dlg = null; up(); const it = item(+t.dataset.id); if (it.u || it.s.some(l => l[1] !== l[2])) editDlg(k); else document.querySelector(`[data-f="s-${k}"]`)?.focus(); };
A.unequip = t => { delete build().slots[t.dataset.k]; UI.dlg = null; up(); };

/* fiche d'un objet porté : jets réels et exos */
A.edit = t => editDlg(t.dataset.k);
function editDlg(k) {
  dlg(() => {
    const e = build().slots[k], it = item(e.id); if (!it) return '';
    const L = it.s.map(l => { const v = e.v?.[l[0]], cur = v === undefined ? '' : v, d = { max: l[2], min: l[1], moy: Math.round((l[1] + l[2]) / 2) }[build().roll || 'max'], n = cur === '' ? d : +cur;
      return `<div class="jet"><span class="${C.elem(l[0])}">${esc(C.label(l[0]))}</span><span class="gris petit">${l[1] === l[2] ? 'fixe : ' + nb(l[1]) : nb(l[1]) + ' à ' + nb(l[2])}${n > l[2] ? ' (over)' : ''}</span><input type="number" data-c="jet" data-k="${k}" data-s="${l[0]}" id="j-${l[0]}" value="${cur}" placeholder="${d}" aria-label="${esc(C.label(l[0]))}"><span></span></div>`; }).join('');
    const X = (e.x || []).map((x, i) => `<div class="jet"><span class="${C.elem(x[0])}">${esc(C.label(x[0]))}</span><span class="gris petit">${it.u ? 'saisi' : 'exo'}</span><input type="number" data-c="exo" data-k="${k}" data-n="${i}" id="x-${i}" value="${x[1]}" aria-label="${esc(C.label(x[0]))}"><button data-a="delexo" data-k="${k}" data-n="${i}" title="Retirer cette ligne" aria-label="Retirer cette ligne">×</button></div>`).join('');
    return boite(it.n, `<p class="gris">${esc(it.y)}${it.l ? ', niveau ' + it.l : ''}${it.p !== undefined && set(it.p) ? ', ' + esc(set(it.p).n) : ''}</p>${it.u ? '<div class="avis" style="margin-top:10px">Les bonus de cet objet manquent dans les données Retro. Il compte bien pour la panoplie. Ajoute ses bonus ci-dessous.</div>' : '<p style="margin:10px 0 6px">Entre les valeurs que tu lis en jeu. Un champ vide garde le jet par défaut.</p>'}${L}${X}
    <form data-s="addexo" class="ligne" style="margin-top:10px"><input type="hidden" name="k" value="${k}"><input name="t" id="exo" style="flex:1" placeholder="${it.u ? 'Bonus, par exemple : 25 Force' : 'Ligne ajoutée (exo), par exemple : 1 PA'}" aria-label="Ajouter une ligne"><button>Ajouter la ligne</button></form>
    ${it.d ? `<h3 style="margin-top:14px">Dégâts de l'arme</h3><p class="gris">${it.d.map(esc).join('<br>')}</p>` : ''}${it.t ? `<h3 style="margin-top:14px">Effets spéciaux</h3><p class="gris" style="white-space:pre-line">${it.t.map(esc).join('\n')}</p>` : ''}${it.c ? `<h3 style="margin-top:14px">Conditions</h3><p class="gris">${esc(it.c)}</p>` : ''}`,
      `<button class="plein" data-a="close">Terminé</button>${it.i > 0 && (S.game === 'dofus3' || it.r) ? `<button data-a="fiche" data-id="${it.i}" id="ou">Où le trouver, recette</button>` : ''}<button data-a="pick" data-k="${k}">Changer d'objet</button><button data-a="unequip" data-k="${k}">Retirer</button>${it.i < 0 ? `<button data-a="newitem" data-id="${it.i}">Modifier l'objet</button>` : ''}`);
  });
}
CH.jet = t => { const e = build().slots[t.dataset.k]; e.v ||= {}; if (t.value === '') delete e.v[t.dataset.s]; else e.v[t.dataset.s] = num(t.value); up(); };
CH.exo = t => { build().slots[t.dataset.k].x[+t.dataset.n][1] = num(t.value); up(); };
A.delexo = t => { build().slots[t.dataset.k].x.splice(+t.dataset.n, 1); up(); };
A.addexo = (f, d) => { const p = C.parseEffects(d.t); if (!p.length || p.some(x => x.bad)) return toast('Écris un nombre puis la caractéristique, par exemple : 1 PA'); const e = build().slots[d.k]; e.x ||= []; p.forEach(x => e.x.push([x.k, x.max])); f.reset(); up(); $('#exo').value = ''; };

/* bulle d'un objet au survol : stats, arme, conditions, description */
let TX = null, txP = null; const TIP = { t: 0, el: null, x: 0, y: 0 }, TIPROW = '.case,.res,.nomico,.dtete';
const loadTX = () => txP ||= fetch('data-textes.json').then(r => r.json()).then(d => { TX = d; }).catch(() => { txP = null; });
function tipHtml(id, slot) {
  const t = thing(id), it = t.it, x = S.game === 'dofus3' && TX?.[id], e = slot && build().slots[slot], mine = e && e.id === id ? calc(build()).perItem.find(p => p.slot === slot)?.st : null, P = it?.p !== undefined && set(it.p), seenK = new Set();
  const line = (k, v, lo, hi) => { seenK.add(String(k)); return `<li><span class="${v < 0 ? 'moins' : C.elem(k)}">${v === null ? (lo === hi ? esc(C.fmt(k, lo)) : `${nb(lo)} à ${esc(C.fmt(k, hi).replace(/^\+/, ''))}`) : esc(C.fmt(k, v))}</span>${v !== null && lo !== undefined && lo !== hi ? `<small>${nb(lo)} à ${nb(hi)}</small>` : ''}</li>`; };
  const st = (it?.s || []).map(l => line(l[0], mine ? mine.get(String(l[0])) ?? mine.get(l[0]) ?? 0 : null, l[1], l[2])).join(''), exo = mine ? [...mine].filter(([k, v]) => v && !seenK.has(String(k))).map(([k, v]) => line(k, v)).join('') : '';
  const w = x && x[2], arme = w ? `${w[0]} PA, portée ${w[1] === w[2] ? w[2] : `${w[1]} à ${w[2]}`}${w[3] ? `, ${w[3]} % critique (+${w[4]})` : ''}${w[5] ? `, ${w[5]} coup${w[5] > 1 ? 's' : ''} par tour` : ''}${w[6] ? ', à deux mains' : ''}` : '', d = x && x[0] || '', n = P ? Object.values(build().slots).filter(q => P.e.includes(q.id)).length : 0;
  return `<header>${ico(t, t.o)}<div><b>${esc(t.n)}</b><small>${esc(it?.y || 'Ressource')}${t.l ? `, niveau ${t.l}` : ''}${x && x[1] ? `, ${nb(x[1])} pod${x[1] > 1 ? 's' : ''}` : ''}</small>${P ? `<small class="pan">${esc(P.n)}${n ? `, ${n} sur ${P.e.length}` : ''}</small>` : ''}</div></header>${it?.d || arme ? `<p>${(it.d || []).map(q => `<span class="${/Terre|Neutre/.test(q) ? 'terre' : /Feu/.test(q) ? 'feu' : /Eau/.test(q) ? 'eau' : /Air/.test(q) ? 'air' : ''}">${esc(q)}</span>`).join('<br>')}${arme ? `<small>${esc(arme)}</small>` : ''}</p>` : ''}${st || exo ? `<ul>${st}${exo}</ul>` : ''}${it?.u ? '<p class="gris">Bonus inconnus dans les données.</p>' : ''}${it?.t ? `<p class="fx">${it.t.map(esc).join('\n')}</p>` : ''}${it?.c ? `<p><small>Conditions</small>${esc(it.c)}</p>` : ''}${d ? `<p class="desc">${esc(d.length > 420 ? d.slice(0, 400).replace(/\s+\S*$/, '') + '…' : d)}</p>` : ''}`;
}
const tipHide = () => { clearTimeout(TIP.t); TIP.el = null; const b = $('#tip'); if (b) b.hidden = true; };
const tipRow = n => { const o = n?.closest?.(TIPROW) || n?.closest?.('[data-tip]'); return o && (o.dataset.tip ? o : o.querySelector('[data-tip]')) ? o : null; };
const tipId = o => +(o.dataset.tip || o.querySelector('[data-tip]').dataset.tip);
function tipShow(o, key) {
  const b = $('#tip'), id = tipId(o); if (!o.isConnected) return; if (S.game === 'dofus3' && !TX) loadTX().then(() => { if (TIP.el === o && !b.hidden && o.isConnected) tipShow(o, key); });
  b.innerHTML = tipHtml(id, o.matches('.case') ? o.dataset.k : ''); b.hidden = false; const q = o.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, W = innerWidth, H = innerHeight, px = key ? q.left + 30 : TIP.x, py = key ? q.bottom - 8 : TIP.y;
  let x = px + 18, y = py + 14; if (x + w > W - 8) x = px - w - 14; if (x < 8) x = Math.max(8, Math.min(W - w - 8, px - w / 2)); if (y + h > H - 8) y = Math.max(8, H - h - 8); if (px > x - 4 && px < x + w + 4 && py > y - 4 && py < y + h + 4) y = py - h - 14 > 8 ? py - h - 14 : y; // jamais sous le curseur si la place existe
  b.style.left = x + 'px'; b.style.top = y + 'px';
}
document.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; TIP.x = e.clientX; TIP.y = e.clientY; if (e.buttons) return TIP.el && tipHide(); const o = tipRow(e.target); if (o === TIP.el) return; const was = TIP.el && !$('#tip').hidden; tipHide(); if (!o) return; TIP.el = o; TIP.t = setTimeout(() => { if (TIP.el === o) tipShow(o); }, was ? 60 : 280); }, { passive: true });
document.addEventListener('focusin', e => { if (!e.target.matches(':focus-visible')) return; const o = tipRow(e.target); tipHide(); if (o) { TIP.el = o; TIP.t = setTimeout(() => { if (TIP.el === o) tipShow(o, true); }, 500); } });
for (const n of ['pointerdown', 'focusout', 'wheel', 'blur']) addEventListener(n, tipHide, { capture: true, passive: true }); document.documentElement.addEventListener('pointerleave', tipHide);
document.addEventListener('keydown', e => { if (e.key === 'Escape') tipHide(); }, true);
// L'écran vient d'être redessiné : la bulle reste si le même objet est toujours sous la souris.
function tipKeep() { if (!TIP.el || TIP.el.isConnected) return; const b = $('#tip'), open = !b.hidden, id = tipId(TIP.el), o = tipRow(document.elementFromPoint(TIP.x, TIP.y)); if (open && o && tipId(o) === id) { TIP.el = o; tipShow(o); } else tipHide(); }

/* où trouver un objet : butin, récolte, quêtes, recette et composants (données DofusDB, Dofus 3 seulement) */
let BT = null, btP = null; const FI = { l: [], from: null, all: false };
const loadBT = () => btP ||= fetch('data-butin.json').then(r => r.json()).then(d => { BT = d; }).catch(e => { btP = null; throw e; });
const hasBT = () => S.game === 'dofus3' && BT;
const thing = k => { const it = item(+k) || (DB.dofus3 && S.game === 'dofus3' ? DB.dofus3.items.find(i => i.i === +k) : null), b = hasBT() && BT.i[k]; return { i: +k, n: it?.n || b?.[3] || iname(k), g: it?.g || b?.[0], o: it?.o || 'craft', l: it?.l || b?.[1] || 0, it, f: b?.[2] || 0 }; };
const pct = v => v < .01 ? nb(Math.round(v * 1000) / 1000) : nb(v), rate = d => d[1] === d[2] ? `${pct(d[2])} %` : d[1] ? `${pct(d[1])} à ${pct(d[2])} %` : `jusqu'à ${pct(d[2])} %`;
const mob = d => { const m = BT.m[d[0]] || ['?', 0, 0, 0, [], 0]; return { n: m[0], lv: m[1] === m[2] ? `niv. ${m[1]}` : `niv. ${m[1]} à ${m[2]}`, tag: m[3] & 1 ? 'boss' : m[3] & 2 ? 'archimonstre' : '', z: m[4].map(i => BT.s[i]).filter(Boolean), nz: m[5] }; };
// Les monstres à la portée du personnage d'abord, puis par taux. Sans niveau connu, seulement par taux.
const drops = k => { const l = (hasBT() && BT.d[k] || []).filter(Array.isArray), far = d => { const m = BT.m[d[0]]; return S.lvl && m && m[1] > S.lvl + 15 ? 1 : 0; }; return l.sort((a, b) => far(a) - far(b) || b[2] - a[2]); }, recipe = k => { const b = hasBT() && BT.r[k]; if (b) return { job: BT.j[b[0]], l: b[1], r: b[2] }; const it = item(+k); return it?.r ? { job: '', l: 0, r: it.r } : null; };
const harvest = k => { const h = hasBT() && BT.h[k]; return h ? `Récolte : ${BT.j[h[0]]} niveau ${h[1]}` : ''; };
const others = k => { const f = thing(k).f; return [f & 1 && 'récompense de quête', f & 2 && 'récompense de succès'].filter(Boolean); };
// Une ligne courte : la meilleure façon d'obtenir l'objet.
function brief(k) {
  if (!hasBT()) return ''; const d = drops(k), h = harvest(k); if (h) return h;
  if (d.length) { const m = mob(d[0]); return `${m.n} (${m.lv}), ${rate(d[0])}${m.z[0] ? `, ${m.z[0]}` : ''}${d.length > 1 ? `. Et ${d.length - 1} autre${d.length > 2 ? 's' : ''} monstre${d.length > 2 ? 's' : ''}` : ''}`; }
  if (recipe(k)) return 'À fabriquer aussi'; const o = others(k); return o.length ? o.join(', ').replace(/^./, x => x.toUpperCase()) : 'Pas de source connue (marchand, élevage, événement ou hôtel de vente)';
}
function openFiche(k) { FI.l = [+k]; FI.from = UI.dlg; FI.all = false; dlg(ficheDlg); if (S.game === 'dofus3' && !BT) loadBT().then(() => { if (UI.dlg === ficheDlg) render(); }, e => toast('Données illisibles : ' + e.message)); }
A.fiche = t => { const k = +t.dataset.id; if (UI.dlg === ficheDlg) { FI.l.push(k); FI.all = false; render(); const b = $('#dlg .boite>div'); if (b) b.scrollTop = 0; } else openFiche(k); };
A.fback = () => { FI.all = false; if (FI.l.length > 1) { FI.l.pop(); render(); } else if (FI.from) { const f = FI.from; FI.from = null; dlg(f); } else close(); }; A.fall = () => { FI.all = true; render(); };
function ficheDlg() {
  const k = FI.l[FI.l.length - 1], t = thing(k), R = recipe(k), wait = S.game === 'dofus3' && !BT, d = drops(k), oth = others(k), h = harvest(k), show = FI.all ? d : d.slice(0, 6), more = (hasBT() && BT.d[k] || []).find(x => !Array.isArray(x)) || 0;
  const where = S.game !== 'dofus3' ? '<p class="gris">Les lieux de drop ne sont disponibles que pour Dofus 3.</p>' : wait ? '<p class="gris">Chargement…</p>' : `${h ? `<p>${esc(h)}.</p>` : ''}${d.length ? `<ul class="butins">${show.map(x => { const m = mob(x), c = BT.c[x[3]]; return `<li><div><b>${esc(m.n)}</b> <span class="gris">${m.lv}${m.tag ? ', ' + m.tag : ''}</span></div><b class="num">${rate(x)}</b><small>${m.z.length ? m.z.map(esc).join(' ; ') + (m.nz > m.z.length ? ` et ${m.nz - m.z.length} autres zones` : '') : 'Zone non précisée'}${c ? `<br><span class="eau">Condition : ${esc(c)}</span>` : ''}</small></li>`; }).join('')}</ul>${d.length > show.length ? `<button class="lien" data-a="fall" id="fall">Voir les ${d.length - show.length} autres monstres</button>` : more > d.length ? `<p class="gris petit">Et ${more - d.length} autres monstres, avec un taux plus bas.</p>` : ''}` : ''}${oth.length ? `<p>${d.length || h ? 'Aussi' : 'S\'obtient en'} : ${oth.join(' et ')}.</p>` : ''}${!d.length && !h && !oth.length ? `<p class="gris">${R ? 'Aucun monstre ne le donne : il se fabrique.' : 'Aucune source connue dans les données. C\'est en général un achat à un marchand, un objet d\'élevage ou d\'événement. Regarde aussi à l\'hôtel de vente.'}</p>` : ''}${d.length ? '<p class="gris petit">Taux de base, à 100 de prospection.</p>' : ''}`;
  const rec = R ? `<h3 style="margin:16px 0 4px">Recette</h3><p class="gris" style="margin-bottom:4px">${R.job && R.job !== 'Base' ? `${esc(R.job)} niveau ${R.l}` : R.job ? 'Sans métier' : t.l ? 'Niveau ' + t.l : ''}</p>${R.r.map(([i, q]) => { const g = thing(i); return `<button class="res" data-a="fiche" data-id="${i}" data-f="fi-${i}">${ico(g)}<span><b class="num">${nb(q)}</b> ${esc(g.n)}<small>${wait ? '' : esc(brief(i))}</small></span><span class="gris">Détail</span></button>`; }).join('')}` : '';
  return boite(t.n, `<div class="dtete">${ico(t, t.o)}<div><p>${esc(t.it?.y || 'Ressource')}${t.l ? `, niveau ${t.l}` : ''}</p></div></div><h3 style="margin-bottom:4px">Où le trouver</h3>${where}${rec}${hasBT() ? '<p class="gris petit" style="margin-top:14px">Source : DofusDB.</p>' : ''}`,
    `${FI.l.length > 1 || FI.from ? '<button data-a="fback" id="fback">Retour</button>' : ''}${R && item(k)?.r ? `<button data-a="fcraft" data-id="${k}">Ajouter aux crafts</button>` : ''}${R ? `<button data-a="flist" data-id="${k}">Liste des ingrédients à cocher</button>` : ''}`);
}
A.fcraft = t => { const id = +t.dataset.id; if (!crafts().some(c => c.id === id)) crafts().push({ id, q: 1, s: 0 }); S.view = 'craft'; UI.dlg = null; up(); toast('Ajouté aux crafts'); };
A.flist = t => { const k = +t.dataset.id; UI.dlg = null; newList('Fabriquer : ' + thing(k).n, recipe(k).r.map(([i, q]) => { const b = brief(i); return `${nb(q)} ${thing(i).n}${b ? ' : ' + b : ''}`; })); };
const whereBtn = i => i > 0 && (S.game === 'dofus3' || item(i)?.r) ? `<button data-a="fiche" data-id="${i}" data-f="ou-${i}">Où l'obtenir</button>` : '';

/* panoplie entière */
const setList = q => { const n = C.norm(q || ''); return idx.allSets.filter(s => C.norm(s.n).includes(n)).sort((a, b) => b.l - a.l).slice(0, 60).map(s => `<button class="res" data-a="doset" data-id="${s.i}">${svg('equip')}<span>${esc(s.n)}<small>${s.e.length} objets</small></span><span class="num gris">${s.l || ''}</span></button>`).join('') || '<p class="gris">Aucune panoplie trouvée.</p>'; };
A.fullset = () => { UI.q = ''; dlg(() => boite('Équiper une panoplie', `<p class="gris" style="margin-bottom:8px">Ses pièces remplacent celles des mêmes emplacements. Tu peux ensuite retirer celles que tu n'as pas.</p><input type="search" id="q" data-i="qs" autofocus placeholder="Nom de la panoplie" value="${esc(UI.q)}" style="width:100%;margin-bottom:10px"><div id="res">${setList(UI.q)}</div>`)); };
IN.qs = t => { UI.q = t.value; $('#res').innerHTML = setList(t.value); };
function putItem(b, it, used) { const kd = it.o === '*' ? 'arme' : it.o, ks = SLOTS.map(s => s[0]).filter(s => kind(s) === kd && !used.has(s)); const k = ks.find(s => !b.slots[s]) || ks[0]; if (!k) return false; b.slots[k] = { id: it.i }; used.add(k); return true; }
A.doset = t => { const s = set(+t.dataset.id); undoable(s.n + ' équipée', () => { const b = build(), used = new Set(); s.e.map(item).filter(Boolean).forEach(it => putItem(b, it, used)); UI.dlg = null; }); };
A.setinfo = t => { const s = set(+t.dataset.id); dlg(() => { const worn = new Set(Object.values(build().slots).map(e => e.id)); return boite(s.n, `${s.e.map(item).filter(Boolean).map(i => `<div class="res">${ico(i)}<span>${esc(i.n)}<small>${esc(mini(i))}</small></span><span class="ligne">${whereBtn(i.i)}${worn.has(i.i) ? '<span class="gris">Équipé</span>' : `<button data-a="putone" data-id="${i.i}">Équiper</button>`}</span></div>`).join('')}<h3 style="margin:14px 0 4px">Bonus selon le nombre d'objets</h3>${Object.keys(s.b).map(n => `<p style="margin-bottom:6px"><b class="num">${n} objets :</b> ${s.b[n].s.map(([k, v]) => `<span class="${v < 0 ? 'moins' : C.elem(k)}">${esc(C.fmt(k, v))}</span>`).join(', ')}</p>`).join('')}`); }); };
A.putone = t => { putItem(build(), item(+t.dataset.id), new Set()); up(); };

/* optimiseur : meilleur équipement pour un niveau et des éléments */
const EL4 = [['terre', 45], ['feu', 13], ['eau', 22], ['air', 36]], OP = { run: 0, res: null, lvl: 0, src: null };
const elName = l => l.map(e => Opti.NAME[e]).join(', ').replace(/, ([^,]+)$/, ' et $1'), elKind = l => !l.length ? 'Choisis au moins un élément.' : (l.length === 1 ? 'Mono-élément : ' : l.length === 2 ? 'Bi-élément : ' : 'Multi-élément : ') + elName(l);
const SRC = w => w === undefined || w < 0 ? '' : w & 8 ? 'fabricable' : w & 16 ? 'butin' : w & 32 ? 'quête' : w & 64 ? 'succès' : w & 128 ? 'élevage' : w & 2 ? 'en vente' : '';
// Classe utilisée pour le calcul : celle choisie, sinon celle du personnage scanné. « 0 » : calcul général.
let KC = null; const loadKC = async () => { KC ||= await fetch('data-classes.json').then(r => r.json()); };
const optiCls = () => { if (!KC || S.game !== 'dofus3') return ''; const c = S.opti.cls; if (c === '0') return ''; if (KC.c[c]) return c; const n = C.norm(S.ch?.cls || ''); return (n && Object.keys(KC.c).find(k => C.norm(KC.c[k].n) === n)) || ''; };
CH.ocls = t => { S.opti.cls = t.value; up(); };
A.opti = async () => {
  if (S.game === 'dofus3') try { await loadKC(); } catch (e) { toast('Données des classes illisibles : ' + e.message); }
  OP.res = null; OP.lvl = S.lvl || S.sheet?.lvl || OP.lvl || 0; const st = S.sheet?.st || {}; if (!S.opti.el.length) { const top = EL4.map(([e, k]) => [st[k] || 0, e]).sort((a, b) => b[0] - a[0]); if (top[0][0] > top[1][0]) S.opti.el = [top[0][1]]; }
  dlg(optiForm);
};
const optiForm = () => { const o = S.opti, k0 = optiCls(); return boite('Optimiser mon équipement', `<div class="pile">${KC && S.game === 'dofus3' ? `<label class="champ" style="display:block"><b>Classe</b> <select data-c="ocls" id="ocls"><option value="0"${k0 ? '' : ' selected'}>Aucune (calcul général)</option>${Object.entries(KC.c).sort((a, b) => a[1].n.localeCompare(b[1].n, 'fr')).map(([k, c]) => `<option value="${k}"${k === k0 ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select><small class="gris" style="display:block;margin-top:4px">${k0 ? (KC.c[k0].i.some(i => i[1] > 0 && i[2].some(x => x[4] > 0)) ? 'Le calcul compte tes sorts et tes invocations, qui reprennent une partie de tes caractéristiques.' : 'Le calcul compte les vrais dégâts de tes sorts.') : 'Sans classe, le calcul suppose un sort moyen.'}${DB.dofus3?.v && DB.dofus3.v !== KC.v ? ` Attention : les objets sont en ${esc(DB.dofus3.v)}, les sorts en ${esc(KC.v)}.` : ''}</small></label>` : ''}<fieldset class="champ"><legend>Quels éléments ? Coches-en un pour du mono, deux pour du bi, trois ou quatre pour du multi.</legend><div class="elems">${EL4.map(([e, k]) => `<label class="elchoix ${e}"><input type="checkbox" data-c="oel" data-e="${e}" id="oel-${e}"${o.el.includes(e) ? ' checked' : ''}><b>${Opti.NAME[e]}</b><small>${C.label(k)}</small></label>`).join('')}</div><p class="gris" id="okind" aria-live="polite">${esc(elKind(o.el))}</p></fieldset>
  <label class="ligne">Niveau <input type="number" min="1" max="200" data-c="olvl" id="olvl" value="${OP.lvl || ''}" style="width:84px"></label>
  <fieldset class="champ"><legend>Priorité</legend><div class="ligne">${Object.entries(Opti.STYLE).map(([k, v]) => `<label class="ligne"><input type="radio" name="ostyle" data-c="ostyle" id="os-${k}" value="${k}"${o.style === k ? ' checked' : ''}>${v[0]}</label>`).join('')}</div></fieldset>
  <label class="ligne"><input type="checkbox" data-c="odofus" id="odofus"${o.dofus ? ' checked' : ''}>Autoriser les Dofus (longs à obtenir)</label></div>`, `<button class="plein" data-a="ogo" id="ogo"${o.el.length ? '' : ' disabled'}>Chercher le meilleur équipement</button>`); };
CH.oel = t => { const e = t.dataset.e, l = S.opti.el; S.opti.el = EL4.map(q => q[0]).filter(q => q === e ? t.checked : l.includes(q)); up(); }; CH.olvl = t => { OP.lvl = Math.max(1, Math.min(200, Math.round(num(t.value)) || 0)); up(); }; CH.ostyle = t => { S.opti.style = t.value; up(); }; CH.odofus = t => { S.opti.dofus = t.checked; up(); };
A.ogo = async () => {
  const f = $('#olvl'); if (f) OP.lvl = Math.round(num(f.value)); if (!(OP.lvl >= 1 && OP.lvl <= 200)) return toast('Entre ton niveau, de 1 à 200.'); if (!S.opti.el.length) return toast('Choisis au moins un élément.');
  const id = ++OP.run, o = { level: OP.lvl, elements: [...S.opti.el], style: S.opti.style, dofus: S.opti.dofus, roll: 'moy', cls: optiCls() }; o.kit = o.cls ? KC.c[o.cls] : null; dlg(() => boite('Optimiser mon équipement', `<div class="pile"><p>Je compare les objets et les panoplies jusqu'au niveau ${o.level}…</p><progress id="oprog" max="1" value="0" style="width:100%"></progress></div>`, '<button data-a="opti">Annuler</button>'));
  await new Promise(r => setTimeout(r, 30)); OP.src ||= await fetch('data-sources.json').then(r => r.json()); const m = Opti.make({ items: idx.all, sets: idx.allSets, src: OP.src }, o), it = m.run(o.level < 90 ? 3000 : 8000); let r, t = performance.now();
  while (!(r = it.next()).done) { if (performance.now() - t > 40) { const p = $('#oprog'); if (p) p.value = Math.min(1, r.value); await new Promise(z => setTimeout(z)); t = performance.now(); } if (OP.run !== id || !UI.dlg || !$('#oprog')) return; }
  const b = build(), R = calc(b); OP.res = { r: r.value, o, now: R.perItem.length ? m.grade(R.total) : null, from: b.id }; dlg(optiRes);
};
const optiRes = () => {
  const { r, o, now } = OP.res, worn = new Set(Object.values(build().slots).map(e => e.id)), its = SLOTS.filter(s => r.slots[s[0]]).map(s => [s, item(r.slots[s[0]])]), by = new Map(); its.forEach(([, it]) => { if (it.p !== undefined && set(it.p)) by.set(it.p, (by.get(it.p) || 0) + 1); });
  const keys = [12, 8, 31, 9, ...o.elements.map(e => Opti.ELEM[e][0]), 32, 29], pc = (a, b) => { const d = Math.round((a / b - 1) * 100); return `<td class="tot">${d > 0 ? '+' : ''}${d} %</td>`; }, cap = (k, v) => k === 12 ? Math.min(12, v) : k === 8 || k === 31 || k === 28 ? Math.min(6, v) : v;
  const row = (n, a, b, x) => `<tr><td>${n}</td>${now ? `<td>${nb(Math.round(b))}</td>` : ''}<td class="tot">${nb(Math.round(a))}</td>${now ? x || `<td>${a - b > 0 ? '+' : ''}${nb(Math.round(a - b))}</td>` : ''}</tr>`;
  const act = [...by].filter(([p, n]) => n > 1 && C.bonusAt(set(p), n)), worse = now && r.score <= now.score * 1.001;
  const x = (n, k) => `${esc(n)}${k > 1 ? ` ×${k}` : ''}`, tour = r.plan?.length ? `<section class="tourk"><h3>${esc(o.kit.n)} : le tour qui sert au calcul</h3>${r.plan.map(p => `<p>${r.plan.length > 1 ? `<b class="${p.el}">${Opti.NAME[p.el]}</b> : ` : ''}${p.spells.map(q => x(...q)).join(', ') || 'aucun sort'}${p.summons.length ? `<br><span class="gris">Invocations en jeu :</span> ${p.summons.map(q => x(...q)).join(', ')}` : ''}</p>`).join('')}</section>` : o.kit ? `<p class="gris">${esc(o.kit.n)} n'a pas encore de sort de cet élément à ce niveau : calcul général.</p>` : '';
  if (o.kit && r.plan?.some(p => p.summons.length) && !keys.includes(28)) keys.splice(3, 0, 28);
  return boite(`${o.kit ? o.kit.n + ', ' : ''}${elKind(o.elements).replace(' : ', ' ')}, niveau ${o.level}`, `<div class="pile">${worse ? '<div class="avis">Ton équipement actuel fait déjà aussi bien, sans doute grâce à tes jets ou à tes exos. Voici quand même le meilleur que je trouve.</div>' : ''}
  <table class="tab"><thead><tr><th></th>${now ? '<th>Actuel</th>' : ''}<th>Proposé</th>${now ? '<th>Écart</th>' : ''}</tr></thead><tbody>${row('Dégâts par tour (estimation)', r.damage, now?.damage, now && pc(r.damage, now.damage))}${row('Points de vie, résistances comprises', r.tough, now?.tough, now && pc(r.tough, now.tough))}${keys.map(k => row(esc(C.label(k)), cap(k, r.total[k]), now && cap(k, now.total[k]))).join('')}</tbody></table>
  ${act.length ? `<div class="panos">${act.map(([p, n], i) => `<article class="pano" style="${col(i)}"><h3>${esc(set(p).n)}</h3><span class="gris petit">${n} objets</span><ul>${li(new Map(C.bonusAt(set(p), n).s.map(([k, v]) => [String(k), v])))}</ul></article>`).join('')}</div>` : ''}
  ${tour}
  <div>${its.map(([s, it]) => `<div class="res">${ico(it, kind(s[0]))}<span>${esc(it.n)}<small>${s[1].replace(/ ou .*| \d$/, '')}${it.p !== undefined && set(it.p) ? ', ' + esc(set(it.p).n) : ''}${SRC(OP.src[it.i]) ? ', ' + SRC(OP.src[it.i]) : ''}</small></span>${worn.has(it.i) ? '<span class="gris">Déjà porté</span>' : whereBtn(it.i)}</div>`).join('')}</div>
  <p class="gris petit">Calcul avec des jets moyens, tous tes points mis dans ${o.elements.length > 1 ? 'ces éléments à parts égales' : "l'élément choisi"}, et un familier au niveau maximum. Ni les prix, ni les effets spéciaux écrits en texte, ni les dégâts de l'arme ne comptent.${r.kit ? ` Sorts et invocations de Dofus 3 (${esc(KC.v)}, données DofusDB), sur une seule cible. Les sorts à longue relance, les bonus lancés en combat et les sorts selon la vie du lanceur ne comptent pas.${r.plan.some(p => p.summons.length) ? ' Une invocation est supposée vivre 3 tours et attaquer 4 fois sur 5.' : ''}` : ''}</p></div>`, '<button class="plein" data-a="okeep" id="okeep">Créer cet équipement</button><button data-a="oform">Changer les critères</button>');
};
A.oform = () => { OP.res = null; dlg(optiForm); };
A.okeep = () => { const { r, o, from } = OP.res; UI.cmp = from; addB({ id: uid(), n: `Opti ${o.kit ? o.kit.n + ' ' : ''}${elName(o.elements)} niv. ${o.level}`, slots: Object.fromEntries(Object.entries(r.slots).map(([k, i]) => [k, { id: i }])), roll: 'moy', opti: true, base: { ...build().base } }); toast("Équipement créé. L'ancien est toujours dans la liste."); };

/* caractéristiques de base */
A.base = () => dlg(() => boite('Ma base', `<p style="margin-bottom:8px">Points investis, parchemins, PA et PM de ton personnage sans équipement. Une colonne « Avec ma base » s'ajoute au tableau.</p>${[12, 8, 9, 10, 45, 13, 22, 36].map(k => `<div class="jet"><span class="${C.elem(k)}">${C.label(k)}</span><span></span><input type="number" data-c="base" data-s="${k}" id="b-${k}" value="${build().base?.[k] ?? ''}" aria-label="${C.label(k)}"><span></span></div>`).join('')}`, '<button class="plein" data-a="close">Terminé</button>'));
CH.base = t => { const b = build(); b.base ||= {}; if (t.value === '') delete b.base[t.dataset.s]; else b.base[t.dataset.s] = num(t.value); up(); };

/* création à la main */
const effTxt = s => s.map(l => { const p = C.isPct(l[0]), n = l[2] === undefined || l[1] === l[2] ? l[1] : l[1] + ' à ' + l[2]; return n + (p ? '% ' + C.label(l[0]).slice(2) : ' ' + C.label(l[0])); }).join('\n');
const KINDS = [['chapeau', 'Chapeau'], ['cape', 'Cape'], ['amulette', 'Amulette'], ['anneau', 'Anneau'], ['ceinture', 'Ceinture'], ['bottes', 'Bottes'], ['arme', 'Arme'], ['bouclier', 'Bouclier'], ['familier', 'Familier ou monture'], ['dofus', 'Dofus ou trophée']];
A.newitem = t => {
  const o = t.dataset.id && item(+t.dataset.id), kd = o ? o.o : t.dataset.k ? kind(t.dataset.k) : 'chapeau';
  dlg(() => boite(o ? "Modifier l'objet" : 'Créer un objet', `<form data-s="saveitem" class="pile" id="fi"><input type="hidden" name="id" value="${o ? o.i : ''}"><input type="hidden" name="slot" value="${t.dataset.k || ''}"><label>Nom<br><input name="n" required autofocus style="width:100%" value="${esc(o ? o.n : UI.q || '')}"></label><div class="ligne"><label>Emplacement<br><select name="o">${KINDS.map(([k, n]) => `<option value="${k}"${k === kd ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Niveau<br><input type="number" name="l" value="${o ? o.l : ''}"></label><label style="flex:1">Panoplie<br><select name="p" style="width:100%"><option value="">Aucune</option>${idx.allSets.map(s => `<option value="${s.i}"${o && o.p === s.i ? ' selected' : ''}>${esc(s.n)}</option>`).join('')}</select></label></div><label>Bonus, un par ligne<br><textarea name="s" rows="7" placeholder="21 à 30 Force&#10;150 Vitalité&#10;5% Résistance Feu&#10;1 PA">${o ? esc(effTxt(o.s)) : ''}</textarea></label></form>`, `<button class="plein" form="fi">Enregistrer l'objet</button>`));
};
const nextId = () => Math.min(0, ...cust().items.map(x => x.i), ...cust().sets.map(x => x.i)) - 1;
const badLine = p => { const b = p.find(x => x.bad); if (b) toast(`Ligne illisible : « ${b.bad} ». Écris un nombre puis la caractéristique.`); return !!b; };
A.saveitem = (f, d) => {
  const p = C.parseEffects(d.s); if (badLine(p)) return; const l = cust().items, id = d.id ? +d.id : nextId(), old = l.find(x => x.i === id);
  const o = { i: id, n: d.n.trim(), y: KINDS.find(k => k[0] === d.o)[1], o: d.o, l: num(d.l), s: p.map(x => [x.k, x.min, x.max]) }; if (d.p) o.p = +d.p;
  cust().sets.forEach(s => s.e = s.e.filter(x => x !== id)); const cs = o.p !== undefined && cust().sets.find(s => s.i === o.p); if (cs) cs.e.push(id);
  if (old) Object.assign(l, l.map(x => x.i === id ? o : x)); else l.push(o);
  index(); if (d.slot && kind(d.slot) === d.o) build().slots[d.slot] = { id }; UI.dlg = null; up(); toast('Objet enregistré');
};
A.newset = t => { const o = t.dataset.id && set(+t.dataset.id); dlg(() => boite(o ? 'Modifier la panoplie' : 'Créer une panoplie', `<form data-s="saveset" class="pile" id="fp"><input type="hidden" name="id" value="${o ? o.i : ''}"><label>Nom<br><input name="n" required autofocus style="width:100%" value="${esc(o ? o.n : '')}"></label><p class="gris">Pour chaque nombre d'objets, écris le bonus total affiché en jeu, séparé par des virgules.</p>${[2, 3, 4, 5, 6, 7, 8].map(n => `<label class="ligne"><span class="num" style="width:62px">${n} objets</span><input name="b${n}" style="flex:1" placeholder="${n === 2 ? '10 Force, 20 Vitalité' : ''}" value="${o && o.b[n] ? esc(effTxt(o.b[n].s.map(x => [x[0], x[1]])).replace(/\n/g, ', ')) : ''}"></label>`).join('')}<p class="gris">Crée ensuite chaque objet et choisis cette panoplie dans sa fiche.</p></form>`, `<button class="plein" form="fp">Enregistrer la panoplie</button>`)); };
A.saveset = (f, d) => { const b = {}; for (let n = 2; n < 9; n++) { const p = C.parseEffects(d['b' + n]); if (badLine(p)) return; if (p.length) b[n] = { s: p.map(x => [x.k, x.max]) }; } const l = cust().sets, id = d.id ? +d.id : nextId(), old = l.find(x => x.i === id); if (old) Object.assign(old, { n: d.n.trim(), b }); else l.push({ i: id, n: d.n.trim(), l: 0, e: [], b }); index(); UI.dlg = null; up(); toast('Panoplie enregistrée'); };

/* ---------- scan du personnage : image de l'écran seulement ---------- */
const JOBS = { Récolte: ['Alchimiste', 'Bûcheron', 'Chasseur', 'Mineur', 'Paysan', 'Pêcheur'], Élevage: ['Éleveur'], Artisanat: ['Bijoutier', 'Bricoleur', 'Cordonnier', 'Façonneur', 'Forgeron', 'Sculpteur', 'Tailleur'], Forgemagie: ['Cordomage', 'Costumage', 'Façomage', 'Forgemage', 'Joaillomage', 'Sculptemage'] }, ALLJOBS = Object.values(JOBS).flat();
const SC = { on: false, slots: {}, msg: '', win: null, icons: false, level: 0, prog: '', busy: false, run: 0, shot: '' };
const bank = new Map(); // icônes déjà chargées
let scanIdx = null;
async function iconSet(kd, level) {
  const m = new Map(); DB.dofus3.items.forEach(i => { if (i.o === kd && i.g && i.l <= level) m.set(i.g, 1); }); return [...m.keys()];
}
async function loadIcons(kinds, level) {
  const want = [...new Set((await Promise.all(kinds.map(k => iconSet(k, level)))).flat())].filter(g => !bank.has(g)); let n = 0, ko = 0;
  const work = async () => { while (want.length) { const g = want.pop(); try { const r = await fetch('/api/icon?g=' + g, { headers: { 'X-Besace': BESACE_TOKEN } }); if (!r.ok) throw 0; bank.set(g, await createImageBitmap(await r.blob())); } catch { ko++; if (ko > 25 && ko > n) { want.length = 0; throw new Error("impossible de charger les icônes, vérifie ta connexion"); } } n++; if (n % 15 === 0) { SC.prog = `Icônes : ${n} sur ${n + want.length} (la première fois seulement)`; scanMsg(); } } };
  await Promise.all([work(), work(), work(), work()]); SC.prog = '';
}
const scanMsg = t => { if (t !== undefined) SC.msg = t; const e = $('#scmsg'); if (e) e.textContent = SC.prog || SC.msg; };
const byIcon = (g, kd) => DB.dofus3.items.filter(i => i.g === g && i.o === kd);
async function readIcons(cv, win) {
  const keys = Object.keys(Icons.SLOTS), pat = {}; keys.forEach(k => { const p = Icons.slotPatch(cv, win, k), l = Icons.light(Icons.background(p)); if (l >= (k.startsWith('dofus') ? 56 : 46)) pat[k] = p; });
  if (!Object.keys(pat).length) throw new Error("tous les emplacements semblent vides");
  SC.used = topLevel(); await loadIcons([...new Set(Object.keys(pat).map(kind))], SC.used);
  const pool = {}; for (const k in pat) pool[kind(k)] ||= (await iconSet(kind(k), SC.used)).filter(g => bank.has(g)).map(g => ({ g, img: bank.get(g) }));
  const rest = () => new Promise(r => setTimeout(r)), run = async w => { const o = {}, ks = Object.keys(pat); for (const [n, k] of ks.entries()) { const p = Icons.slotPatch(cv, w, k), l = pool[kind(k)], a = []; for (let i = 0; i < l.length; i += 60) { a.push(...Icons.match(p, l.slice(i, i + 60))); await rest(); } o[k] = a.sort((x, y) => y.s - x.s).slice(0, 4); SC.prog = `Objets : ${n + 1} sur ${ks.length}`; scanMsg(); } SC.prog = ''; return o; };
  let m = await run(win); const good = k => m[k][0] && m[k][0].s > .55 && m[k][0].s - (m[k][1]?.s || 0) > .1;
  const w2 = await Icons.refine(cv, win, Object.keys(m).filter(good).map(k => [k, bank.get(m[k][0].g)])); if (w2 !== win) m = await run(w2);
  if (!Object.keys(m).some(good)) throw new Error("aucun objet reconnu : vérifie que rien ne recouvre l'inventaire, surtout pas la Besace");
  SC.win = w2;
  for (const k of keys) {
    const c = m[k]; if (!c || !c[0]) { if (!pat[k]) delete SC.slots[k]; continue; }
    const best = c[0], gap = best.s - (c[1]?.s || 0), alts = c.filter(x => x.s > .3).flatMap(x => byIcon(x.g, kind(k)));
    if (best.s < .4) { SC.slots[k] = { q: 'no', alts }; continue; }
    const same = byIcon(best.g, kind(k)), old = SC.slots[k], it = same[0];
    SC.slots[k] = old && old.read ? old : { it, q: best.s >= .6 && gap >= .12 && same.length === 1 ? 'ok' : 'doute', alts };
  }
  SC.icons = true;
}
// Une infobulle lue : on l'attribue à l'emplacement sous la souris, sinon d'après l'objet.
function putRead(r, slot) {
  const it = r.it, kd = it.o; let k = slot && kind(slot) === kd ? slot : null;
  if (slot && !k) return false;
  if (!k) k = Object.keys(SC.slots).find(x => SC.slots[x].it?.i === it.i) || SLOTS.map(x => x[0]).filter(x => kind(x) === kd).find(x => !SC.slots[x]) || SLOTS.map(x => x[0]).find(x => kind(x) === kd);
  const v = {}, x = []; r.got.forEach(g => { if (g.exo) x.push([g.k, g.v]); else v[g.k] = g.v; });
  SC.slots[k] = { it, q: 'ok', read: { v, x, miss: r.miss, odd: r.got.filter(g => g.exo || g.over || g.alt !== undefined).map(g => g.k) }, alts: [] }; return k;
}
const blip = ok => { try { const a = audio(), o = a.createOscillator(), g = a.createGain(); a.resume(); o.frequency.value = ok ? 1040 : 300; g.gain.value = .08; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .07); } catch { } };
const needRoll = s => s.it && !s.read && s.it.s.some(l => l[1] !== l[2]);
// Fenêtres du jeu visibles, avec leur type. Le titre n'est relu que si le bandeau a changé.
const titles = new Map();
async function views(cv) {
  const g = cv.getContext('2d', { willReadFrequently: true }), out = [];
  for (const b of Icons.findBands(cv)) {
    if (b.w < 260 || b.w / b.h < 8) continue;
    const p = g.getImageData(b.x, b.y, b.w, b.h).data; let k = [b.w, b.h].join(); for (let n = 0; n < 48; n++) { const i = (((b.h * (.3 + n % 3 * .2)) | 0) * b.w + (b.w * (.3 + n / 48 * .4) | 0)) * 4; k += ',' + (p[i] >> 4) + (p[i + 1] >> 4); }
    if (!titles.has(k)) { if (titles.size > 80) titles.clear(); titles.set(k, await Scan.title(cv, b)); }
    const t = titles.get(k); if (t && !(t === 'inv' && b.w / b.h < 17)) out.push({ t, b });
  }
  return out;
}
const sig = (cv, x, y, w, h) => { const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x, y, Math.min(w, cv.width - x), Math.min(h, cv.height - y)).data; let a = 0; for (let i = 0; i < d.length; i += 388) a = (a * 31 + (d[i] >> 3)) | 0; return a; };
const setLevel = n => { if (n >= 1 && n <= 200) { SC.level = n; SC.lread = true; if (SC.icons && SC.used < n) { SC.icons = false; SC.slots = {}; } } }; // objets cherchés jusqu'à un niveau trop bas : on recommence
// Niveau maximum des objets à comparer : celui lu dans ce scan, sinon le plus haut connu avec de la marge.
const topLevel = () => { if (SC.lread) return SC.level; const m = Math.max(0, ...persos('dofus3').map(p => dataP(p).lvl || 0)); return m ? Math.min(200, m + 15) : 200; };
/* à qui appartient ce scan ? */
const dist1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y; };
function whoIs(name, lvl) { const n = C.norm(name), l = persos('dofus3'), nm = p => [...(p.k || []), p.n].map(C.norm); return l.find(p => nm(p).includes(n)) || (n.length > 4 && l.find(p => Math.abs((dataP(p).lvl || -9) - lvl) < 2 && nm(p).some(x => dist1(x, n)))) || null; }
const emptyP = p => { const d = dataP(p); return !(p.k || []).length && !d.sheet && !d.ch; }; // jamais scanné : prend le nom du premier scan
function spot(name) { // renvoie de quoi prévenir le joueur
  if (!name || SC.name) return ''; SC.name = name; const p = whoIs(name, SC.level);
  if (p) { SC.to = p.id; if (p !== perso()) { setPerso(p.id); save(); return `Personnage reconnu : ${p.n}`; } return ''; }
  if (emptyP(perso())) { SC.to = perso().id; return ''; } SC.to = '+'; return `Nouveau personnage : ${name}`;
}
const likeP = p => { const d = dataP(p), its = Object.values(SC.slots).filter(s => s.it).map(s => s.it.i); return its.length < 3 ? 0 : Math.max(0, ...(d.b || []).filter(b => !b.opti).map(b => { const w = Object.values(b.slots || {}).map(e => e.id); return its.filter(i => w.includes(i)).length / its.length; })); };
// Sans nom lu, l'équipement porté désigne le personnage.
function spotByGear() { if (SC.to || persos('dofus3').length < 2) return ''; const l = persos('dofus3').map(p => [likeP(p), p]).sort((a, b) => b[0] - a[0]); if (l[0][0] < .5 || l[0][0] - l[1][0] < .2) return ''; SC.to = l[0][1].id; if (l[0][1] === perso()) return ''; setPerso(SC.to); save(); return `Personnage reconnu à son équipement : ${l[0][1].n}`; }
async function readKam(cv, win) { // deux lectures identiques valent une lecture sûre
  if (SC.kam !== null) return ''; const v = await Scan.kamas(cv, win); if (v === null) return ''; if (SC.kam1 !== v) { SC.kam1 = v; return ''; } SC.kam = v; return `${nb(v)} kamas`;
}
// Une infobulle peut cacher le titre : l'inventaire est encore là si tes objets sont toujours à leur place.
const still = cv => { if (!SC.win || !SC.icons) return false; let n = 0; for (const k in SC.slots) { const g = SC.slots[k].it?.g; if (g && bank.has(g) && Icons.match(Icons.slotPatch(cv, SC.win, k), [{ g, img: bank.get(g) }])[0].s > .5 && ++n > 1) return true; } return false; };
// Garde sur le PC l'image de la zone d'inventaire quand une infobulle résiste, pour pouvoir corriger la lecture.
async function diag(cv) { try { const w = SC.win, u = w.u, x = Math.max(0, w.x - 420 * u), y = Math.max(0, w.y - 80 * u), c = document.createElement('canvas'); c.width = Math.min(cv.width - x, 1760 * u); c.height = Math.min(cv.height - y, 900 * u); c.getContext('2d').drawImage(cv, -x, -y); const b = await new Promise(r => c.toBlob(r, 'image/png')); await fetch('/api/diag', { method: 'PUT', headers: { 'X-Besace': BESACE_TOKEN }, body: b }); } catch { } }
// Lit les panneaux ouverts. Renvoie ce qu'il y a de nouveau à dire.
async function readPanels(cv, vs, paste) {
  const said = [], w = SC.want || S.steps, open = new Set(vs.map(v => v.t)); if (!paste && !open.has('inv') && still(cv)) open.add('inv'); SC.open = open;
  for (const { t, b } of vs.sort((p, q) => (q.t === 'car' || q.t === 'pro') - (p.t === 'car' || p.t === 'pro'))) {
    if (t === 'inv' || (SC.sig[t] === (SC.sig._ = sig(cv, b.x, b.y, b.w, b.w * (t === 'car' || t === 'pro' ? 1.5 : .78) | 0)) && !paste)) continue; SC.sig[t] = SC.sig._;
    if (t === 'car' && !SC.done.car) { const r = await Scan.sheet(cv, b); setLevel(r.level); if (r.ok && r.level) { SC.sheet = r; SC.done.car = true; said.push(spot(r.name), `${r.name || 'Personnage'}, niveau ${r.level} : caractéristiques lues`); } else SC.note = 'Affiche la liste complète des caractéristiques (PA, PM, Portée…).'; }
    if (t === 'pro' && !SC.pro) { const r = await Scan.profile(cv, b); if (r.level) { SC.pro = r; setLevel(r.level); said.push(spot(r.name), `Profil lu : ${r.name}, niveau ${r.level}${r.points !== null ? `, ${nb(r.points)} points de succès` : ''}`); } }
    if (t === 'met') { const r = await Scan.jobs(cv, b, ALLJOBS); let n = 0; for (const k in r) if (SC.jobs[k] !== r[k]) { SC.jobs[k] = r[k]; n++; } if (n) said.push(`${Object.keys(SC.jobs).length} métiers lus`); if (ALLJOBS.every(k => SC.jobs[k])) SC.done.met = true; }
    if (t === 'que') { await loadGuide(); const r = await Scan.quests(cv, b, SC.qidx ||= Scan.questIndex(GD.q)), q = SC.q[r.tab]; SC.tab = r.tab; if (!q) continue; if (r.total !== null) q.tot = r.total; const n = q.ids.size; r.ids.forEach(i => q.ids.add(i)); r.miss.forEach(m => q.miss.add(m)); if (q.ids.size > n) said.push(`${q.ids.size} quêtes ${r.tab === 'fin' ? 'terminées' : 'en cours'} lues${q.tot ? ' sur ' + q.tot : ''}`); if (q.tot !== null && q.ids.size + q.miss.size >= q.tot) SC.done[r.tab] = true; q.read = true; }
  }
  // une liste refermée après lecture : l'étape est finie
  if (!paste) { SC.gone = open.has('met') ? 0 : (SC.gone || 0) + 1; if (SC.gone >= 2 && Object.keys(SC.jobs).length) SC.done.met = true; SC.goneQ = open.has('que') ? 0 : (SC.goneQ || 0) + 1; if (SC.goneQ >= 2) for (const k of ['cur', 'fin']) if (SC.q[k].read) SC.done[k] = true; }
  if (said.length && w) SC.note = ''; return said.filter(Boolean);
}
async function readImage(cv, cur, vs) { // cur : souris dans la fenêtre du jeu, absent pour une image collée
  scanIdx ||= Scan.index(DB.dofus3.items, DB.dofus3.sets); vs ||= await views(cv); const said = cur ? [] : await readPanels(cv, vs, true);
  const band = vs.filter(v => v.t === 'inv').sort((p, q) => q.b.w - p.b.w)[0], win = band ? Icons.asInventory(band.b) : SC.win && Icons.findWindow(cv, SC.win);
  const moved = win && SC.win && Math.abs(win.u / SC.win.u - 1) < .02;
  if (win && !SC.icons) { SC.open.add('inv'); scanMsg('Inventaire trouvé, je reconnais tes objets…'); await readIcons(cv, win); said.push(...[spotByGear()].filter(Boolean), Object.values(SC.slots).filter(s => s.it).length + ' objets reconnus'); }
  else if (moved && (Math.abs(win.x - SC.win.x) > 8 || Math.abs(win.y - SC.win.y) > 8)) SC.win = win; // la fenêtre a été déplacée
  if (!cur && win && SC.kam === null) { await readKam(cv, SC.win || win); const t = await readKam(cv, SC.win || win); if (t) said.push(t); }
  const slot = cur && SC.win ? Icons.slotAt(SC.win, cur.x, cur.y) : null;
  if (slot || (!cur && (win || !vs.length))) {
    for (const t of await Scan.all(cv, scanIdx, SC.win?.u || win?.u)) if (t.res && !t.res.weak) { if (!cur && win && !Object.values(SC.slots).some(q => q.it?.i === t.res.it.i || (q.q !== 'ok' && q.alts?.some(a => a.i === t.res.it.i)))) { said.push(t.res.it.n + " ignoré (dans ton sac, pas équipé)"); continue; } const k = putRead(t.res, slot); if (k) said.push(t.res.it.n + ' : jets lus'); }
    if (!said.length && !win && !cur) { const t = await Scan.image(cv, scanIdx); if (t.res && !t.res.weak && putRead(t.res)) said.push(t.res.it.n + ' : jets lus'); }
  }
  return { said, slot, win: !!win || still(cv) };
}
const STAT = s => !s.it ? 'Non reconnu : choisis-le' : s.read ? (s.read.miss.length ? 'Jets lus, sauf : ' + s.read.miss.map(C.label).join(', ') : s.read.odd.length ? 'Jets lus, à vérifier : ' + s.read.odd.map(C.label).join(', ') : 'Jets lus') : s.q === 'doute' ? 'À confirmer' : needRoll(s) ? 'Jets non lus (survole-le si tu veux le total exact)' : 'Complet (jets fixes)';
const STEPS = [['car', 'Caractéristiques', 'C'], ['inv', 'Inventaire', 'I'], ['met', 'Métiers', 'J'], ['que', 'Quêtes', 'Q']], JETS = ['jets', 'Jets exacts (facultatif)', 'Survol'];
const KEYRE = { car: /open.*(charac|stat)/i, inv: /openInventory/i, met: /open.*(job|profession)/i, que: /open.*quest/i };
const keyOf = k => { const a = Object.keys(keys).find(n => KEYRE[k].test(n)); return S.keys[k] || (a && keys[a]) || (k === 'inv' && S.keyInv) || STEPS.find(s => s[0] === k)[2]; };
const blank = () => ({ slots: {}, icons: false, win: null, msg: '', done: {}, sig: {}, jobs: {}, q: { cur: { ids: new Set(), miss: new Set(), tot: null }, fin: { ids: new Set(), miss: new Set(), tot: null } }, sheet: null, pro: null, open: new Set(), tab: '', note: '', gone: 0, goneQ: 0, ko: {}, hov: '', far: 0, to: '', name: '', lread: false, used: 0, kam: null, kam1: null, kamN: 0 });
Object.assign(SC, blank());
const want = () => SC.want || S.steps;
const nextStep = () => { const w = want(), d = SC.done; if (w.kam) return SC.kam === null ? 'kam' : ''; if (w.car && !d.car) return 'car'; if (w.inv && !SC.icons) return 'inv'; const jets = w.inv && w.jets && todo().length > 0; if (jets && SC.open.has('inv')) return 'jets'; if (w.met && !d.met) return 'met'; if (w.que && !d.cur) return 'cur'; if (w.que && !d.fin) return 'fin'; return jets ? 'jets' : ''; };
// Quel personnage a ce sac ouvert ? On compare seulement les objets que chacun porte d'habitude.
async function whoseBag(cv, w) {
  const l = persos('dofus3'); SC.to = perso().id; if (l.length < 2) return; const out = [];
  for (const p of l) { const d = dataP(p), b = (d.b || []).find(x => x.id === d.c && !x.opti) || (d.b || []).find(x => !x.opti); let n = 0, ok = 0; for (const [k, e] of Object.entries(b?.slots || {})) { const g = DB.dofus3.items.find(i => i.i === e.id)?.g; if (!g || !Icons.SLOTS[k]) continue; try { if (!bank.has(g)) { const r = await fetch('/api/icon?g=' + g, { headers: { 'X-Besace': BESACE_TOKEN } }); if (!r.ok) continue; bank.set(g, await createImageBitmap(await r.blob())); } } catch { continue; } n++; if (Icons.match(Icons.slotPatch(cv, w, k), [{ g, img: bank.get(g) }])[0].s > .5) ok++; } if (n > 2) out.push([ok / n, p]); }
  out.sort((a, b) => b[0] - a[0]); if (out[0] && out[0][0] > .5 && out[0][0] - (out[1]?.[0] || 0) > .2 && out[0][1] !== perso()) { setPerso(out[0][1].id); SC.to = out[0][1].id; save(); }
}
const kamDlg = () => boite('Lire mes kamas', `<p>Ouvre ton inventaire dans Dofus (touche <kbd>${esc(keyOf('inv'))}</kbd>). La Besace lit le montant affiché en bas de la fenêtre, puis se referme.</p><p id="scmsg" class="gris" role="status" style="min-height:21px;margin-top:10px">${esc(SC.msg || '')}</p>`, `<button data-a="scgo" id="scgo">${SC.on ? 'Arrêter' : 'Relancer'}</button>`);
function scanDlg() {
  if (want().kam) return kamDlg();
  const ks = SLOTS.map(x => x[0]).filter(k => SC.slots[k]), left = ks.filter(k => needRoll(SC.slots[k])).length, ok = ks.filter(k => SC.slots[k].it).length, w = want(), nx = nextStep(), nj = Object.keys(SC.jobs).length, q = SC.q, any = ks.length || SC.sheet || SC.pro || nj || q.cur.read || q.fin.read;
  const rows = ks.map(k => { const s = SC.slots[k], it = s.it, alts = [...new Map([...(it ? [it] : []), ...(s.alts || [])].map(i => [i.i, i])).values()];
    return `<div class="res" style="cursor:default">${ico(it, kind(k))}<span>${!s.read && alts.length > 1 && s.q !== 'ok' ? `<select data-c="scalt" data-k="${k}" id="sa-${k}" aria-label="${sname(k)}" style="max-width:100%">${it ? '' : '<option value="">Choisir…</option>'}${alts.map(a => `<option value="${a.i}"${a === it ? ' selected' : ''}>${esc(a.n)}</option>`).join('')}</select>` : esc(it ? it.n : sname(k))}<small class="${s.q !== 'ok' || s.read?.odd.length || s.read?.miss.length ? 'eau' : ''}">${esc(STAT(s))}</small>${s.read ? `<small>${C.sortKeys([...Object.keys(s.read.v), ...s.read.x.map(x => x[0])]).map(q => esc(C.fmt(q, s.read.v[q] ?? s.read.x.find(x => x[0] === q)[1]))).join(', ')}</small>` : ''}</span><button data-a="scdel" data-k="${k}" title="Retirer de la liste" aria-label="Retirer de la liste">×</button></div>`; }).join('');
  const qn = k => q[k].read ? `${q[k].ids.size}${q[k].tot ? ' sur ' + q[k].tot : ''}` : '';
  const st = { car: SC.sheet ? `${esc(SC.sheet.name)}, niveau ${SC.sheet.level}` : SC.pro ? `Profil lu, niveau ${SC.pro.level}` : '', inv: SC.icons ? `${ok} objets reconnus${SC.kam !== null ? `, ${nb(SC.kam)} kamas` : ''}` : '', jets: SC.icons ? (left ? `${left} objets à survoler` : 'tous connus') : 'pose la souris sur tes objets portés', met: nj ? `${nj} métiers lus` : '', que: q.cur.read || q.fin.read ? `en cours : ${qn('cur') || 'pas lues'} ; terminées : ${qn('fin') || 'pas lues'}` : '' };
  const cur = { cur: 'que', fin: 'que' }[nx] || nx;
  const steps = `<ul class="etapes">${[...STEPS.slice(0, 2), JETS, ...STEPS.slice(2)].map(([k, n]) => `<li class="${SC.on && cur === k ? 'ici' : ''}"><label><input type="checkbox" data-c="scstep" data-k="${k}" id="st-${k}"${w[k] ? ' checked' : ''}><b>${n}</b></label><kbd>${k === 'jets' ? 'Survol' : esc(keyOf(k))}</kbd><span class="gris">${w[k] || k === 'jets' ? st[k] || 'à lire' : st[k] || 'ignoré'}</span></li>`).join('')}</ul>`;
  const lost = [...q.cur.miss, ...q.fin.miss];
  const more = `${nj ? `<h3 style="margin:14px 0 4px">Métiers</h3><p>${Object.entries(SC.jobs).map(([k, v]) => `${k} <b class="num">${v}</b>`).join(', ')}</p>` : ''}${q.cur.read || q.fin.read ? `<h3 style="margin:14px 0 4px">Quêtes</h3><p>${[...q.cur.ids].map(i => esc(guideX.Q.get(i)?.n)).join(', ') || 'Aucune en cours lue.'}</p>${lost.length ? `<p class="gris petit">Non reconnues : ${lost.map(esc).join(', ')}</p>` : ''}` : ''}`;
  const to = SC.to || perso().id, odd = !SC.name && SC.icons && !SC.to && likeP(perso()) < .3 && Object.keys(build().slots).length > 4;
  const whose = any && (persos('dofus3').length > 1 || to === '+' || SC.name) ? `<div class="ligne" style="margin-bottom:10px"><label class="ligne"><b>Personnage</b> <select data-c="scto" id="scto">${persos('dofus3').map(p => `<option value="${p.id}"${p.id === to ? ' selected' : ''}>${esc(labelP(p))}</option>`).join('')}<option value="+"${to === '+' ? ' selected' : ''}>Nouveau : ${esc(SC.name || 'à nommer')}</option></select></label>${SC.name && to !== '+' && whoIs(SC.name, SC.level)?.id === to ? '<span class="gris">reconnu tout seul</span>' : ''}</div>${odd ? `<div class="avis">Cet équipement ne ressemble pas à celui de ${esc(perso().n)}. Vérifie le personnage avant d'enregistrer.</div>` : ''}` : '';
  return boite('Scanner mon personnage', `${whose}${any ? '' : '<p style="margin-bottom:10px">Ouvre les panneaux un par un dans Dofus, dans l\'ordre que tu veux : la Besace les lit dès qu\'ils apparaissent. Les consignes s\'affichent par-dessus le jeu. Rien ne doit recouvrir les panneaux.</p>'}${steps}<div class="ligne" style="margin:10px 0"><button data-a="scgo" id="scgo" class="${SC.on ? '' : 'plein'}" autofocus>${SC.on ? 'Arrêter le scan' : any ? 'Reprendre le scan' : 'Lancer le scan'}</button>${any && !SC.on ? '<button data-a="screset">Recommencer</button>' : ''}</div><p id="scmsg" class="${SC.on ? '' : 'gris'}" role="status" style="min-height:21px;margin-bottom:6px">${esc(SC.prog || SC.msg || 'Tu peux aussi coller ici des captures (Ctrl+V), une par panneau.')}</p>${rows}${more}
  ${any ? '' : `<p class="gris petit" style="margin-top:10px">Le scan regarde seulement l'image affichée par la fenêtre de Dofus, uniquement quand il est actif, et rien ne quitte ton PC. Il n'envoie ni touche ni clic. Ankama n'a pas validé cet outil : tu l'utilises à tes risques.</p>`}`,
    any ? `<button class="plein" data-a="scuse">Enregistrer dans la Besace</button><span class="gris petit" style="align-self:center">${left ? left + ' objets avec des jets à lire' : ks.length ? 'Tous les jets sont connus' : ''}</span>` : '');
}
A.kscan = () => { if (!NATIVE) return toast("La lecture des kamas fonctionne dans l'app Windows."); if (S.game !== 'dofus3') return toast('La lecture des kamas fonctionne avec Dofus 3.'); Object.assign(SC, blank()); SC.want = { kam: true }; dlg(scanDlg); A.scgo(); };
A.scan = async (t) => { if (SC.want?.kam) { SC.want = null; Object.assign(SC, blank()); } if (S.game !== 'dofus3') return toast('Le scan fonctionne avec Dofus 3.'); SC.want = t?.dataset?.w ? { [t.dataset.w]: true } : null; if (!Object.keys(keys).length && NATIVE) keys = await api('keys').catch(() => ({})); dlg(scanDlg); };
CH.scstep = t => { if (want().kam) return; const w = SC.want ||= { ...S.steps }; w[t.dataset.k] = t.checked; S.steps = { car: false, inv: false, met: false, que: false, jets: false, ...w }; save(); render(); };
CH.scalt = t => { const s = SC.slots[t.dataset.k]; s.it = item(+t.value); s.q = s.it ? 'ok' : 'no'; render(); };
A.scdel = t => { delete SC.slots[t.dataset.k]; render(); }; A.screset = () => { Object.assign(SC, blank()); render(); };
CH.scto = t => { SC.to = t.value; render(); };
A.scuse = () => { if (SC.on) stopScan(''); undoable('Scan enregistré', () => {
  if (SC.to === '+') setPerso(addP('dofus3', SC.name).id); else if (SC.to) setPerso(SC.to); const P = perso(); // chaque scan va dans son personnage
  if (SC.name) { P.k = [...new Set([...(P.k || []), SC.name])].slice(-6); if (/^(Mon personnage|Personnage \d+)$/.test(P.n)) P.n = SC.name; } if (SC.lread) S.lvl = SC.level;
  if (build().opti) { const o = builds().find(x => !x.opti) || (builds().unshift({ id: uid(), n: 'Mon équipement', slots: {}, roll: 'max', base: {} }), builds()[0]); S.cur[S.game] = o.id; } // un scan n'écrase jamais une proposition
  const b = build(), n = {}, known = SC.icons && !todo().length;
  for (const k in SC.slots) { const s = SC.slots[k]; if (!s.it) continue; const o = b.slots[k]; n[k] = { id: s.it.i }; if (s.read) { n[k].v = { ...s.read.v }; if (s.read.x.length) n[k].x = s.read.x.map(x => [...x]); } else if (o && o.id === s.it.i) n[k] = o; }
  if (SC.icons) b.slots = n; else Object.assign(b.slots, n);
  if (SC.pro || SC.sheet) S.ch = { ...(S.ch || {}), ...(SC.sheet ? { name: SC.sheet.name } : {}), ...(SC.pro ? { name: SC.pro.name, cls: SC.pro.cls, points: SC.pro.points } : {}) };
  if (SC.sheet) { S.sheet = { b: b.id, st: SC.sheet.st, lvl: SC.sheet.level, at: Date.now() }; if (known) fillBase(b); }
  Object.assign(S.prog.jobs, SC.jobs); if (SC.kam !== null) putKamas(SC.kam);
  const q = SC.q; if (q.cur.read) { if (SC.done.cur) S.q.cur = {}; q.cur.ids.forEach(i => S.q.cur[i] = 1); } q.fin.ids.forEach(i => { S.q.done[i] = 1; delete S.q.cur[i]; }); if (q.cur.read || q.fin.read) S.q.at = today();
  UI.dlg = null; }); };
A.scgo = () => { if (SC.on) { stopScan('Scan arrêté.'); return; } if (!NATIVE) return toast("Le scan continu fonctionne dans l'app Windows. Ici, colle une capture."); SC.on = true; if (!nextStep() || want().kam) { const m = SC.want; Object.assign(SC, blank()); SC.want = m; } SC.sig = {}; SC.ko = {}; SC.hov = ''; SC.gone = SC.goneQ = 0; SC.msg = 'Je cherche la fenêtre de Dofus…'; const id = ++SC.run; audio(); render(); Scan.engine().catch(e => stopScan('Lecture impossible : ' + e.message)); loop(id); };
// Ma base = fiche du jeu moins équipement ; les PV se déduisent du niveau (50 + 5 par niveau).
function fillBase(b) { const T = calc(b).total, s = S.sheet.st; b.base ||= {}; for (const k of [12, 8, 45, 13, 22, 36, 10]) if (s[k] !== undefined && s[k] - (T.get(String(k)) ?? T.get(k) ?? 0) >= 0) b.base[k] = s[k] - (T.get(String(k)) ?? T.get(k) ?? 0); if (s.pv) { const v = s.pv - 50 - 5 * S.sheet.lvl - (T.get('9') ?? T.get(9) ?? 0); if (v >= 0) b.base[9] = v; } }
function check(b, T) { // écarts entre la fiche du jeu et le calcul
  if (!S.sheet || S.sheet.b !== b.id) return null; const s = S.sheet.st, eq = k => T.get(String(k)) ?? T.get(k) ?? 0, d = k => Math.floor((s[k] || 0) / 10), out = [];
  const sum = [45, 13, 22, 36].reduce((a, k) => a + (s[k] || 0), 0), th = { 25: 100 + d(22) + eq(25), 26: d(36) + eq(26), 59: d(36) + eq(59), 24: sum + eq(24), 75: d(10) + eq(75), 39: d(10) + eq(39), 64: d(10) + eq(64), 50: d(10) + eq(50), 28: 1 + eq(28) };
  for (const k of [31, 32, 249, 121, 49, 48, 61, 27, 47, 38, 62, 33, 15, 14, 82, 60, 46, 70, 34, 63, 37, 17, 16]) th[k] = eq(k) + (k === 49 || k === 48 || k === 61 || k === 27 || k === 47 ? eq(30) : 0);
  let n = 0; for (const k in th) if (s[k] !== undefined) { n++; if (s[k] !== th[k]) out.push([k, s[k], th[k]]); } return { n, out };
}
const stopScan = m => { hintLast = ''; hint(''); SC.on = false; SC.run++; SC.prog = ''; SC.msg = m; if (UI.dlg === scanDlg) render(); };
let hintLast = '', hintT = 0, keys = {};
// Consigne par-dessus Dofus ; renvoyée régulièrement pour rester affichée.
async function hint(title, sub = '', key = '', done = false) {
  const k = JSON.stringify([title, sub, key, done]); if (k === hintLast && Date.now() - hintT < 2500) return; hintLast = k; hintT = Date.now();
  if (NATIVE) try { await api('hint', 'POST', { title, sub, key, done }); } catch { }
}
const todo = () => SLOTS.map(x => x[0]).filter(k => SC.slots[k] && needRoll(SC.slots[k]) && !(SC.ko[k] > 2));
async function guide() {
  const st = nextStep(), q = SC.q; const p = SC.prog || SC.note;
  if (st === 'car') return hint('Ouvre tes caractéristiques', p || 'Je lis ton niveau et tes statistiques.', keyOf('car'));
  if (st === 'kam') return hint('Ouvre ton inventaire', SC.kamN > 4 ? 'Je ne vois pas tes kamas : rien ne doit recouvrir le bas de la fenêtre.' : `Je lis tes kamas${persos('dofus3').length > 1 ? ' pour ' + perso().n : ''}, en bas de la fenêtre.`, keyOf('inv'));
  if (st === 'inv') return hint('Ouvre ton inventaire', SC.prog || (SC.hidden ? "Rien ne doit recouvrir la fenêtre d'inventaire." : 'Je reconnais tes objets dès qu\'il apparaît.'), keyOf('inv'));
  if (st === 'jets') { const l = todo(), all = Object.values(SC.slots).filter(s => s.it && s.it.s.some(q => q[1] !== q[2])).length; if (!SC.open.has('inv')) return hint('Rouvre ton inventaire', 'Il reste des jets à lire.', keyOf('inv')); return hint('Survole : ' + SC.slots[l[0]].it.n, SC.hov || (SC.far > 25 ? 'Je ne vois pas ta souris au-dessus de Dofus.' : `${sname(l[0])}, sur ton personnage, une seconde. Lu : ${Object.values(SC.slots).filter(s => s.read && s.it.s.some(q => q[1] !== q[2])).length} sur ${all}. Ferme l'inventaire pour passer.`)); }
  if (st === 'met') return SC.open.has('met') ? hint('Fais défiler tes métiers jusqu\'en bas', `${Object.keys(SC.jobs).length} lus. Ferme le panneau quand tu as tout vu.`, keyOf('met')) : hint('Ouvre tes métiers', p || 'Je lis leurs niveaux.', keyOf('met'));
  if (st === 'cur' || st === 'fin') { const n = q[st], c = n.read ? `${n.ids.size}${n.tot ? ' sur ' + n.tot : ''} lues. ` : ''; if (!SC.open.has('que')) return hint('Ouvre tes quêtes', p || (st === 'cur' ? 'Onglet « En cours ».' : 'Onglet « Terminées ».'), keyOf('que')); if (SC.tab !== st) return hint(st === 'cur' ? 'Clique sur « En cours »' : 'Clique sur « Terminées »', 'En haut du panneau de quêtes.'); return hint('Déplie les zones et fais défiler', c + 'Ferme le panneau quand tu as tout vu.', keyOf('que')); }
  return hint('Scan terminé', 'Vérifie et enregistre dans la Besace.', '', true);
}
async function shot(z) { // z : zone [x, y, l, h], sinon toute la fenêtre
  const r = await fetch('/api/shot' + (z ? '?r=' + z.map(Math.round).join() : ''), { headers: { 'X-Besace': BESACE_TOKEN } }); if (!r.ok) throw new Error((await r.text()).trim());
  const [w, h] = r.headers.get('X-Size').split(' ').map(Number), b = new Uint8ClampedArray(await r.arrayBuffer()); let lum = 0;
  for (let i = 0; i < b.length; i += 4) { const t = b[i]; b[i] = b[i + 2]; b[i + 2] = t; b[i + 3] = 255; if (i % 4096 === 0) lum += b[i] + b[i + 1] + t; }
  if (!z && lum < 200) throw new Error('la capture est noire : passe Dofus en fenêtré ou plein écran fenêtré');
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(b, w, h), 0, 0); c.full = r.headers.get('X-Full')?.split(' ').map(Number) || [w, h]; return c;
}
async function loop(id) {
  let x = -99, y = -99, since = 0, tries = 0, last = Date.now(), fail = 0, look = 0, ended = 0; const live = () => SC.on && SC.run === id;
  keys = await api('keys').catch(() => ({})); SC.hidden = false; if (want().que) loadGuide().catch(() => { });
  while (live()) {
    await new Promise(r => setTimeout(r, 180)); if (!live()) break; if (UI.dlg !== scanDlg) { stopScan(''); break; }
    try {
      const now = Date.now(); if (now - last > 240000) { stopScan('Scan arrêté après 4 minutes sans nouvelle lecture.'); break; }
      await guide(); const st = nextStep();
      if (!st && want().kam) { putKamas(SC.kam); const n = perso().n; stopScan(''); Object.assign(SC, blank()); SC.want = null; UI.dlg = null; blip(true); up(); toast(`Kamas de ${n} : ${nb(balance(S.kamas))}`); break; }
      if (!st) { if (!ended) { ended = now; blip(true); scanMsg('Terminé : tout est lu.'); } if (now - ended > 5000) { stopScan('Terminé : tout est lu. Vérifie, puis enregistre.'); break; } continue; } ended = 0;
      // au survol d'un objet porté : ses jets
      if (SC.icons && want().inv && todo().length && SC.open.has('inv')) {
        const c = await api('cursor'); SC.far = c.ok ? 0 : SC.far + 1; if (c.ok) {
          if (Math.abs(c.x - x) > 5 || Math.abs(c.y - y) > 5) { x = c.x; y = c.y; since = now; tries = 0; SC.hov = ''; }
          else if (since && SC.win && Icons.slotAt(SC.win, x, y) && now - since >= 330 + tries * 700 && tries < 3) {
            tries++; const k = Icons.slotAt(SC.win, x, y); if (needRoll(SC.slots[k] || {})) { SC.hov = `Je lis : ${SC.slots[k].it.n}…`; await guide(); } const cv = await shot(), r = await readImage(cv, c); fail = 0; if (!live()) break;
            if (r.said.length) { tries = 9; SC.hov = ''; last = Date.now(); blip(true); SC.msg = r.said.join(', ') + '.'; render(); }
            else if (!r.win) { SC.open.delete('inv'); scanMsg('Inventaire fermé : rouvre-le pour lire les jets.'); }
            else if (tries >= 3 && want().jets) { blip(false); if (r.slot && needRoll(SC.slots[r.slot] || {})) { const n = SC.ko[r.slot] = (SC.ko[r.slot] || 0) + 1; diag(cv); SC.hov = n > 2 ? '' : `Infobulle illisible (${sname(r.slot)}). Écarte la souris puis reviens dessus.`; scanMsg(n > 2 ? `${SC.slots[r.slot].it.n} : je passe, tu pourras saisir ses jets à la main.` : SC.hov); last = Date.now(); } }
            continue;
          }
        }
      }
      if (now - look < 900) continue; // le reste du temps : quels panneaux sont ouverts ?
      const cv = await shot(), vs = await views(cv); if (!live()) break;
      if (want().kam) { const b = vs.filter(v => v.t === 'inv').sort((p, q) => q.b.w - p.b.w)[0]; look = Date.now() - 500; if (b) { const w = Icons.asInventory(b.b); if (!SC.to) await whoseBag(cv, w); if (!live()) break; if (!await readKam(cv, w)) SC.kamN++; last = Date.now(); } fail = 0; continue; }
      const said = await readPanels(cv, vs), b = vs.filter(v => v.t === 'inv').sort((p, q) => q.b.w - p.b.w)[0]; look = Date.now(); if (!live()) break;
      if (b && want().inv && !SC.icons) {
        const w = Icons.asInventory(b.b); try { scanMsg('Inventaire trouvé, je reconnais tes objets…'); const busy = setInterval(guide, 1000); try { await readIcons(cv, w); } finally { clearInterval(busy); } } catch (e) { SC.hidden = true; throw e; }
        said.push(...[spotByGear()].filter(Boolean), Object.values(SC.slots).filter(s => s.it).length + ' objets reconnus');
      } else if (b && SC.win && Math.abs(b.b.w / 911 / SC.win.u - 1) < .02 && (Math.abs(b.b.x - SC.win.x) > 8 || Math.abs(b.b.y - SC.win.y) > 8)) SC.win = Icons.asInventory(b.b);
      if (b && want().inv && SC.icons) { const t = await readKam(cv, SC.win); if (t) said.push(t); }
      if (!live()) break; fail = 0; if (said.length) { last = Date.now(); blip(true); SC.msg = said.join(', ') + '.'; render(); }
    } catch (e) { if (!live()) break; scanMsg(e.message.replace(/^./, m => m.toUpperCase())); look = Date.now(); if (++fail > 25) stopScan('Scan arrêté : ' + e.message); else await new Promise(r => setTimeout(r, 900)); }
  }
}
addEventListener('paste', async e => {
  if (UI.dlg !== scanDlg || SC.busy) return; const f = [...e.clipboardData.items].find(i => i.type.startsWith('image/'))?.getAsFile(); if (!f) return; e.preventDefault(); SC.busy = true; scanMsg('Lecture de la capture…');
  try { const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0); const inv = SC.icons; SC.icons = false; const r = await readImage(c); SC.icons ||= inv && !r.win; SC.msg = r.said.length ? r.said.join(', ') + '.' : "Rien de reconnu. Colle une capture d'un panneau ouvert (inventaire, caractéristiques, métiers, quêtes, profil) ou d'une infobulle entière."; } catch (x) { SC.msg = 'Lecture impossible : ' + x.message; }
  SC.busy = false; SC.prog = ''; render();
});

/* ---------- aventure : guide des Dofus synchronisé avec les quêtes ---------- */
let GD = null, guideX = null, gdP = null, CX = null;
const loadGuide = () => gdP ||= fetch('data-guide.json').then(r => r.json()).then(d => { GD = d; guideX = Guide.make(d); }).catch(e => { gdP = null; throw e; });
const ids = o => Object.keys(o).map(Number);
function ctx() { const k = JSON.stringify([S.q.done, S.q.cur, S.lvl]); if (CX?.k !== k) { const cur = ids(S.q.cur), done = guideX.infer(ids(S.q.done), cur); cur.forEach(i => done.delete(i)); CX = { k, done, cur: new Set(cur), lvl: S.lvl || 0, d: new Map() }; } return CX; }
const dofusOf = (id, x) => { if (!x.d.has(id)) x.d.set(id, guideX.dofus(id, x)); return x.d.get(id); };
const ETAT = { fait: 'Terminée', cours: 'En cours', dispo: 'À prendre', niveau: 'Niveau trop bas', bloque: 'Prérequis manquant' };
const pos = p => p && p[0] !== null && p[0] !== undefined ? `[${p[0]},${p[1]}]` : '';
function qrow(i, x, tag = '') {
  const q = guideX.Q.get(i), st = guideX.state(i, x), op = UI.qo === i, g = q.p[0], where = g ? `${g[2] ? esc(g[2]) + ' ' : ''}${pos(g)}` : '';
  let h = `<div class="quete ${st}"><input type="checkbox" data-c="qdone" data-n="${i}" id="q-${i}"${st === 'fait' ? ' checked' : ''} aria-label="${esc(q.n)} terminée"><button class="qnom" data-a="qopen" data-n="${i}" data-f="qo-${i}" aria-expanded="${op}"><b>${esc(q.n)}</b><small>${q.l ? 'Niv. ' + q.l + ', ' : ''}${esc(guideX.cats.get(q.c) || '')}${where ? ' ; ' + where : ''}${tag ? ' ; ' + tag : ''}</small></button><span class="etat">${ETAT[st]}</span></div>`;
  if (!op) return h;
  const miss = [], walk = t => { if (t.op === '&') t.c.forEach(walk); else if (!t.op && t.k === 'Qf' && t.o === '=' && !x.done.has(t.n) && guideX.Q.has(t.n)) miss.push(t.n); else if (!t.op && t.k === 'OA' && guideX.A.has(t.n) && !guideX.ach(guideX.A.get(t.n), x).ok) miss.push('Succès : ' + guideX.A.get(t.n).n); }; walk(q.t);
  const lv = guideX.lvMin(q.t), nt = guideX.notes(q);
  h += `<div class="qdet">${g && pos(g) ? `<div class="ligne"><span>À prendre auprès de <b>${esc(g[2] || 'un personnage')}</b> en ${pos(g)}</span><button data-a="travel" data-v="${g[0]},${g[1]}" data-f="tr-${i}">Copier /travel ${g[0]},${g[1]}</button></div>` : ''}${st !== 'fait' && lv > x.lvl && x.lvl ? `<p class="moins">Prenable au niveau ${lv}.</p>` : ''}${miss.length ? `<p>Avant : ${miss.map(m => typeof m === 'number' ? `<button class="lien" data-a="qopen" data-n="${m}" data-go="1">${esc(guideX.Q.get(m).n)}</button>` : esc(m)).join(', ')}</p>` : ''}${nt.length ? `<p class="gris">${nt.map(esc).join(' ; ')}</p>` : ''}${q.nd?.length ? `<p>À apporter : ${q.nd.map(([n, k]) => `<b class="num">${nb(k || 1)}</b> ${esc(n)}`).join(', ')}</p>` : ''}
    <ol>${q.s.flat().map(o => `<li>${esc(o[0])}${o[1] && o[1][0] !== null ? ` <span class="gris num">${pos(o[1])}${o[2] ? ' ' + esc(o[2]) : ''}</span>` : ''}</li>`).join('')}</ol><div class="ligne">${st === 'cours' ? `<button data-a="qcur" data-n="${i}">Je ne l'ai plus en cours</button>` : st !== 'fait' ? `<button data-a="qcur" data-n="${i}">Je l'ai prise</button>` : ''}</div></div>`;
  return h;
}
const dname = id => DB.dofus3.items.find(i => i.i === id)?.n || 'Dofus';
const chez = () => { const c = S.ch; return `${c?.name ? esc(c.name) + ', ' : ''}<label class="ligne">niveau <input type="number" min="1" max="200" data-c="lvl" id="lvl" value="${S.lvl || ''}" placeholder="?" style="width:66px"></label>`; };
V.aventure = () => {
  if (!GD || !DB.dofus3) { Promise.all([loadGuide(), DB.dofus3 || fetch('data-dofus3.json').then(r => r.json()).then(d => DB.dofus3 = d)]).then(render, e => toast('Guide illisible : ' + e.message)); return ['', '<p class="gris">Chargement du guide…</p>']; }
  const x = ctx(), t = S.av.tab, tabs = [['faire', 'À faire'], ['dofus', 'Dofus'], ['succes', 'Succès'], ['quetes', 'Toutes les quêtes']], nd = x.done.size, ded = nd - ids(S.q.done).filter(i => x.done.has(i)).length;
  const bar = `<span class="ligne">${chez()}</span><button data-a="suivi" id="suivi" aria-pressed="${S.suivi.show && !S.suivi.min}">${S.suivi.show && !S.suivi.min ? 'Réduire le suivi' : 'Ouvrir le suivi'}</button><button data-a="scan" data-w="que" id="scanq"${S.q.at ? '' : ' class="plein"'}>Lire mes quêtes</button>`;
  const head = `<div class="onglets" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-a="avtab" data-v="${k}" id="av-${k}" aria-selected="${t === k}">${n}</button>`).join('')}<span class="gris petit pousse">${nd} terminée${nd > 1 ? 's' : ''}${ded ? ` (dont ${ded} déduite${ded > 1 ? 's' : ''} des prérequis)` : ''}, ${x.cur.size} en cours${S.q.at ? '. Lecture du ' + S.q.at.split('-').reverse().slice(0, 2).join('/') : ''}</span></div>`;
  return [bar, head + AV[t](x)];
};
const AV = {
  faire: x => {
    const l = Guide.DOFUS.map(d => d[0]).filter(id => !S.dof[id]).map(id => dofusOf(id, x)), by = new Map(); l.forEach(d => d.left.forEach(i => { if (!by.has(i)) by.set(i, []); by.get(i).push(d.id); }));
    const tag = i => { const u = by.get(i) || []; return u.length ? `sert à ${u.length > 2 ? u.length + ' Dofus' : u.map(dname).map(esc).join(' et ')}` : ''; };
    const cur = [...x.cur].filter(i => guideX.Q.has(i)).sort((a, b) => (by.get(b)?.length || 0) - (by.get(a)?.length || 0)), nx = [...by.keys()].filter(i => guideX.state(i, x) === 'dispo' && (!x.lvl || guideX.Q.get(i).l <= x.lvl + 5)).sort((a, b) => by.get(b).length - by.get(a).length || guideX.Q.get(a).l - guideX.Q.get(b).l);
    const near = l.filter(d => d.l.length && (!x.lvl || d.min <= x.lvl)).sort((a, b) => b.done / b.l.length - a.done / a.l.length || a.left.length - b.left.length).slice(0, 4);
    return `${!S.q.at && !x.done.size && !x.cur.size ? '<div class="avis">Commence par « Lire mes quêtes » : la Besace lit tes quêtes en cours et terminées à l\'écran, puis coche tout toute seule. Tu peux aussi cocher à la main.</div>' : ''}${near.length ? `<div class="dofs petites">${near.map(d => dcard(d, x)).join('')}</div>` : ''}
    ${cur.length ? `<h2 class="sect">En cours</h2>${cur.map(i => qrow(i, x, tag(i))).join('')}` : ''}<h2 class="sect">À prendre maintenant pour tes Dofus</h2>${nx.slice(0, 15).map(i => qrow(i, x, tag(i))).join('') || '<p class="gris">Rien de prenable à ton niveau pour les Dofus restants. Termine tes quêtes en cours, ou monte de niveau.</p>'}${nx.length > 15 ? `<p class="gris petit" style="margin-top:8px">Et ${nx.length - 15} autres, dans l'onglet Dofus.</p>` : ''}`;
  },
  dofus: x => {
    if (UI.dof) return dview(UI.dof, x); const l = Guide.DOFUS.map(d => dofusOf(d[0], x)).filter(d => (!S.av.hide || !S.dof[d.id]) && (!S.av.mine || !x.lvl || d.min <= x.lvl));
    return `<div class="ligne" style="margin-bottom:12px"><label class="ligne"><input type="checkbox" data-c="avhide" id="avhide"${S.av.hide ? ' checked' : ''}>Masquer les Dofus obtenus</label><label class="ligne"><input type="checkbox" data-c="avmine" id="avmine"${S.av.mine ? ' checked' : ''}>Seulement ceux que je peux commencer</label></div><div class="dofs">${l.map(d => dcard(d, x)).join('')}</div>`;
  },
  succes: x => {
    const q = C.norm(UI.sq || ''), l = [...guideX.A.values()].map(a => ({ a, r: guideX.ach(a, x) })).filter(o => o.r.n && (q ? C.norm(o.a.n).includes(q) : !o.r.ok)).sort((p, z) => (z.r.done > 0) - (p.r.done > 0) || z.r.done / z.r.n - p.r.done / p.r.n || p.a.l - z.a.l).slice(0, 60);
    return `<p class="gris" style="margin-bottom:10px">Succès liés à des quêtes, déduits de tes quêtes terminées. Les plus avancés d'abord.</p><input type="search" id="sq" data-i="sq" placeholder="Chercher un succès" value="${esc(UI.sq || '')}" style="width:min(420px,100%);margin-bottom:10px">${l.map(({ a, r }) => `<details class="succes" data-n="${a.i}"${UI.so === a.i ? ' open' : ''}><summary><b>${esc(a.n)}</b><span class="gris">Niv. ${a.l}</span><div class="jauge"><i style="width:${r.done / r.n * 100}%"></i></div><span class="num">${r.done} sur ${r.n}</span></summary>${a.o.map((o, n) => { const m = !o.t.op && o.t.k === 'Qf' && guideX.Q.has(o.t.n); return m ? qrow(o.t.n, x) : `<div class="rang"><span>${r.r[n] ? 'Fait' : 'À vérifier'} : ${esc(o.n)}</span></div>`; }).join('')}</details>`).join('') || '<p class="gris">Aucun succès à ce nom.</p>'}`;
  },
  quetes: x => {
    const q = C.norm(UI.qq || ''), f = UI.qf || '', l = [...guideX.Q.values()].filter(z => (!q || C.norm(z.n).includes(q)) && (!f || guideX.state(z.i, x) === f)).sort((a, b) => a.l - b.l || a.n.localeCompare(b.n, 'fr'));
    return `<div class="ligne" style="margin-bottom:10px"><input type="search" id="qq" data-i="qq" placeholder="Chercher une quête" value="${esc(UI.qq || '')}" style="flex:1;max-width:420px"><select data-c="qf" id="qf" aria-label="État"><option value="">Tous les états</option>${Object.entries(ETAT).map(([k, n]) => `<option value="${k}"${f === k ? ' selected' : ''}>${n}</option>`).join('')}</select><span class="gris num">${nb(l.length)} quêtes</span></div>${l.slice(0, 60).map(z => qrow(z.i, x)).join('') || '<p class="gris">Aucune quête trouvée.</p>'}${l.length > 60 ? '<p class="gris petit" style="margin-top:8px">Les 60 premières sont affichées : précise ta recherche.</p>' : ''}`;
  }
};
function dcard(d, x) { const it = DB.dofus3.items.find(i => i.i === d.id), n = d.l.length, own = S.dof[d.id]; return `<button class="dof ${own ? 'eu' : ''} ${x.lvl && d.min > x.lvl ? 'loin' : ''}" data-a="dopen" data-id="${d.id}" data-f="d-${d.id}"><span class="niv num">${d.min ? (d.min === d.max ? d.min : d.min + ' à ' + d.max) : it?.l || ''}</span>${ico(it, 'dofus')}<b>${esc(it?.n || '')}</b>${own ? '<small>Obtenu</small>' : n ? `<div class="jauge"><i style="width:${d.done / n * 100}%"></i></div><small class="num">${d.done} sur ${n} quêtes</small>` : '<small>Donjon</small>'}</button>`; }
function dview(id, x) {
  const d = dofusOf(id, x), it = DB.dofus3.items.find(i => i.i === id), st = i => guideX.state(i, x), now = d.left.filter(i => ['cours', 'dispo'].includes(st(i))), then = d.left.filter(i => !now.includes(i)), did = d.l.filter(i => x.done.has(i)), need = guideX.needs(d.left);
  const ach = d.src.a.map(a => guideX.A.get(a)).filter(Boolean), other = ach.flatMap(a => a.o.map((o, n) => [o, guideX.ach(a, x).r[n]]).filter(([o, r]) => r === null).map(([o]) => o.n));
  return `<div class="ligne" style="margin-bottom:12px"><button data-a="dback" id="dback">Tous les Dofus</button><label class="ligne pousse"><input type="checkbox" data-c="down" data-id="${id}" id="down"${S.dof[id] ? ' checked' : ''}>Je l'ai</label></div>
  <div class="dtete">${ico(it, 'dofus')}<div><h2>${esc(it?.n || '')}</h2><p class="gris">${d.min ? `Niveau ${d.min} à ${d.max}. ` : ''}${ach.length ? `Succès : ${ach.map(a => esc(a.n)).join(', ')}.` : ''}</p>${d.l.length ? `<div class="ligne" style="margin-top:6px"><div class="jauge"><i style="width:${d.done / d.l.length * 100}%"></i></div><span class="num">${d.done} sur ${d.l.length} quêtes, prérequis compris</span></div>` : ''}</div></div>
  ${d.src.note ? `<div class="avis">${esc(d.src.note)}</div>` : ''}${other.length ? `<div class="avis">À vérifier toi-même en jeu : ${other.slice(0, 6).map(esc).join(' ; ')}</div>` : ''}
  ${need.length ? `<details class="bloc"><summary><b>Objets à réunir</b> <span class="gris">(${need.length} sortes pour les quêtes restantes, d'après DofusDB)</span></summary><p style="margin:8px 0">${need.map(([n, k]) => `<b class="num">${nb(k)}</b> ${esc(n)}`).join(', ')}</p><button data-a="dlist" data-id="${id}">En faire une liste à cocher</button></details>` : ''}
  ${now.length ? `<h2 class="sect">À faire maintenant</h2>${now.map(i => qrow(i, x)).join('')}` : ''}${then.length ? `<h2 class="sect">Ensuite, dans l'ordre</h2>${then.map(i => qrow(i, x)).join('')}` : ''}${did.length ? `<details style="margin-top:18px"${UI.did ? ' open' : ''}><summary class="gris">${did.length} déjà terminées</summary>${did.map(i => qrow(i, x)).join('')}</details>` : ''}`;
}
A.avtab = t => { S.av.tab = t.dataset.v; UI.dof = null; UI.qo = null; up(); };
A.dopen = t => { UI.dof = +t.dataset.id; S.av.tab = 'dofus'; UI.qo = null; up(); $('#view').scrollTop = 0; $('#dback')?.focus(); }; A.dback = () => { const i = UI.dof; UI.dof = null; render(); document.querySelector(`[data-f="d-${i}"]`)?.focus(); };
A.qopen = t => { const n = +t.dataset.n; UI.so = +t.closest('.succes')?.dataset.n || UI.so; if (t.dataset.go) { UI.qo = n; if (!document.querySelector(`[data-f="qo-${n}"]`)) { S.av.tab = 'quetes'; UI.qq = guideX.Q.get(n).n; UI.qf = ''; } render(); document.querySelector(`[data-f="qo-${n}"]`)?.scrollIntoView({ block: 'center' }); return; } UI.qo = UI.qo === n ? null : n; render(); };
A.travel = async t => { try { await navigator.clipboard.writeText('/travel ' + t.dataset.v); toast('Copié. Colle-le dans le chat de Dofus.'); } catch { toast('/travel ' + t.dataset.v); } };
A.qcur = t => { const i = t.dataset.n; if (S.q.cur[i]) delete S.q.cur[i]; else S.q.cur[i] = 1; up(); };
CH.qdone = t => { const i = t.dataset.n; if (t.checked) { S.q.done[i] = 1; delete S.q.cur[i]; } else if (S.q.done[i]) { delete S.q.done[i]; if (ctx().done.has(+i)) toast('Elle reste cochée : une quête faite ou en cours en dépend.'); } else toast('Elle est déduite d\'une quête faite ou en cours qui en dépend.'); UI.so = +t.closest('.succes')?.dataset.n || UI.so; up(); };
CH.lvl = t => { S.lvl = Math.min(200, Math.max(0, num(t.value))); up(); }; CH.avhide = t => { S.av.hide = t.checked; up(); }; CH.avmine = t => { S.av.mine = t.checked; up(); }; CH.down = t => { if (t.checked) S.dof[t.dataset.id] = 1; else delete S.dof[t.dataset.id]; up(); }; CH.qf = t => { UI.qf = t.value; render(); }; IN.qq = t => { UI.qq = t.value; render(); }; IN.sq = t => { UI.sq = t.value; render(); };
const newList = (n, l) => { const o = { id: uid(), n, r: '', items: l.map(t => ({ t, d: false })) }; S.lists.push(o); S.curList = o.id; S.view = 'listes'; up(); toast('Liste créée'); };
A.dlist = t => { const d = dofusOf(+t.dataset.id, ctx()); newList('Objets : ' + dname(d.id), guideX.needs(d.left).map(([n, k]) => `${nb(k)} ${n}`)); };

/* ---------- suivi de quête par-dessus le jeu ---------- */
let TK = null, ZD = null; const T = { run: 0, box: null, quests: [], pos: null, msg: '', goal: null, flash: 0, lock: '', skip: new Set(), off: 0, cp: null };
const tickW = (() => { let w, n = 0; const m = new Map(); return ms => new Promise(r => { try { if (!w) { w = new Worker('tick.js'); w.onmessage = e => { m.get(e.data)?.(); m.delete(e.data); }; w.onerror = () => { w = null; m.forEach(f => f()); m.clear(); }; } m.set(++n, r); w.postMessage({ id: n, ms }); } catch { setTimeout(r, ms); } }); })();
// Recherche du panneau dans toute l'image, à part de la fenêtre.
const seek = (() => { let w, n = 0; const m = new Map(), drop = e => { w?.terminate(); w = null; m.forEach(p => p[1](e)); m.clear(); }; return (rs, op) => new Promise((ok, ko) => { if (!w) { w = new Worker('cherche.js'); w.onmessage = ({ data: d }) => { const p = m.get(d.id); m.delete(d.id); if (p) d.err ? p[1](new Error(d.err)) : p[0](d); }; w.onerror = e => { journal('recherche du panneau : ' + e.message); drop(new Error('recherche du panneau impossible')); }; } m.set(++n, [ok, ko]); w.postMessage({ id: n, token: BESACE_TOKEN, rs, op }); setTimeout(() => { if (m.has(n)) drop(new Error('la recherche du panneau est trop longue')); }, 20000); }); })();
const trackData = () => Promise.all([loadGuide(), ZD ? 0 : fetch('data-suivi.json').then(r => r.json()).then(d => { ZD = d; TK = Guide.track(d); })]);
A.suivi = () => { if (!NATIVE) return toast("Le suivi fonctionne dans l'app Windows."); const s = S.suivi; if (!s.show) { s.show = true; s.min = false; startTrack(); } else setMin(!s.min); up(); };
const setMin = m => { S.suivi.min = m; if (!m) Object.assign(T, { look: 0, read: 0, sig: 0, zs: null, pk: '', pc: 0 }); save(); };
CH.tshow = t => { S.suivi.show = t.checked; up(); if (t.checked) startTrack(); };
function startTrack() { const id = ++T.run; Object.assign(T, { box: null, quests: [], pos: null, goal: null, msg: 'Je cherche tes quêtes suivies…', flash: 0, cand: null, zs: null, lost: 0, lock: '', skip: new Set(), cp: null }); trackData().then(() => trackLoop(id), e => toast('Suivi impossible : ' + e.message)); }
// Objectif montré : celui choisi à la main s'il existe encore, sinon le plus proche.
function pick(q) { const g = q.goals.map(o => ({ ...o, a: TK.aim(guideX.Q.get(q.id), q.id, o.n, T.pos) })); if (!g.length) return { g, i: -1 }; let i = T.goal?.id === q.id ? g.findIndex(o => o.n === T.goal.n) : -1; if (i < 0) { T.goal = null; i = 0; g.forEach((o, k) => { if (o.a.far < g[i].a.far) i = k; }); } return { g, i }; }
// Meilleur trajet : tous les objectifs des quêtes suivies, dans l'ordre qui fait le moins de cartes.
function bestStops() {
  const all = T.quests.flatMap(q => q.goals.map(o => ({ q, o, k: q.id + ':' + o.n, a: TK.aim(guideX.Q.get(q.id), q.id, o.n, T.pos) }))), has = k => all.some(o => o.k === k);
  T.skip.forEach(k => { if (!has(k)) T.skip.delete(k); }); if (all.length && all.every(o => T.skip.has(o.k))) T.skip.clear(); if (T.lock && all.length && !has(T.lock)) { T.lock = ''; T.flash = Date.now() + 5000; }
  const todo = all.filter(o => !T.skip.has(o.k)), give = o => /^(ramener|rapporter|remettre|donner|montrer) /i.test(o.a.goal), wait = o => give(o) && all.some(p => p.q === o.q && !give(p)); // on rend les objets après les avoir obtenus
  const here = todo.filter(o => o.a.far < 1e6), ready = here.filter(o => !wait(o)), near = ready.length ? ready : here, held = here.filter(o => !near.includes(o)), far = todo.filter(o => o.a.far >= 1e6).sort((a, b) => a.a.far - b.a.far), late = all.filter(o => T.skip.has(o.k)); if (!near.length) return [...far, ...late];
  const r = Guide.route(near.map(o => o.a.to), [T.pos.x, T.pos.y]), j = near.findIndex(o => o.k === T.lock); // on ne change pas d'avis en route pour un gain minime
  const ord = j >= 0 && (near[j].a.far === 0 || !near.some(o => o.a.far === 0)) && r.via(j) - r.total < 5 ? r.from(j) : r.order; T.lock = near[ord[0]].k; return [...ord.map(i => near[i]), ...held, ...far, ...late];
}
// Clé de copie : donnée une fois l'objectif stable, jamais pour une carte où l'on était déjà.
function copyKey(k, a) {
  if (!S.suivi.copy || S.suivi.min || !T.pos || !a.to || !['fleche', 'ici'].includes(a.mode)) return ''; k += '@' + a.to; const now = Date.now(); if (T.cp?.k !== k) T.cp = { k, t: now, here: false }; if (T.cp.go) return k;
  if (now - T.cp.t < 1200) return ''; if (a.mode === 'ici') T.cp.here = true; if (T.cp.here) return ''; T.cp.go = true; return k;
}
const maps = n => n + (n > 1 ? ' cartes' : ' carte');
function trackView() {
  const s = S.suivi, l = T.quests, off = T.off = l.length ? 1 : 0, sq = l.findIndex(q => q.id === s.id), sel = off && s.auto ? 0 : sq < 0 ? -1 : sq + off, base = { on: true, min: s.min, travel: '', nogo: '', copy: '', title: '', next: '', tally: '', list: off ? ['Meilleur trajet (toutes mes quêtes)', ...l.map(q => q.name)] : [], sel, placed: s.placed, x: s.x, y: s.y, size: s.size, flash: Date.now() < T.flash, mode: '', goal: '', where: '', steps: '', dx: 0, dy: 0, i: 0, n: 0 };
  if (sel < 0) return { ...base, goal: l.length ? 'Choisis la quête à suivre.' : T.msg, where: l.length ? 'Clique sur la barre du haut.' : '' };
  const fill = a => ({ where: a.where, steps: a.steps, mode: a.mode, dx: a.dx, dy: a.dy, travel: a.to && a.mode !== 'ici' && a.far !== 1e6 ? a.to.join() : '', nogo: a.mode === 'ici' ? 'Tu es déjà sur la bonne carte.' : a.far === 1e6 ? "L'objectif est dans un autre monde : l'autopilote n'y va pas." : 'Lieu inconnu : pas de trajet possible.' });
  if (off && s.auto) {
    const o = bestStops(), c = o[0], n = o[1]; if (!c) return { ...base, goal: 'Objectifs pas encore lus.', where: 'Choisis une quête dans la barre du haut.' };
    const d = n && c.a.to && n.a.far < 1e6 && c.a.far < 1e6 ? Math.abs(n.a.to[0] - c.a.to[0]) + Math.abs(n.a.to[1] - c.a.to[1]) : -1;
    return { ...base, ...fill(c.a), title: c.q.name, goal: c.a.goal + (c.o.c ? ` (${c.o.c})` : ''), n: o.length, copy: copyKey(c.k, c.a), next: n ? `Ensuite${d > 0 ? ' à ' + maps(d) : d === 0 ? ' sur la même carte' : ''} : ${n.q === c.q ? n.a.goal : n.q.name}` : '', tally: o.length > 1 ? `Trajet : ${o.length} objectifs` : '' };
  }
  const q = l[sq], { g, i } = pick(q); if (i < 0) return { ...base, goal: q.raw || 'Objectif pas encore lu.', where: 'Objectif non reconnu : pas de direction.' };
  const a = g[i].a; return { ...base, ...fill(a), goal: a.goal + (g[i].c ? ` (${g[i].c})` : ''), i, n: g.length, copy: copyKey(q.id + ':' + g[i].n, a) };
}
const keyQ = l => l.map(q => q.id + ':' + q.goals.map(g => g.n + (g.c || '')).join()).join('|');
function setQuests(l) { // une lecture qui perd quelque chose doit se répéter : une fenêtre peut recouvrir le panneau
  const k = keyQ(l), old = keyQ(T.quests); if (k === old) { T.cand = null; return; }
  const loss = T.quests.some(q => { const n = l.find(z => z.id === q.id); return !n || (q.goals.length && !n.goals.length); }); if (loss && T.cand !== k) { T.cand = k; T.sig = 0; return; }
  const s = S.suivi, was = T.quests.find(q => q.id === s.id), now = l.find(q => q.id === s.id); T.cand = null; T.quests = l;
  if (was && now && was.goals.map(g => g.n).join() !== now.goals.map(g => g.n).join()) { if (!s.auto) T.flash = Date.now() + 5000; T.goal = null; }
  if (!now && l.length) { s.id = l[0].id; T.goal = null; if (was && !s.auto) T.flash = Date.now() + 5000; save(); }
  if (S.view === 'aventure' && !UI.dlg) render();
}
function setPos(w) {
  T.zs = w; const p = w.ok ? [w.x, w.y] : w.guess; if (!p) return; const near = T.pos && Math.abs(p[0] - T.pos.x) + Math.abs(p[1] - T.pos.y) <= (w.ok ? 2 : 1), k = p.join(), need = w.ok ? 2 : 3;
  T.pc = T.pk === k ? (T.pc || 0) + 1 : 1; T.pk = k; if (near || T.pc >= need || (w.ok && !T.pos)) T.pos = { x: p[0], y: p[1], zone: near && !TK.zone(w.zone) ? T.pos.zone : w.zone };
}
async function trackStep(now) {
  const s = S.suivi;
  if (!T.box) { if (now - (T.look || 0) < 3500) return; T.look = now; const c = await seek([...new Set([s.r, 1, 1.12, .9, 1.25, .8, 1.5, .7].filter(Boolean))]), k = c.h / 1440, b = c.b; T.h = c.h; T.w = c.w; T.look = Date.now(); if (!b) { T.msg = 'Affiche le panneau « Quêtes suivies » de Dofus, sans rien devant.'; T.u = (s.r || 1) * k; return; } T.box = b; T.u = b.u; T.sig = 0; T.lost = 0; if (s.r !== b.u / k) { s.r = b.u / k; save(); } }
  const u = T.u, b = T.box;
  const p = await shot([0, 40 * u, 780 * u, 72 * u]); if (p.full[1] !== T.h || p.full[0] !== T.w) { T.box = null; T.look = 0; return; } setPos(await Scan.where(p, u, 0, Math.round(40 * u), T.zs));
  if (now - (T.read || 0) < 1100) return; T.read = now; const ox = Math.max(0, Math.round(b.x - 6 * u)), oy = Math.max(0, Math.round(b.y - 32 * u)), c = await shot([ox, oy, b.w + 12 * u, T.h - oy]), l = { ...b, x: b.x - ox, y: b.y - oy };
  const y1 = Scan.bottomOf(c, l), d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, Math.max(1, Math.min(c.height, Math.round(y1)))).data; let g = 0; for (let i = 0; i < d.length; i += 8) if (Math.min(d[i], d[i + 1]) > 150) g = (g * 31 + i) | 0; if (g === T.sig) return;
  const top = document.createElement('canvas'); top.width = c.width; top.height = Math.min(c.height, Math.round(48 * u)); top.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0); if (!Scan.followBox(top, [u])) { if (++T.lost > 3) { T.box = null; T.look = 0; } return; } T.lost = 0; T.sig = g;
  const got = await Scan.follow(c, l, T.qidx ||= Scan.questIndex(GD.q), guideX); setQuests(got);
  if (!got.length) { // rien lu : on réessaie, et après plusieurs échecs on garde l'image du panneau pour corriger
    T.sig = 0; T.read = now + 1500; T.none = (T.none || 0) + 1; if (T.none % 3 === 0) { T.box = null; T.look = 0; } if (T.none === 4) c.toBlob(b => fetch('/api/diag', { method: 'PUT', headers: { 'X-Besace': BESACE_TOKEN }, body: b }).catch(() => { }), 'image/png');
    if (!T.quests.length) T.msg = 'Je vois le panneau « Quêtes suivies » mais je n\'arrive pas à le lire. Je réessaie…'; } else T.none = 0;
}
async function trackLoop(id) {
  const live = () => S.suivi.show && T.run === id, send = async v => { const r = await api('suivi', 'POST', v); for (const e of r.ev || []) { if (e.k === 'sel') { const q = T.quests[e.v - T.off]; S.suivi.auto = e.v < T.off; if (q) S.suivi.id = q.id; T.goal = null; T.lock = ''; T.skip.clear(); up(); } if (e.k === 'pos') { Object.assign(S.suivi, { x: e.x, y: e.y, placed: true }); save(); } if (e.k === 'min') { setMin(e.v === 1); up(); } if (e.k === 'goal' && S.suivi.auto) { const o = bestStops()[0]; if (o) T.skip.add(o.k); T.lock = ''; } else if (e.k === 'goal') { const q = T.quests.find(z => z.id === S.suivi.id); if (q) { const { g, i } = pick(q); T.goal = { id: q.id, n: g[(i + 1) % g.length].n }; } } } return r; };
  let busy = false, err = 0; Scan.engine().catch(() => { });
  while (live()) { // l'affichage reste vif pendant qu'une lecture se fait
    try { const r = await send(trackView()); if (!live()) break; if (S.game !== 'dofus3') T.msg = 'Le suivi fonctionne avec Dofus 3 : change de jeu dans la Besace.'; else if (!S.suivi.min && !busy && r.game && !SC.on) { busy = true; trackStep(Date.now()).then(() => { err = 0; }, e => { T.msg = e.message.replace(/^./, m => m.toUpperCase()); T.look = Date.now(); if (++err > 4) { T.box = null; err = 0; } }).finally(() => { busy = false; }); } if (!r.game) T.msg = 'Je ne trouve pas la fenêtre de Dofus.'; } catch { }
    await tickW(S.suivi.min ? 700 : 300);
  }
  if (T.run === id) await api('suivi', 'POST', { on: false, sel: -1, list: [] }).catch(() => { });
}
CH.tauto = t => { S.suivi.auto = t.checked; T.lock = ''; T.skip.clear(); up(); }; CH.tcopy = t => { S.suivi.copy = t.checked; T.cp = null; up(); };
CH.tsize = t => { S.suivi.size = +t.value; up(); }; A.treset = () => { Object.assign(S.suivi, { placed: false, size: 100 }); up(); toast('Panneau remis à sa place'); };

/* ---------- hôtel de vente : le prix à coller ---------- */
const H = { run: 0, msg: 'En attente de l\'hôtel de vente.' };
const hSay = m => { if (H.msg === m) return; H.msg = m; const e = $('#vmsg'); if (e) e.textContent = m; };
const hTell = (title, sub = '', key = '', done = false) => { H.shown = !!title; hSay(title ? title + (sub ? '. ' + sub : '') : 'En attente de l\'hôtel de vente.'); hint(...[title, sub].map(t => t.replace(/\u202f/g, '\u00a0')), key, done); };
const hClear = () => { Object.assign(H, { look: null, done: null, sold: null, fp: null }); if (H.shown) hTell(''); };
CH.von = t => { S.vente.on = t.checked; up(); if (t.checked) startVente(); }; CH.vgap = t => { S.vente.gap = +t.value; H.done = null; up(); }; CH.vsafe = t => { S.vente.safe = t.checked; H.done = null; up(); };
function startVente() { if (!NATIVE) return; const id = ++H.run; Object.assign(H, { b: null, old: null, at: 0, miss: 0 }); hClear(); venteLoop(id); }
async function venteFind(now) { // d'abord là où elle était, sinon dans toute l'image, et seulement si la souris est sur Dofus
  if (H.old) { const o = H.old, u = o.w / Vente.WIDE, c = await shot([o.x, o.y, o.w, 100 * u]); if (c.full[1] === H.full && Vente.tab(c, { ...o, x: 0, y: 0 })) { H.b = o; return; } }
  if (now - H.at < 2500) return; H.at = now; if (!(await api('cursor')).ok) return; const c = await seek([], 'vente'); H.at = Date.now(); if (c.b) { H.b = H.old = c.b; H.full = c.h; H.miss = 0; }
}
async function venteStep(now) {
  if (!H.b) return venteFind(now); const B0 = H.b, u = B0.w / Vente.WIDE, c = await shot([B0.x, B0.y, B0.w, Vente.TALL * u]), b = { ...B0, x: 0, y: 0 }, t = c.full[1] === H.full ? Vente.tab(c, b) : '';
  if (!t) { if (++H.miss > 1) { H.b = null; H.at = 0; hClear(); } return; } H.miss = 0; H.slow = t !== 'vente'; const p = H.slow ? null : Vente.parts(c, b); if (!p) return hClear();
  const l = Vente.look(c, b, p); if (!Vente.sameLook(l, H.look)) { H.look = l; H.since = now; return; } // deux images identiques avant de lire
  if (Vente.sameLook(l, H.done)) return venteCheck(c, p);
  if (H.done && !Vente.same(l.name, H.done.name) && Vente.same(l.list, H.done.list) && now - H.since < 1500) return; // nouvel objet, mais le tableau est encore celui d'avant
  const o = await Vente.read(c, b, p, Scan.digitsAt), own = o.min !== null && S.vente.gap > 0 && await Vente.mine(c, b, o.qty, o.min, Scan.digitsAt), r = Vente.offer(o, own, S.vente.gap, S.vente.safe ? .5 : 0);
  if (!r.price) { if (!r.low && now - H.since < 1200) return; H.done = l; H.sold = null; if (!r.low && !r.none) { journal(`hôtel de vente : ${r.why} ${JSON.stringify(o)}`); if (!H.diag) { H.diag = true; c.toBlob(q => fetch('/api/diag', { method: 'PUT', headers: { 'X-Besace': BESACE_TOKEN }, body: q }).catch(() => { }), 'image/png'); } } return hTell(r.low ? `Prix cassé : ${nb(o.min)}` : 'Aucun prix copié', r.low ? `Le prix moyen est de ${nb(o.avg * o.qty)}. Je n'ai rien copié, à toi de voir.` : r.why); }
  if (!(await api('copie', 'POST', { n: r.price })).ok) return; // Dofus n'est pas devant, ou presse-papiers occupé : nouvel essai
  H.done = l; H.sold = r.price; H.fp = null; hTell(`${nb(r.price)} copié`, (own ? 'Le moins cher, c\'est déjà toi : même prix.' : `Lot de ${nb(o.qty)}, le moins cher est à ${nb(o.min)}.`) + (o.avg && o.min / o.qty > o.avg * 3 ? ` Bien au-dessus du prix moyen (${nb(o.avg * o.qty)}).` : ''), 'Ctrl+V', true);
}
// Une fois collé, on relit le champ : un chiffre resté devant ou derrière changerait tout le prix.
async function venteCheck(c, p) {
  if (!H.sold) return; const v = await Scan.digitsAt(c, p.price, p.u); if (v === null || v === H.fp) return; H.fp = v; if (v !== H.sold && String(v).includes(String(H.sold))) { journal(`hôtel de vente : ${H.sold} collé, champ ${v}`); hTell(`Attention : le champ affiche ${nb(v)}`, `Efface-le, puis colle à nouveau ${nb(H.sold)}.`); }
}
async function venteLoop(id) {
  let bad = 0; const live = () => S.vente.on && H.run === id;
  while (live()) { if (S.game === 'dofus3' && !SC.on) try { await venteStep(Date.now()); bad = 0; } catch (e) { if (++bad === 5) journal('hôtel de vente : ' + e.message); H.b = null; } await tickW(bad > 3 ? 4000 : H.b ? H.slow ? 700 : 300 : 700); }
  if (H.run === id) hClear();
}

/* ---------- pastilles sur la barre de sorts : la lecture se fait dans pastilles.js ---------- */
let SD = null; const B = { w: null, msg: '', cls: 0, sent: '' };
const loadSorts = () => SD ? Promise.resolve() : fetch('data-sorts.json').then(r => r.json()).then(d => { SD = d; });
const tagsOf = k => S.sorts.fix[SD.s[k][0]] || SD.s[k][3];
function startSorts() {
  if (!NATIVE) return; if (!B.w) { B.w = new Worker('pastilles.js'); B.w.onerror = e => { B.msg = 'Pastilles arrêtées : ' + e.message; journal('pastilles : ' + e.message); B.w.terminate(); B.w = null; }; B.w.onmessage = ({ data: m }) => { if (m.grid) { S.sorts.grid = m.grid; save(); } if (m.msg !== undefined) { B.msg = m.msg; B.cls = m.cls || B.cls; const e = $('#smsg'); if (e) e.textContent = B.msg; } }; }
  B.sent = ''; tellSorts();
}
// Tient le module à part au courant des réglages.
function tellSorts() { if (!B.w) return; const m = { token: BESACE_TOKEN, game: S.game, busy: SC.on, sorts: S.sorts }, k = JSON.stringify(m); if (k !== B.sent) { B.sent = k; B.w.postMessage(m); } }
setInterval(tellSorts, 400);
const vig = k => `<span class="vg" style="background-position:${-(k % 30) * 32}px ${-(k / 30 | 0) * 32}px"></span>`, drawKeys = () => document.querySelectorAll('canvas[data-b]').forEach(c => { const g = c.getContext('2d'), n = c.width; g.clearRect(0, 0, n, n); c.dataset.b.split(',').filter(Boolean).forEach((t, i) => Sorts.badge(g, t, n / 2, n / 2, n * .84, S.sorts.shapes)); });
V.sorts = () => {
  if (!SD) { loadSorts().then(render); return ['', '<p class="gris">Chargement…</p>']; } const s = S.sorts, cls = s.cls || B.cls || 1, list = SD.s.map((q, k) => [q, k]).filter(([q]) => q[1] === cls).sort((a, b) => a[0][2].localeCompare(b[0][2], 'fr')); setTimeout(drawKeys);
  const cv = t => `<canvas width="44" height="44" data-b="${t}" class="pst" aria-hidden="true"></canvas>`, opt = v => `<option value="">Aucune</option>` + Sorts.TAGS.map(t => `<option value="${t}"${t === v ? ' selected' : ''}>${Sorts.nameOf(t)}</option>`).join('');
  return ['', `<section class="bloc pile"><p>La Besace reconnaît tes sorts dans la barre de Dofus et pose une pastille sur chaque icône. Les clics passent au travers.</p><label class="ligne"><input type="checkbox" data-c="son" id="son"${s.on ? ' checked' : ''}>Afficher les pastilles en jeu</label><label class="ligne"><input type="checkbox" data-c="sshape" id="sshape"${s.shapes ? ' checked' : ''}>Une forme par famille : carré pour les retraits, losange pour les buffs et debuffs</label><label class="ligne">Taille <input type="range" min="70" max="140" step="5" data-c="ssize" id="ssize" value="${s.size}"></label><p class="gris" id="smsg">${esc(NATIVE ? s.on ? B.msg : 'Pastilles coupées.' : "Les pastilles fonctionnent dans l'app Windows.")}</p></section>
  <h2 class="sect">Légende</h2><div class="legende">${Sorts.TAGS.map(t => `<span class="ligne">${cv(t)}${Sorts.nameOf(t)}</span>`).join('')}</div>
  <h2 class="sect">Corriger un sort</h2><p class="ligne" style="margin-bottom:8px"><select data-c="scls" id="scls" aria-label="Classe">${Object.entries(SD.c).sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([i, n]) => `<option value="${i}"${+i === cls ? ' selected' : ''}>${n === 'Commun' ? 'Sorts communs' : n}</option>`).join('')}</select><span class="gris">Deux pastilles au plus par sort, la première à droite.</span></p>
  <table class="tab"><thead><tr><th>Sort</th><th>À droite</th><th>À gauche</th><th></th></tr></thead><tbody>${list.map(([q, k]) => { const t = tagsOf(k), f = s.fix[q[0]]; return `<tr><td><span class="ligne" style="flex-wrap:nowrap">${vig(k)}${esc(q[2])}</span></td>${[0, 1].map(i => `<td><span class="ligne" style="flex-wrap:nowrap">${cv(t[i] || '')}<select data-c="sfix" data-k="${k}" data-i="${i}" data-f="sf-${k}-${i}" aria-label="${esc(q[2])}, pastille ${i ? 'de gauche' : 'de droite'}">${opt(t[i])}</select></span></td>`).join('')}<td>${f ? `<button class="lien" data-a="sback" data-k="${k}">Rétablir</button>` : ''}</td></tr>`; }).join('')}</tbody></table>`];
};
CH.son = t => { S.sorts.on = t.checked; up(); startSorts(); }; CH.sshape = t => { S.sorts.shapes = t.checked; up(); }; CH.ssize = t => { S.sorts.size = +t.value; up(); }; CH.scls = t => { S.sorts.cls = +t.value; up(); };
CH.sfix = t => { const k = +t.dataset.k, l = [...tagsOf(k)]; l[+t.dataset.i] = t.value; S.sorts.fix[SD.s[k][0]] = l.filter(Boolean); up(); }; A.sback = t => { delete S.sorts.fix[SD.s[+t.dataset.k][0]]; up(); };

/* ---------- élevage : arbres des Dragodindes ---------- */
let ED = null; const mount = (i, s = 34) => `<span class="ico mt" style="--s:${s}px">${dead.has(ED.g[i]) ? '' : `<img loading="lazy" alt="" src="https://api.dofusdu.de/dofus3/v1/img/item/${ED.g[i]}-64.png" data-g="${ED.g[i]}">`}</span>`;
const elT = () => { const i = ED.L.findIndex(l => l[0] === S.el.t); return i < 0 ? 0 : i; };
function arbre(list, sel, tag, on) { // colonnes par génération, traits des parents vers le petit
  const L = ED.L, W = 206, H = 46, bw = 164, col = {}; list.forEach(i => (col[L[i][1]] ||= []).push(i)); const gens = Object.keys(col).map(Number).sort((a, b) => a - b), max = Math.max(...gens.map(g => col[g].length)), at = new Map();
  gens.forEach((g, n) => { const l = col[g]; const m = i => { const p = (L[i][2][0] || []).map(q => at.get(q)?.[1]).filter(v => v !== undefined); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 0; }; l.sort((a, b) => m(a) - m(b)); const y0 = tag ? (max - l.length) * H / 2 : 0; l.forEach((i, k) => at.set(i, [n * W, y0 + k * H + H / 2])); });
  const path = i => (L[i][2][0] || []).filter(q => at.has(q)).map(q => { const [ax, ay] = at.get(q), [bx, by] = at.get(i), a = ax + bw, m = (bx - a) / 2; return `<path d="M${a} ${ay}C${a + m} ${ay} ${bx - m} ${by} ${bx} ${by}" class="${sel && sel.has(i) && sel.has(q) ? 'vif' : ''}"/>`; }).join('');
  const ord = [...list].sort((a, b) => (sel?.has(a) || 0) - (sel?.has(b) || 0));
  const tw = gens.length * W, th = max * H + 26, vk = tag ? 'but' : 'tout', v = UI.tr[vk]; UI.tb[vk] = { w: tw, h: th, on: at.get(on) || [0, 0], key: tag ? on : 0 };
  return `<div class="arbre" data-t="${vk}" style="${tag ? `height:${Math.min(460, th + 24)}px` : ''}" tabindex="0" aria-label="Arbre généalogique, à déplacer avec la souris"><div class="zooms"><button data-a="tz" data-v="1.25" id="tz-in-${vk}" title="Zoomer" aria-label="Zoomer">+</button><button data-a="tz" data-v="0.8" id="tz-out-${vk}" title="Dézoomer" aria-label="Dézoomer">−</button><button data-a="tz" data-v="0" id="tz-all-${vk}">Tout voir</button></div><div class="plan" style="width:${tw}px;${v ? `transform:translate(${v.x}px,${v.y}px) scale(${v.k})` : 'visibility:hidden'}"><div class="gens" style="width:${gens.length * W}px">${gens.map(g => `<span style="width:${W}px">Génération ${g}</span>`).join('')}</div><div style="position:relative;width:${gens.length * W}px;height:${max * H}px"><svg width="${gens.length * W}" height="${max * H}" aria-hidden="true">${ord.map(path).join('')}</svg>${list.map(i => { const [x, y] = at.get(i); return `<button class="noeud ${on === i ? 'but' : sel ? (sel.has(i) ? 'dans' : 'hors') : ''}" style="left:${x}px;top:${y - 20}px;width:${bw}px" data-a="elsel" data-n="${i}" data-f="n-${i}" title="${esc(L[i][0])}">${mount(i, 30)}<span>${esc(L[i][0])}</span>${tag ? `<b class="num">${tag(i)}</b>` : ''}</button>`; }).join('')}</div></div></div>`;
}
// Déplacer et zoomer l'arbre : UI.tr garde la vue de chaque onglet.
UI.tr = {}; UI.tb = {};
const treeOf = e => e.target.closest?.('.arbre'), ZMIN = .25, ZMAX = 2;
function putTree(t, v) { // on garde toujours un bout de l'arbre à l'écran
  const k = t.dataset.t, b = UI.tb[k], w = t.clientWidth, h = t.clientHeight, m = 80; v.k = Math.min(ZMAX, Math.max(ZMIN, v.k)); const bw = b.w * v.k, bh = b.h * v.k;
  v.x = Math.min(w - m, Math.max(m - bw, v.x)); v.y = Math.min(h - m, Math.max(m - bh, v.y)); UI.tr[k] = { ...v, key: b.key }; const p = t.querySelector('.plan'); p.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`; p.style.visibility = '';
}
function fitTree(t) { const b = UI.tb[t.dataset.t], w = t.clientWidth, h = t.clientHeight, k = Math.min(1, (w - 24) / b.w, (h - 24) / b.h); putTree(t, { k, x: (w - b.w * k) / 2, y: (h - b.h * k) / 2 }); }
function seeTree(t) { // première vue : tout l'arbre s'il reste lisible, sinon la Dragodinde choisie au centre
  const b = UI.tb[t.dataset.t], w = t.clientWidth, h = t.clientHeight; if (!w) return; if (Math.min((w - 24) / b.w, (h - 24) / b.h) >= .7) return fitTree(t); const k = .85; putTree(t, { k, x: Math.min(12, Math.max(w - b.w * k - 12, w / 2 - (b.on[0] + 82) * k)), y: Math.min(12, Math.max(h - b.h * k - 12, h / 2 - (b.on[1] + 26) * k)) });
}
const trees = () => document.querySelectorAll('.arbre').forEach(t => { const v = UI.tr[t.dataset.t], b = UI.tb[t.dataset.t]; if (!v || v.key !== b.key) return seeTree(t); const x = b.on[0] * v.k + v.x, y = b.on[1] * v.k + v.y; if (UI.trOn !== undefined && UI.trOn !== S.el.t && (x < 0 || y < 0 || x + 164 * v.k > t.clientWidth || y + 40 * v.k > t.clientHeight)) putTree(t, { k: v.k, x: t.clientWidth / 2 - (b.on[0] + 82) * v.k, y: t.clientHeight / 2 - (b.on[1] + 26) * v.k }); });
const zoomTree = (t, f, cx, cy) => { const v = UI.tr[t.dataset.t], k = Math.min(ZMAX, Math.max(ZMIN, v.k * f)), q = k / v.k; putTree(t, { k, x: cx - (cx - v.x) * q, y: cy - (cy - v.y) * q }); };
A.tz = b => { const t = b.closest('.arbre'), f = +b.dataset.v; if (!f) fitTree(t); else zoomTree(t, f, t.clientWidth / 2, t.clientHeight / 2); };
document.addEventListener('wheel', e => { const t = treeOf(e); if (!t || !UI.tr[t.dataset.t] || (t.dataset.t === 'but' && !e.ctrlKey)) return; e.preventDefault(); const r = t.getBoundingClientRect(); zoomTree(t, Math.exp(-Math.max(-160, Math.min(160, e.deltaY * (e.deltaMode ? 33 : 1))) * .0016), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
let grab = null;
document.addEventListener('pointerdown', e => { const t = treeOf(e); if (!t || e.button > 1 || e.target.closest('.zooms')) return; if (e.button === 1) e.preventDefault(); const v = UI.tr[t.dataset.t]; if (v) grab = { t, x: e.clientX, y: e.clientY, v: { ...v }, on: false }; });
document.addEventListener('pointermove', e => { if (!grab) return; if (!e.buttons || !grab.t.isConnected) { grab = null; return; } const dx = e.clientX - grab.x, dy = e.clientY - grab.y; if (!grab.on) { if (Math.hypot(dx, dy) < 5) return; grab.on = true; grab.t.classList.add('tenu'); try { grab.t.setPointerCapture(e.pointerId); } catch { } } putTree(grab.t, { k: grab.v.k, x: grab.v.x + dx, y: grab.v.y + dy }); });
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { if (!grab) return; grab.t.classList.remove('tenu'); if (grab.on) { UI.drag = true; setTimeout(() => UI.drag = false); } grab = null; });
document.addEventListener('click', e => { if (UI.drag) { e.stopPropagation(); e.preventDefault(); UI.drag = false; } }, true); // relâcher après un déplacement n'est pas un clic
document.addEventListener('keydown', e => { const t = e.target.classList?.contains('arbre') && e.target, d = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (!t) return; const v = UI.tr[t.dataset.t]; if (d) { e.preventDefault(); putTree(t, { k: v.k, x: v.x + d[0], y: v.y + d[1] }); } else if (e.key === '+' || e.key === '-') zoomTree(t, e.key === '+' ? 1.25 : .8, t.clientWidth / 2, t.clientHeight / 2); });
addEventListener('resize', () => { if (S.view === 'elevage') { UI.tr = {}; trees(); } });
V.elevage = () => {
  if (!ED) { fetch('data-elevage.json').then(r => r.json()).then(d => { ED = d; render(); }); return ['', '<p class="gris">Chargement…</p>']; }
  const e = S.el, L = ED.L, t = elT(), name = i => L[i][0], tabs = [['but', 'Obtenir une Dragodinde'], ['tout', 'Arbre complet'], ['regles', 'Règles']];
  const pick = `<select data-c="elt" id="elt" aria-label="Dragodinde visée">${Array.from({ length: 10 }, (_, g) => `<optgroup label="Génération ${g + 1}">${L.map((l, i) => [l, i]).filter(([l]) => l[1] === g + 1).sort((a, b) => a[0][0].localeCompare(b[0][0], 'fr')).map(([l, i]) => `<option value="${i}"${i === t ? ' selected' : ''}>${esc(l[0])}</option>`).join('')}</optgroup>`).join('')}</select>`;
  const head = `<div class="onglets" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-a="eltab" data-v="${k}" id="el-${k}" aria-selected="${e.tab === k}">${n}</button>`).join('')}</div>`, bar = e.tab === 'regles' ? '' : pick;
  if (e.tab === 'tout') { const an = Guide.ancestors(L, t), kids = L.map((l, i) => i).filter(i => L[i][2][0]?.includes(t)), p = L[t][2][0];
    return [bar, `${head}<div class="ligne" style="margin-bottom:12px">${mount(t, 44)}<div style="flex:1;min-width:220px"><h2>${esc(name(t))}</h2><p>${p ? `${esc(name(p[0]))} + ${esc(name(p[1]))}` : 'Se capture dans la nature'}</p><p class="gris petit">${kids.length ? 'Sert à faire : ' + kids.map(i => esc(name(i))).join(', ') : 'Dernière génération : ne sert à aucun autre croisement.'}</p></div><button class="plein" data-a="eltab" data-v="but">Combien il en faut</button></div>${arbre(L.map((_, i) => i), an, null, t)}<p class="gris petit" style="margin-top:8px">Glisse pour te déplacer, molette pour zoomer. Clique une Dragodinde pour voir toute sa lignée. 66 Dragodindes, une seule recette pour chacune.</p>`]; }
  if (e.tab === 'regles') return [bar, `${head}<div class="pile" style="max-width:70ch"><p><b>Accoupler.</b> Il faut un mâle et une femelle fécondes : endurance, maturité et amour à 20 000 chacune. Un accouplement donne un seul petit, tout de suite, et les deux parents deviennent stériles.</p><p><b>Chance d'avoir la génération visée.</b> 30 % de base, plus 0,15 % par niveau de chaque parent, plus 20 % avec une Optimakina. Deux parents niveau 167 avec une Optimakina : 100 %. Deux parents niveau 200 sans rien : 90 %.</p><p><b>Raté ?</b> Le petit est alors une Dragodinde d'une génération plus basse de la lignée. Elle peut resservir, donc il t'en faudra souvent moins que le calcul.</p><p><b>Cloner.</b> Deux Dragodindes stériles de même génération rendent une copie fertile de l'une des deux, avec ses jauges remises à zéro.</p><p><b>Optimakina.</b> Elle doit être de la génération visée ou au-dessus.</p><p><b>Extraire.</b> À partir de la génération 2, une Dragodinde dont tu ne te sers plus donne autant de Neurones de dragodinde que sa génération.</p><p class="gris petit">Croisements : dofuselevage.fr. Règles : guide de l'éleveur de Dofus pour les noobs (édition 2026). Bonus et recettes d'Optimakina : données du jeu 3.8.</p></div>`];
  const pl = Guide.plan(L, t, { ...e, own: Object.fromEntries(Object.entries(e.own).map(([n, v]) => [L.findIndex(l => l[0] === n), v])) }), R = new Map(pl.rows.map(r => [r.i, r])), pa = e.opti ? Guide.parts(pl, ED.mak) : null, base = pl.rows.filter(r => r.base && r.make), many = pl.catch > 500;
  const P = prices(), cost = pa ? pa.items.reduce((s, [k, q]) => s + q * (P[k] || 0), 0) : 0;
  return [bar, `${head}<div class="ligne" style="margin-bottom:6px;gap:16px"><label class="ligne">Combien <input type="number" min="1" max="99" data-c="elq" id="elq" value="${e.qty}" style="width:60px"></label><label class="ligne">Niveau moyen des parents <input type="number" min="1" max="200" data-c="ell" id="ell" value="${e.lvl}" style="width:70px"></label><label class="ligne"><input type="checkbox" data-c="elo" id="elo"${e.opti ? ' checked' : ''}>Avec Optimakina</label><label class="ligne"><input type="checkbox" data-c="elc" id="elc"${e.clone ? ' checked' : ''}>Cloner les stériles</label></div>
  <div class="bilan"><div><span>À capturer</span><b>${nb(pl.catch)}</b></div><div><span>Accouplements</span><b>${nb(pl.mates)}</b></div><div><span>Clonages</span><b>${nb(pl.clones)}</b></div><div><span>Chance à chaque essai</span><b>${nb(pl.p * 100)} %</b></div></div>
  ${many ? '<div class="avis">Avec si peu de chance à chaque essai, les échecs se multiplient à chaque génération. Monte tes parents en niveau : à 167 avec Optimakina, tu ne rates plus.</div>' : ''}<p style="margin-bottom:14px">${base.length ? 'Captures : ' + base.map(r => `<b class="num">${nb(r.make)}</b> ${esc(name(r.i))}`).join(', ') + '.' : 'Tu as déjà tout ce qu\'il faut comme montures de base.'}</p>
  ${arbre(pl.rows.map(r => r.i), Guide.ancestors(L, t), i => '× ' + nb(R.get(i).want), t)}
  <h2 class="sect">Étapes</h2><div class="grand"><table class="tab"><thead><tr><th>Gén.</th><th>À obtenir</th><th>Comment</th><th class="d">Il en faut</th><th class="d">J'en ai</th><th class="d">Essais</th><th class="d">Clonages</th></tr></thead><tbody>${pl.rows.map(r => `<tr class="${r.make || r.i === t ? '' : 'ok'}"><td class="num">${r.g}</td><td><span class="ligne" style="flex-wrap:nowrap">${mount(r.i, 28)}${esc(name(r.i))}</span></td><td class="gris">${r.base ? 'Capture' : L[r.i][2][0].map(q => esc(name(q))).join(' + ')}</td><td class="d">${nb(r.want)}</td><td class="d"><input type="number" min="0" data-c="elown" data-n="${r.i}" id="own-${r.i}" value="${e.own[name(r.i)] || ''}" placeholder="0" style="width:60px" aria-label="${esc(name(r.i))} déjà possédées"></td><td class="d">${r.mates ? nb(r.mates) : ''}</td><td class="d">${r.clones ? nb(r.clones) : ''}</td></tr>`).join('')}</tbody></table></div>
  <h2 class="sect">Composants</h2>${pa ? (pa.items.length ? `<p style="margin-bottom:8px">${pa.makinas.map(([g, n]) => `<b class="num">${nb(n)}</b> Optimakina de génération ${g}`).join(', ')}.</p><div class="grand"><table class="tab"><thead><tr><th>Ingrédient des Optimakinas</th><th class="d">Quantité</th><th class="d">Prix unitaire</th><th class="d">Total</th></tr></thead><tbody>${pa.items.sort((a, b) => ED.names[a[0]].localeCompare(ED.names[b[0]], 'fr')).map(([k, q]) => `<tr><td>${esc(ED.names[k])}</td><td class="d">${nb(q)}</td><td class="d"><input type="number" min="0" data-c="price" data-k="${k}" data-f="p-${k}" value="${P[k] || ''}" style="width:110px" aria-label="Prix de ${esc(ED.names[k])}"></td><td class="d">${P[k] ? nb(P[k] * q) : ''}</td></tr>`).join('')}</tbody></table></div>${cost ? `<p style="margin-top:8px">Total des prix saisis : <b class="num">${nb(cost)}</b> kamas</p>` : ''}<button data-a="ellist" id="ellist" style="margin-top:10px">En faire une liste à cocher</button>` : '<p class="gris">Aucun accouplement à faire.</p>') : '<p class="gris">Coche « Avec Optimakina » pour avoir la liste des ingrédients.</p>'}
  <p class="gris petit" style="margin-top:12px;max-width:75ch">Ce sont des moyennes : la chance peut te faire mieux ou moins bien. Un petit raté est compté comme perdu, alors qu'il peut souvent resservir. Prévois aussi un filet par capture et du carburant d'enclos pour les jauges, non comptés ici.</p>`];
};
A.eltab = t => { S.el.tab = t.dataset.v; up(); }; A.elsel = t => { S.el.t = ED.L[+t.dataset.n][0]; up(); }; CH.elt = t => { S.el.t = ED.L[+t.value][0]; up(); };
CH.elq = t => { S.el.qty = Math.min(99, Math.max(1, Math.round(num(t.value)))); up(); }; CH.ell = t => { S.el.lvl = Math.min(200, Math.max(1, num(t.value))); up(); }; CH.elo = t => { S.el.opti = t.checked; up(); }; CH.elc = t => { S.el.clone = t.checked; up(); }; CH.elown = t => { const n = ED.L[+t.dataset.n][0], v = Math.max(0, Math.round(num(t.value))); if (v) S.el.own[n] = v; else delete S.el.own[n]; up(); };
A.ellist = () => { const L = ED.L, t = elT(), pl = Guide.plan(L, t, { ...S.el, own: Object.fromEntries(Object.entries(S.el.own).map(([n, v]) => [L.findIndex(l => l[0] === n), v])) }), pa = Guide.parts(pl, ED.mak); newList('Élevage : ' + L[t][0], [...pl.rows.filter(r => r.base && r.make).map(r => `Capturer ${nb(r.make)} ${L[r.i][0]}`), ...pa.items.map(([k, q]) => `${nb(q)} ${ED.names[k]}`), ...pl.rows.filter(r => r.mates).map(r => `Obtenir ${nb(r.make)} ${L[r.i][0]} : ${L[r.i][2][0].map(q => L[q][0]).join(' + ')} (environ ${nb(r.mates)} essais)`)]); };

/* ---------- listes ---------- */
const PERIOD = { '': 'jamais', jour: 'chaque jour', semaine: 'chaque lundi' };
const stamp = r => { const d = new Date(); if (r === 'semaine') d.setDate(d.getDate() - (d.getDay() + 6) % 7); return today(d); };
function resetLists() { let ch = false; S.lists.forEach(l => { if (l.r && l.last !== stamp(l.r)) { l.items.forEach(i => i.d = false); l.last = stamp(l.r); ch = true; } }); if (ch) save(); return ch; }
V.listes = () => {
  resetLists(); const l = S.lists.find(x => x.id === S.curList) || S.lists[0], done = l ? l.items.filter(i => i.d).length : 0;
  return ['', `<div class="deux"><div class="pile"><div class="choix">${S.lists.map(x => `<button data-a="list" data-id="${x.id}" data-f="l-${x.id}" aria-current="${x === l}"><span>${esc(x.n)}</span><span class="num gris">${x.items.filter(i => i.d).length}/${x.items.length}</span></button>`).join('')}</div><button data-a="newlist" id="nl" class="${S.lists.length ? '' : 'plein'}">Nouvelle liste</button><button data-a="dofuslist" id="dl">Ajouter la liste des Dofus</button></div>
  <div>${l ? `<div class="ligne" style="margin-bottom:8px"><h2>${esc(l.n)}</h2><div class="jauge"><i style="width:${l.items.length ? done / l.items.length * 100 : 0}%"></i></div><span class="num">${done} sur ${l.items.length}</span></div><div class="ligne" style="margin-bottom:8px"><label class="ligne">Se décoche <select data-c="lreset" id="lreset">${Object.entries(PERIOD).map(([k, n]) => `<option value="${k}"${(l.r || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label class="ligne"><input type="checkbox" data-c="lhide" id="lhide"${l.h ? ' checked' : ''}>Masquer ce qui est fait</label><button class="lien pousse" data-a="dellist">Supprimer la liste</button></div>
  ${l.items.map((i, n) => l.h && i.d ? '' : `<div class="rang ${i.d ? 'fait' : ''}"><label><input type="checkbox" data-c="tick" data-n="${n}" id="t-${n}"${i.d ? ' checked' : ''}><span>${esc(i.t)}</span></label><button class="lien" data-a="delit" data-n="${n}" aria-label="Retirer ${esc(i.t)}">Retirer</button></div>`).join('')}
  <form data-s="addit" class="pile" style="margin-top:12px"><textarea name="t" rows="3" id="addit" placeholder="Une étape par ligne. Tu peux coller un guide de quête entier." aria-label="Étapes à ajouter"></textarea><div><button>Ajouter</button></div></form>` : `<div class="vide">Crée une liste pour tes tâches du jour, ou colle les étapes d'un guide de quête : chaque ligne devient une case à cocher.</div>`}</div></div>`];
};
const curL = () => S.lists.find(x => x.id === S.curList) || S.lists[0];
A.list = t => { S.curList = t.dataset.id; up(); };
A.newlist = () => dlg(() => boite('Nouvelle liste', `<form data-s="mklist" id="fl" class="pile"><label>Nom<br><input name="n" required autofocus style="width:100%"></label><label>Se décoche toute seule<br><select name="r">${Object.entries(PERIOD).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>Étapes, une par ligne<br><textarea name="t" rows="8"></textarea></label></form>`, '<button class="plein" form="fl">Créer la liste</button>'));
const lines = t => String(t || '').split('\n').map(s => s.replace(/^[\s\-*•]+/, '').trim()).filter(Boolean).map(t => ({ t, d: false }));
A.mklist = (f, d) => { const l = { id: uid(), n: d.n.trim(), r: d.r, last: d.r ? stamp(d.r) : '', items: lines(d.t) }; S.lists.push(l); S.curList = l.id; UI.dlg = null; up(); };
A.dofuslist = async () => { const d = DB.dofus3 ||= await (await fetch('data-dofus3.json')).json(); const l = { id: uid(), n: 'Dofus à obtenir', r: '', items: d.items.filter((i, n, a) => i.y === 'Dofus' && a.findIndex(x => x.y === 'Dofus' && x.n === i.n) === n).sort((a, b) => a.n.localeCompare(b.n, 'fr')).map(i => ({ t: i.n + (i.l > 1 ? ` (niv. ${i.l})` : ''), d: false })) }; S.lists.push(l); S.curList = l.id; up(); };
A.addit = (f, d) => { curL().items.push(...lines(d.t)); f.reset(); up(); $('#addit').value = ''; };
CH.tick = t => { curL().items[+t.dataset.n].d = t.checked; up(); }; A.delit = t => { curL().items.splice(+t.dataset.n, 1); up(); };
CH.lreset = t => { const l = curL(); l.r = t.value; l.last = t.value ? stamp(t.value) : ''; up(); }; CH.lhide = t => { curL().h = t.checked; up(); };
A.dellist = () => undoable('Liste supprimée', () => { const l = curL(); S.lists = S.lists.filter(x => x !== l); });

/* ---------- minuteurs ---------- */
const hms = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const leftOf = t => t.end ? t.end - Date.now() : t.left ?? t.dur;
V.timers = () => ['', `<form data-s="addtimer" class="ligne bloc"><input name="n" id="tn" placeholder="Nom (repop, percepteur, élevage…)" style="flex:1;min-width:150px" aria-label="Nom du minuteur"><label class="ligne"><input type="number" name="h" min="0" max="99" value="0" style="width:62px">h</label><label class="ligne"><input type="number" name="m" min="0" max="999" value="10" style="width:68px">min</label><label class="ligne"><input type="number" name="s" min="0" max="59" value="0" style="width:62px">s</label><label class="ligne"><input type="checkbox" name="rep">En boucle</label><button class="plein">Lancer</button></form>
  ${S.timers.length ? `<div class="timers">${S.timers.map(t => `<article class="timer ${t.done ? 'fini' : ''}" data-t="${t.id}"><div class="ligne"><h3>${esc(t.n)}</h3>${t.rep ? '<span class="gris petit">en boucle</span>' : ''}</div><div class="t">${hms(leftOf(t))}</div><div class="ligne"><button data-a="tgo" data-id="${t.id}" data-f="tg-${t.id}">${t.done ? 'Relancer' : t.end ? 'Pause' : 'Reprendre'}</button><button data-a="trst" data-id="${t.id}" data-f="tr-${t.id}">Remettre à ${hms(t.dur)}</button><button class="lien pousse" data-a="tdel" data-id="${t.id}">Retirer</button></div></article>`).join('')}</div>` : '<div class="vide">Aucun minuteur. Donne une durée et lance le premier : une sonnerie te prévient à la fin, même si la fenêtre est cachée.</div>'}`];
const tm = t => S.timers.find(x => x.id === t.dataset.id);
A.addtimer = (f, d) => { const dur = (num(d.h) * 3600 + num(d.m) * 60 + num(d.s)) * 1000; if (dur <= 0) return toast('Donne une durée supérieure à zéro.'); S.timers.push({ id: uid(), n: d.n.trim() || 'Minuteur', dur, end: Date.now() + dur, rep: !!d.rep }); f.reset(); audio(); up(); };
A.tgo = e => { const t = tm(e); if (t.done) { t.done = false; t.end = Date.now() + t.dur; delete t.left; } else if (t.end) { t.left = leftOf(t); t.end = 0; } else { t.end = Date.now() + leftOf(t); delete t.left; } up(); };
A.trst = e => { const t = tm(e); t.done = false; delete t.left; t.end = t.end ? Date.now() + t.dur : 0; up(); }; A.tdel = e => { S.timers = S.timers.filter(x => x !== tm(e)); up(); };
let ac; const audio = () => ac ||= new (window.AudioContext || window.webkitAudioContext)();
function ring() { try { const a = audio(); a.resume(); [0, .22, .44, 1, 1.22, 1.44].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = [660, 880, 990][i % 3]; o.type = 'triangle'; g.gain.setValueAtTime(.0001, a.currentTime + d); g.gain.exponentialRampToValueAtTime(.35, a.currentTime + d + .02); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + d + .2); o.connect(g).connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + .22); }); } catch { } }
setInterval(() => {
  let ch = false; const now = Date.now();
  for (const t of S.timers) if (t.end && t.end <= now) { if (t.rep) t.end += t.dur * (Math.floor((now - t.end) / t.dur) + 1); else { t.end = 0; t.left = 0; t.done = true; } ch = true; ring(); toast(t.n + ' : terminé'); if (NATIVE) api('window', 'POST', { flash: true }).catch(() => { }); }
  if (ch) { save(); if (S.view === 'timers' && !UI.dlg) render(); }
  if (S.view === 'timers') document.querySelectorAll('.timer').forEach(e => { const t = S.timers.find(x => x.id === e.dataset.t); if (t) e.querySelector('.t').textContent = hms(leftOf(t)); });
  if (S.view === 'kamas' && S.kamas.ses) { const e = $('#ses'); if (e) e.textContent = hms(now - S.kamas.ses.t); }
}, 250);
setInterval(() => { if (resetLists() && S.view === 'listes' && !UI.dlg) render(); }, 60000);

/* ---------- almanax ---------- */
let almaErr = '';
async function loadAlma(force) { if (!force && S.alma && S.alma.day === today()) return; try { if (!NATIVE) throw new Error("disponible dans l'app Windows"); const d = await api('remote?what=almanax'); S.alma = { day: today(), l: d }; almaErr = ''; save(); } catch (e) { almaErr = e.message; } if (S.view === 'alma') render(); }
const jour = s => new Date(s + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
V.alma = () => {
  const l = (S.alma?.l || []).filter(d => d.date >= today());
  return ['<button data-a="alma" id="ar">Actualiser</button>', (almaErr ? `<div class="avis">Almanax indisponible (${esc(almaErr)}). Vérifie ta connexion puis actualise.</div>` : '') + (l.length ? `<p class="gris" style="margin-bottom:12px">Almanax de Dofus 3. Coche l'offrande quand tu l'as préparée.</p>` + l.map((d, i) => `<div class="bloc" ${i ? '' : 'style="border-left:5px solid var(--kama)"'}><h2>${i ? jour(d.date) : "Aujourd'hui, " + jour(d.date).toLowerCase()}</h2><p style="margin:6px 0"><b>${esc(d.bonus?.type?.name)}</b> <span class="gris">${esc(d.bonus?.description)}</span></p><label class="ligne"><input type="checkbox" data-c="offr" data-d="${d.date}" id="of-${d.date}"${S.offr?.[d.date] ? ' checked' : ''}><span class="num" style="font-size:16px">${nb(d.tribute.quantity)} × ${esc(d.tribute.item.name)}</span><span class="gris">récompense : ${nb(d.reward_kamas || 0)} kamas</span></label></div>`).join('') : almaErr ? '' : '<p class="gris">Chargement de l\'Almanax…</p>')];
};
A.alma = () => loadAlma(true); CH.offr = t => { S.offr ||= {}; S.offr[t.dataset.d] = t.checked; for (const k in S.offr) if (k < today()) delete S.offr[k]; save(); };

/* ---------- crafts ---------- */
const crafts = () => S.craft[S.game] ||= [], prices = () => S.prices[S.game] ||= {}, iname = k => idx.names[k] || k;
V.craft = () => {
  if (S.game === 'dofus3' && !BT) loadBT().then(() => { if (S.view === 'craft') render(); }, () => { });
  const L = crafts().map(c => ({ c, it: item(c.id) })).filter(x => x.it), P = prices(), need = new Map(); let cost = 0, sell = 0, miss = 0;
  L.forEach(({ c, it }) => (it.r || []).forEach(([k, q]) => need.set(k, (need.get(k) || 0) + q * c.q)));
  const rows = L.map(({ c, it }, n) => { const un = (it.r || []).reduce((s, [k, q]) => s + q * (P[k] || 0), 0), inc = (it.r || []).some(([k]) => !P[k]), net = c.s * (1 - S.tax / 100) - un; cost += un * c.q; sell += c.s * c.q; miss += inc; return `<tr><td><button class="nomico" data-a="fiche" data-id="${it.i}" data-f="cf-${n}">${ico(it)}<span>${esc(it.n)}<small>Niv. ${it.l}</small></span></button></td><td class="d"><input type="number" min="1" data-c="cq" data-n="${n}" id="cq-${n}" value="${c.q}" style="width:64px" aria-label="Quantité"></td><td class="d">${nb(un)}${inc ? ' ?' : ''}</td><td class="d"><input type="number" min="0" data-c="cs" data-n="${n}" id="cs-${n}" value="${c.s || ''}" aria-label="Prix de vente" style="width:110px"></td><td class="d ${c.s && net < 0 ? 'moins' : ''}">${c.s ? nb(net * c.q) + (un ? `<br><small class="gris">${nb(net / un * 100)} %</small>` : '') : ''}</td><td class="d"><button class="lien" data-a="cdel" data-n="${n}">Retirer</button></td></tr>`; }).join('');
  const ing = [...need].sort((a, b) => String(iname(a[0])).localeCompare(String(iname(b[0])), 'fr')).map(([k, q]) => `<tr><td>${ingBtn(k)}</td><td class="d">${nb(q)}</td><td class="d"><input type="number" min="0" data-c="price" data-k="${esc(k)}" data-f="p-${esc(k)}" value="${P[k] || ''}" style="width:110px" aria-label="Prix unitaire de ${esc(iname(k))}"></td><td class="d">${P[k] ? nb(P[k] * q) : ''}</td></tr>`).join('');
  return [gameSel(), S.game === 'ekar' ? `<div class="vide">Les recettes d'Ekar ne sont pas disponibles en données publiques. Le calculateur de craft fonctionne pour Dofus 3 et Dofus Retro.</div>` : `<div class="ligne" style="margin-bottom:12px"><button class="plein" data-a="cadd" id="cadd">Ajouter un objet à fabriquer</button><label class="ligne">Taxe de vente <input type="number" step="0.500" min="0" data-c="tax" id="tax" value="${S.tax}" style="width:70px"> %</label></div>${L.length ? `<div class="grand"><table class="tab"><thead><tr><th>Objet</th><th class="d">Quantité</th><th class="d">Coût unitaire</th><th class="d">Prix de vente</th><th class="d">Bénéfice net</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><div class="bilan"><div><span>Coût total</span><b>${nb(cost)}</b></div><div><span>Ventes après taxe</span><b>${nb(sell * (1 - S.tax / 100))}</b></div><div><span>Bénéfice net</span><b class="${sell * (1 - S.tax / 100) < cost ? 'moins' : ''}">${nb(sell * (1 - S.tax / 100) - cost)}</b></div></div>${miss ? '<div class="avis">Certains ingrédients n\'ont pas de prix (marqués ?) : le coût réel sera plus élevé.</div>' : ''}<h2 style="margin:14px 0 6px">Ingrédients à réunir</h2><div class="grand"><table class="tab"><thead><tr><th>Ingrédient</th><th class="d">Quantité</th><th class="d">Prix unitaire</th><th class="d">Total</th></tr></thead><tbody>${ing}</tbody></table></div>` : '<div class="vide">Ajoute un objet : sa recette se remplit toute seule. Entre ensuite les prix de ton hôtel de vente, ils sont gardés d\'un craft à l\'autre.</div>'}`];
};
const ingBtn = k => { const t = thing(k), b = brief(k); return S.game === 'dofus3' ? `<button class="nomico" data-a="fiche" data-id="${k}" data-f="cg-${k}">${ico(t)}<span>${esc(t.n)}${b ? `<small>${esc(b)}</small>` : ''}</span></button>` : `<span class="nomico">${ico(t)}<span>${esc(t.n)}</span></span>`; };
const craftList = q => { const w = C.norm(q || '').split(' ').filter(Boolean); return idx.all.filter(i => i.r && w.every(x => i.q.includes(x))).sort((a, b) => b.l - a.l).slice(0, 60).map(i => `<button class="res" data-a="cput" data-id="${i.i}">${ico(i)}<span>${esc(i.n)}<small>${i.r.length} ingrédients</small></span><span class="num gris">${i.l}</span></button>`).join('') || '<p class="gris">Aucun objet avec recette à ce nom.</p>'; };
A.cadd = () => { UI.q = ''; dlg(() => boite('Objet à fabriquer', `<input type="search" id="q" data-i="qc" autofocus placeholder="Nom de l'objet" style="width:100%;margin-bottom:10px"><div id="res">${craftList('')}</div>`)); }; IN.qc = t => $('#res').innerHTML = craftList(t.value);
A.cput = t => { crafts().push({ id: +t.dataset.id, q: 1, s: 0 }); UI.dlg = null; up(); };
CH.cq = t => { crafts()[+t.dataset.n].q = Math.max(1, num(t.value)); up(); }; CH.cs = t => { crafts()[+t.dataset.n].s = num(t.value); up(); }; CH.price = t => { prices()[t.dataset.k] = num(t.value); up(); }; CH.tax = t => { S.tax = num(t.value); up(); }; A.cdel = t => { crafts().splice(+t.dataset.n, 1); up(); };

/* ---------- forgemagie ---------- */
const RW = { 29: 30, 1001: 30, 121: 20, 249: 30 };
const W = () => ({ ...(S.game === 'retro' ? RW : {}), ...(S.weights[S.game] || {}) }), wOf = k => { const w = W()[k]; return w !== undefined ? w : (C.STATS[k] || [])[3] || 0; };
const wsum = l => l.reduce((s, x) => s + C.weight(x.k, x.max, W()), 0);
V.fm = () => {
  const b = build(), sl = SLOTS.filter(([k]) => b.slots[k] && item(b.slots[k].id) && item(b.slots[k].id).s.length), k = sl.find(x => x[0] === S.fm.slot)?.[0] || sl[0]?.[0], F = S.fm; let t = '';
  if (k) { const it = item(b.slots[k].id), st = C.itemStats(it, b.slots[k], b.roll), ks = C.sortKeys([...new Set([...it.s.map(l => String(l[0])), ...st.keys()])]); let a = 0, z = 0;
    t = `<div class="grand"><table class="tab"><thead><tr><th>Ligne</th><th class="d">Jet naturel</th><th class="d">Jet actuel</th><th class="d">Poids actuel</th><th class="d">Poids au max</th></tr></thead><tbody>${ks.map(s => { const l = it.s.find(x => String(x[0]) === s), c = st.get(s) || 0, pa = C.weight(s, c, W()), pm = l ? C.weight(s, l[2], W()) : 0; a += pa; z += pm; return `<tr><td class="${C.elem(s)}">${esc(C.label(s))}</td><td class="d">${l ? (l[1] === l[2] ? nb(l[1]) : nb(l[1]) + ' à ' + nb(l[2])) : 'exo'}</td><td class="d">${nb(c)}</td><td class="d">${nb(pa)}</td><td class="d gris">${nb(pm)}</td></tr>`; }).join('')}<tr><td><b>Total</b></td><td></td><td></td><td class="d"><b>${nb(a)}</b></td><td class="d gris"><b>${nb(z)}</b></td></tr></tbody></table></div>`; }
  return [gameSel(), `<div class="bloc"><div class="ligne"><h2>Suivi du puits</h2><div class="bilan pousse" style="padding:0"><div><span>Puits actuel</span><b class="${F.puits < 0 ? 'moins' : ''}">${nb(F.puits)}</b></div></div></div><form data-s="fmtry" class="pile" style="margin-top:8px"><div class="ligne"><label style="flex:1;min-width:140px">Rune passée<br><input name="r" id="fr" style="width:100%" placeholder="1 PA" required></label><label style="flex:2;min-width:180px">Bonus perdus<br><input name="p" id="fp" style="width:100%" placeholder="10 Vitalité, 2 Sagesse"></label><label>Résultat<br><select name="t"><option value="sn">Succès neutre</option><option value="ec">Échec</option><option value="sc">Succès critique</option></select></label></div><div class="ligne"><button class="plein">Noter l'essai</button><button type="button" data-a="fmreset">Remettre le puits à zéro</button><label class="ligne pousse">Corriger le puits <input type="number" step="any" data-c="puits" id="puits" value="${F.puits}"></label></div></form>
  <p class="gris petit" style="margin-top:8px">Calcul : puits + poids des bonus perdus, moins le poids de la rune (succès neutre ou échec). Un succès critique ne touche pas au puits.</p>${F.log.length ? `<table class="tab" style="margin-top:8px"><tbody>${F.log.slice(-12).reverse().map(l => `<tr><td>${esc(l.r)}</td><td class="gris">${{ sn: 'Succès neutre', ec: 'Échec', sc: 'Succès critique' }[l.t]}${l.p ? ', perdu : ' + esc(l.p) : ''}</td><td class="d">${nb(l.v)}</td></tr>`).join('')}</tbody></table>` : ''}</div>
  <div class="ligne" style="margin-bottom:8px"><h2>Poids d'un objet équipé</h2>${sl.length ? `<select data-c="fmslot" id="fmslot">${sl.map(([s, n]) => `<option value="${s}"${s === k ? ' selected' : ''}>${esc(item(b.slots[s].id).n)}</option>`).join('')}</select>` : ''}</div>${t || '<p class="gris">Équipe un objet dans le module Équipement pour voir son poids.</p>'}
  <details style="margin-top:18px"><summary>Poids des caractéristiques</summary>${S.game === 'dofus3' ? '<p class="gris" style="margin:8px 0">Poids pour un point. Modifie une valeur si Ankama la change.</p>' : '<div class="avis" style="margin-top:8px">Les poids diffèrent selon la version du jeu, et ceux-ci sont des valeurs de départ non vérifiées pour cette version. Corrige-les avant de t\'y fier.</div>'}<div class="archis">${C.sortKeys(Object.keys(C.STATS).filter(s => C.STATS[s][3])).filter(s => S.game === 'dofus3' ? s < 1000 : true).map(s => `<label><input type="number" step="any" data-c="wt" data-s="${s}" id="w-${s}" value="${wOf(s)}" style="width:76px"><span class="${C.elem(s)}">${esc(C.label(s))}</span></label>`).join('')}</div></details>`];
};
A.fmtry = (f, d) => { const r = C.parseEffects(d.r), p = C.parseEffects(d.p.replace(/-(?=\d)/g, '')); if (badLine([...r, ...p])) return; const u = [...r, ...p].find(x => !wOf(x.k)); if (u) return toast(`Pas de poids connu pour « ${C.label(u.k)} ».`); if (d.t !== 'sc') S.fm.puits = Math.round((S.fm.puits + wsum(p) - wsum(r)) * 100) / 100; S.fm.log.push({ r: d.r, p: d.p, t: d.t, v: S.fm.puits }); S.fm.log = S.fm.log.slice(-50); f.reset(); up(); ['#fr', '#fp'].forEach(x => $(x).value = ''); };
A.fmreset = () => { S.fm.puits = 0; S.fm.log = []; up(); }; CH.puits = t => { S.fm.puits = num(t.value); up(); }; CH.fmslot = t => { S.fm.slot = t.value; up(); }; CH.wt = t => { (S.weights[S.game] ||= {})[t.dataset.s] = num(t.value); up(); };

/* ---------- kamas ---------- */
const balance = K => (K.start || 0) + (K.log || []).reduce((s, x) => s + x.a, 0);
// Montant lu en jeu : l'écart avec le solde devient une ligne, le suivi se tient donc tout seul.
function putKamas(v) { const K = S.kamas, d = v - balance(K); if (!K.log.length && !K.start && !K.read) K.start = v; else if (d) K.log.push({ t: Date.now(), a: d, l: 'Lu dans l\'inventaire', r: 1 }); K.read = { v, t: Date.now() }; }
const when = t => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
V.kamas = () => {
  const K = S.kamas, sum = l => l.reduce((s, x) => s + x.a, 0), bal = K.start + sum(K.log), td = K.log.filter(x => today(new Date(x.t)) === today()), wk = K.log.filter(x => x.t > Date.now() - 6048e5), ses = K.ses && sum(K.log.filter(x => x.t >= K.ses.t)), sg = v => (v > 0 ? '+' : '') + nb(v); let run = bal;
  const all = persos().map(p => [p, balance(dataP(p).kamas || {}), dataP(p).kamas?.read]);
  return [S.game === 'dofus3' ? '<button data-a="kscan" id="kscan" class="plein">Lire mes kamas en jeu</button>' : '', `<div class="bilan"><div><span>Solde de ${esc(perso().n)}</span><b>${nb(bal)}</b></div><div><span>Aujourd'hui</span><b class="${sum(td) < 0 ? 'moins' : ''}">${sg(sum(td))}</b></div><div><span>7 derniers jours</span><b class="${sum(wk) < 0 ? 'moins' : ''}">${sg(sum(wk))}</b></div>${K.ses ? `<div><span>Session de <span id="ses" style="display:inline">${hms(Date.now() - K.ses.t)}</span></span><b>${sg(ses)}</b><span>${sg(Math.round(ses / Math.max((Date.now() - K.ses.t) / 36e5, 1 / 60)))} par heure</span></div>` : ''}</div>
  <form data-s="kadd" class="ligne bloc"><select name="s" aria-label="Sens"><option value="1">Gain</option><option value="-1">Dépense</option></select><input type="number" name="a" min="1" required placeholder="Montant" id="ka" style="width:130px" aria-label="Montant"><input name="l" placeholder="Vente, drop, achat de runes…" style="flex:1;min-width:140px" aria-label="Libellé"><button class="plein">Noter</button></form>
  ${S.game === 'dofus3' ? `<section class="bloc pile"><label class="ligne"><input type="checkbox" data-c="von" id="von"${S.vente.on ? ' checked' : ''}>Préparer mon prix à l'hôtel de vente</label><p class="gris">Onglet Vente : choisis ton objet, la Besace copie le bon prix. Colle-le avec Ctrl+V dans « Prix du lot ».</p>${S.vente.on ? `<div class="ligne"><label class="ligne">Mon prix <select data-c="vgap" id="vgap"><option value="1">1 kama sous le moins cher</option><option value="0"${S.vente.gap ? '' : ' selected'}>égal au moins cher</option></select></label><label class="ligne"><input type="checkbox" data-c="vsafe" id="vsafe"${S.vente.safe ? ' checked' : ''}>Ne rien copier sous la moitié du prix moyen</label></div><p class="gris" id="vmsg">${esc(H.msg)}</p>` : ''}</section>` : ''}
  <div class="ligne" style="margin-bottom:12px">${K.read ? `<span class="gris">Lu en jeu le ${when(K.read.t)}</span>` : ''}<button data-a="kses" id="kses">${K.ses ? 'Terminer la session de farm' : 'Démarrer une session de farm'}</button><label class="ligne pousse">Solde de départ <input type="number" data-c="kstart" id="kstart" value="${K.start}" style="width:130px"></label></div>
  ${all.length > 1 ? `<table class="tab" style="max-width:520px;margin-bottom:18px"><thead><tr><th>Personnage</th><th>Lu en jeu</th><th class="d">Kamas</th></tr></thead><tbody>${all.map(([p, v, t]) => `<tr><td>${p === perso() ? `<b>${esc(p.n)}</b>` : `<button class="lien" data-a="pgo" data-id="${p.id}">${esc(p.n)}</button>`}</td><td class="gris">${t ? when(t.t) : 'jamais'}</td><td class="d">${nb(v)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td></td><td class="d"><b>${nb(all.reduce((s, x) => s + x[1], 0))}</b></td></tr></tbody></table>` : ''}
  ${K.log.length ? `<table class="tab"><thead><tr><th>Date</th><th>Libellé</th><th class="d">Montant</th><th class="d">Solde</th><th></th></tr></thead><tbody>${K.log.map((x, n) => [x, n]).reverse().slice(0, 100).map(([x, n]) => { const r = run; run -= x.a; return `<tr><td class="gris">${new Date(x.t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(x.l)}</td><td class="d ${x.a < 0 ? 'moins' : ''}">${sg(x.a)}</td><td class="d">${nb(r)}</td><td class="d"><button class="lien" data-a="kdel" data-n="${n}">Retirer</button></td></tr>`; }).join('')}</tbody></table>` : '<div class="vide">Lis tes kamas en jeu, ou indique ton solde de départ, puis note tes gains et tes dépenses. Chaque nouvelle lecture ajoute l\'écart toute seule. Démarre une session de farm pour connaître tes kamas par heure.</div>'}`];
};
A.kadd = (f, d) => { S.kamas.log.push({ t: Date.now(), a: num(d.a) * +d.s, l: d.l.trim() }); up(); document.querySelector('[data-s=kadd]').reset(); $('#ka').focus(); }; A.kdel = t => { S.kamas.log.splice(+t.dataset.n, 1); up(); }; CH.kstart = t => { S.kamas.start = num(t.value); up(); };
A.kses = () => { const K = S.kamas; if (K.ses) { const g = K.log.filter(x => x.t >= K.ses.t).reduce((s, x) => s + x.a, 0), h = (Date.now() - K.ses.t) / 36e5; toast(`Session terminée : ${nb(g)} kamas en ${hms(h * 36e5)}`); K.ses = null; } else K.ses = { t: Date.now() }; up(); };

/* ---------- progression ---------- */
const archList = () => { const a = DB.dofus3?.arch || [], q = C.norm(UI.arch), h = S.prog.arch; return a.filter(n => (!q || C.norm(n).includes(q)) && (!UI.miss || !h[n])).map(n => `<label><input type="checkbox" data-c="arch" data-n="${esc(n)}"${h[n] ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('') || '<p class="gris">Aucun résultat.</p>'; };
V.prog = () => {
  const p = S.prog, a = DB.dofus3?.arch || [], h = a.filter(n => p.arch[n]).length; if (!DB.dofus3) fetch('data-dofus3.json').then(r => r.json()).then(d => { DB.dofus3 = d; render(); });
  return ['', `<h2>Mes objectifs</h2><div style="margin:8px 0 10px">${p.goals.map((g, n) => `<div class="rang"><span style="flex:1;min-width:110px">${esc(g.n)}</span><div class="jauge"><i style="width:${Math.min(100, g.c / g.m * 100)}%"></i></div><button data-a="gadd" data-n="${n}" data-v="-1" data-f="g-${n}" aria-label="Retirer 1">−</button><input type="number" data-c="gc" data-n="${n}" id="gc-${n}" value="${g.c}" style="width:80px" aria-label="Avancement"><button data-a="gadd" data-n="${n}" data-v="1" data-f="g+${n}" aria-label="Ajouter 1">+</button><span class="num gris">sur ${nb(g.m)}</span><button class="lien" data-a="gdel" data-n="${n}">Retirer</button></div>`).join('') || '<p class="gris">Ressource à farmer, points de succès, niveau visé : fixe une cible chiffrée.</p>'}</div><form data-s="gnew" class="ligne"><input name="n" required placeholder="Objectif" style="flex:1;min-width:140px" aria-label="Objectif"><input type="number" name="m" min="1" required placeholder="Cible" style="width:110px" aria-label="Cible"><button>Ajouter l'objectif</button></form>
  <h2 style="margin-top:24px">Métiers</h2><div class="archis" style="margin-top:8px">${Object.values(JOBS).flat().map(j => `<label><input type="number" min="0" max="200" data-c="job" data-n="${j}" id="job-${j}" value="${p.jobs[j] || ''}" placeholder="0" style="width:66px"><span>${j}</span></label>`).join('')}</div>
  <div class="ligne" style="margin:24px 0 8px"><h2>Archimonstres (Dofus 3)</h2><div class="jauge"><i style="width:${a.length ? h / a.length * 100 : 0}%"></i></div><span class="num" id="acount">${h} sur ${a.length}</span></div><div class="ligne" style="margin-bottom:8px"><input type="search" data-i="arch" id="aq" placeholder="Chercher un archimonstre" value="${esc(UI.arch)}"><label class="ligne"><input type="checkbox" data-c="miss" id="miss"${UI.miss ? ' checked' : ''}>Seulement ceux qui manquent</label></div><div class="archis" id="archis">${archList()}</div>`];
};
A.gnew = (f, d) => { S.prog.goals.push({ n: d.n.trim(), m: num(d.m), c: 0 }); up(); document.querySelector('[data-s=gnew]').reset(); }; A.gadd = t => { const g = S.prog.goals[+t.dataset.n]; g.c = Math.max(0, g.c + +t.dataset.v); up(); }; CH.gc = t => { S.prog.goals[+t.dataset.n].c = num(t.value); up(); }; A.gdel = t => { S.prog.goals.splice(+t.dataset.n, 1); up(); };
CH.job = t => { S.prog.jobs[t.dataset.n] = num(t.value); save(); }; CH.arch = t => { if (t.checked) S.prog.arch[t.dataset.n] = 1; else delete S.prog.arch[t.dataset.n]; save(); const a = DB.dofus3.arch, h = a.filter(n => S.prog.arch[n]).length; $('#acount').textContent = `${h} sur ${a.length}`; }; CH.miss = t => { UI.miss = t.checked; render(); }; IN.arch = t => { UI.arch = t.value; $('#archis').innerHTML = archList(); };

/* ---------- notes ---------- */
const note = () => S.notes.find(n => n.id === S.curNote) || S.notes[0];
V.notes = () => { const n = note(); return ['', `<div class="deux"><div class="pile"><div class="choix">${S.notes.map(x => `<button data-a="note" data-id="${x.id}" data-f="n-${x.id}" aria-current="${x === n}"><span>${esc(x.n)}</span></button>`).join('')}</div><button data-a="nnew" id="nnew">Nouvelle note</button></div><div>${n ? `<div class="ligne" style="margin-bottom:8px"><input data-c="nn" id="nn" value="${esc(n.n)}" aria-label="Titre" style="flex:1;font:600 17px var(--num)"><button class="lien" data-a="ndel">Supprimer</button></div><textarea data-i="nt" id="nt" aria-label="Texte de la note" style="min-height:55vh" placeholder="Positions, prix, choses à ne pas oublier…">${esc(n.t)}</textarea>` : '<div class="vide">Aucune note.</div>'}</div></div>`]; };
A.note = t => { S.curNote = t.dataset.id; up(); }; A.nnew = () => { const n = { id: uid(), n: 'Note ' + (S.notes.length + 1), t: '' }; S.notes.push(n); S.curNote = n.id; up(); $('#nt').focus(); }; A.ndel = () => undoable('Note supprimée', () => { const n = note(); S.notes = S.notes.filter(x => x !== n); }); CH.nn = t => { note().n = t.value.trim() || 'Sans titre'; up(); }; IN.nt = t => { note().t = t.value; save(); };

/* ---------- mise à jour de l'app ---------- */
let MJ = { state: '' }, mjT = 0, mjAt = 0;
const majBar = () => MJ.state === 'pret' && !UI.majno ? `<b>La version ${esc(MJ.version)} est prête.</b><span class="ligne"><button class="plein" data-a="majgo" id="majgo">Redémarrer la Besace</button><button data-a="majno" id="majno">Plus tard</button></span>` : '';
A.majno = () => { UI.majno = true; render(); };
// Au lancement, tant que le joueur n'a touché à rien, la nouvelle version s'ouvre d'elle-même. Une seule fois : jamais juste après un redémarrage.
const boot = { t: Date.now(), used: false }; for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => boot.used = true, { capture: true, passive: true });
const majAuto = () => S.maj && info && !info.relance && !boot.used && !UI.dlg && !SC.on && Date.now() - boot.t < 60000;
const majTxt = () => ({ cherche: 'Recherche…', telecharge: `Téléchargement de la version ${MJ.version}${MJ.size ? ` : ${Math.round(MJ.done / MJ.size * 100)} %` : '…'}`, pret: `Version ${MJ.version} installée. Elle s'ouvrira au prochain lancement, ou tout de suite si tu redémarres.${MJ.notes ? '\n' + MJ.notes : ''}`, ajour: 'Tu as la dernière version.', erreur: /404/.test(MJ.err) ? 'Aucune version publiée trouvée pour le moment.' : `Mise à jour impossible : ${MJ.err}.` }[MJ.state] || '');
async function majLook(ask) { if (!NATIVE) return ask && toast("Les mises à jour fonctionnent dans l'app Windows."); clearTimeout(mjT); try { if (ask) await api('maj', 'POST'); const was = MJ.state; MJ = await api('maj'); if (was !== MJ.state) mjAt = Date.now(); if (MJ.state === 'pret' && was !== 'pret' && majAuto()) { toast(`Mise à jour vers la version ${MJ.version}…`); return setTimeout(A.majgo, 900); } const e = $('#majt'); if (e) e.textContent = majTxt(); if (MJ.state !== was && (MJ.state === 'pret' || S.view === 'reglages')) render(); if (['cherche', 'telecharge'].includes(MJ.state)) mjT = setTimeout(majLook, 700); } catch (e) { if (ask) toast(e.message); } }
A.majask = () => majLook(true); CH.majauto = t => { S.maj = t.checked; up(); };
A.majgo = async () => { try { await flush(); await api('maj/relance', 'POST'); } catch (e) { toast(e.message); } };
A.jopen = () => api('journal/ouvrir', 'POST').catch(e => toast(e.message));
A.jcopy = async () => { try { const t = await (await fetch('/api/journal', { headers: { 'X-Besace': BESACE_TOKEN } })).text(); await navigator.clipboard.writeText(t); toast('Journal copié : colle-le où tu veux.'); } catch (e) { toast('Copie impossible : ' + e.message); } };

/* ---------- réglages et overlay ---------- */
let info = null;
V.reglages = () => ['', `<div class="pile" style="max-width:680px"><section class="bloc pile"><h2>Overlay</h2><p>La fenêtre reste au-dessus du jeu, en format réduit. Le jeu doit être en mode fenêtré ou plein écran fenêtré.</p><div class="ligne"><button data-a="overlay" aria-pressed="${S.ui.top}">${S.ui.top ? "Quitter l'overlay" : "Passer en overlay"}</button><label class="ligne">Opacité <input type="range" min="35" max="100" data-i="op" id="op" value="${S.ui.op}"> <span class="num" id="opv">${S.ui.op} %</span></label></div><p class="gris">${!info ? "L'overlay et les raccourcis fonctionnent dans l'app Windows." : info.hotkey ? 'Raccourcis, même quand le jeu est au premier plan : <b>Ctrl+Alt+B</b> affiche ou cache la Besace, <b>Ctrl+Alt+O</b> active ou quitte l\'overlay, <b>Ctrl+Alt+S</b> lance ou arrête le scan.' : 'Les raccourcis Ctrl+Alt+B et Ctrl+Alt+O sont déjà pris par un autre logiciel : utilise les boutons.'}</p></section>
  <section class="bloc pile"><h2>Suivi de quête</h2><p>Une petite boussole reste à l'écran tant que la Besace est ouverte. Clique dessus pour ouvrir le panneau : choisis « Meilleur trajet » ou une quête précise, la flèche montre la direction et la consigne change à chaque étape. Le tiret le réduit de nouveau, et la lecture des quêtes s'arrête.</p><p>La commande <b>/travel</b> se colle dans le chat de Dofus (Ctrl+V, puis Entrée) : ton personnage y va avec l'autopilote du jeu. Tu peux aussi la copier en double-cliquant le panneau.</p><label class="ligne"><input type="checkbox" data-c="tauto" id="tauto"${S.suivi.auto ? ' checked' : ''}>Meilleur trajet : enchaîner toutes mes quêtes suivies en faisant le moins de cartes</label><label class="ligne"><input type="checkbox" data-c="tcopy" id="tcopy"${S.suivi.copy ? ' checked' : ''}>Copier /travel tout seul à chaque nouvel objectif (remplace le contenu du presse-papiers)</label><div class="ligne"><label class="ligne"><input type="checkbox" data-c="tshow" id="tshow"${S.suivi.show ? ' checked' : ''}>Afficher la boussole à l'écran</label><label class="ligne">Taille <input type="range" min="70" max="160" step="5" data-c="tsize" id="tsize" value="${S.suivi.size}"></label><button data-a="treset">Remettre à sa place</button></div></section>
  <section class="bloc pile"><h2>Raccourcis de Dofus</h2><p>Les touches que tu as changées dans Dofus sont lues automatiquement. Dofus n'enregistre pas les autres : indique ici la tienne si la consigne se trompe.</p><div class="ligne">${STEPS.map(([k, n]) => `<label class="ligne">${n} <input data-c="keyset" data-k="${k}" id="key-${k}" value="${esc(S.keys[k] || '')}" placeholder="${esc(keyOf(k))}" maxlength="12" style="width:80px"></label>`).join('')}</div></section>
  <section class="bloc pile"><h2>Données du jeu</h2><p>Dofus 3 : version ${esc(DB.dofus3?.v || '…')}, ${nb(DB.dofus3?.items.length || 0)} objets et ${nb(DB.dofus3?.sets.length || 0)} panoplies. Retro : base 1.29 de la communauté, sans dagues, bâtons, baguettes, Dofus ni familiers (à créer à la main).</p><div class="ligne"><button data-a="upd" id="upd">Mettre à jour les données Dofus 3</button><span class="gris" id="updt"></span></div></section>
  <section class="bloc pile"><h2>Version de l'app</h2><p>La Besace ${esc(info?.version || '')}</p><label class="ligne"><input type="checkbox" data-c="majauto" id="majauto"${S.maj ? ' checked' : ''}>Installer les nouvelles versions toute seule</label><p class="gris" id="majt" role="status" style="white-space:pre-line">${esc(majTxt())}</p><div class="ligne"><button data-a="majask" id="majask">Chercher une mise à jour</button>${MJ.state === 'pret' ? '<button class="plein" data-a="majgo">Redémarrer maintenant</button>' : ''}</div></section>
  <section class="bloc pile"><h2>Journal</h2><p>Si l'app se fige ou plante, elle note quand et pendant quoi dans un fichier, sur ton PC. Ni ton équipement ni tes images n'y sont. Envoie-le pour faire corriger un problème.</p><div class="ligne"><button data-a="jopen" id="jopen">Ouvrir le dossier</button><button data-a="jcopy" id="jcopy">Copier le journal</button></div></section>
  <section class="bloc pile"><h2>Menu</h2><p>Garde le clic une demi-seconde sur une catégorie, puis glisse-la où tu veux. Au clavier : Alt + flèches.</p><div class="ligne"><button data-a="navreset" id="navreset"${S.nav.length ? '' : ' disabled'}>Remettre l'ordre d'origine</button></div></section>
  <section class="bloc pile"><h2>Sauvegarde</h2><p>Tout reste sur ton PC. Exporte un fichier pour changer de machine ou garder une copie.</p><div class="ligne"><button data-a="exp">Exporter</button><button data-a="imp">Importer</button><input type="file" id="file" accept=".json" data-c="file" hidden></div></section>
  <p class="gris petit">Outil de fan, non affilié à Ankama. Dofus est une marque d'Ankama. La Besace ne touche pas au jeu et ne joue pas à ta place. Le scan, si tu le lances, lit seulement l'image de l'écran. Données : dofusdude (Dofus 3, Almanax, images), DofusDB (quêtes, succès, archimonstres), dofuselevage.fr (croisements), retro-craft (Retro).</p></div>`];
CH.keyset = t => { S.keys[t.dataset.k] = t.value.trim(); up(); };
async function win(p) { if (!NATIVE) return toast("L'overlay fonctionne dans l'app Windows."); try { await api('window', 'POST', p); } catch (e) { toast(e.message); } }
A.overlay = async () => { const on = !S.ui.top; if (!NATIVE) return toast("L'overlay fonctionne dans l'app Windows."); S.ui.top = on; await win({ top: on, compact: on, op: on ? S.ui.op : 100 }); up(); };
let opT; IN.op = t => { S.ui.op = +t.value; $('#opv').textContent = t.value + ' %'; save(); clearTimeout(opT); if (S.ui.top && NATIVE) opT = setTimeout(() => win({ top: true, op: S.ui.op }), 60); };
async function update(auto) {
  const say = t => { const e = $('#updt'); if (e) e.textContent = t; };
  try {
    if (!NATIVE) throw new Error("disponible dans l'app Windows"); say('Vérification…'); DB.dofus3 ||= await (await fetch('data-dofus3.json')).json();
    const v = (await api('remote?what=version')).version; S.checked = Date.now(); save();
    if (v === DB.dofus3.v) { say('Déjà à jour.'); return; }
    say('Téléchargement de la version ' + v + '…');
    const [e, s, r, c] = await Promise.all(['equipment', 'sets', 'resources', 'consumables'].map(w => api('remote?what=' + w)));
    const d = C.fromDofusdude({ version: v, equipment: e.items, sets: s.sets, resources: r.items, consumables: c.items });
    if (d.items.length < 1000 || d.sets.length < 100) throw new Error('réponse incomplète, anciennes données gardées');
    d.arch = DB.dofus3.arch; await api('data', 'PUT', d); DB.dofus3 = d; index(); render(); say('À jour.'); toast('Données Dofus 3 à jour : version ' + v);
  } catch (e) { say('Échec : ' + e.message); if (!auto) toast('Mise à jour impossible : ' + e.message); }
}
A.upd = () => update(false);
A.exp = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `besace-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }; A.imp = () => $('#file').click();
CH.file = async t => { try { const d = JSON.parse(await t.files[0].text()); if (d.v !== 1 || !d.builds) throw 0; S = merge(fresh(), d); upgrade(); await loadGame(); up(); toast('Sauvegarde importée'); } catch { toast("Ce fichier n'est pas une sauvegarde de la Besace."); } };

/* ---------- démarrage ---------- */
window.besaceOverlay = on => { S.ui.top = on; up(); };
(async () => {
  try { const d = NATIVE ? await api('state') : JSON.parse(localStorage.getItem('besace') || 'null'); if (d) S = merge(fresh(), d); } catch (e) { toast('Sauvegarde illisible, une copie est gardée.'); }
  upgrade();
  S.ui.top = false; await loadGame(); render(); if (S.view === 'alma') loadAlma();
  if (NATIVE) {
    info = await api('info').catch(() => null); if (S.view === 'reglages') render();
    if (Date.now() - (S.checked || 0) > 7 * 864e5) update(true);
    if (S.suivi.show) startTrack(); if (S.sorts.on) startSorts(); if (S.vente.on) startVente(); await majLook(); if (S.maj && MJ.state !== 'pret') majLook(true); setInterval(() => { if (S.maj && MJ.state !== 'pret') majLook(true); }, 30 * 60000); addEventListener('focus', () => { if (S.maj && MJ.state !== 'pret' && Date.now() - mjAt > 10 * 60000) { mjAt = Date.now(); majLook(true); } });
    setInterval(async () => { try { const i = await api('info'); if (i.top !== S.ui.top) { S.ui.top = i.top; up(); } if (info && i.scan !== info.scan) { info.scan = i.scan; if (UI.dlg !== scanDlg) { await setGame('dofus3'); S.view = 'equip'; UI.dlg = null; render(); await A.scan(); } A.scgo(); } } catch { } }, 1000);
  }
  addEventListener('pagehide', () => { if (NATIVE) fetch('/api/state', { method: 'PUT', keepalive: JSON.stringify(S).length < 6e4, headers: { 'X-Besace': BESACE_TOKEN }, body: JSON.stringify(S) }); else flush(); });
})();
})();
