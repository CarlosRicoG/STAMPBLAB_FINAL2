const { aUrlPublica, normalizar, borrarSiEsLocal } = require('../utils/imagenes');
const { existeNombreEquivalente } = require('../utils/nombres');
const log = require('../utils/log');
const { Tecnica } = require('../models');

// Coerción correcta: Boolean("false") daría true
const aBooleano = (v) => v === true || v === 1 || ['true', '1'].includes(String(v).toLowerCase());

exports.getAllTecnicas = async (req, res) => {
    try {
        const tecnicas = await Tecnica.findAll();
        res.json(tecnicas);
    } catch (error) {
        console.error('Error en getAllTecnicas:', error);
        res.status(500).json({ 
            estado: false,
            message: 'Error al obtener técnicas', 
            error: error.message 
        });
    }
};

exports.getTecnicaById = async (req, res) => {
    try {
        const tecnica = await Tecnica.findByPk(req.params.id);
        if (!tecnica) {
            return res.status(404).json({ 
                estado: false,
                message: 'Técnica no encontrada' 
            });
        }
        res.json(tecnica);
    } catch (error) {
        console.error('Error en getTecnicaById:', error);
        res.status(500).json({ 
            estado: false,
            message: 'Error al obtener técnica', 
            error: error.message 
        });
    }
};

exports.createTecnica = async (req, res) => {
    try {
        log('=== CREAR TÉCNICA ===');
        log('Body recibido:', JSON.stringify(req.body).substring(0, 200) + '...');
        
        const { Nombre, Descripcion, imagenTecnica, Estado } = req.body;

        // Validaciones
        if (typeof Nombre !== 'string' || !Nombre.trim()) {
            return res.status(400).json({ 
                estado: false, 
                message: 'El nombre es obligatorio' 
            });
        }
        if (Nombre.trim().length > 100) {
            return res.status(400).json({ estado: false, message: 'El nombre no puede pasar de 100 caracteres' });
        }
        if (Descripcion !== undefined && Descripcion !== null && typeof Descripcion !== 'string') {
            return res.status(400).json({ estado: false, message: 'La descripción debe ser texto' });
        }
        if (Descripcion && Descripcion.trim().length > 500) {
            return res.status(400).json({ estado: false, message: 'La descripción no puede pasar de 500 caracteres' });
        }
        if (typeof imagenTecnica !== 'string' || !imagenTecnica.trim()) {
            return res.status(400).json({ 
                estado: false, 
                message: 'La imagen es obligatoria' 
            });
        }

        if (await existeNombreEquivalente(Tecnica, 'TecnicaID', Nombre, null)) {
            return res.status(400).json({ estado: false, mensaje: "Ya existe una técnica con ese nombre (se ignoran mayúsculas y tildes)", message: "Ya existe una técnica con ese nombre (se ignoran mayúsculas y tildes)" });
        }

        // Crear técnica
        const nuevaTecnica = await Tecnica.create({
            Nombre: Nombre.trim(),
            Descripcion: Descripcion ? Descripcion.trim() : "",
            imagenTecnica: normalizar(imagenTecnica.trim(), 'tecnicas'),
            Estado: Estado !== undefined ? aBooleano(Estado) : true
        });

        log('Técnica creada con ID:', nuevaTecnica.TecnicaID);

        res.status(201).json({ 
            estado: true, 
            message: 'Técnica creada exitosamente',
            tecnica: nuevaTecnica 
        });
    } catch (error) {
        if (error.status === 400) {
            return res.status(400).json({ estado: false, mensaje: error.message, message: error.message });
        }
        console.error('Error en createTecnica:', error);
        console.error('Detalles del error:', {
            name: error.name,
            message: error.message,
            sql: error.sql
        });
        
        res.status(500).json({ 
            estado: false,
            message: 'Error al crear técnica', 
            error: error.message,
            detalles: error.name === 'SequelizeDatabaseError' ? 'Verifica el tipo de dato de imagenTecnica en la BD' : undefined
        });
    }
};

