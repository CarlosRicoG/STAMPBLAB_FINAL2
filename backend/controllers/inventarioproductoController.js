const { sequelize, InventarioProducto, Producto, Color, Talla, Insumo } = require('../models');
const { ESTADO_VENTA } = require('../config/estados');

// Obtener todas las variantes (inventario)
exports.getAllInventario = async (req, res) => {
    try {
        const inventario = await InventarioProducto.findAll({
            include: [
                {
                    model: Producto,
                    as: 'producto',
                    attributes: ['ProductoID', 'Nombre', 'Descripcion', 'PrecioBase']
                },
                {
                    model: Color,
                    as: 'color',
                    attributes: ['ColorID', 'Nombre']
                },
                {
                    model: Talla,
                    as: 'talla',
                    attributes: ['TallaID', 'Nombre', 'Precio']
                },
                {
                    model: Insumo,
                    as: 'tela',
                    attributes: ['InsumoID', 'Nombre', 'PrecioTela'],
                    required: false 
                }
            ]
        });

        res.json({
            estado: true,
            mensaje: 'Inventario obtenido exitosamente',
            datos: inventario
        });
    } catch (error) {
        console.error('Error al obtener inventario:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al obtener inventario',
            error: error.message
        });
    }
};

// Obtener variantes de un producto específico
exports.getInventarioByProducto = async (req, res) => {
    try {
        const { productoId } = req.params;

        const inventario = await InventarioProducto.findAll({
            where: { ProductoID: productoId },
            include: [
                {
                    model: Color,
                    as: 'color',
                    attributes: ['ColorID', 'Nombre']
                },
                {
                    model: Talla,
                    as: 'talla',
                    attributes: ['TallaID', 'Nombre', 'Precio']
                },
                {
                    model: Insumo,
                    as: 'tela',
                    attributes: ['InsumoID', 'Nombre', 'PrecioTela'],
                    required: false // LEFT JOIN para que funcione aunque no tenga tela
                }
            ]
        });

        res.json({
            estado: true,
            mensaje: 'Variantes obtenidas exitosamente',
            datos: inventario
        });
    } catch (error) {
        console.error('Error al obtener variantes:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al obtener variantes',
            error: error.message
        });
    }
};

// Obtener una variante por ID
exports.getInventarioById = async (req, res) => {
    try {
        const inventario = await InventarioProducto.findByPk(req.params.id, {
            include: [
                { 
                    model: Producto, 
                    as: 'producto',
                    attributes: ['ProductoID', 'Nombre', 'PrecioBase']
                },
                { 
                    model: Color, 
                    as: 'color',
                    attributes: ['ColorID', 'Nombre']
                },
                { 
                    model: Talla, 
                    as: 'talla',
                    attributes: ['TallaID', 'Nombre', 'Precio']
                },
                {
                    model: Insumo,
                    as: 'tela',
                    attributes: ['InsumoID', 'Nombre', 'PrecioTela'],
                    required: false
                }
            ]
        });

        if (!inventario) {
            return res.status(404).json({
                estado: false,
                mensaje: 'Variante no encontrada'
            });
        }

        res.json({
            estado: true,
            mensaje: 'Variante obtenida exitosamente',
            datos: inventario
        });
    } catch (error) {
        res.status(500).json({
            estado: false,
            mensaje: 'Error al obtener variante',
            error: error.message
        });
    }
};

// El stock solo puede ser un entero >= 0 (nunca negativo ni texto)
const stockValido = (v) => v !== '' && v !== null && Number.isInteger(Number(v)) && Number(v) >= 0;

// Si viene TelaID debe ser un insumo existente de Tipo 'Tela'. Devuelve un mensaje de error o null.
async function validarTela(TelaID, transaction) {
    if (!TelaID) return null;
    const tela = await Insumo.findByPk(TelaID, transaction ? { transaction } : undefined);
    if (!tela) return 'La tela indicada no existe';
    if (String(tela.Tipo).toLowerCase() !== 'tela') return 'El insumo indicado no es de tipo Tela';
    return null;
}

// Crear una nueva variante
exports.createInventario = async (req, res) => {
    try {
        const { ProductoID, ColorID, TallaID, TelaID, Stock, Estado } = req.body;

        // Validaciones
        if (!ProductoID || !ColorID || !TallaID) {
            return res.status(400).json({
                estado: false,
                mensaje: 'ProductoID, ColorID y TallaID son obligatorios'
            });
        }

        if (Stock !== undefined && !stockValido(Stock)) {
            return res.status(400).json({
                estado: false,
                mensaje: 'El stock debe ser un número entero igual o mayor que 0'
            });
        }

        const errorTela = await validarTela(TelaID);
        if (errorTela) return res.status(400).json({ estado: false, mensaje: errorTela });

        // Validar que no exista ya esa combinación (incluyendo tela)
        const existe = await InventarioProducto.findOne({
            where: {
                ProductoID,
                ColorID,
                TallaID,
                TelaID: TelaID || null
            }
        });

        if (existe) {
            return res.status(400).json({
                estado: false,
                mensaje: 'Ya existe una variante con esa combinación de color, talla y tela'
            });
        }

        const nuevoInventario = await InventarioProducto.create({
            ProductoID: parseInt(ProductoID),
            ColorID: parseInt(ColorID),
            TallaID: parseInt(TallaID),
            TelaID: TelaID ? parseInt(TelaID) : null,
            Stock: Stock !== undefined ? parseInt(Stock) : 0,
            Estado: Estado !== undefined ? (Estado ? 1 : 0) : 1
        });

        // Obtener la variante completa con relaciones
        const varianteCompleta = await InventarioProducto.findByPk(nuevoInventario.InventarioID, {
            include: [
                { model: Color, as: 'color', attributes: ['ColorID', 'Nombre'] },
                { model: Talla, as: 'talla', attributes: ['TallaID', 'Nombre', 'Precio'] },
                { model: Insumo, as: 'tela', attributes: ['InsumoID', 'Nombre', 'PrecioTela'], required: false }
            ]
        });

        res.status(201).json({
            estado: true,
            mensaje: 'Variante creada exitosamente',
            datos: varianteCompleta
        });
    } catch (error) {
        console.error('Error al crear variante:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al crear variante',
            error: error.message
        });
    }
};

