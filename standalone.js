/* Fuori da Claude: stessi servizi che l'app usa come artifact, rifatti con IndexedDB e con l'API di Anthropic.
   La chiave API resta in questo browser e viene inviata solo ad api.anthropic.com. */
{
const KEY = 'armadio.apikey', MODEL = 'claude-sonnet-5-6', COLS = ['capi', 'outfit'];
const getKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const open = new Promise((ok, no) => {
  const r = indexedDB.open('armadio', 1);
  r.onupgradeneeded = () => COLS.forEach(c => r.result.createObjectStore(c));
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const tx = async (col, mode, fn) => {
  const d = await open;
  return new Promise((ok, no) => {
    const t = d.transaction(col, mode), r = fn(t.objectStore(col));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no({ code: 'quota_or_state' });
  });
};
const subs = { capi: [], outfit: [] };
const all = async col => {
  const [k, v] = await Promise.all([tx(col, 'readonly', s => s.getAllKeys()), tx(col, 'readonly', s => s.getAll())]);
  return k.map((id, i) => ({ id, value: v[i] }));
};
const fire = async col => { const l = await all(col); subs[col].forEach(f => f({ docs: l.map(x => ({ id: x.id, data: () => x.value })) })); };
const db = {
  doc: p => { const [c, id] = p.split('/'); return {
    set: async v => { await tx(c, 'readwrite', s => s.put(v, id)); await fire(c); },
    delete: async () => { await tx(c, 'readwrite', s => s.delete(id)); await fire(c); } }; },
  collection: c => ({ onSnapshot: (f, bad) => { subs[c].push(f); fire(c).catch(bad); } }),
};
const dataUrl = b => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
// le foto vivono dentro il documento del capo: eliminandolo spariscono anche loro
const assets = { upload: async b => ({ id: await dataUrl(b) }), delete: async () => ({ deleted: true }) };

const sample = () => {};
sample.limits = async () => ({ images: { maxCount: 8 } });
sample.json = async (prompt, { images = [], signal } = {}) => {
  const content = [];
  for (const b of images) content.push({ type: 'image', source: { type: 'base64', media_type: b.type, data: (await dataUrl(b)).split(',')[1] } });
  content.push({ type: 'text', text: prompt });
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': getKey(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: MODEL, max_tokens: 8000, messages: [{ role: 'user', content }] }) });
  } catch (e) { throw { code: e?.name === 'AbortError' ? 'cancelled' : 'offline' }; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw { code: r.status === 401 || r.status === 403 ? 'bad_key' : r.status === 429 ? 'rate_limited' : /credit|billing/i.test(j.error?.message) ? 'no_credit' : 'upstream_error' };
  if (j.stop_reason === 'refusal') throw { code: 'refused' };
  const t = (j.content || []).filter(x => x.type === 'text').map(x => x.text).join('');
  const a = t.search(/[[{]/), z = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  try { return JSON.parse(t.slice(a, z + 1)); } catch { throw { code: 'invalid_json' }; }
};
window.claude = { use: async n => ({ db, assets, sample: getKey() ? sample : null })[n] ?? null };
navigator.storage?.persist?.().catch(() => {});

addEventListener('DOMContentLoaded', () => {
  const $ = i => document.getElementById(i), say = m => { $('s-msg').textContent = m; };
  $('b-set').onclick = () => { $('s-key').value = getKey(); say(''); $('d-set').showModal(); };
  $('s-save').onclick = () => { try { const k = $('s-key').value.trim(); k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); location.reload(); } catch { say('Questo browser non permette di salvare la chiave.'); } };
  $('s-out').onclick = async () => {
    const o = { app: 'armadio', v: 1 }; for (const c of COLS) o[c] = await all(c);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' })); a.download = 'armadio-backup.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  };
  $('s-in').onchange = async e => {
    try {
      const o = JSON.parse(await e.target.files[0].text()); if (o.app !== 'armadio') throw 0;
      for (const c of COLS) { for (const x of o[c]) await tx(c, 'readwrite', s => s.put(x.value, String(x.id))); await fire(c); }
      say(`Ripristinati ${o.capi.length} capi e ${o.outfit.length} outfit.`);
    } catch { say('Questo file non è un backup dell\'armadio.'); }
    e.target.value = '';
  };
});
}
