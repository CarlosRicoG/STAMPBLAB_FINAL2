const {
    Venta,
    Usuario,
    DetalleVenta,
    DetalleCompra,
    Compra,
    Producto,
    Tecnica,
    Insumo,
    InventarioProducto,
    Color,
    Talla,
    Estado,
    Carrito,
    sequelize
} = require('../models');

const notificaciones = require('../services/notificaciones');
const { ESTADO_VENTA, TRANSICIONES_VENTA } = require('../config/estados');
const inventario = require('../services/inventario');
const historial = require('../services/historial');
const configuracion = require('../services/config');
const { esAdmin } = require('../middleware/authMiddleware');
const log = require('../utils/log');
const limitePedidos = require('../services/limitePedidos');
const { errorDeComprobante, huellaComprobante } = require('../utils/comprobante');
const { esPagoPorVerificar } = require('../utils/pagoPorVerificar');
const { Op } = require('sequelize');

// El comprobante de transferencia (base64, hasta ~7 MB) solo viaja en GET /api/ventas/:id, que es donde se mira.
// Las demás lecturas lo omiten y traen en su lugar TieneComprobante (0/1); así una escritura no lee ni devuelve megas sin necesidad.
const TIENE_COMPROBANTE_SQL = "(`Venta`.`ComprobanteTransferencia` IS NOT NULL AND `Venta`.`ComprobanteTransferencia` <> '')";
const sinComprobante = () => ({ exclude: ['ComprobanteTransferencia'], include: [[sequelize.literal(TIENE_COMPROBANTE_SQL), 'TieneComprobante']] });
const tieneComprobante = (venta) => Boolean(typeof venta?.get === 'function' ? venta.get('TieneComprobante') : venta?.TieneComprobante);
// Venta recién creada para la respuesta: sin el comprobante que se acaba de guardar, con TieneComprobante
const respuestaSinComprobante = (venta) => {
    const { ComprobanteTransferencia, ...datos } = typeof venta?.toJSON === 'function' ? venta.toJSON() : { ...venta };
    return { ...datos, TieneComprobante: Boolean(ComprobanteTransferencia) };
};

// Errores de negocio (stock, datos) -> respuesta 4xx; el resto -> 500
const responderError = (res, error, mensaje) => {
    if (error && error.esErrorNegocio) {
        return res.status(error.status || 400).json({ error: error.message, message: error.message, mensaje: error.message });
    }
    console.error(mensaje + ':', error);
    return res.status(500).json({ message: mensaje, error: error.message });
};

exports.getAllVentas = async (req, res) => {
    try {
        const page   = Math.max(1, parseInt(req.query.page)  || 1);
        const limit  = Math.min(1000, Math.max(1, parseInt(req.query.limit) || 10));
        const search = (req.query.search || "").trim();
        const estado = req.query.estado;
        const offset = (page - 1) * limit;

        // ── Filtro por estado ──
        const whereVenta = {};
        const documentoFiltro = req.documentoForzado || req.query.documentoID;
        if (documentoFiltro) whereVenta.DocumentoID = documentoFiltro; // ventas de un cliente
        // Cliente que volvió a registrarse con el documento de una cuenta suprimida: solo sus pedidos nuevos
        if (req.historialDesde) whereVenta.FechaVenta = { [Op.gt]: req.historialDesde };
        if (estado === "pendientes") {
            whereVenta.EstadoID = ESTADO_VENTA.PENDIENTE;
        } else if (estado === "procesadas") {
            whereVenta.EstadoID = { [Op.ne]: ESTADO_VENTA.PENDIENTE };
        }

        // ── Filtro de búsqueda ──
        if (search) {
            if (!isNaN(search)) {
                whereVenta[Op.or] = [
                    { VentaID: parseInt(search) },
                    { '$usuario.Nombre$':      { [Op.like]: `%${search}%` } },
                    { '$usuario.DocumentoID$': { [Op.like]: `%${search}%` } }
                ];
            } else {
                whereVenta[Op.or] = [
                    { '$usuario.Nombre$':      { [Op.like]: `%${search}%` } },
                    { '$usuario.DocumentoID$': { [Op.like]: `%${search}%` } }
                ];
            }
        }

        // ── 1. COUNT: subQuery:false necesario para que $usuario.X$ funcione en WHERE ──
        const totalCount = await Venta.count({
            where: whereVenta,
            include: [
                {
                    model: Usuario,
                    as: 'usuario',
                    attributes: [],
                    required: !!search
                }
            ],
            subQuery: false
        });

        // ── 2. QUERY de datos ──
        // SIN subQuery:false → Sequelize envuelve la query en una subconsulta
        // para aplicar LIMIT/OFFSET correctamente sobre VentaIDs únicos,
        // no sobre las filas del JOIN con DetalleVenta.
        const rows = await Venta.findAll({
            where: whereVenta,
            // El comprobante (imagen base64) puede pesar MB: en el listado solo se indica si existe, con la misma regla
            // que el resto (NULL o '' = sin comprobante); la imagen completa se obtiene con GET /api/ventas/:id
            attributes: sinComprobante(),
            include: [
                {
                    model: Usuario,
                    as: 'usuario',
                    attributes: { exclude: ['Contraseña'] },
                    required: !!search
                },
                {
                    model: DetalleVenta,
                    as: 'detalles',
                    include: [
                        { model: Producto, as: 'producto' },
                        { model: Color,    as: 'color'    },
                        { model: Talla,    as: 'talla'    }
                    ]
                },
                { model: Estado, as: 'estado' }
            ],
            order:    [['VentaID', 'DESC']],
            limit,
            offset,
});

        res.json({
            datos:        rows,
            total:        totalCount,
            pagina:       page,
            totalPaginas: Math.ceil(totalCount / limit),
            limit
        });

    } catch (error) {
        res.status(500).json({ message: 'Error al obtener ventas', error: error.message });
    }
};