// Actualizar una variante
exports.updateInventario = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { Stock, StockAnterior, TelaID, Estado } = req.body;

        // Se bloquea la fila: el Stock se escribe en valor absoluto y no debe pisar una venta simultánea
        const inventario = await InventarioProducto.findByPk(req.params.id, { transaction: t, lock: t.LOCK?.UPDATE });

        if (!inventario) {
            await t.rollback();
            return res.status(404).json({
                estado: false,
                mensaje: 'Variante no encontrada'
            });
        }

        // Preparar datos de actualización
        if (Stock !== undefined && !stockValido(Stock)) {
            await t.rollback();
            return res.status(400).json({
                estado: false,
                mensaje: 'El stock debe ser un número entero igual o mayor que 0'
            });
        }
        if (TelaID !== undefined) {
            const errorTela = await validarTela(TelaID, t);
            if (errorTela) {
                await t.rollback();
                return res.status(400).json({ estado: false, mensaje: errorTela });
            }
        }
        // StockAnterior = lo que el formulario mostraba al abrirse (opcional). Si nadie tocó el campo, el stock no se escribe;
        // si lo cambiaron pero hubo ventas o compras mientras tanto, se avisa en vez de borrarlas.
        const conAnterior = Stock !== undefined && stockValido(StockAnterior ?? '');
        const sinTocar = conAnterior && Number(Stock) === Number(StockAnterior);
        if (conAnterior && !sinTocar && Number(StockAnterior) !== Number(inventario.Stock)) {
            const actual = Number(inventario.Stock);
            await t.rollback();
            return res.status(409).json({
                estado: false, StockActual: actual,
                mensaje: `el stock cambió mientras editabas (ahora hay ${actual}). Revisa la cantidad y guarda de nuevo`
            });
        }
        const updateData = {};
        if (Stock !== undefined && !sinTocar) updateData.Stock = parseInt(Stock);
        if (TelaID !== undefined) updateData.TelaID = TelaID ? parseInt(TelaID) : null;
        if (Estado !== undefined) updateData.Estado = Estado ? 1 : 0;

        await inventario.update(updateData, { transaction: t });
        await t.commit();

        // Obtener la variante actualizada con relaciones
        const varianteActualizada = await InventarioProducto.findByPk(inventario.InventarioID, {
            include: [
                { model: Color, as: 'color', attributes: ['ColorID', 'Nombre'] },
                { model: Talla, as: 'talla', attributes: ['TallaID', 'Nombre', 'Precio'] },
                { model: Insumo, as: 'tela', attributes: ['InsumoID', 'Nombre', 'PrecioTela'], required: false }
            ]
        });

        res.json({
            estado: true,
            mensaje: 'Variante actualizada exitosamente',
            datos: varianteActualizada
        });
    } catch (error) {
        await t.rollback().catch(() => {});
        console.error('Error al actualizar variante:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al actualizar variante',
            error: error.message
        });
    }
};

// Eliminar una variante
exports.deleteInventario = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        // Se bloquea la fila para que no entre una venta de esta variante mientras se decide el borrado
        const inventario = await InventarioProducto.findByPk(req.params.id, { transaction: t, lock: t.LOCK?.UPDATE });

        if (!inventario) {
            await t.rollback();
            return res.status(404).json({
                estado: false,
                mensaje: 'Variante no encontrada'
            });
        }

        // Un pedido Pendiente o Pagado tiene stock descontado de esta variante: si se borra, al cancelarlo no habría a dónde
        // devolverlo. Una sola consulta filtrada (estado + variante, con índice en detalleventa.InventarioID).
        const { DetalleVenta, Venta } = require('../models');
        if (DetalleVenta && Venta?.count) {
            const activos = await Venta.count({
                where: { EstadoID: [ESTADO_VENTA.PENDIENTE, ESTADO_VENTA.PAGADA] },
                include: [{ model: DetalleVenta, as: 'detalles', where: { InventarioID: inventario.InventarioID }, attributes: [], required: true }],
                distinct: true, col: 'VentaID', transaction: t,
            });
            if (activos > 0) {
                await t.rollback();
                return res.status(400).json({
                    estado: false,
                    mensaje: `No se puede eliminar: hay ${activos} pedido(s) pendiente(s) o pagado(s) con stock de esta variante.`
                });
            }
        }

        await inventario.destroy({ transaction: t });
        await t.commit();

        res.json({
            estado: true,
            mensaje: 'Variante eliminada exitosamente'
        });
    } catch (error) {
        await t.rollback().catch(() => {});
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(409).json({
                estado: false,
                mensaje: 'No se puede eliminar: la variante está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
        console.error('Error al eliminar variante:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al eliminar variante',
            error: error.message
        });
    }
};