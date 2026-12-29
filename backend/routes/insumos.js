const express = require('express');
const router = express.Router();
const { marcarVistaPublica } = require('../middleware/authMiddleware');
const insumoController = require('../controllers/insumoController');

// GET /api/insumos - Obtener todos los insumos
router.get('/', marcarVistaPublica, insumoController.getAllInsumos);

// GET /api/insumos/:id - Obtener un insumo por ID
router.get('/:id', marcarVistaPublica, insumoController.getInsumoById);

// POST /api/insumos - Crear un nuevo insumo
router.post('/', insumoController.createInsumo);

// Cambiar estado del insumo
router.patch('/:id/estado', insumoController.cambiarEstadoInsumo);

// PUT /api/insumos/:id - Actualizar un insumo
router.put('/:id', insumoController.updateInsumo);

// DELETE /api/insumos/:id - Eliminar un insumo
router.delete('/:id', insumoController.deleteInsumo);

module.exports = router;