// Obtener una venta por ID
exports.getVentaById = async (req, res) => {
    try {
        const venta = await Venta.findByPk(req.params.id, {
            include: [
                {
                    model: Usuario,
                    as: 'usuario',
                    attributes: { exclude: ['Contraseña'] }
                },
                {
                    model: DetalleVenta,
                    as: 'detalles',
                    include: [
                        { model: Producto, as: 'producto' },
                        { model: Color, as: 'color' },
                        { model: Talla, as: 'talla' }
                    ]
                },
                {
                    model: Estado,
                    as: 'estado'
                }
            ]
        });

        if (!venta) {
            return res.status(404).json({ message: 'Venta no encontrada' });
        }

        // Solo para el equipo: otros pedidos con exactamente el mismo comprobante (aviso, no bloquea nada)
        if (esAdmin(req) && venta.ComprobanteHash) {
            const otros = await Venta.findAll({
                where: { ComprobanteHash: venta.ComprobanteHash, VentaID: { [Op.ne]: venta.VentaID } },
                attributes: ['VentaID'], order: [['VentaID', 'DESC']], limit: 5, raw: true
            });
            if (otros.length) return res.json({ ...venta.toJSON(), ComprobanteRepetidoEn: otros.map((v) => v.VentaID) });
        }

        res.json(venta);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener venta',
            error: error.message
        });
    }
};

// Pedido ya creado con la misma clave de compra (el navegador reintentó sin saber que el primero sí entró).
// Uno cancelado no cuenta: repetir esa compra es un pedido nuevo.
const pedidoYaCreado = (clavePedido, DocumentoID) => Venta.findOne({ where: { ClavePedido: clavePedido, DocumentoID }, attributes: sinComprobante() });
const responderYaCreado = (res, venta) => res.status(200).json({ message: 'Este pedido ya estaba creado', venta: respuestaSinComprobante(venta), yaExistia: true });

