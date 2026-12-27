// Dalla pagina di un prodotto prende la foto ufficiale (og:image o dati strutturati).
// Solo https e solo indirizzi pubblici: il server non deve poter essere usato per leggere la rete interna.
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

const vietati = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) vietati.addSubnet(a, n, 'ipv4');
const pubblico = ip => net.isIPv4(ip) && !vietati.check(ip, 'ipv4');
// il controllo sta nella risoluzione usata dalla connessione stessa, così il nome non può cambiare nel frattempo
const lookup = (host, opt, cb) => dns.lookup(host, { family: 4, all: true }, (e, l) => {
  if (e) return cb(e);
  if (!l.length || !l.every(x => pubblico(x.address))) return cb(new Error('indirizzo non pubblico'));
  opt.all ? cb(null, l) : cb(null, l[0].address, 4);
});

function scarica(url, tipo, max, salti = 4) {
  return new Promise((ok, no) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || (u.port && u.port !== '443') || net.isIP(u.hostname.replace(/[[\]]/g, ''))) return no(new Error('indirizzo non ammesso'));
    const r = https.get(u, { lookup, timeout: 12000, headers: { 'user-agent': 'Mozilla/5.0 (compatible; ArmadioPersonale/1.0)', accept: tipo + '/*,*/*;q=0.5', 'accept-language': 'it,en;q=0.7', 'accept-encoding': 'identity' } }, s => {
      if (s.statusCode >= 300 && s.statusCode < 400 && s.headers.location && salti) { s.resume(); return scarica(new URL(s.headers.location, u).href, tipo, max, salti - 1).then(ok, no); }
      const t = String(s.headers['content-type'] || '').split(';')[0].trim();
      if (s.statusCode !== 200 || !t.startsWith(tipo)) { s.destroy(); return no(new Error('risposta ' + s.statusCode + ' ' + t)); }
      const p = []; let n = 0;
      s.on('data', b => { n += b.length; if (n > max) s.destroy(new Error('file troppo grande')); else p.push(b); });
      s.on('end', () => ok({ corpo: Buffer.concat(p), tipo: t, url: u.href })); s.on('error', no);
    });
    r.on('timeout', () => r.destroy(new Error('tempo scaduto'))); r.on('error', no);
  });
}

const pulisci = s => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').trim();
export function trovaImmagine(html, base) {
  const l = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const giro = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(giro);
        if ([].concat(o['@type']).includes('Product')) for (const i of [].concat(o.image || [])) l.push(typeof i === 'string' ? i : i?.url || i?.contentUrl);
        Object.values(o).forEach(giro); };
      giro(JSON.parse(m[1]));
    } catch {}
  }
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) if (/(property|name)=["'](og:image(:secure_url)?|twitter:image)["']/i.test(m[0])) l.push(m[0].match(/content=["']([^"']+)["']/i)?.[1]);
  for (const x of l) if (typeof x === 'string' && x) try { const u = new URL(pulisci(x), base); if (u.protocol === 'http:') u.protocol = 'https:'; if (u.protocol === 'https:') return u.href; } catch {}
  return null;
}
export async function fotoProdotto(url) {
  const p = await scarica(url, 'text/html', 6e6), i = trovaImmagine(p.corpo.toString('utf8'), p.url);
  if (!i) throw new Error('nessuna immagine nella pagina');
  const f = await scarica(i, 'image', 12e6);
  if (!/^image\/(jpeg|png|webp|avif)$/.test(f.tipo)) throw new Error('formato non adatto');
  return f;
}
