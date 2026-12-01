// Obtener todos los productos con sus variantes
const { aUrlPublica, normalizar, borrarSiEsLocal } = require('../utils/imagenes');
const { Producto, InventarioProducto, Color, Talla, Insumo } = require('../models');
const { Op } = require('sequelize');   

const PRECIO_MAX = 99999999.99; // columna DECIMAL(10,2)
const errorPrecio = (n) => (isNaN(n) || n < 0 ? 'El precio base debe ser un número mayor o igual a 0'
    : n > PRECIO_MAX ? 'El precio base no puede superar 99.999.999,99' : null);

exports.getAllProductos = async (req, res) => {
    try {
        // ── Parámetros de paginación y búsqueda ──
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = req.query.limit || req.query.page
            ? Math.min(1000, Math.max(1, parseInt(req.query.limit) || 10)) // tope 1000 por consulta
            : 100000; // sin page/limit: devuelve todo
        const search = (req.query.search || "").trim();
        const offset = (page - 1) * limit;

        // ── Filtro WHERE dinámico ──
        const where = search
            ? {
                [Op.or]: [
                    { Nombre: { [Op.like]: `%${search}%` } },
                    { Descripcion: { [Op.like]: `%${search}%` } }
                ]
            }
            : {};

        // ── Consulta con paginación ──
        const { count, rows } = await Producto.findAndCountAll({
            where,
            include: [
                {
                    model: InventarioProducto,
                    as: 'inventario',
                    include: [
                        { model: Color, as: 'color', attributes: ['ColorID', 'Nombre'] },
                        { model: Talla, as: 'talla', attributes: ['TallaID', 'Nombre', 'Precio'] },
                        { model: Insumo, as: 'tela', attributes: ['InsumoID', 'Nombre', 'PrecioTela'], where: { Tipo: 'Tela' }, required: false }
                    ]
                }
            ],
            limit,
            offset,
            distinct: true   // necesario para que count sea correcto con includes
        });

        res.json({
            estado: true,
            mensaje: 'Productos obtenidos exitosamente',
            datos: rows,
            total: count,
            pagina: page,
            totalPaginas: Math.ceil(count / limit),
            limit
        });
    } catch (error) {
        console.error('Error al obtener productos:', error);
        res.status(500).json({ estado: false, mensaje: 'Error al obtener productos', error: error.message });
    }
};


// Crear un nuevo producto
exports.createProducto = async (req, res) => {
    try {
        const { Nombre, Descripcion, PrecioBase, ImagenProducto } = req.body;

        // Validación
        if (typeof Nombre !== 'string' || !Nombre.trim()) {
            return res.status(400).json({
                estado: false,
                mensaje: 'El nombre del producto es obligatorio'
            });
        }
        if (Descripcion !== undefined && Descripcion !== null && typeof Descripcion !== 'string') {
            return res.status(400).json({ estado: false, mensaje: 'La descripción debe ser texto' });
        }

        if (PrecioBase === undefined || PrecioBase === null) {
            return res.status(400).json({
                estado: false,
                mensaje: 'El precio base del producto es obligatorio'
            });
        }

        const precioBaseNum = parseFloat(PrecioBase);
        const msgPrecio = errorPrecio(precioBaseNum);
        if (msgPrecio) {
            return res.status(400).json({ estado: false, mensaje: msgPrecio });
        }

        const nuevoProducto = await Producto.create({
            Nombre: Nombre.trim(),
            Descripcion: Descripcion ? Descripcion.trim() : null,
            PrecioBase: precioBaseNum,
            ImagenProducto: normalizar(ImagenProducto, 'productos') || null
        });

        res.status(201).json({
            estado: true,
            mensaje: 'Producto creado exitosamente',
            datos: nuevoProducto
        });
    } catch (error) {
        if (error.status === 400) {
            return res.status(400).json({ estado: false, mensaje: error.message, message: error.message });
        }
        console.error('Error al crear producto:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al crear producto',
            error: error.message
        });
    }
};