// CREAR VENTA CON DESCUENTO DE STOCK (transacción: o se hace todo o nada; sin sobreventa por compras simultáneas)
exports.crearVenta = async (req, res) => {
    const {
        DocumentoID, Subtotal, Total, EstadoID, detalles,
        // CAMPOS OPCIONALES DE MÉTODO DE PAGO
        metodoPago, comprobanteTransferencia, fechaTransferencia,
        nombreReceptor, telefonoEntrega, direccionEntrega, tipoEntrega: tipoEntregaPedido
    } = req.body;
    let clavePedido = req.body.clavePedido || null;
    const tipoEntrega = tipoEntregaPedido === 'envio' ? 'envio' : 'retiro';

    // Validaciones básicas
    if (!DocumentoID || !detalles || detalles.length === 0) {
        return res.status(400).json({ error: "Faltan datos obligatorios", message: "Faltan datos obligatorios" });
    }
    if (metodoPago === 'transferencia' && !comprobanteTransferencia) {
        return res.status(400).json({ error: "Debe proporcionar el comprobante de transferencia", message: "Debe proporcionar el comprobante de transferencia" });
    }
    if (metodoPago === 'transferencia') {
        const errorComprobante = errorDeComprobante(comprobanteTransferencia);
        if (errorComprobante) return res.status(400).json({ error: errorComprobante, message: errorComprobante });
    }
    if ((metodoPago === 'contraentrega' || tipoEntrega === 'envio') && (!nombreReceptor || !telefonoEntrega || !direccionEntrega)) {
        return res.status(400).json({
            error: "Complete todos los datos de entrega (nombre, teléfono y dirección)",
            message: "Complete todos los datos de entrega (nombre, teléfono y dirección)"
        });
    }

    const cliente = await Usuario.findByPk(DocumentoID, { attributes: ['DocumentoID', 'RolID', 'Nombre', 'Telefono', 'Direccion'] });
    if (!cliente) {
        return res.status(400).json({ error: "El cliente de la venta no existe", message: "El cliente de la venta no existe" });
    }
    if (Number(cliente.RolID) === 1) {
        return res.status(400).json({ error: "No se puede asignar un pedido al administrador; elige un cliente", message: "No se puede asignar un pedido al administrador; elige un cliente" });
    }

    // El costo de envío lo fija el servidor (el cliente no lo decide)
    const costoEnvio = tipoEntrega === 'envio' && !esAdmin(req) ? configuracion.leer().costoEnvio : 0;
    // La columna Total es DECIMAL(10,2): un valor mayor reventaría con 500 al insertar
    const totalFinal = (Number(Total) || 0) + costoEnvio;
    if (totalFinal > 99999999.99) {
        return res.status(400).json({ error: "El total del pedido supera el máximo permitido", message: "El total del pedido supera el máximo permitido" });
    }

    if (clavePedido) {
        const previo = await pedidoYaCreado(clavePedido, DocumentoID);
        if (previo && previo.EstadoID !== ESTADO_VENTA.CANCELADA) return responderYaCreado(res, previo);
        if (previo) clavePedido = null;
    }

    const t = await sequelize.transaction();
    try {
        // Bloquea las variantes, valida y descuenta el stock (asigna InventarioID a cada línea)
        await inventario.reservar(detalles, t);
        if (req.usuario && !esAdmin(req)) await limitePedidos.comprobar(DocumentoID, t);

        const nuevaVenta = await Venta.create({
            DocumentoID,
            Subtotal,
            Total: totalFinal,
            TipoEntrega: tipoEntrega,
            CostoEnvio: costoEnvio,
            ContactoNombre: cliente.Nombre, ContactoTelefono: cliente.Telefono, ContactoDireccion: cliente.Direccion,
            EstadoID: EstadoID || ESTADO_VENTA.PENDIENTE, // Pendiente por defecto
            MetodoPago: metodoPago || null,
            ComprobanteTransferencia: metodoPago === 'transferencia' ? comprobanteTransferencia : null,
            ComprobanteHash: metodoPago === 'transferencia' ? huellaComprobante(comprobanteTransferencia) : null,
            ClavePedido: clavePedido,
            FechaTransferencia: metodoPago === 'transferencia' ? (fechaTransferencia || new Date()) : null,
            NombreReceptor: (metodoPago === 'contraentrega' || tipoEntrega === 'envio') ? nombreReceptor : null,
            TelefonoEntrega: (metodoPago === 'contraentrega' || tipoEntrega === 'envio') ? telefonoEntrega : null,
            DireccionEntrega: (metodoPago === 'contraentrega' || tipoEntrega === 'envio') ? direccionEntrega : null
        }, { transaction: t });

        for (const item of detalles) {
            await DetalleVenta.create({
                VentaID: nuevaVenta.VentaID,
                ProductoID: item.ProductoID,
                Cantidad: item.Cantidad,
                PrecioUnitario: item.PrecioUnitario,
                ColorID: item.ColorID,
                TallaID: item.TallaID,
                InventarioID: item.InventarioID || null
            }, { transaction: t });
        }

        // Compra del cliente: compra todo su carrito, así que el guardado en el servidor se vacía en la misma transacción
        // (si no, al entrar desde otro equipo reaparecerían productos ya comprados)
        if (req.usuario && !esAdmin(req)) await Carrito.destroy({ where: { DocumentoID }, transaction: t });

        await historial.registrar({ tipo: 'venta', refId: nuevaVenta.VentaID, estadoId: nuevaVenta.EstadoID, nota: 'Pedido recibido', documentoId: req.usuario?.id }, t);
        await t.commit();
        notificaciones.pedidoRecibido(nuevaVenta.VentaID); // correo al cliente (sin esperar; un fallo no afecta la venta)
        return res.status(201).json({ message: "Venta creada correctamente", venta: respuestaSinComprobante(nuevaVenta) });
    } catch (error) {
        await t.rollback();
        // Dos envíos simultáneos de la misma compra: el otro ganó (y pudo llevarse la última unidad); se responde con ese pedido
        if (clavePedido) {
            const previo = await pedidoYaCreado(clavePedido, DocumentoID).catch(() => null);
            if (previo) return responderYaCreado(res, previo);
        }
        return responderError(res, error, 'Error al crear venta');
    }
};


