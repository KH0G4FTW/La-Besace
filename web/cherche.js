/* La Besace : cherche le panneau « Quêtes suivies » ou l'hôtel de vente dans l'image. À part de la fenêtre, car c'est un gros calcul. */
'use strict';
self.document = { createElement: () => new OffscreenCanvas(1, 1) }; // les modules de lecture dessinent dans des images temporaires
importScripts('core.js', 'scan.js', 'icons.js', 'vente.js');
onmessage = async ({ data: m }) => {
  try {
    const r = await fetch('/api/shot', { headers: { 'X-Besace': m.token } }); if (!r.ok) throw new Error((await r.text()).trim());
    const [w, h] = r.headers.get('X-Size').split(' ').map(Number), d = new Uint8ClampedArray(await r.arrayBuffer()); for (let i = 0; i < d.length; i += 4) { const t = d[i]; d[i] = d[i + 2]; d[i + 2] = t; d[i + 3] = 255; }
    const c = new OffscreenCanvas(w, h); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(d, w, h), 0, 0);
    postMessage({ id: m.id, w, h, b: (m.op === 'vente' ? Vente.find(c, Icons.findBands(c)) : Scan.followBox(c, m.rs.map(x => x * h / 1440))) || null });
  } catch (e) { postMessage({ id: m.id, err: e.message }); }
};