// Actualizar un producto
exports.updateProducto = async (req, res) => {
    try {
        const { Nombre, Descripcion, PrecioBase, ImagenProducto } = req.body;

        const producto = await Producto.findByPk(req.params.id);

        if (!producto) {
            return res.status(404).json({
                estado: false,
                mensaje: 'Producto no encontrado'
            });
        }

        // Validación de precio base si se envía
        if (PrecioBase !== undefined && PrecioBase !== null) {
            const msgPrecio = errorPrecio(parseFloat(PrecioBase));
            if (msgPrecio) {
                return res.status(400).json({ estado: false, mensaje: msgPrecio });
            }
        }
        // Un nombre enviado no puede ser vacío ni de otro tipo (si no se envía, se conserva)
        if (Nombre !== undefined && Nombre !== null && Nombre !== '' && (typeof Nombre !== 'string' || !Nombre.trim())) {
            return res.status(400).json({ estado: false, mensaje: 'El nombre del producto no puede estar vacío' });
        }
        if (Descripcion !== undefined && Descripcion !== null && typeof Descripcion !== 'string') {
            return res.status(400).json({ estado: false, mensaje: 'La descripción debe ser texto' });
        }

        const imagenAnterior = producto.getDataValue('ImagenProducto');
        const imagenNueva = ImagenProducto !== undefined ? normalizar(ImagenProducto, 'productos') : imagenAnterior;

        await producto.update({
            Nombre: Nombre ? Nombre.trim() : producto.Nombre,
            Descripcion: Descripcion !== undefined ? (Descripcion ? Descripcion.trim() : null) : producto.Descripcion,
            PrecioBase: PrecioBase !== undefined && PrecioBase !== null ? parseFloat(PrecioBase) : producto.PrecioBase,
            ImagenProducto: imagenNueva
        });
        if (imagenNueva !== imagenAnterior) borrarSiEsLocal(imagenAnterior);

        res.json({
            estado: true,
            mensaje: 'Producto actualizado exitosamente',
            datos: producto
        });
    } catch (error) {
        if (error.status === 400) {
            return res.status(400).json({ estado: false, mensaje: error.message, message: error.message });
        }
        console.error('Error al actualizar producto:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al actualizar producto',
            error: error.message
        });
    }
};

// Obtener producto por ID y eliminar (sin cambios, ya estaban bien)
// Obtener producto por ID con TODAS las relaciones
exports.getProductoById = async (req, res) => {
    try {
        const producto = await Producto.findByPk(req.params.id, {
            include: [
                {
                    model: InventarioProducto,
                    as: 'inventario',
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
                            as: 'tela', // ✅ AGREGADO
                            attributes: ['InsumoID', 'Nombre', 'PrecioTela'],
                            required: false
                        }
                    ]
                }
            ]
        });

        if (!producto) {
            return res.status(404).json({
                estado: false,
                mensaje: 'Producto no encontrado'
            });
        }

        res.json({
            estado: true,
            mensaje: 'Producto obtenido exitosamente',
            datos: producto
        });
    } catch (error) {
        console.error('Error al obtener producto:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al obtener producto',
            error: error.message
        });
    }
};

exports.deleteProducto = async (req, res) => {
    try {
        const producto = await Producto.findByPk(req.params.id);

        if (!producto) {
            return res.status(404).json({
                estado: false,
                mensaje: 'Producto no encontrado'
            });
        }

        // No borrar productos con historial (ventas, cotizaciones o compras)
        const { DetalleVenta, DetalleCotizacion, DetalleCompra } = require('../models');
        const movimientos = (await DetalleVenta.count({ where: { ProductoID: req.params.id } }))
            + (await DetalleCotizacion.count({ where: { ProductoID: req.params.id } }))
            + (await DetalleCompra.count({ where: { ProductoID: req.params.id } }));
        if (movimientos > 0) {
            return res.status(400).json({
                estado: false,
                mensaje: `No se puede eliminar el producto "${producto.Nombre}": tiene ${movimientos} registro(s) en ventas, cotizaciones o compras.`
            });
        }

        // Eliminar primero las variantes (inventario)
        await InventarioProducto.destroy({
            where: { ProductoID: req.params.id }
        });

        const imagenProducto = producto.getDataValue('ImagenProducto');
        await producto.destroy();
        borrarSiEsLocal(imagenProducto);

        res.json({
            estado: true,
            mensaje: 'Producto eliminado exitosamente'
        });
    } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({
                estado: false,
                mensaje: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)',
                message: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
        
        console.error('Error al eliminar producto:', error);
        res.status(500).json({
            estado: false,
            mensaje: 'Error al eliminar producto',
            error: error.message
        });
    }
};