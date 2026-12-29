/**
 * Política de contraseñas única para TODO el sistema (registro, restablecer, crear/editar usuario).
 * Devuelve un mensaje de error en español, o null si la contraseña es válida.
 */
const crypto = require('crypto');

// Cumplen "letras y números" pero son las primeras que prueba cualquier atacante
const COMUNES = new Set([
    'password1', 'password12', 'password123', 'passw0rd', 'passw0rd1', 'contraseña1', 'contraseña123', 'contrasena1', 'contrasena123',
    '12345678a', '123456789a', 'a12345678', 'a123456789', '1234567a', 'a1234567', 'abc12345', 'abc123456', 'abcd1234', 'abcde123', '1234abcd', '123456abc',
    'qwerty12', 'qwerty123', 'qwerty1234', '1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', 'q1w2e3r4', 'asdf1234', 'zxcv1234', 'aa123456', 'aaaa1111',
    'colombia1', 'colombia123', 'medellin1', 'medellin123', 'bogota123', 'nacional1', 'millonarios1', 'teamo123', 'teamo1234', 'iloveyou1',
    'admin123', 'admin1234', 'admin12345', 'administrador1', 'usuario1', 'usuario123', 'cliente1', 'cliente123', 'welcome1', 'welcome123',
    'stamplab1', 'stamplab12', 'stamplab123', 'stamplab1234', 'stamplab2025', 'stamplab2026', 'stamplab2027',
]);
const esComun = (contrasena) => COMUNES.has(String(contrasena).toLowerCase());
const MENSAJE_COMUN = 'Esa contraseña es muy común y fácil de adivinar. Elige otra.';

function validarContrasena(contrasena) {
    if (typeof contrasena !== 'string'
        || contrasena.length < 8
        || contrasena.length > 100
        || !/[A-Za-z]/.test(contrasena)
        || !/\d/.test(contrasena)) {
        return 'La contraseña debe tener entre 8 y 100 caracteres e incluir letras y números';
    }
    if (esComun(contrasena)) return MENSAJE_COMUN;
    return null;
}

/**
 * "Huella" corta del hash actual de la contraseña. Se mete en el enlace de recuperación: cuando la contraseña
 * cambia, la huella cambia y el enlace usado deja de servir (un solo uso).
 */
function huella(hashContrasena) {
    return crypto.createHash('sha256').update(String(hashContrasena)).digest('hex').slice(0, 16);
}

module.exports = { validarContrasena, huella, esComun, MENSAJE_COMUN };