exports.updateTecnica = async (req, res) => {
    try {
        log('=== ACTUALIZAR TÉCNICA ===');
        log('ID:', req.params.id);
        log('Body recibido:', JSON.stringify(req.body).substring(0, 200) + '...');
        
        const tecnica = await Tecnica.findByPk(req.params.id);
        
        if (!tecnica) {
            return res.status(404).json({ 
                estado: false,
                message: 'Técnica no encontrada' 
            });
        }

        const { Nombre, Descripcion, imagenTecnica, Estado } = req.body;

        // Preparar datos para actualizar
        const updateData = {};

        if (Nombre !== undefined && (typeof Nombre !== 'string' || !Nombre.trim() || Nombre.trim().length > 100)) {
            return res.status(400).json({ estado: false, message: 'El nombre es obligatorio y no puede pasar de 100 caracteres' });
        }
        if (Descripcion !== undefined && (typeof Descripcion !== 'string' || Descripcion.trim().length > 500)) {
            return res.status(400).json({ estado: false, message: 'La descripción debe ser texto de máximo 500 caracteres' });
        }
        if (imagenTecnica !== undefined && typeof imagenTecnica !== 'string') {
            return res.status(400).json({ estado: false, message: 'La imagen no es válida' });
        }
        
        if (Nombre !== undefined) {
            updateData.Nombre = Nombre.trim();
            if (await existeNombreEquivalente(Tecnica, 'TecnicaID', updateData.Nombre, tecnica.TecnicaID)) {
                return res.status(400).json({ estado: false, mensaje: "Ya existe una técnica con ese nombre (se ignoran mayúsculas y tildes)", message: "Ya existe una técnica con ese nombre (se ignoran mayúsculas y tildes)" });
            }
            }
        
        if (Descripcion !== undefined) {
            updateData.Descripcion = Descripcion.trim();
        }
        
        if (imagenTecnica !== undefined) {
            updateData.imagenTecnica = normalizar(imagenTecnica.trim(), 'tecnicas');
        }
        
        if (Estado !== undefined) {
            updateData.Estado = aBooleano(Estado);
        }

        log('Datos a actualizar:', Object.keys(updateData));

        await tecnica.update(updateData);

        log('Técnica actualizada exitosamente');

        res.json({ 
            estado: true, 
            message: 'Técnica actualizada exitosamente',
            tecnica 
        });
    } catch (error) {
        if (error.status === 400) {
            return res.status(400).json({ estado: false, mensaje: error.message, message: error.message });
        }
        console.error('Error en updateTecnica:', error);
        console.error('Detalles del error:', {
            name: error.name,
            message: error.message,
            sql: error.sql
        });
        
        res.status(500).json({ 
            estado: false,
            message: 'Error al actualizar técnica', 
            error: error.message,
            detalles: error.name === 'SequelizeDatabaseError' ? 'Verifica el tipo de dato de imagenTecnica en la BD' : undefined
        });
    }
};

exports.deleteTecnica = async (req, res) => {
    try {
        const tecnica = await Tecnica.findByPk(req.params.id);

        if (!tecnica) {
            return res.status(404).json({
                estado: false,
                message: 'Técnica no encontrada'
            });
        }

        const imagenTecnica = tecnica.getDataValue('imagenTecnica');
        await tecnica.destroy();
        borrarSiEsLocal(imagenTecnica);

        res.json({
            estado: true,
            message: 'Técnica eliminada exitosamente'
        });
    } catch (error) {
        console.error('Error en deleteTecnica:', error);

        // ── Foreign key: la técnica está asociada a diseños de cotizaciones ──
        const esFKError =
            error.name === 'SequelizeForeignKeyConstraintError' ||
            (error.parent?.code === 'ER_ROW_IS_REFERENCED_2') ||
            (error.original?.code === 'ER_ROW_IS_REFERENCED_2') ||
            (error.parent?.errno === 1451) ||
            (error.original?.errno === 1451);

        if (esFKError) {
            return res.status(409).json({
                estado: false,
                message: 'No se puede eliminar esta técnica porque está asociada a uno o más diseños de cotizaciones. Primero elimina o reasigna esos diseños.'
            });
        }

        res.status(500).json({
            estado: false,
            message: 'Error al eliminar técnica',
            error: error.message
        });
    }
};
