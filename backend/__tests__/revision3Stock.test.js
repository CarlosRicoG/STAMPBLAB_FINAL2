// Revision 3: bloqueos de fila al escribir stock y validaciones nuevas (compras, variantes, insumos)
const mockTx = { commit: jest.fn(), rollback: jest.fn().mockResolvedValue(), LOCK: { UPDATE: 'UPDATE' } };

jest.mock('../models', () => ({
    sequelize: { transaction: jest.fn(async () => mockTx) },
    Compra: { findByPk: jest.fn() },
    Proveedor: {},
    DetalleCompra: { findAll: jest.fn(), destroy: jest.fn(), count: jest.fn() },
    Insumo: { findByPk: jest.fn(), decrement: jest.fn() },
    Producto: { findByPk: jest.fn() },
    InventarioProducto: { findByPk: jest.fn(), decrement: jest.fn(), count: jest.fn().mockResolvedValue(0), findOne: jest.fn() },
    Venta: { count: jest.fn().mockResolvedValue(0) },
    DetalleVenta: {},
    Color: {}, Talla: {},
}));
jest.mock('../utils/nombres', () => ({ existeNombreEquivalente: jest.fn().mockResolvedValue(false) }));

const { Compra, DetalleCompra, Insumo, InventarioProducto } = require('../models');
const compras = require('../controllers/compraController');
const inv = require('../controllers/inventarioproductoController');
const insumos = require('../controllers/insumoController');

const mockRes = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
beforeEach(() => {
    jest.resetAllMocks();
    mockTx.rollback.mockResolvedValue();
    require('../models').sequelize.transaction.mockResolvedValue(mockTx);
    require('../utils/nombres').existeNombreEquivalente.mockResolvedValue(false);
    require('../models').Venta.count.mockResolvedValue(0);
});

describe('compras: bloqueo al revertir stock', () => {
    test('deleteCompra lee insumos y variantes con lock UPDATE en orden ascendente', async () => {
        Compra.findByPk.mockResolvedValue({ CompraID: 1, destroy: jest.fn() });
        DetalleCompra.findAll.mockResolvedValue([
            { TipoSeleccion: 'producto', InventarioID: 9, Cantidad: 1 },
            { TipoSeleccion: 'producto', InventarioID: 3, Cantidad: 1 },
            { TipoSeleccion: 'insumo', InsumoID: 5, Cantidad: 1 },
            { TipoSeleccion: 'insumo', InsumoID: 2, Cantidad: 1 },
        ]);
        Insumo.findByPk.mockResolvedValue({ Stock: 10, Nombre: 'x' });
        InventarioProducto.findByPk.mockResolvedValue({ Stock: 10, ProductoID: 1 });
        const res = mockRes();
        await compras.deleteCompra({ params: { id: '1' } }, res);
        expect(Insumo.findByPk.mock.calls.map(c => c[0])).toEqual([2, 5]);
        expect(InventarioProducto.findByPk.mock.calls.map(c => c[0])).toEqual([3, 9]);
        for (const c of [...Insumo.findByPk.mock.calls, ...InventarioProducto.findByPk.mock.calls]) {
            expect(c[1]).toEqual(expect.objectContaining({ transaction: mockTx, lock: 'UPDATE' }));
        }
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ estado: true }));
    });

    test('si el stock no alcanza responde 400 y no descuenta', async () => {
        Compra.findByPk.mockResolvedValue({ CompraID: 1 });
        DetalleCompra.findAll.mockResolvedValue([{ TipoSeleccion: 'insumo', InsumoID: 2, Cantidad: 5 }]);
        Insumo.findByPk.mockResolvedValue({ Stock: 1, Nombre: 'Hilo' });
        const res = mockRes();
        await compras.deleteCompra({ params: { id: '1' } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(Insumo.decrement).not.toHaveBeenCalled();
    });
});

describe('inventarioproducto: bloqueo y validaciones', () => {
    test('PUT bloquea la fila antes de escribir el Stock', async () => {
        const update = jest.fn();
        InventarioProducto.findByPk
            .mockResolvedValueOnce({ InventarioID: 1, update })
            .mockResolvedValueOnce({ InventarioID: 1 });
        const res = mockRes();
        await inv.updateInventario({ params: { id: '1' }, body: { Stock: 4 } }, res);
        expect(InventarioProducto.findByPk.mock.calls[0][1]).toEqual(expect.objectContaining({ lock: 'UPDATE', transaction: mockTx }));
        expect(update).toHaveBeenCalledWith({ Stock: 4 }, { transaction: mockTx });
        expect(mockTx.commit).toHaveBeenCalled();
    });

    test('PUT rechaza una TelaID que no es Tipo Tela', async () => {
        const update = jest.fn();
        InventarioProducto.findByPk.mockResolvedValueOnce({ InventarioID: 1, update });
        Insumo.findByPk.mockResolvedValue({ Tipo: 'Accesorio' });
        const res = mockRes();
        await inv.updateInventario({ params: { id: '1' }, body: { TelaID: 3 } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(update).not.toHaveBeenCalled();
        expect(mockTx.rollback).toHaveBeenCalled();
    });

    test('POST rechaza una TelaID inexistente', async () => {
        Insumo.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await inv.createInventario({ body: { ProductoID: 1, ColorID: 1, TallaID: 1, TelaID: 99 } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
    });

    test('DELETE responde 409 ante SequelizeForeignKeyConstraintError', async () => {
        const err = new Error('fk'); err.name = 'SequelizeForeignKeyConstraintError';
        InventarioProducto.findByPk.mockResolvedValue({ InventarioID: 1, destroy: jest.fn().mockRejectedValue(err) });
        const res = mockRes();
        await inv.deleteInventario({ params: { id: '1' } }, res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(InventarioProducto.findByPk.mock.calls[0][1]).toEqual(expect.objectContaining({ lock: 'UPDATE' }));
        expect(mockTx.rollback).toHaveBeenCalled();
    });
});

describe('insumos: updateInsumo', () => {
    test('bloquea la fila, recorta el Nombre y convierte Estado a booleano', async () => {
        const update = jest.fn();
        Insumo.findByPk.mockResolvedValue({ InsumoID: 1, Nombre: 'a', Stock: 1, Estado: true, Tipo: 'Hilo', update });
        const res = mockRes();
        await insumos.updateInsumo({ params: { id: '1' }, body: { Nombre: '  Hilo rojo  ', Estado: '0', Stock: 7 } }, res);
        expect(Insumo.findByPk.mock.calls[0][1]).toEqual(expect.objectContaining({ lock: 'UPDATE', transaction: mockTx }));
        expect(update).toHaveBeenCalledWith(expect.objectContaining({ Nombre: 'Hilo rojo', Estado: false, Stock: 7 }), { transaction: mockTx });
        expect(mockTx.commit).toHaveBeenCalled();
    });

    test('404 hace rollback', async () => {
        Insumo.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await insumos.updateInsumo({ params: { id: '1' }, body: {} }, res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(mockTx.rollback).toHaveBeenCalled();
    });
});
