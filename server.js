// Il mio armadio su Railway: serve l'app, i dati su MySQL e le richieste a Claude.
import express from 'express';
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as db from './db.js';
import { chiedi, pronta } from './ai.js';
import { fotoProdotto } from './prodotto.js';

const { SITE_PASSWORD = '', PORT = 3000 } = process.env;
const app = express(), dentro = new URL('./public/', import.meta.url).pathname;
app.set('trust proxy', 1).disable('x-powered-by');
app.use((q, r, vai) => {
  r.set({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
  // le modifiche si accettano solo dalle pagine dell'app
  if (q.method !== 'GET' && q.headers.origin && new URL(q.headers.origin).host !== q.headers.host) return r.status(403).json({ code: 'origin' });
  vai();
});

/* accesso: una password sola, cookie firmato valido 90 giorni. Cambiare password scollega tutti i dispositivi. */
const firma = s => createHmac('sha256', createHash('sha256').update('armadio:' + SITE_PASSWORD).digest()).update(s).digest('hex');
const uguali = (a, b) => { const h = x => createHash('sha256').update(String(x)).digest(); return timingSafeEqual(h(a), h(b)); };
const collegato = q => { const [t, f] = (/(?:^|; )sessione=([\d]+\.[0-9a-f]{64})/.exec(q.headers.cookie || '')?.[1] || '').split('.'); return !!SITE_PASSWORD && !!f && uguali(f, firma(t)) && Number(t) > Date.now(); };
const tentativi = new Map();
app.post('/api/entra', express.json({ limit: '2kb' }), (q, r) => {
  if (!SITE_PASSWORD) return r.status(503).json({ code: 'config' });
  const ora = Date.now(), l = (tentativi.get(q.ip) || []).filter(t => ora - t < 6e5);
  if (l.length >= 8) return r.status(429).json({ code: 'attesa' });
  if (typeof q.body?.password !== 'string' || !uguali(q.body.password, SITE_PASSWORD)) { tentativi.set(q.ip, [...l, ora]); return r.status(401).json({ code: 'password' }); }
  tentativi.delete(q.ip);
  const t = String(ora + 90 * 864e5);
  r.cookie('sessione', t + '.' + firma(t), { httpOnly: true, sameSite: 'strict', secure: q.secure, maxAge: 90 * 864e5 }).json({ ok: true });
});
app.post('/api/esci', (q, r) => r.clearCookie('sessione').json({ ok: true }));
app.get('/salute', (q, r) => r.send('ok'));
app.get(['/icon.png', '/manifest.json', '/entra.html'], (q, r) => r.sendFile(q.path, { root: dentro }));
app.use((q, r, vai) => collegato(q) ? vai() : q.path.startsWith('/api') || q.path.startsWith('/_blob') ? r.status(401).json({ code: 'session_expired' }) : r.redirect('/entra.html'));

/* dati */
const RACCOLTE = ['capi', 'outfit'], ID = /^[a-z0-9]{6,40}$/;
app.param('raccolta', (q, r, vai, v) => RACCOLTE.includes(v) ? vai() : r.status(404).end());
app.param('id', (q, r, vai, v) => ID.test(v) ? vai() : r.status(404).end());
app.get('/api/dati/:raccolta', async (q, r) => r.set('cache-control', 'no-store').json(await db.leggi(q.params.raccolta)));
app.put('/api/dati/:raccolta/:id', express.json({ limit: '200kb' }), async (q, r) => {
  if (!q.body || typeof q.body !== 'object' || Array.isArray(q.body)) return r.status(400).end();
  await db.salva(q.params.raccolta, q.params.id, q.body); r.json({ ok: true });
});
app.delete('/api/dati/:raccolta/:id', async (q, r) => { await db.elimina(q.params.raccolta, q.params.id); r.json({ ok: true }); });

/* foto */
app.post('/api/foto', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }), async (q, r) => {
  if (!Buffer.isBuffer(q.body) || !q.body.length) return r.status(400).json({ code: 'image_rejected' });
  const id = randomBytes(16).toString('hex'); await db.salvaFoto(id, q.headers['content-type'].split(';')[0], q.body); r.json({ id });
});
app.get('/_blob/:id', async (q, r) => { const f = await db.leggiFoto(q.params.id); if (!f) return r.status(404).end(); r.set({ 'content-type': f.tipo, 'cache-control': 'private, max-age=31536000, immutable' }).send(f.contenuto); });
app.delete('/api/foto/:id', async (q, r) => { await db.eliminaFoto(q.params.id); r.json({ ok: true }); });
app.get('/api/foto-prodotto', async (q, r) => { try { const f = await fotoProdotto(String(q.query.url || '')); r.set({ 'content-type': f.tipo, 'cache-control': 'no-store' }).send(f.corpo); } catch (e) { console.log('foto prodotto:', e.message); r.status(404).json({ code: 'non_trovata' }); } });

