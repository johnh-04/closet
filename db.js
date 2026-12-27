// Database MySQL: due tabelle, create da sole al primo avvio.
import mysql from 'mysql2/promise';

const e = process.env;
const pool = mysql.createPool({
  host: e.MYSQLHOST || '127.0.0.1', port: Number(e.MYSQLPORT || 3306),
  user: e.MYSQLUSER || 'root', password: e.MYSQLPASSWORD || '', database: e.MYSQLDATABASE || 'armadio',
  charset: 'utf8mb4', connectionLimit: 5, dateStrings: true,
});

export async function prepara() {
  // capi e outfit: un documento JSON per riga
  await pool.query(`CREATE TABLE IF NOT EXISTS documenti (
    raccolta VARCHAR(20) NOT NULL, id VARCHAR(40) NOT NULL, dati JSON NOT NULL,
    aggiornato TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (raccolta, id)) CHARACTER SET utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS foto (
    id CHAR(32) PRIMARY KEY, tipo VARCHAR(40) NOT NULL, contenuto MEDIUMBLOB NOT NULL,
    creato TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
}

export const leggi = async raccolta => {
  const [r] = await pool.execute('SELECT id, dati FROM documenti WHERE raccolta = ?', [raccolta]);
  return r.map(x => ({ id: x.id, dati: typeof x.dati === 'string' ? JSON.parse(x.dati) : x.dati }));
};
export const salva = (raccolta, id, dati) => pool.execute(
  'INSERT INTO documenti (raccolta, id, dati) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE dati = VALUES(dati)', [raccolta, id, JSON.stringify(dati)]);
export const elimina = (raccolta, id) => pool.execute('DELETE FROM documenti WHERE raccolta = ? AND id = ?', [raccolta, id]);

export const salvaFoto = (id, tipo, contenuto) => pool.execute('INSERT INTO foto (id, tipo, contenuto) VALUES (?, ?, ?)', [id, tipo, contenuto]);
export const leggiFoto = async id => (await pool.execute('SELECT tipo, contenuto FROM foto WHERE id = ?', [id]))[0][0];
export const eliminaFoto = id => pool.execute('DELETE FROM foto WHERE id = ?', [id]);
