const { Parte } = require('../models');
const { existeNombreEquivalente } = require('../utils/nombres');

// Valida el nombre de una parte; devuelve el mensaje de error o null
const errorNombre = (Nombre) => {
    if (typeof Nombre !== 'string' || Nombre.trim() === '') return 'El nombre es obligatorio';
    if (Nombre.trim().length > 255) return 'El nombre no puede pasar de 255 caracteres';
    return null;
};
const MSG_DUPLICADO = 'Ya existe una parte con ese nombre (se ignoran mayúsculas y tildes)';

// Obtener todas las partes
exports.getAllPartes = async (req, res) => {
    try {
        const partes = await Parte.findAll();
        res.json(partes);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener partes',
            error: error.message
        });
    }
};

// Obtener una parte por ID
exports.getParteById = async (req, res) => {
    try {
        const parte = await Parte.findByPk(req.params.id);

        if (!parte) {
            return res.status(404).json({ message: 'Parte no encontrada' });
        }

        res.json(parte);
    } catch (error) {
        res.status(500).json({
            message: 'Error al obtener parte',
            error: error.message
        });
    }
};

// Crear una nueva parte
exports.createParte = async (req, res) => {
    try {
        const { Nombre } = req.body;

        const errNombre = errorNombre(Nombre);
        if (errNombre) return res.status(400).json({ estado: false, mensaje: errNombre, message: errNombre });
        if (await existeNombreEquivalente(Parte, 'ParteID', Nombre, null)) {
            return res.status(400).json({ estado: false, mensaje: MSG_DUPLICADO, message: MSG_DUPLICADO });
        }

        const nuevaParte = await Parte.create({ Nombre: Nombre.trim() });

        res.status(201).json({
            message: 'Parte creada exitosamente',
            parte: nuevaParte
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al crear parte',
            error: error.message
        });
    }
};

// Actualizar una parte
exports.updateParte = async (req, res) => {
    try {
        const { Nombre } = req.body;

        const parte = await Parte.findByPk(req.params.id);

        if (!parte) {
            return res.status(404).json({ message: 'Parte no encontrada' });
        }

        const errNombre = errorNombre(Nombre);
        if (errNombre) return res.status(400).json({ estado: false, mensaje: errNombre, message: errNombre });
        if (await existeNombreEquivalente(Parte, 'ParteID', Nombre, parte.ParteID)) {
            return res.status(400).json({ estado: false, mensaje: MSG_DUPLICADO, message: MSG_DUPLICADO });
        }

        await parte.update({ Nombre: Nombre.trim() });

        res.json({
            message: 'Parte actualizada exitosamente',
            parte
        });
    } catch (error) {
        res.status(500).json({
            message: 'Error al actualizar parte',
            error: error.message
        });
    }
};

// Eliminar una parte
exports.deleteParte = async (req, res) => {
    try {
        const parte = await Parte.findByPk(req.params.id);

        if (!parte) {
            return res.status(404).json({ message: 'Parte no encontrada' });
        }

        await parte.destroy();

        res.json({ message: 'Parte eliminada exitosamente' });
    } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({
                estado: false,
                mensaje: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)',
                message: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
        
        res.status(500).json({
            message: 'Error al eliminar parte',
            error: error.message
        });
    }
};