// 🆕 ACTUALIZAR ESTADO DE VENTA (devuelve el stock si se cancela una venta pendiente; seguro ante clics repetidos)
exports.updateEstadoVenta = async (req, res) => {
    const { EstadoID } = req.body;
    const ventaId = req.params.id;
    if (!EstadoID) return res.status(400).json({ message: 'EstadoID es requerido' });
    const nota = typeof req.body.nota === 'string' ? req.body.nota.trim() : '';
    if (nota.length > 300) return res.status(400).json({ message: 'La nota no puede superar 300 caracteres' });
    let fechaEstimada = null;
    if (req.body.fechaEstimadaEntrega) {
        fechaEstimada = new Date(String(req.body.fechaEstimadaEntrega).length === 10 ? req.body.fechaEstimadaEntrega + 'T12:00:00' : req.body.fechaEstimadaEntrega);
        if (Number.isNaN(fechaEstimada.getTime())) return res.status(400).json({ message: 'La fecha estimada de entrega no es válida' });
        if (fechaEstimada < new Date(Date.now() - 864e5)) return res.status(400).json({ message: 'La fecha estimada de entrega no puede ser pasada' });
    }

    const estadoNuevo = parseInt(EstadoID);
    if (!Number.isInteger(estadoNuevo)) return res.status(400).json({ message: 'Estado de venta no válido' });
    const estadoDestino = await Estado.findByPk(estadoNuevo);
    if (!estadoDestino || estadoDestino.Tipo !== 'venta') {
        return res.status(400).json({ message: 'Estado de venta no válido' });
    }

    const t = await sequelize.transaction();
    try {
        // Se bloquea la fila de la venta: peticiones simultáneas sobre la misma venta se ejecutan de a una
        const venta = await Venta.findByPk(ventaId, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }

        const estadoAnterior = venta.EstadoID;
        if (estadoAnterior === estadoNuevo) {
            await t.rollback();
            return res.json({ message: 'La venta ya se encuentra en ese estado', venta, stockDevuelto: false });
        }
        // Una venta cancelada ya liberó su stock: reactivarla dejaría el inventario descuadrado
        if (estadoAnterior === ESTADO_VENTA.CANCELADA) {
            await t.rollback();
            return res.status(400).json({ message: 'La venta está cancelada y no puede cambiar de estado' });
        }
        // Solo se avanza por el camino normal (Pendiente → Pagada → En Producción → Lista → Entregada) o se cancela
        if (!(TRANSICIONES_VENTA[estadoAnterior] || []).includes(estadoNuevo)) {
            await t.rollback();
            const estadoActual = await Estado.findByPk(estadoAnterior);
            const message = estadoAnterior === ESTADO_VENTA.ENTREGADA
                ? 'El pedido ya fue entregado y no puede cambiar de estado.'
                : `No se puede pasar el pedido de "${estadoActual?.Nombre || estadoAnterior}" a "${estadoDestino.Nombre}". Sigue el orden: Pendiente, Pagada, En Producción, Lista para Entrega y Entregada.`;
            return res.status(400).json({ message, mensaje: message });
        }

        // El cliente solo cancela mientras el pedido sigue pendiente. Se comprueba aquí, con la fila bloqueada:
        // si el administrador lo marcó como pagado en ese mismo instante, la cancelación ya no procede.
        if (req.usuario && !esAdmin(req) && estadoAnterior !== ESTADO_VENTA.PENDIENTE) {
            await t.rollback();
            const message = 'Solo puedes cancelar pedidos que aún estén pendientes. Contáctanos si ya está en proceso.';
            return res.status(400).json({ message, mensaje: message });
        }

        // El panel manda la huella del comprobante que revisó: si el cliente lo cambió mientras tanto, no se aprueba a ciegas
        if (estadoNuevo === ESTADO_VENTA.PAGADA && req.body.ComprobanteHash && venta.ComprobanteHash
            && String(req.body.ComprobanteHash) !== venta.ComprobanteHash) {
            await t.rollback();
            const message = 'El cliente subió otro comprobante mientras lo revisabas. Vuelve a abrirlo y revisa el nuevo antes de aprobar.';
            return res.status(409).json({ message, mensaje: message });
        }

        log(`Cambio de estado de venta #${ventaId}: ${estadoAnterior} -> ${estadoNuevo}`);

        const cancela = estadoNuevo === ESTADO_VENTA.CANCELADA;
        // Pendiente y Pagada todavía no entraron a producción: las prendas siguen en bodega y el stock vuelve.
        // Desde En Producción ya se trabajó sobre ellas, así que el stock no se repone.
        const devuelveStock = cancela && [ESTADO_VENTA.PENDIENTE, ESTADO_VENTA.PAGADA].includes(estadoAnterior);
        if (devuelveStock) {
            const detalles = await DetalleVenta.findAll({ where: { VentaID: ventaId }, transaction: t });
            await inventario.devolver(detalles, t);
        }
        // Un pedido que ya se pagó y se cancela deja un reembolso por hacer
        const reembolsoPendiente = cancela && [ESTADO_VENTA.PAGADA, ESTADO_VENTA.EN_PRODUCCION, ESTADO_VENTA.LISTA_ENTREGA].includes(estadoAnterior);
        // Pendiente con un comprobante que nadie alcanzó a revisar: puede que el cliente sí haya transferido
        const pagoPorVerificar = cancela && estadoAnterior === ESTADO_VENTA.PENDIENTE && venta.MetodoPago === 'transferencia'
            && tieneComprobante(venta) && !venta.ComprobanteMotivoRechazo;

        await venta.update({
            EstadoID: estadoNuevo,
            ...(fechaEstimada ? { FechaEstimadaEntrega: fechaEstimada } : {}),
            ...(reembolsoPendiente ? { ReembolsoPendiente: true } : {}),
        }, { transaction: t });
        const porCliente = !esAdmin(req);
        const notaFinal = [nota || (porCliente ? 'Cancelado por el cliente' : null), reembolsoPendiente ? 'Reembolso pendiente: el pedido ya estaba pagado' : null,
            pagoPorVerificar ? 'Tenía un comprobante sin revisar: verificar si hubo pago' : null].filter(Boolean).join(' · ') || null;
        await historial.registrar({ tipo: 'venta', refId: venta.VentaID, estadoId: estadoNuevo, nota: notaFinal, documentoId: req.usuario?.id }, t);
        await t.commit();
        if (reembolsoPendiente) notificaciones.reembolsoPendiente(venta.VentaID);
        if (pagoPorVerificar) notificaciones.pagoPorVerificar(venta.VentaID);
        notificaciones.pedidoEstado(venta.VentaID, nota || null); // correo y aviso al cliente con el nuevo estado
        if (porCliente && estadoNuevo === ESTADO_VENTA.CANCELADA) notificaciones.pedidoCanceladoPorCliente(venta.VentaID);
        return res.json({ message: 'Estado actualizado exitosamente', venta, stockDevuelto: devuelveStock, reembolsoPendiente, pagoPorVerificar });
    } catch (error) {
        await t.rollback();
        return responderError(res, error, 'Error al actualizar estado');
    }
};

