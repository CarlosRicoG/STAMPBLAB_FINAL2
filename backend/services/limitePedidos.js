/**
 * Tope de pedidos Pendientes por cliente (MAX_PEDIDOS_PENDIENTES, 5 por defecto; 0 = sin tope).
 * Cada pedido pendiente aparta stock: sin tope, una sola cuenta podría dejar la tienda sin inventario.
 * No se aplica a los pedidos que crea el administrador ni a las cotizaciones aprobadas que el cliente acepta.
 */
const { Usuario, Venta } = require('../models');
const { ESTADO_VENTA } = require('../config/estados');

const maximo = () => {
    const valor = String(process.env.MAX_PEDIDOS_PENDIENTES ?? '').trim();
    return /^\d+$/.test(valor) ? Number(valor) : 5;
};

/**
 * Lanza un error de negocio (409) si el cliente ya llegó al tope. Llamar DENTRO de la transacción y DESPUÉS de reservar el
 * stock: así todos bloquean en el mismo orden (variantes y luego usuario) y dos compras simultáneas no se saltan el tope.
 */
async function comprobar(documentoId, t) {
    const tope = maximo();
    if (!tope) return;
    await Usuario.findByPk(documentoId, { attributes: ['DocumentoID'], transaction: t, lock: t.LOCK.UPDATE });
    const pendientes = await Venta.count({ where: { DocumentoID: documentoId, EstadoID: ESTADO_VENTA.PENDIENTE }, transaction: t });
    if (pendientes >= tope) {
        throw Object.assign(
            new Error(`Ya tienes ${pendientes} pedidos pendientes, el máximo permitido. Cuando confirmemos el pago de alguno, o si cancelas uno en "Mis compras", podrás hacer otro.`),
            { esErrorNegocio: true, status: 409 },
        );
    }
}

module.exports = { comprobar, maximo };
