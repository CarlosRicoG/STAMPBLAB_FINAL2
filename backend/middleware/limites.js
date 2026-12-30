/**
 * Límites de intentos por CUENTA, además del límite por IP de server.js (que no frena a quien rota de conexión).
 * Solo cuentan los intentos con contraseña incorrecta. En memoria: se reinician con el servidor.
 */
const rateLimit = require('express-rate-limit');
const { esAdmin } = require('./authMiddleware');
const log = require('../utils/log');

const VENTANA_MS = 15 * 60 * 1000;
const numero = (valor, porDefecto) => (Number(valor) > 0 ? Number(valor) : porDefecto);

const avisados = new Set(); // cuentas de las que ya se avisó en esta ventana

// La base compara correos sin distinguir mayúsculas ni tildes: la clave del límite tampoco, o se esquivaría con variantes
const claveCorreo = (req) => {
    const correo = req.body?.Correo ?? req.body?.correo;
    return 'login:' + (typeof correo === 'string' ? correo.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase().slice(0, 150) : '');
};

/** Aviso al equipo cuando una cuenta real se bloquea por intentos fallidos. Nunca afecta la respuesta. */
async function avisarAtaque(correo) {
    try {
        console.warn(`[seguridad] demasiados intentos fallidos de inicio de sesión sobre ${log.enmascararCorreo(correo)}`);
        const db = require('../models');
        const usuario = await db.Usuario.findOne({ where: { Correo: String(correo).trim() }, attributes: ['DocumentoID', 'Nombre', 'RolID'] });
        if (!usuario) return; // correo inventado: solo queda en el registro
        await require('../services/avisos').paraAdmins({
            tipo: 'sistema', enlace: '/dashboard/usuarios',
            mensaje: `Seguridad: muchos intentos fallidos de entrar a la cuenta de ${usuario.Nombre}${Number(usuario.RolID) === 1 ? ' (ADMINISTRADOR)' : ''}. Se bloqueó unos minutos. Si no eras tú, cambia la contraseña.`,
        });
    } catch (e) { console.error('[seguridad] no se pudo avisar:', e.message); }
}

/** Contraseñas fallidas sobre un mismo correo, vengan de donde vengan. La respuesta es igual exista o no la cuenta. */
const crearLimiteLogin = () => rateLimit({
    windowMs: VENTANA_MS,
    // Tres veces el límite por IP: una sola conexión nunca llega a bloquear la cuenta de otra persona
    limit: numero(process.env.LOGIN_MAX_FALLOS_CUENTA, 3 * numero(process.env.AUTH_MAX_FALLOS, 15)),
    keyGenerator: claveCorreo,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 401,
    standardHeaders: true, legacyHeaders: false,
    message: { mensaje: 'Demasiados intentos fallidos. Intenta de nuevo en unos minutos.', estado: false },
    handler: (req, res, next, opciones) => {
        res.status(opciones.statusCode).json(opciones.message);
        // Un solo aviso por bloqueo, no uno por cada intento de más
        if (!avisados.has(claveCorreo(req))) {
            avisados.add(claveCorreo(req));
            setTimeout(() => avisados.delete(claveCorreo(req)), VENTANA_MS).unref();
            avisarAtaque(req.body?.Correo ?? req.body?.correo);
        }
    },
});

/** "Contraseña actual" al editar el perfil: con una sesión robada no se puede ir probando hasta acertar. */
const crearLimiteClaveActual = () => rateLimit({
    windowMs: VENTANA_MS,
    limit: numero(process.env.CLAVE_ACTUAL_MAX_FALLOS, 10),
    keyGenerator: (req) => 'clave-actual:' + String(req.usuario?.id),
    skip: (req) => esAdmin(req) && String(req.usuario?.id) !== String(req.params?.id), // al editar a otro usuario no se le pide
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => !res.locals.claveActualIncorrecta,
    standardHeaders: true, legacyHeaders: false,
    message: { mensaje: 'Demasiados intentos con una contraseña incorrecta. Intenta de nuevo en unos minutos.', estado: false },
});

module.exports = {
    limiteLoginPorCuenta: crearLimiteLogin(), limiteClaveActual: crearLimiteClaveActual(),
    crearLimiteLogin, crearLimiteClaveActual, claveCorreo,
};