// MARCAR EL REEMBOLSO COMO REALIZADO: pedido pagado que se canceló (ReembolsoPendiente) o pedido cancelado con un
// comprobante sin revisar ("pago por verificar", utils/pagoPorVerificar) cuyo pago sí llegó y se devolvió.
exports.marcarReembolsado = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const venta = await Venta.findByPk(req.params.id, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }
        const porVerificar = esPagoPorVerificar(venta, tieneComprobante(venta));
        if (!venta.ReembolsoPendiente && !porVerificar) {
            await t.rollback();
            return res.status(400).json({ message: 'Este pedido no tiene un reembolso pendiente ni un pago por verificar' });
        }
        await venta.update({ ReembolsoPendiente: false, ReembolsoRealizadoEn: new Date() }, { transaction: t });
        const nota = porVerificar ? 'Reembolso realizado: el pago del comprobante sin revisar sí llegó y se devolvió' : 'Reembolso realizado';
        await historial.registrar({ tipo: 'venta', refId: venta.VentaID, estadoId: venta.EstadoID, nota, documentoId: req.usuario?.id }, t);
        await t.commit();
        return res.json({ message: 'Reembolso marcado como realizado', venta });
    } catch (error) {
        await t.rollback();
        return responderError(res, error, 'Error al marcar el reembolso');
    }
};

// ACTUALIZAR VENTA COMPLETA (con detalles)
exports.updateVenta = async (req, res) => {
    const { EstadoID, detalles } = req.body; // Subtotal y Total del cuerpo se ignoran: los calcula el servidor
    const ventaId = req.params.id;

    // Si solo se actualiza el estado: misma lógica (y devolución de stock) que PATCH /:id/estado
    if (EstadoID && !detalles) return exports.updateEstadoVenta(req, res);

    const t = await sequelize.transaction();
    try {
        const venta = await Venta.findByPk(ventaId, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }
        if (venta.EstadoID === ESTADO_VENTA.CANCELADA) {
            await t.rollback();
            return res.status(400).json({ message: 'No se puede editar una venta cancelada' });
        }
        // Productos y precios solo se editan mientras el pedido está pendiente; después es historial
        if (detalles && detalles.length > 0 && venta.EstadoID !== ESTADO_VENTA.PENDIENTE) {
            await t.rollback();
            const message = 'Solo se pueden editar los productos de un pedido mientras está pendiente.';
            return res.status(400).json({ message, mensaje: message });
        }
        // Con detalles el estado no se cambia por aquí (para eso está el cambio de estado, que valida el orden)
        if (EstadoID && Number(EstadoID) !== venta.EstadoID) {
            await t.rollback();
            const message = 'Para cambiar el estado usa la opción "Cambiar estado" del pedido.';
            return res.status(400).json({ message, mensaje: message });
        }

        if (detalles && detalles.length > 0) {
            // Devuelve lo de los detalles antiguos y descuenta lo nuevo, todo en la misma transacción:
            // si no alcanza el stock se deshace todo sin dejar nada a medias
            const antiguos = await DetalleVenta.findAll({ where: { VentaID: ventaId }, transaction: t });
            await inventario.devolver(antiguos, t);
            await inventario.reservar(detalles, t);

            await DetalleVenta.destroy({ where: { VentaID: ventaId }, transaction: t });
            for (const item of detalles) {
                await DetalleVenta.create({
                    VentaID: ventaId,
                    ProductoID: item.ProductoID,
                    Cantidad: item.Cantidad,
                    PrecioUnitario: item.PrecioUnitario,
                    ColorID: item.ColorID,
                    TallaID: item.TallaID,
                    InventarioID: item.InventarioID || null
                }, { transaction: t });
            }
            // Totales calculados aquí con las líneas nuevas; el costo de envío del pedido se conserva
            const subtotal = detalles.reduce((s, d) => s + Number(d.Cantidad) * Number(d.PrecioUnitario), 0);
            await venta.update({
                Subtotal: subtotal,
                Total: subtotal + (Number(venta.CostoEnvio) || 0),
                EstadoID: EstadoID || venta.EstadoID
            }, { transaction: t });
        }

        await t.commit();
        return res.json({ message: 'Venta actualizada exitosamente', venta });
    } catch (error) {
        await t.rollback();
        return responderError(res, error, 'Error al actualizar venta');
    }
};

