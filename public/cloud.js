/* Collega l'app al server: dati su MySQL, foto e richieste a Claude. */
{
const api = async (url, opt) => {
  let r; try { r = await fetch(url, opt); } catch (e) { throw { code: e.name === 'AbortError' ? 'cancelled' : 'offline' }; }
  if (r.status === 401) { location.href = '/entra.html'; throw { code: 'session_expired' }; }
  if (!r.ok) throw await r.json().catch(() => ({ code: 'upstream_error' }));
  return r;
};
const subs = {}, versione = {};
const rileggi = async c => { const v = versione[c] = (versione[c] || 0) + 1, l = await (await api('/api/dati/' + c)).json(); if (v === versione[c]) (subs[c] || []).forEach(f => f({ docs: l.map(x => ({ id: x.id, data: () => x.dati })) })); };
const db = {
  doc: p => ({
    set: async d => { await api('/api/dati/' + p, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }); await rileggi(p.split('/')[0]); },
    delete: async () => { await api('/api/dati/' + p, { method: 'DELETE' }); await rileggi(p.split('/')[0]); } }),
  collection: c => ({ onSnapshot: (f, male) => { (subs[c] ||= []).push(f); rileggi(c).catch(male); } }),
};
const assets = {
  upload: async b => (await api('/api/foto', { method: 'POST', headers: { 'content-type': b.type }, body: b })).json(),
  delete: async id => { await api('/api/foto/' + id, { method: 'DELETE' }); return { deleted: true }; } };
const b64 = b => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
const sample = () => {};
sample.limits = async () => ({ images: { maxCount: 8 }, webSearch: { maxSearches: 10 } });
sample.json = async (prompt, { images = [], webSearch, signal } = {}) => {
  const { id } = await (await api('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, images: await Promise.all([...images].map(b64)), web: !!webSearch }) })).json();
  for (let giu = 0; ;) {
    await new Promise(o => setTimeout(o, 1500));
    if (signal?.aborted) { api('/api/ai/' + id, { method: 'DELETE' }).catch(() => {}); throw { code: 'cancelled' }; }
    let l; try { l = await (await api('/api/ai/' + id)).json(); giu = 0; } catch (e) { if (e.code === 'offline' && ++giu < 20) continue; throw e; }
    if (l.errore) throw { code: l.errore };
    if (!l.attesa) return l.valore;
  }
};
const ai = api('/api/ai').then(r => r.json()).then(x => x.pronta, () => false);
window.claude = { use: async n => n === 'sample' ? ((await ai) ? sample : null) : ({ db, assets })[n] ?? null };
window.fotoProdotto = async url => (await api('/api/foto-prodotto?url=' + encodeURIComponent(url))).blob();
window.meteo = async (lat, lon) => (await api(`/api/meteo?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`)).json();
// tornando sull'app rilegge i dati, così telefono e PC restano allineati
addEventListener('visibilitychange', () => { if (!document.hidden) Object.keys(subs).forEach(c => rileggi(c).catch(() => {})); });
addEventListener('DOMContentLoaded', () => document.getElementById('esci').onclick = async () => { await api('/api/esci', { method: 'POST' }); location.href = '/entra.html'; });
}
