/**
 * EMERGENCIA: cierra la sesión de TODOS los usuarios (también la del administrador). Nadie pierde datos ni contraseña:
 * solo hay que volver a entrar. La API lo aplica en 30 segundos como mucho, sin reiniciarla.
 * Uso:  npm run emergencia:cerrar-sesiones -- --confirmar
 */
if (!process.argv.includes('--confirmar')) {
    console.log('Esto cierra la sesión de todos los usuarios. Para hacerlo:\n  npm run emergencia:cerrar-sesiones -- --confirmar');
    process.exit(1);
}
const db = require('../models');
(async () => {
    try {
        await db.Usuario.increment('SesionesVersion', { by: 1, where: {} });
        console.log(`✔ Sesiones cerradas (${await db.Usuario.count()} cuentas). Se aplica en 30 segundos como mucho.`);
    } catch (e) { console.error('✖ No se pudieron cerrar las sesiones:', e.message); process.exitCode = 1; }
    finally { await db.sequelize.close(); }
})();