// El administrador rechaza el comprobante de transferencia con un motivo; el pedido sigue pendiente y el cliente puede subir otro.
// Con la fila bloqueada: no se cruza con una subida, un pago o la cancelación automática del mismo pedido.
// Si el panel envía FechaTransferencia (la del comprobante que revisó) y ya no coincide con la actual -> 409.
exports.rechazarComprobante = async (req, res) => {
    const motivo = typeof req.body.motivo === 'string' ? req.body.motivo.trim() : '';
    if (motivo.length < 5 || motivo.length > 300) return res.status(400).json({ message: 'Escribe el motivo del rechazo (entre 5 y 300 caracteres)' });
    const revisado = req.body.FechaTransferencia ? new Date(req.body.FechaTransferencia) : null;
    const t = await sequelize.transaction();
    try {
        const venta = await Venta.findByPk(req.params.id, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }
        // También sirve para cerrar un "pago por verificar" (pedido ya cancelado): no hubo pago o el comprobante no es válido
        const porVerificar = esPagoPorVerificar(venta, tieneComprobante(venta));
        if (!porVerificar && (venta.EstadoID !== ESTADO_VENTA.PENDIENTE || venta.MetodoPago !== 'transferencia' || !tieneComprobante(venta))) {
            await t.rollback();
            return res.status(400).json({ message: 'Solo se puede rechazar el comprobante de un pedido pendiente pagado por transferencia, o el de un pedido cancelado con el pago por verificar' });
        }
        // Se compara al segundo (la columna DATETIME no guarda milisegundos)
        const segundo = (f) => Math.floor(new Date(f).getTime() / 1000);
        if (revisado && !Number.isNaN(revisado.getTime()) && (!venta.FechaTransferencia || segundo(revisado) !== segundo(venta.FechaTransferencia))) {
            await t.rollback();
            const message = 'El cliente subió otro comprobante mientras lo revisabas. Vuelve a abrir el pedido y revisa el nuevo.';
            return res.status(409).json({ message, mensaje: message });
        }
        if (porVerificar) {
            // Pedido ya cancelado: solo queda constancia (no hay plazo que reiniciar ni se pide al cliente otro comprobante)
            await venta.update({ ComprobanteMotivoRechazo: motivo, ComprobanteFechaRechazo: new Date() }, { transaction: t });
            await historial.registrar({ tipo: 'venta', refId: venta.VentaID, estadoId: venta.EstadoID, nota: `Pago por verificar cerrado: no hubo pago o el comprobante no es válido (${motivo})`, documentoId: req.usuario?.id }, t);
            await t.commit();
            return res.json({ message: 'Pago por verificar cerrado: se registró que no hubo pago', venta, pagoPorVerificarCerrado: true });
        }
        // La fecha del rechazo reinicia el plazo de pago (PLAZO_PAGO_HORAS desde aquí) y habilita de nuevo el aviso previo
        await venta.update({ ComprobanteMotivoRechazo: motivo, ComprobanteFechaRechazo: new Date(), AvisoVencimiento: false }, { transaction: t });
        await historial.registrar({ tipo: 'venta', refId: venta.VentaID, estadoId: venta.EstadoID, nota: `Comprobante rechazado: ${motivo}`, documentoId: req.usuario?.id }, t);
        await t.commit();
        notificaciones.comprobanteRechazado(venta.VentaID, motivo);
        return res.json({ message: 'Comprobante rechazado; se avisó al cliente', venta });
    } catch (error) {
        await t.rollback().catch(() => {});
        return responderError(res, error, 'Error al rechazar el comprobante');
    }
};

