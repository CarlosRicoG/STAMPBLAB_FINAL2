// Revisión 2: fórmula única de precios (PDF), aprobar con total calculado en la transacción, borrado restringido y creación validada
jest.mock('../models', () => ({
    Cotizacion: { findByPk: jest.fn(), create: jest.fn() },
    DetalleCotizacion: { create: jest.fn() },
    Usuario: { findByPk: jest.fn() },
    Estado: {}, Color: {}, Parte: {}, Tecnica: {},
    CotizacionTecnica: { bulkCreate: jest.fn(), count: jest.fn() },
    CotizacionTalla: { bulkCreate: jest.fn() },
    CotizacionColor: { bulkCreate: jest.fn() },
    CotizacionInsumo: { bulkCreate: jest.fn() },
    Talla: {}, Insumo: {}, Producto: { findAll: jest.fn() },
    Venta: {}, DetalleVenta: {}, InventarioProducto: {},
    sequelize: { transaction: jest.fn() },
}));
jest.mock('../services/inventario', () => {
    class ErrorNegocio extends Error {}
    return { ErrorNegocio };
});
jest.mock('../services/historial', () => ({ registrar: jest.fn().mockResolvedValue() }));
jest.mock('../services/notificaciones', () => ({ cotizacionRecibida: jest.fn(), cotizacionEstado: jest.fn() }));

const m = require('../models');
const historial = require('../services/historial');
const c = require('../controllers/cotizacionController');
const { ESTADO_COTIZACION: E } = require('../config/estados');

const mockRes = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
const tx = { LOCK: { UPDATE: 'UPDATE' }, commit: jest.fn(), rollback: jest.fn(), finished: undefined };
beforeEach(() => { jest.clearAllMocks(); m.sequelize.transaction.mockResolvedValue(tx); });

describe('subtotalDetalle exportada (la usa el PDF)', () => {
    test('talla por cantidad de talla, tela por CantidadRequerida y técnicas por cantidad', () => {
        const d = { Cantidad: 10, producto: { PrecioBase: 5 }, tallas: [{ Cantidad: 4, talla: { Precio: 2 } }, { Cantidad: 6, talla: { Precio: 3 } }],
            insumos: [{ CantidadRequerida: 2, insumo: { PrecioTela: 7 } }], tecnicas: [{ CostoTecnica: 1 }, { CostoTecnica: 2 }] };
        expect(c.subtotalDetalle(d)).toBe(50 + 26 + 14 + 30);
    });
});

describe('Cotizacion: aprobar', () => {
    const preparar = (valorTotal) => {
        const cot = { CotizacionID: 1, EstadoID: E.PENDIENTE, ValorTotal: valorTotal, update: jest.fn().mockResolvedValue() };
        // 1ª llamada: carga inicial; 2ª: bajo bloqueo; 3ª: recálculo (detalles)
        m.Cotizacion.findByPk
            .mockResolvedValueOnce(cot)
            .mockResolvedValueOnce({ EstadoID: E.PENDIENTE })
            .mockResolvedValueOnce({ EstadoID: E.PENDIENTE, detalles: [{ Cantidad: 2, PrecioUnitario: 10, tecnicas: [] }], update: jest.fn().mockResolvedValue() });
        m.CotizacionTecnica.count.mockResolvedValue(0);
        return cot;
    };

    test('calcula el total dentro de la transacción y lo guarda junto con el estado, en un solo update', async () => {
        const cot = preparar(0);
        const res = mockRes();
        await c.updateCotizacion({ params: { id: 1 }, body: { EstadoID: E.APROBADA }, usuario: { id: 1 } }, res);
        expect(cot.update).toHaveBeenCalledTimes(1);
        expect(cot.update).toHaveBeenCalledWith(expect.objectContaining({ ValorTotal: 20, EstadoID: E.APROBADA }), { transaction: tx });
        expect(tx.commit).toHaveBeenCalledTimes(1);
        expect(m.Cotizacion.findByPk).toHaveBeenLastCalledWith(1, expect.objectContaining({ transaction: tx }));
    });

    test('rechaza con 400 si el total queda en cero y no cambia nada', async () => {
        const cot = preparar(0);
        m.Cotizacion.findByPk.mockReset();
        m.Cotizacion.findByPk
            .mockResolvedValueOnce(cot)
            .mockResolvedValueOnce({ EstadoID: E.PENDIENTE })
            .mockResolvedValueOnce({ EstadoID: E.PENDIENTE, detalles: [{ Cantidad: 2, tecnicas: [] }], update: jest.fn() });
        const res = mockRes();
        await c.updateCotizacion({ params: { id: 1 }, body: { EstadoID: E.APROBADA } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].message).toMatch(/valor total/i);
        expect(cot.update).not.toHaveBeenCalled();
        expect(tx.commit).not.toHaveBeenCalled();
    });
});

describe('deleteCotizacion', () => {
    test.each([E.APROBADA, E.PROCESADA, E.EN_REVISION])('estado %i no se puede eliminar (409)', async (estado) => {
        const cot = { EstadoID: estado, destroy: jest.fn() };
        m.Cotizacion.findByPk.mockResolvedValue(cot);
        const res = mockRes();
        await c.deleteCotizacion({ params: { id: 1 } }, res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(cot.destroy).not.toHaveBeenCalled();
    });
    test.each([E.PENDIENTE, E.RECHAZADA, E.CANCELADA, E.VENCIDA])('estado %i sí se elimina', async (estado) => {
        const cot = { EstadoID: estado, destroy: jest.fn().mockResolvedValue() };
        m.Cotizacion.findByPk.mockResolvedValue(cot);
        const res = mockRes();
        await c.deleteCotizacion({ params: { id: 1 } }, res);
        expect(cot.destroy).toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ message: 'Cotización eliminada exitosamente' });
    });
});

describe('crearCotizacionConDiseños', () => {
    const args = (detalles) => [{}, null, { DocumentoID: 10, detalles, usuario: {} }];
    test('400 si el producto no existe, sin abrir transacción', async () => {
        m.Producto.findAll.mockResolvedValue([]);
        const res = mockRes();
        await c.crearCotizacionConDiseños(args([{ ProductoID: 99, Cantidad: 1 }])[0], res, { DocumentoID: 10, detalles: [{ ProductoID: 99, Cantidad: 1 }] });
        expect(res.status).toHaveBeenCalledWith(400);
        expect(m.sequelize.transaction).not.toHaveBeenCalled();
    });
    test('el historial se registra dentro de la transacción, antes del commit', async () => {
        m.Producto.findAll.mockResolvedValue([{ ProductoID: 1 }]);
        m.Cotizacion.create.mockResolvedValue({ CotizacionID: 5, EstadoID: E.PENDIENTE });
        m.DetalleCotizacion.create.mockResolvedValue({ DetalleCotizacionID: 1 });
        m.Cotizacion.findByPk.mockResolvedValue({ CotizacionID: 5 });
        const orden = [];
        historial.registrar.mockImplementation(async (_d, t) => { orden.push(['historial', t]); });
        tx.commit.mockImplementation(async () => { orden.push(['commit']); });
        const res = mockRes();
        await c.crearCotizacionConDiseños({}, res, { DocumentoID: 10, detalles: [{ ProductoID: 1, Cantidad: 1, TraePrenda: true }] });
        expect(orden).toEqual([['historial', tx], ['commit']]);
        expect(res.status).toHaveBeenCalledWith(201);
    });
});
