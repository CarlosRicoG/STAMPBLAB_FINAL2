/**
 * Busca contraseñas y claves reales en los archivos versionados. Falla (código 1) si encuentra alguna.
 * Nunca imprime el valor: solo archivo, línea y tipo. Uso: node .github/scripts/buscar-secretos.js
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PATRONES = [
    ['clave privada', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
    ['clave de AWS', /\bAKIA[0-9A-Z]{16}\b/],
    ['token de GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
    ['clave de Google', /\bAIza[0-9A-Za-z_-]{35}\b/],
    ['clave de pagos', /\b[sr]k_live_[0-9A-Za-z]{16,}\b/],
    ['token de Slack', /\bxox[abprs]-[0-9A-Za-z-]{20,}/],
    // Contraseña de aplicación de Gmail: 16 letras, juntas o en grupos de 4, asignadas a algo llamado "pass"
    ['contraseña de aplicación de Gmail', /pass\w*["']?\s*[:=]\s*["']?(?:[a-z]{16}|(?:[a-z]{4} ){3}[a-z]{4})(?![A-Za-z])/i],
];
const EJEMPLO = /\.example$/;

function revisarTexto(texto) {
    const hallazgos = [];
    texto.split(/\r?\n/).forEach((linea, i) => {
        for (const [tipo, patron] of PATRONES) if (patron.test(linea)) hallazgos.push({ linea: i + 1, tipo });
    });
    return hallazgos;
}
const esEnvReal = (archivo) => /^\.env(\.|$)/.test(path.basename(archivo)) && !EJEMPLO.test(archivo);

if (require.main === module) {
    const raiz = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    const archivos = execFileSync('git', ['ls-files', '-z'], { cwd: raiz, encoding: 'utf8' }).split('\0').filter(Boolean);
    let total = 0;
    for (const archivo of archivos) {
        if (esEnvReal(archivo)) { total++; console.log(`${archivo}: un archivo .env no debe subirse`); continue; }
        let datos;
        try { datos = fs.readFileSync(path.join(raiz, archivo)); } catch { continue; } // enlace roto o borrado sin confirmar
        if (datos.includes(0)) continue; // binario
        for (const h of revisarTexto(datos.toString('utf8'))) { total++; console.log(`${archivo}:${h.linea}: posible ${h.tipo}`); }
    }
    console.log(total ? `\n${total} posible(s) secreto(s). Quítalo del archivo y cambia esa clave: ya se considera expuesta.` : `Sin secretos en ${archivos.length} archivos.`);
    process.exit(total ? 1 : 0);
}
module.exports = { revisarTexto, esEnvReal };
