const { Estado } = require('../models');
const { normalizarNombre } = require('../utils/nombres');

const MSG_DUPLICADO = 'Ya existe un estado con ese nombre para ese tipo (se ignoran mayúsculas y tildes)';
const errorNombre = (Nombre) => {
    if (typeof Nombre !== 'string' || !Nombre.trim()) return 'El nombre es obligatorio';
    if (Nombre.trim().length > 255) return 'El nombre no puede pasar de 255 caracteres';
    return null;
};
// Los nombres se repiten entre tipos (p. ej. "Cancelada" de venta y de cotización): el duplicado se mira dentro del mismo tipo
const existeNombreEquivalente = async (Modelo, clave, nombre, exceptoID, tipo) => {
    if (typeof Modelo.findAll !== 'function') return false;
    const filas = await Modelo.findAll({ attributes: [clave, 'Nombre', 'Tipo'], raw: true });
    if (!Array.isArray(filas)) return false;
    const buscado = normalizarNombre(nombre);
    return filas.some((f) => f.Tipo === tipo && String(f[clave]) !== String(exceptoID) && normalizarNombre(f.Nombre) === buscado);
};

// Obtener todos los estados
exports.getAllEstados = async (req, res) => {
    try {
        const estados = await Estado.findAll({
            order: [['EstadoID', 'ASC']]
        });
        res.json(estados);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener estados',
            error: error.message
        });
    }
};

// Obtener estados por tipo (venta, cotizacion, compra)
exports.getEstadosByTipo = async (req, res) => {
    try {
        const { tipo } = req.params;
        
        if (!['venta', 'cotizacion', 'compra'].includes(tipo)) {
            return res.status(400).json({ 
                message: 'Tipo inválido. Use: venta, cotizacion o compra' 
            });
        }

        const estados = await Estado.findAll({
            where: { Tipo: tipo },
            order: [['EstadoID', 'ASC']]
        });

        res.json(estados);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener estados por tipo',
            error: error.message
        });
    }
};

// Obtener un estado por ID
exports.getEstadoById = async (req, res) => {
    try {
        const estado = await Estado.findByPk(req.params.id);

        if (!estado) {
            return res.status(404).json({ message: 'Estado no encontrado' });
        }

        res.json(estado);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener estado',
            error: error.message
        });
    }
};

// Crear un nuevo estado
exports.createEstado = async (req, res) => {
    try {
        const { Nombre, Tipo, Descripcion } = req.body;

        if (!Nombre || !Tipo) {
            return res.status(400).json({ 
                message: 'Nombre y Tipo son obligatorios' 
            });
        }
        const errNombre = errorNombre(Nombre);
        if (errNombre) return res.status(400).json({ message: errNombre });

        if (!['venta', 'cotizacion'].includes(Tipo)) {
            return res.status(400).json({
                message: 'Tipo inválido. Use: venta o cotizacion'
            });
        }

        if (await existeNombreEquivalente(Estado, 'EstadoID', Nombre, null, Tipo)) {
            return res.status(400).json({ message: MSG_DUPLICADO });
        }

        const nuevoEstado = await Estado.create({
            Nombre: Nombre.trim(),
            Tipo,
            Descripcion
        });

        res.status(201).json({
            message: 'Estado creado exitosamente',
            estado: nuevoEstado
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al crear estado',
            error: error.message
        });
    }
};

// Actualizar un estado
exports.updateEstado = async (req, res) => {
    try {
        const { Nombre, Tipo, Descripcion } = req.body;

        const estado = await Estado.findByPk(req.params.id);

        if (!estado) {
            return res.status(404).json({ message: 'Estado no encontrado' });
        }

        if (Tipo && !['venta', 'cotizacion'].includes(Tipo)) {
            return res.status(400).json({
                message: 'Tipo inválido. Use: venta o cotizacion'
            });
        }

        // Los estados del sistema (IDs fijos de config/estados.js) los usa el código: no se les puede cambiar el tipo
        if (Number(estado.EstadoID) <= 13 && Tipo && Tipo !== estado.Tipo) {
            return res.status(400).json({ message: 'No se puede cambiar el tipo de un estado del sistema' });
        }

        if (Nombre !== undefined && Nombre !== null && Nombre !== '') {
            const errNombre = errorNombre(Nombre);
            if (errNombre) return res.status(400).json({ message: errNombre });
            // Plantillas y filtros dependen del nombre de los estados del sistema: no se renombran
            if (Number(estado.EstadoID) <= 13 && Nombre.trim() !== estado.Nombre) {
                return res.status(400).json({ message: 'No se puede cambiar el nombre de un estado del sistema' });
            }
            if (await existeNombreEquivalente(Estado, 'EstadoID', Nombre, estado.EstadoID, Tipo || estado.Tipo)) {
                return res.status(400).json({ message: MSG_DUPLICADO });
            }
        }

        await estado.update({
            Nombre: Nombre ? Nombre.trim() : estado.Nombre,
            Tipo: Tipo || estado.Tipo,
            Descripcion: Descripcion !== undefined ? Descripcion : estado.Descripcion
        });

        res.json({
            message: 'Estado actualizado exitosamente',
            estado
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al actualizar estado',
            error: error.message
        });
    }
};

// Eliminar un estado
exports.deleteEstado = async (req, res) => {
    try {
        const estado = await Estado.findByPk(req.params.id);

        if (!estado) {
            return res.status(404).json({ message: 'Estado no encontrado' });
        }

        // Los estados del sistema (IDs fijos de config/estados.js) los usa el código aunque aún no tengan registros
        if (Number(estado.EstadoID) <= 13) {
            return res.status(400).json({ message: 'No se puede eliminar un estado del sistema' });
        }

        await estado.destroy();

        res.json({ message: 'Estado eliminado exitosamente' });
    } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({
                estado: false,
                mensaje: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)',
                message: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
        
        res.status(500).json({
            message: 'Error al eliminar estado',
            error: error.message
        });
    }
};