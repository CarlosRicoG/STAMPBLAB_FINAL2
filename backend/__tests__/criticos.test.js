// Datos internos fuera de la vista pública y stock editado con ventas de por medio
jest.mock('../services/sesion', () => ({ estaVigente: jest.fn().mockResolvedValue(true), renovacion: jest.fn() }));
const mockT = { commit: jest.fn(), rollback: jest.fn().mockResolvedValue(), LOCK: { UPDATE: 'UPDATE' } };
jest.mock('../models', () => ({
    sequelize: { transaction: jest.fn(async () => mockT) },
    Insumo: { findAll: jest.fn().mockResolvedValue([]), findByPk: jest.fn() },
    InventarioProducto: { findByPk: jest.fn() }, Producto: {}, Color: {}, Talla: {}, DetalleCompra: {},
}));
const jwt = require('jsonwebtoken');
const sesion = require('../services/sesion');
const SECRET = require('../config/jwt');
const { Insumo, InventarioProducto } = require('../models');
const { marcarVistaPublica } = require('../middleware/authMiddleware');
const insumos = require('../controllers/insumoController');
const inventario = require('../controllers/inventarioproductoController');

const mockRes = () => { const res = {}; res.status = jest.fn(() => res); res.json = jest.fn(() => res); return res; };
beforeEach(() => { jest.clearAllMocks(); sesion.estaVigente.mockResolvedValue(true); });

describe('insumos: vista pública', () => {
    const vista = async (authorization) => { const req = { headers: { authorization } }; const next = jest.fn(); await marcarVistaPublica(req, {}, next); expect(next).toHaveBeenCalledWith(); return req.vistaPublica; };
    const token = (datos) => 'Bearer ' + jwt.sign({ id: '1', ...datos }, SECRET);

    test('solo el administrador con sesión vigente ve todo; nadie recibe error', async () => {
        expect(await vista(undefined)).toBe(true);
        expect(await vista('Bearer basura')).toBe(true);
        expect(await vista(token({ rol: 2 }))).toBe(true);
        expect(await vista(token({ rol: 1, tipo: 'recuperacion' }))).toBe(true);
        expect(await vista(token({ rol: 1 }))).toBe(false);
        sesion.estaVigente.mockResolvedValue(false);
        expect(await vista(token({ rol: 1 }))).toBe(true);
    });
    test('el visitante solo recibe telas y sin existencias; el administrador, todo', async () => {
        await insumos.getAllInsumos({ query: {}, vistaPublica: true }, mockRes());
        expect(Insumo.findAll.mock.calls[0][0].where).toEqual({ Tipo: 'Tela' });
        expect(Insumo.findAll.mock.calls[0][0].attributes).not.toContain('Stock');
        await insumos.getAllInsumos({ query: {}, vistaPublica: false }, mockRes());
        expect(Insumo.findAll.mock.calls[1][0]).toEqual({});
    });
    test('un insumo que no es tela no existe para el visitante', async () => {
        Insumo.findByPk.mockResolvedValue({ InsumoID: 1, Tipo: 'Tinta' });
        const res = mockRes();
        await insumos.getInsumoById({ params: { id: 1 }, vistaPublica: true }, res);
        expect(res.status).toHaveBeenCalledWith(404);
    });
});

describe('editar el stock de una variante', () => {
    const editar = async (stockEnBase, body) => {
        const update = jest.fn(); const res = mockRes();
        InventarioProducto.findByPk.mockResolvedValue({ InventarioID: 1, Stock: stockEnBase, update });
        await inventario.updateInventario({ params: { id: 1 }, body }, res);
        return { update, res };
    };
    test('si no se tocó el stock, guardar otros datos no borra las ventas hechas mientras tanto', async () => {
        const { update } = await editar(8, { Stock: 10, StockAnterior: 10, Estado: false });
        expect(update.mock.calls[0][0]).toEqual({ Estado: 0 });
    });
    test('si se tocó y hubo ventas, avisa con el stock real y no guarda', async () => {
        const { update, res } = await editar(8, { Stock: 15, StockAnterior: 10 });
        expect(update).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json.mock.calls[0][0]).toMatchObject({ StockActual: 8 });
        expect(mockT.rollback).toHaveBeenCalled();
    });
    test('sin cambios de por medio, o sin StockAnterior, guarda como siempre', async () => {
        expect((await editar(10, { Stock: 15, StockAnterior: 10 })).update.mock.calls[0][0]).toEqual({ Stock: 15 });
        expect((await editar(8, { Stock: 15 })).update.mock.calls[0][0]).toEqual({ Stock: 15 });
        expect((await editar(0, { Stock: 3, StockAnterior: 0 })).update.mock.calls[0][0]).toEqual({ Stock: 3 });
    });
});
