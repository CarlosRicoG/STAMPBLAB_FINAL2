/**
 * Copia de seguridad diaria mientras la API está encendida (npm run respaldo en un proceso aparte).
 *  - Solo si RESPALDO_CLAVE está definida: una copia automática nunca queda sin cifrar. RESPALDO_AUTOMATICO=0 la apaga.
 *  - Se mira cada hora si pasaron 24 h desde la última carpeta de respaldo (también cuentan las manuales).
 *  - Tras una copia CORRECTA borra las automáticas de más de RESPALDO_CONSERVAR_DIAS días (30). Las manuales no se tocan.
 *  - Si falla, avisa a los administradores en la campana. Nunca afecta a la API.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const HORA = 3600 * 1000;
const MARCA = '.automatico'; // lo deja scripts/respaldo.js cuando lo lanza este servicio
const CARPETA = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/;

const activo = () => Boolean(process.env.RESPALDO_CLAVE) && process.env.RESPALDO_AUTOMATICO !== '0'
    && process.env.JOBS_DESACTIVADOS !== '1' && process.env.NODE_ENV !== 'test';
const dirBase = () => path.resolve(process.env.RESPALDO_DIR || path.join(__dirname, '..', 'respaldos'));
const diasConservar = () => { const d = Number(process.env.RESPALDO_CONSERVAR_DIAS); return Number.isFinite(d) && d >= 1 ? d : 30; };

/** Carpetas de respaldo con su fecha (el nombre está en UTC). Ignora cualquier otra cosa, como las "-abierto". */
function listar(base = dirBase()) {
    if (!fs.existsSync(base)) return [];
    return fs.readdirSync(base, { withFileTypes: true }).flatMap((e) => {
        const m = e.isDirectory() && CARPETA.exec(e.name);
        return m ? [{ ruta: path.join(base, e.name), fecha: Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`) }] : [];
    });
}

const toca = (base = dirBase(), ahora = Date.now()) => !listar(base).some((r) => ahora - r.fecha < 24 * HORA);

function borrarViejos(base = dirBase(), ahora = Date.now(), dias = diasConservar()) {
    const viejos = listar(base).filter((r) => ahora - r.fecha > dias * 24 * HORA && fs.existsSync(path.join(r.ruta, MARCA)));
    for (const r of viejos) fs.rmSync(r.ruta, { recursive: true, force: true });
    return viejos.length;
}

const lanzar = () => new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, '..', 'scripts', 'respaldo.js')],
        { env: { ...process.env, RESPALDO_MARCA: MARCA }, windowsHide: true, timeout: 30 * 60 * 1000 },
        (error, salida, errores) => resolve({ ok: !error, detalle: String(errores || error?.message || '').trim() }));
});

let enCurso = false;
async function revisar({ ejecutar = lanzar, base = dirBase() } = {}) {
    if (enCurso) return null;
    enCurso = true;
    try {
        if (!toca(base)) return null;
        const r = await ejecutar();
        if (r.ok) {
            const borrados = borrarViejos(base);
            console.log(`[respaldo] copia diaria lista${borrados ? `; ${borrados} antigua(s) borrada(s)` : ''}`);
        } else {
            console.error('[respaldo] la copia diaria falló:', r.detalle);
            await require('./avisos').paraAdmins({ tipo: 'sistema', mensaje: 'La copia de seguridad automática falló: la base de datos NO quedó copiada. Revisa el registro del servidor (MYSQLDUMP y DB_* en .env).' });
        }
        return r.ok;
    } catch (e) {
        console.error('[respaldo]', e.message);
        return false;
    } finally { enCurso = false; }
}

let primera = null;
let temporizador = null;
function iniciar() {
    if (temporizador || !activo()) return;
    primera = setTimeout(revisar, 2 * 60 * 1000); // con la API ya asentada
    primera.unref();
    temporizador = setInterval(revisar, HORA);
    temporizador.unref();
}
function detener() { clearTimeout(primera); clearInterval(temporizador); primera = null; temporizador = null; }

module.exports = { iniciar, detener, revisar, toca, listar, borrarViejos, activo, MARCA };