// El cliente (o el administrador) sube o reemplaza el comprobante de un pedido pendiente (con la fila bloqueada)
exports.subirComprobante = async (req, res) => {
    const { comprobanteTransferencia, fechaTransferencia } = req.body;
    const errorComprobante = errorDeComprobante(comprobanteTransferencia);
    if (errorComprobante) return res.status(400).json({ message: errorComprobante });
    const t = await sequelize.transaction();
    try {
        const venta = await Venta.findByPk(req.params.id, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }
        if (venta.EstadoID !== ESTADO_VENTA.PENDIENTE) { await t.rollback(); return res.status(400).json({ message: 'Solo se puede subir el comprobante de un pedido pendiente' }); }
        if (venta.MetodoPago && venta.MetodoPago !== 'transferencia') { await t.rollback(); return res.status(400).json({ message: 'Este pedido no se paga por transferencia' }); }
        await venta.update({
            MetodoPago: 'transferencia', ComprobanteTransferencia: comprobanteTransferencia.trim(),
            ComprobanteHash: huellaComprobante(comprobanteTransferencia),
            FechaTransferencia: fechaTransferencia ? new Date(fechaTransferencia) : new Date(), ComprobanteMotivoRechazo: null, ComprobanteFechaRechazo: null,
        }, { transaction: t });
        await historial.registrar({ tipo: 'venta', refId: venta.VentaID, estadoId: venta.EstadoID, nota: 'Comprobante de pago recibido', documentoId: req.usuario?.id }, t);
        await t.commit();
        notificaciones.comprobanteSubido(venta.VentaID);
        return res.json({ message: 'Comprobante recibido. Lo revisaremos pronto.', venta: { VentaID: venta.VentaID } });
    } catch (error) {
        await t.rollback().catch(() => {});
        return responderError(res, error, 'Error al subir el comprobante');
    }
};

exports.historial = async (req, res) => {
    try { return res.json(await historial.listar('venta', req.params.id)); }
    catch (error) { return responderError(res, error, 'Error al consultar el historial'); }
};

// Eliminar una venta (con devolución de stock si estaba pendiente)
exports.deleteVenta = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const venta = await Venta.findByPk(req.params.id, { attributes: sinComprobante(), transaction: t, lock: t.LOCK.UPDATE });
        if (!venta) { await t.rollback(); return res.status(404).json({ message: 'Venta no encontrada' }); }

        // Un pedido pagado, en producción o entregado es historial contable: no se borra, se cancela
        if (venta.EstadoID !== ESTADO_VENTA.PENDIENTE && venta.EstadoID !== ESTADO_VENTA.CANCELADA) {
            await t.rollback();
            const message = 'No se puede eliminar un pedido ya pagado, en producción o entregado porque es historial. Si fue un error, cancélalo.';
            return res.status(400).json({ message, mensaje: message });
        }

        // Cancelado con el dinero aún sin devolver: borrarlo haría desaparecer el reembolso pendiente
        if (venta.ReembolsoPendiente) {
            await t.rollback();
            const message = 'No se puede eliminar: este pedido tiene un reembolso pendiente. Márcalo como reembolsado antes de eliminarlo.';
            return res.status(400).json({ message, mensaje: message });
        }

        // Cancelado con un comprobante sin revisar: puede haber un pago sin devolver (la fila se leyó con TieneComprobante, sin el base64)
        if (esPagoPorVerificar(venta, tieneComprobante(venta))) {
            await t.rollback();
            const message = 'No se puede eliminar: este pedido tiene un pago por verificar (se canceló con un comprobante sin revisar). '
                + 'Márcalo como reembolsado si el pago llegó y se devolvió, o registra que no hubo pago, antes de eliminarlo.';
            return res.status(400).json({ message, mensaje: message });
        }

        const devuelve = venta.EstadoID === ESTADO_VENTA.PENDIENTE;
        const detalles = await DetalleVenta.findAll({ where: { VentaID: venta.VentaID }, transaction: t });
        if (devuelve) await inventario.devolver(detalles, t);

        await DetalleVenta.destroy({ where: { VentaID: venta.VentaID }, transaction: t });
        await venta.destroy({ transaction: t });

        await t.commit();
        return res.json({ message: 'Venta eliminada exitosamente', stockDevuelto: devuelve });
    } catch (error) {
        await t.rollback();
        return responderError(res, error, 'Error al eliminar venta');
    }
};

