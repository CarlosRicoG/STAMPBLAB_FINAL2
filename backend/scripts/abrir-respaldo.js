/**
 * Descifra un respaldo en una carpeta nueva "<carpeta>-abierto". No toca la base ni uploads/.
 * Uso:  npm run respaldo:abrir -- respaldos/2026-12-29_1500     (usa RESPALDO_CLAVE)
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { abrir, errorClave } = require('../utils/cifrado');

const origen = process.argv[2] && path.resolve(process.argv[2]);
const clave = process.env.RESPALDO_CLAVE;
const salir = (m) => { console.error('✖ ' + m); process.exit(1); };
if (!origen || !fs.existsSync(origen)) salir('Indica la carpeta del respaldo. Ejemplo: npm run respaldo:abrir -- respaldos/2026-12-29_1500');
if (errorClave(clave)) salir(errorClave(clave));
const destino = origen + '-abierto';
if (fs.existsSync(destino)) salir(`Ya existe ${destino}`);

const archivos = fs.readdirSync(origen, { recursive: true, withFileTypes: true }).filter((a) => a.isFile() && a.name.endsWith('.enc'));
if (!archivos.length) salir('Esa carpeta no tiene archivos cifrados (.enc)');
try {
    for (const a of archivos) {
        const ruta = path.join(a.parentPath, a.name);
        const datos = abrir(fs.readFileSync(ruta), clave);
        const salida = path.join(destino, path.relative(origen, ruta).slice(0, -4));
        fs.mkdirSync(path.dirname(salida), { recursive: true });
        fs.writeFileSync(salida, datos);
    }
} catch (e) { salir(e.message); }
console.log(`✔ ${archivos.length} archivos abiertos en ${destino}\nContiene datos personales sin cifrar: bórralo cuando termines.`);
