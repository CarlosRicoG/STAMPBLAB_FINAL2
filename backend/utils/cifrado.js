/**
 * Cifrado de respaldos con contraseña (AES-256-GCM; clave derivada con scrypt). Solo usa el módulo crypto de Node.
 * Formato: "STLB1" + sal (16) + iv (12) + etiqueta (16) + datos. Si alguien altera el archivo o la clave no es, abrir() lanza.
 */
const crypto = require('crypto');

const FIRMA = Buffer.from('STLB1');
const CABECERA = FIRMA.length + 16 + 12 + 16;
const LARGO_MINIMO = 16;
const claves = new Map(); // derivar es lento a propósito: una vez por sal

function derivar(contrasena, sal) {
    const id = sal.toString('hex') + crypto.createHash('sha256').update(contrasena).digest('hex');
    if (!claves.has(id)) claves.set(id, crypto.scryptSync(contrasena, sal, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
    return claves.get(id);
}

/** Error en español si la clave de respaldo no sirve; null si está bien. */
const errorClave = (c) => (typeof c === 'string' && c.length >= LARGO_MINIMO ? null : `RESPALDO_CLAVE debe tener al menos ${LARGO_MINIMO} caracteres`);

function cerrar(datos, contrasena, sal = crypto.randomBytes(16)) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', derivar(contrasena, sal), iv);
    const cuerpo = Buffer.concat([c.update(datos), c.final()]);
    return Buffer.concat([FIRMA, sal, iv, c.getAuthTag(), cuerpo]);
}

function abrir(paquete, contrasena) {
    if (paquete.length < CABECERA || !paquete.subarray(0, FIRMA.length).equals(FIRMA)) throw new Error('No es un respaldo cifrado de STAMPLAB');
    let i = FIRMA.length;
    const parte = (n) => paquete.subarray(i, (i += n));
    const sal = parte(16), iv = parte(12), etiqueta = parte(16);
    const d = crypto.createDecipheriv('aes-256-gcm', derivar(contrasena, sal), iv);
    d.setAuthTag(etiqueta);
    try { return Buffer.concat([d.update(paquete.subarray(i)), d.final()]); }
    catch { throw new Error('La clave no es correcta o el archivo está dañado'); }
}

module.exports = { cerrar, abrir, errorClave };
