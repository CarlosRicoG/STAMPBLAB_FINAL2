/**
 * Respaldo: copia la carpeta uploads/ y la base de datos (con mysqldump).
 * Uso:  npm run respaldo   (destino por defecto ./respaldos/AAAA-MM-DD_HHMM; cambia con RESPALDO_DIR)
 *  - RESPALDO_CLAVE (16 caracteres o más): cifra todo. Sin ella el respaldo queda legible para quien tenga la carpeta.
 *  - MYSQLDUMP: ruta de mysqldump si no está en el PATH (en Windows se busca sola en Archivos de programa\MySQL).
 * Termina con código 1 si la base no se pudo copiar. Para abrir uno cifrado: npm run respaldo:abrir -- <carpeta>
 */
require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { cerrar, errorClave } = require('../utils/cifrado');

const clave = process.env.RESPALDO_CLAVE || '';
if (clave && errorClave(clave)) { console.error('✖ ' + errorClave(clave)); process.exit(1); }

const sello = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '');
const base = path.resolve(process.env.RESPALDO_DIR || path.join(__dirname, '..', 'respaldos'));
const destino = path.join(base, sello);
fs.mkdirSync(destino, { recursive: true });

const sal = crypto.randomBytes(16); // una por respaldo; el iv es distinto en cada archivo
const guardar = (relativo, datos) => {
    const ruta = path.join(destino, relativo + (clave ? '.enc' : ''));
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, clave ? cerrar(datos, clave, sal) : datos);
};

// Copia lanzada por services/respaldoAutomatico: solo las marcadas se borran solas al envejecer
if (process.env.RESPALDO_MARCA) fs.writeFileSync(path.join(destino, path.basename(process.env.RESPALDO_MARCA)), '');

const uploads = path.join(__dirname, '..', 'uploads');
if (fs.existsSync(uploads)) {
    const archivos = fs.readdirSync(uploads, { recursive: true, withFileTypes: true }).filter((a) => a.isFile());
    for (const a of archivos) {
        const ruta = path.join(a.parentPath, a.name);
        guardar(path.join('uploads', path.relative(uploads, ruta)), fs.readFileSync(ruta));
    }
    console.log(`✔ uploads copiado (${archivos.length} archivos)`);
} else console.log('(no hay carpeta uploads)');

// En Windows el instalador de MySQL no agrega mysqldump al PATH
function rutaMysqldump() {
    if (process.env.MYSQLDUMP) return process.env.MYSQLDUMP;
    const mysql = path.join(process.env.ProgramFiles || '', 'MySQL');
    if (process.platform === 'win32' && fs.existsSync(mysql)) {
        const ruta = fs.readdirSync(mysql).sort().reverse().map((d) => path.join(mysql, d, 'bin', 'mysqldump.exe')).find((r) => fs.existsSync(r));
        if (ruta) return ruta;
    }
    return 'mysqldump';
}

let baseCopiada = false;
const { DB_HOST = '127.0.0.1', DB_PORT = '3306', DB_USER, DB_PASSWORD, DB_NAME } = process.env;
if (DB_NAME && DB_USER) {
    const r = spawnSync(rutaMysqldump(), ['-h', DB_HOST, '-P', DB_PORT, '-u', DB_USER, '--single-transaction', '--routines', DB_NAME], { encoding: 'buffer', env: { ...process.env, MYSQL_PWD: DB_PASSWORD || '' }, maxBuffer: 1024 * 1024 * 512 });
    if (r.status === 0 && r.stdout.length) { guardar(`${DB_NAME}.sql`, r.stdout); baseCopiada = true; console.log('✔ base de datos exportada'); }
}
if (clave) console.log('✔ cifrado con RESPALDO_CLAVE (guárdala en otro lugar: sin ella no se puede abrir)');
else console.warn('⚠ SIN CIFRAR: quien consiga esta carpeta puede leer los datos de los clientes. Define RESPALDO_CLAVE en .env.');
console.log('Respaldo en', destino);
if (!baseCopiada) {
    console.error('✖ LA BASE DE DATOS NO SE COPIÓ: revisa DB_* en .env y que mysqldump esté instalado (o indica su ruta en MYSQLDUMP).');
    process.exitCode = 1;
}