/* meteo di oggi (Open-Meteo, gratuito e senza chiave). La posizione è arrotondata a circa 1 km e non viene salvata. */
app.get('/api/meteo', async (q, r) => {
  const lat = Number(q.query.lat), lon = Number(q.query.lon);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return r.status(400).json({ code: 'invalid_request' });
  try {
    const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=apparent_temperature&daily=apparent_temperature_max,apparent_temperature_min,precipitation_probability_max&timezone=auto&forecast_days=1`, { signal: AbortSignal.timeout(8000) });
    if (!f.ok) throw new Error('stato ' + f.status);
    const m = await f.json(), v = [m.current.apparent_temperature, m.daily.apparent_temperature_min[0], m.daily.apparent_temperature_max[0], m.daily.precipitation_probability_max[0] ?? 0].map(x => Math.round(x));
    if (!v.every(Number.isFinite)) throw new Error('risposta inattesa');
    r.set('cache-control', 'no-store').json({ percepita: v[0], min: v[1], max: v[2], pioggia: v[3] });
  } catch (e) { console.log('meteo:', e.message); r.status(502).json({ code: 'upstream_error' }); }
});

/* Claude: la richiesta parte e il telefono chiede ogni tanto se è pronta, così non si perde se lo schermo si spegne */
const lavori = new Map();
app.get('/api/ai', (q, r) => r.json({ pronta: pronta() }));
app.post('/api/ai', express.json({ limit: '30mb' }), (q, r) => {
  const { prompt, images = [], web } = q.body || {};
  if (typeof prompt !== 'string' || !prompt || prompt.length > 2e5 || !Array.isArray(images) || images.length > 8 || !images.every(i => typeof i === 'string')) return r.status(400).json({ code: 'invalid_request' });
  if ([...lavori.values()].filter(l => !l.fine).length >= 2) return r.status(429).json({ code: 'rate_limited' });
  const id = randomBytes(12).toString('hex'), l = { stop: new AbortController }; lavori.set(id, l);
  const limite = setTimeout(() => l.stop.abort(), 6e5);
  chiedi({ prompt, images, web: !!web }, l.stop).then(v => { l.valore = v; }, e => { l.errore = e.code || 'upstream_error'; }).finally(() => { clearTimeout(limite); l.fine = true; setTimeout(() => lavori.delete(id), 6e5); });
  r.json({ id });
});
app.get('/api/ai/:id', (q, r) => { const l = lavori.get(q.params.id); if (!l) return r.status(404).json({ code: 'upstream_error' }); r.set('cache-control', 'no-store').json(!l.fine ? { attesa: true } : l.errore ? { errore: l.errore } : { valore: l.valore }); });
app.delete('/api/ai/:id', (q, r) => { lavori.get(q.params.id)?.stop.abort(); r.json({ ok: true }); });

app.use(express.static(dentro, { setHeaders: r => r.set('cache-control', 'no-cache') }));
app.use((e, q, r, vai) => { console.error(e.message); r.status(e.status || 500).json({ code: e.type === 'entity.too.large' ? 'too_large' : 'upstream_error' }); });

for (let n = 1; ; n++) try { await db.prepara(); break; } catch (e) { console.error(`Database non pronto (${n}):`, e.code || e.message); if (n === 10) process.exit(1); await new Promise(o => setTimeout(o, 3000)); }
if (!SITE_PASSWORD) console.error('Manca la variabile SITE_PASSWORD: nessuno può entrare.');
if (!pronta()) console.error('Manca CLAUDE_CODE_OAUTH_TOKEN: foto e stylist con AI sono spenti.');
app.listen(PORT, e => { if (e) { console.error(e.message); process.exit(1); } console.log('Armadio in ascolto sulla porta', PORT); });
