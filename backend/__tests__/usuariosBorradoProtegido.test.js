// El servidor es quien protege el borrado de usuarios (el aviso del navegador es solo ayuda): cuenta ventas y
// cotizaciones directamente en la base, sin el límite de 1000 que tiene la pantalla.
jest.mock('../models', () => ({
    Usuario: { findByPk: jest.fn() },
    Venta: { count: jest.fn() },
    Cotizacion: { count: jest.fn() },
    Rol: {},
    sequelize: { transaction: jest.fn(async (cb) => cb({ id: 'tx' })) },
}));
jest.mock('bcryptjs', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('../services/sesion', () => ({ cerrarCuenta: jest.fn().mockResolvedValue(() => {}), revocarTodas: jest.fn() }));
jest.mock('jsonwebtoken', () => ({ sign: jest.fn(), verify: jest.fn() }));
jest.mock('../utils/log', () => jest.fn());

const { Op } = require('sequelize');
const db = require('../models');
const { ESTADO_VENTA, ESTADO_COTIZACION } = require('../config/estados');
const { deleteUsuario } = require('../controllers/usuarioController');

const mockRes = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
const destroy = jest.fn().mockResolvedValue(true);
const cliente = { DocumentoID: '555', RolID: 2, destroy };

beforeEach(() => {
    jest.clearAllMocks();
    db.Usuario.findByPk.mockResolvedValue(cliente);
    db.Venta.count.mockResolvedValue(0);
    db.Cotizacion.count.mockResolvedValue(0);
});

describe('deleteUsuario: protección en el servidor', () => {
    test('con pedidos activos: 400, y no borra', async () => {
        db.Venta.count.mockResolvedValueOnce(3);
        const res = mockRes();
        await deleteUsuario({ params: { id: '555' } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].mensaje).toMatch(/3 pedido\(s\) activo\(s\)/);
        expect(destroy).not.toHaveBeenCalled();
    });

    test('"activo" = todo lo que no sea entregado ni cancelado', async () => {
        await deleteUsuario({ params: { id: '555' } }, mockRes());
        const donde = db.Venta.count.mock.calls[0][0].where;
        expect(donde.DocumentoID).toBe('555');
        expect(donde.EstadoID[Op.notIn]).toEqual([ESTADO_VENTA.ENTREGADA, ESTADO_VENTA.CANCELADA]);
    });

    test('con pedidos entregados (historial): 400, porque borrar el usuario borraría sus pedidos en cascada', async () => {
        db.Venta.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
        const res = mockRes();
        await deleteUsuario({ params: { id: '555' } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].mensaje).toMatch(/2 pedido\(s\) entregado\(s\)/);
        expect(db.Venta.count.mock.calls[1][0].where.EstadoID).toBe(ESTADO_VENTA.ENTREGADA);
        expect(destroy).not.toHaveBeenCalled();
    });

    test('con cotizaciones activas (pendiente, aprobada, en revisión): 400, y no borra', async () => {
        db.Cotizacion.count.mockResolvedValueOnce(1);
        const res = mockRes();
        await deleteUsuario({ params: { id: '555' } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].mensaje).toMatch(/1 cotización\(es\) activa\(s\)/);
        expect(db.Cotizacion.count.mock.calls[0][0].where.EstadoID[Op.in])
            .toEqual([ESTADO_COTIZACION.PENDIENTE, ESTADO_COTIZACION.APROBADA, ESTADO_COTIZACION.EN_REVISION]);
        expect(destroy).not.toHaveBeenCalled();
    });

    test('sin pedidos ni cotizaciones: borra', async () => {
        const res = mockRes();
        await deleteUsuario({ params: { id: '555' } }, res);
        expect(destroy).toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ estado: true }));
    });

    test('un administrador nunca se borra, sin siquiera consultar sus pedidos', async () => {
        db.Usuario.findByPk.mockResolvedValue({ DocumentoID: '1', RolID: 1, destroy });
        const res = mockRes();
        await deleteUsuario({ params: { id: '1' } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(db.Venta.count).not.toHaveBeenCalled();
        expect(destroy).not.toHaveBeenCalled();
    });
});