// Dashboard (sin cambios)
exports.getDashboardData = async (req, res) => {
    try {
        const { mes, productoId } = req.query;
        // NOTA: el filtro tecnicaId se elimina porque DetalleVenta
        // no tiene asociación con Tecnica en tu modelo actual.

        // ── Construir WHERE para Venta (filtro de mes) ──
        // Los pedidos cancelados no son ventas: no cuentan en "más vendidos" ni en "ventas por mes".
        // Las fechas se guardan en UTC: se convierten a la hora local antes de sacar mes y año, para que una venta de las
        // 8 p. m. del último día del mes no cuente en el mes siguiente (ZONA_HORARIA, por defecto Colombia: -05:00)
        const zona = /^[+-]\d{2}:\d{2}$/.test(process.env.ZONA_HORARIA || '') ? process.env.ZONA_HORARIA : '-05:00';
        const local = (col) => sequelize.fn('CONVERT_TZ', sequelize.col(col), '+00:00', zona);
        const anio = parseInt(new Date(Date.now() + parseInt(zona, 10) * 3600 * 1000).toISOString().slice(0, 4), 10);
        // Sin mes se muestra todo el año en curso (antes mezclaba enero de años distintos)
        let whereVenta = { [Op.and]: [
            { EstadoID: { [Op.ne]: ESTADO_VENTA.CANCELADA } },
            sequelize.where(sequelize.fn('YEAR', local('venta.FechaVenta')), anio),
        ] };
        if (mes) {
            const mesNum = parseInt(mes, 10);
            if (!Number.isInteger(mesNum) || mesNum < 1 || mesNum > 12) {
                return res.status(400).json({ message: 'El mes debe ser un número entre 1 y 12' });
            }
            whereVenta = {
                [Op.and]: [
                    { EstadoID: { [Op.ne]: ESTADO_VENTA.CANCELADA } },
                    sequelize.where(sequelize.fn('MONTH', local('venta.FechaVenta')), mesNum),
                    sequelize.where(sequelize.fn('YEAR', local('venta.FechaVenta')), anio)
                ]
            };
        }

        // ── Construir WHERE para DetalleVenta (filtro de producto) ──
        let whereDetalle = {};
        if (productoId) {
            whereDetalle.ProductoID = parseInt(productoId);
        }

        // ── 1. Ventas por mes (agrupado por mes) ──
        const ventasPorMes = await DetalleVenta.findAll({
            attributes: [
                [sequelize.fn('MONTH', local('venta.FechaVenta')), 'mes'],
                // Pedidos, no líneas: un pedido con 3 productos cuenta una vez
                [sequelize.fn('COUNT', sequelize.fn('DISTINCT', sequelize.col('DetalleVenta.VentaID'))), 'ventas']
            ],
            include: [
                {
                    model: Venta,
                    as: 'venta',
                    attributes: [],
                    where: whereVenta
                }
            ],
            where: whereDetalle,
            group: [sequelize.fn('MONTH', local('venta.FechaVenta'))],
            order: [[sequelize.fn('MONTH', local('venta.FechaVenta')), 'ASC']],
            raw: true
        });

        // ── 2. Productos más vendidos (por producto, top 10) ──
        const productosMasVendidos = await DetalleVenta.findAll({
            attributes: [
                'ProductoID',
                [sequelize.fn('SUM', sequelize.col('DetalleVenta.Cantidad')), 'cantidad']
            ],
            include: [
                {
                    model: Venta,
                    as: 'venta',
                    attributes: [],
                    where: whereVenta
                },
                {
                    model: Producto,
                    as: 'producto',
                    attributes: ['Nombre']
                }
            ],
            where: whereDetalle,
            group: ['DetalleVenta.ProductoID', 'producto.ProductoID', 'producto.Nombre'],
            order: [[sequelize.fn('SUM', sequelize.col('DetalleVenta.Cantidad')), 'DESC']],
            limit: 10,
            raw: true
        });

        // ── 3. Insumos más utilizados: viene de DetalleCompra (tipo 'insumo') ──
        // DetalleVenta no tiene relación con insumos directamente,
        // así que consultamos DetalleCompra agrupado por mes.
        const insumosUtilizados = await DetalleCompra.findAll({
            attributes: [
                [sequelize.fn('MONTH', local('compra.FechaCompra')), 'mes'],
                [sequelize.fn('SUM', sequelize.col('DetalleCompra.Cantidad')), 'cantidad']
            ],
            include: [
                {
                    model: Compra,
                    as: 'compra',
                    attributes: [],
                    where: {
                        [Op.and]: [
                            ...(mes ? [sequelize.where(sequelize.fn('MONTH', local('compra.FechaCompra')), parseInt(mes))] : []),
                            sequelize.where(sequelize.fn('YEAR', local('compra.FechaCompra')), anio)
                        ]
                    }
                }
            ],
            where: { TipoSeleccion: 'insumo' },
            group: [sequelize.fn('MONTH', local('compra.FechaCompra'))],
            order: [[sequelize.fn('MONTH', local('compra.FechaCompra')), 'ASC']],
            raw: true
        });

        // ── Formatear respuestas ──
        const mesesNombres = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

        const ventasFormateadas = ventasPorMes.map(item => ({
            mes: mesesNombres[item.mes - 1],
            ventas: parseInt(item.ventas) || 0
        }));

        const productosFormateados = productosMasVendidos.map(item => ({
            mes: item['producto.Nombre'] || `Producto ${item.ProductoID}`,
            cantidad: parseInt(item.cantidad) || 0
        }));

        const insumosFormateados = insumosUtilizados.map(item => ({
            mes: mesesNombres[item.mes - 1],
            cantidad: parseInt(item.cantidad) || 0
        }));

        res.json({
            estado: true,
            mensaje: 'Datos del dashboard obtenidos exitosamente',
            datos: {
                ventasPorTecnicas: ventasFormateadas,   // ahora son ventas por mes
                productosMasVendidos: productosFormateados,
                insumosUtilizados: insumosFormateados
            }
        });

    } catch (error) {
        console.error('Error al obtener datos del dashboard:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al obtener datos del dashboard',
            error: error.message
        });
    }
};