// controllers/cotizaciontecnicaController.js
const { 
    CotizacionTecnica, 
    DetalleCotizacion, 
    Cotizacion,
    Tecnica,
    Parte
} = require('../models');

// IMPORTAR LA FUNCIÓN DESDE cotizacionController
const { calcularValorTotalCotizacion } = require('./cotizacionController');
const { ESTADO_COTIZACION } = require('../config/estados');

// El precio de una cotización solo se puede tocar mientras está Pendiente o En revisión (después queda congelado)
const ESTADOS_EDITABLES = [ESTADO_COTIZACION.PENDIENTE, ESTADO_COTIZACION.EN_REVISION];
const MSG_CONGELADA = 'La cotización ya fue aprobada o cerrada: sus costos no se pueden modificar';

// ============================================
// ACTUALIZAR TÉCNICA Y RECALCULAR TOTAL
// ============================================
exports.updateCotizacionTecnica = async (req, res) => {
    try {
        const { CostoTecnica, ImagenDiseño, Observaciones } = req.body;

        const cotizacionTecnica = await CotizacionTecnica.findByPk(req.params.id, {
            include: [{ 
                model: DetalleCotizacion, 
                as: 'detalleCotizacion',
                include: [{ model: Cotizacion, as: 'cotizacion' }]
            }]
        });

        if (!cotizacionTecnica) {
            return res.status(404).json({ message: 'Técnica de cotización no encontrada' });
        }
        const estadoCot = cotizacionTecnica.detalleCotizacion?.cotizacion?.EstadoID;
        if (estadoCot !== undefined && !ESTADOS_EDITABLES.includes(estadoCot)) {
            return res.status(400).json({ message: MSG_CONGELADA });
        }
        if (CostoTecnica !== undefined && !(parseFloat(CostoTecnica) >= 0)) {
            return res.status(400).json({ message: 'El costo de la técnica no puede ser negativo' });
        }

        // Actualizar costo de técnica
        await cotizacionTecnica.update({
            CostoTecnica: CostoTecnica !== undefined ? parseFloat(CostoTecnica) : cotizacionTecnica.CostoTecnica,
            ImagenDiseño: ImagenDiseño || cotizacionTecnica.ImagenDiseño,
            Observaciones: Observaciones || cotizacionTecnica.Observaciones
        });

        // RECALCULAR VALOR TOTAL usando la función importada
        const cotizacionID = cotizacionTecnica.detalleCotizacion?.CotizacionID;
        if (cotizacionID) {
            const nuevoTotal = await calcularValorTotalCotizacion(cotizacionID);
            return res.json({
                message: 'Técnica actualizada y total recalculado',
                cotizacionTecnica,
                nuevoTotal
            });
        }

        res.json({
            message: 'Técnica de cotización actualizada',
            cotizacionTecnica
        });
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({
            message: 'Error al actualizar técnica de cotización',
            error: error.message
        });
    }
};

// ============================================
// OBTENER TODAS LAS TÉCNICAS
// ============================================
exports.getAllCotizacionTecnicas = async (req, res) => {
    try {
        const tecnicas = await CotizacionTecnica.findAll({
            include: ['tecnica', 'parte']
        });
        res.json(tecnicas);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ============================================
// OBTENER TÉCNICA POR ID
// ============================================
exports.getCotizacionTecnicaById = async (req, res) => {
    try {
        const tecnica = await CotizacionTecnica.findByPk(req.params.id, {
            include: ['tecnica', 'parte']
        });
        if (!tecnica) {
            return res.status(404).json({ message: 'Técnica no encontrada' });
        }
        res.json(tecnica);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ============================================
// CREAR TÉCNICA
// ============================================
exports.createCotizacionTecnica = async (req, res) => {
    try {
        // Lista blanca de campos: el resto del body se ignora
        const { DetalleCotizacionID, TecnicaID, ParteID, ImagenDiseño, Observaciones, CostoTecnica } = req.body || {};
        const esId = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && v !== '' && v !== null && typeof v !== 'boolean';
        if (!esId(DetalleCotizacionID) || !esId(TecnicaID) || !esId(ParteID)) {
            return res.status(400).json({ message: 'DetalleCotizacionID, TecnicaID y ParteID son obligatorios y deben ser números válidos' });
        }
        let costo = 0;
        if (CostoTecnica !== undefined && CostoTecnica !== null && CostoTecnica !== '') {
            costo = Number(CostoTecnica);
            if (!Number.isFinite(costo) || costo < 0) {
                return res.status(400).json({ message: 'El costo de la técnica no puede ser negativo' });
            }
            if (costo > 99999999.99) {
                return res.status(400).json({ message: 'El costo de la técnica supera el máximo permitido' });
            }
        }
        if (ImagenDiseño !== undefined && ImagenDiseño !== null && (typeof ImagenDiseño !== 'string' || ImagenDiseño.length > 255)) {
            return res.status(400).json({ message: 'La imagen del diseño no es válida' });
        }
        if (Observaciones !== undefined && Observaciones !== null && typeof Observaciones !== 'string') {
            return res.status(400).json({ message: 'Las observaciones deben ser texto' });
        }

        const detalle = await DetalleCotizacion.findByPk(DetalleCotizacionID, {
            include: [{ model: Cotizacion, as: 'cotizacion' }]
        });
        if (!detalle) return res.status(400).json({ message: 'El detalle de cotización no existe' });
        const estadoCot = detalle.cotizacion?.EstadoID;
        if (estadoCot !== undefined && !ESTADOS_EDITABLES.includes(estadoCot)) {
            return res.status(400).json({ message: MSG_CONGELADA });
        }
        if (!(await Tecnica.findByPk(TecnicaID))) return res.status(400).json({ message: 'La técnica no existe' });
        if (!(await Parte.findByPk(ParteID))) return res.status(400).json({ message: 'La parte no existe' });

        const tecnica = await CotizacionTecnica.create({
            DetalleCotizacionID: Number(DetalleCotizacionID),
            TecnicaID: Number(TecnicaID),
            ParteID: Number(ParteID),
            ImagenDiseño: ImagenDiseño || null,
            Observaciones: Observaciones || null,
            CostoTecnica: costo
        });

        // Igual que al editar/eliminar: el total de la cotización se recalcula
        if (detalle.CotizacionID) await calcularValorTotalCotizacion(detalle.CotizacionID);
        res.status(201).json(tecnica);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ============================================
// ELIMINAR TÉCNICA
// ============================================
exports.deleteCotizacionTecnica = async (req, res) => {
    try {
        const tecnica = await CotizacionTecnica.findByPk(req.params.id, {
            include: [{ 
                model: DetalleCotizacion, 
                as: 'detalleCotizacion',
                include: [{ model: Cotizacion, as: 'cotizacion' }]
            }]
        });
        
        if (!tecnica) {
            return res.status(404).json({ message: 'Técnica no encontrada' });
        }
        const estadoCot = tecnica.detalleCotizacion?.cotizacion?.EstadoID;
        if (estadoCot !== undefined && !ESTADOS_EDITABLES.includes(estadoCot)) {
            return res.status(400).json({ message: MSG_CONGELADA });
        }

        const cotizacionID = tecnica.detalleCotizacion?.CotizacionID;
        
        await tecnica.destroy();
        
        // Recalcular total después de eliminar
        if (cotizacionID) {
            await calcularValorTotalCotizacion(cotizacionID);
        }
        
        res.json({ message: 'Técnica eliminada y total recalculado' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};