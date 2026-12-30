// Tope de pedidos pendientes, reintento de compra, comprobante repetido/cambiado, stock de insumos y copia diaria
const fs = require('fs');
const os = require('os');
const path = require('path');
const mockTx = { commit: jest.fn(), rollback: jest.fn(() => Promise.resolve()), LOCK: { UPDATE: 'UPDATE' } };
jest.mock('../models', () => ({
    Venta: { findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), create: jest.fn(), count: jest.fn() },
    Usuario: { findByPk: jest.fn() }, DetalleVenta: { findAll: jest.fn(), create: jest.fn(), destroy: jest.fn() },
    Carrito: { destroy: jest.fn() }, Estado: { findByPk: jest.fn() }, Insumo: { findByPk: jest.fn(), findAll: jest.fn().mockResolvedValue([]), findOne: jest.fn() },
    DetalleCompra: {}, Compra: {}, Producto: {}, Tecnica: {}, InventarioProducto: {}, Color: {}, Talla: {},
    sequelize: { literal: jest.fn(), transaction: jest.fn(() => Promise.resolve(mockTx)) },
}));
jest.mock('../services/inventario', () => ({ reservar: jest.fn(), devolver: jest.fn() }));
jest.mock('../services/historial', () => ({ registrar: jest.fn() }));
jest.mock('../services/notificaciones', () => new Proxy({}, { get: (o, k) => (o[k] = o[k] || jest.fn()) }));
jest.mock('../services/avisos', () => ({ paraAdmins: jest.fn().mockResolvedValue() }));

const { Venta, Usuario, Estado, Insumo } = require('../models');
const inventario = require('../services/inventario');
const avisos = require('../services/avisos');
const ventas = require('../controllers/ventaController');
const { updateInsumo } = require('../controllers/insumoController');
const { huellaComprobante } = require('../utils/comprobante');
const respaldo = require('../services/respaldoAutomatico');
const { ESTADO_VENTA } = require('../config/estados');

const mockRes = () => { const r = { statusCode: 200 }; r.status = jest.fn((s) => { r.statusCode = s; return r; }); r.json = jest.fn((c) => { r.cuerpo = c; return r; }); return r; };
const CLIENTE = { id: '123', rol: 2 };
const ADMIN = { id: '1', rol: 1 };
const cuerpo = (extra = {}) => ({ DocumentoID: '123', Subtotal: 1, Total: 1, detalles: [{ ProductoID: 1, ColorID: 1, TallaID: 1, Cantidad: 1, PrecioUnitario: 1 }], ...extra });
const crear = async (body, usuario = CLIENTE) => { const res = mockRes(); await ventas.crearVenta({ usuario, body }, res); return res; };

beforeEach(() => {
    jest.clearAllMocks();
    inventario.reservar.mockResolvedValue();
    delete process.env.MAX_PEDIDOS_PENDIENTES;
    Usuario.findByPk.mockResolvedValue({ DocumentoID: 123, RolID: 2 });
    Venta.count.mockResolvedValue(0);
    Venta.findOne.mockResolvedValue(null);
    Venta.create.mockResolvedValue({ VentaID: 5, EstadoID: ESTADO_VENTA.PENDIENTE });
});

describe('Tope de pedidos pendientes', () => {
    test('con 4 pendientes compra; con 5 recibe 409 y se deshace todo', async () => {
        Venta.count.mockResolvedValue(4);
        expect((await crear(cuerpo())).statusCode).toBe(201);
        Venta.create.mockClear();
        Venta.count.mockResolvedValue(5);
        const res = await crear(cuerpo());
        expect(res.statusCode).toBe(409);
        expect(res.cuerpo.message).toMatch(/5 pedidos pendientes/);
        expect(mockTx.rollback).toHaveBeenCalled();
        expect(Venta.create).not.toHaveBeenCalled();
    });
    test('no aplica al administrador ni con MAX_PEDIDOS_PENDIENTES=0', async () => {
        Venta.count.mockResolvedValue(99);
        expect((await crear(cuerpo(), ADMIN)).statusCode).toBe(201);
        process.env.MAX_PEDIDOS_PENDIENTES = '0';
        expect((await crear(cuerpo())).statusCode).toBe(201);
    });
});

describe('Reintento de la misma compra', () => {
    const clavePedido = 'abcdef123456';
    test('devuelve el pedido existente sin tocar el stock', async () => {
        Venta.findOne.mockResolvedValue({ VentaID: 9, EstadoID: ESTADO_VENTA.PENDIENTE });
        const res = await crear(cuerpo({ clavePedido }));
        expect(res.statusCode).toBe(200);
        expect(res.cuerpo.venta.VentaID).toBe(9);
        expect(inventario.reservar).not.toHaveBeenCalled();
    });
    test('si el anterior está cancelado crea uno nuevo sin la clave', async () => {
        Venta.findOne.mockResolvedValue({ VentaID: 9, EstadoID: ESTADO_VENTA.CANCELADA });
        expect((await crear(cuerpo({ clavePedido }))).statusCode).toBe(201);
        expect(Venta.create.mock.calls[0][0].ClavePedido).toBeNull();
    });
    test('envíos simultáneos: el que pierde devuelve el pedido del que ganó', async () => {
        Venta.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ VentaID: 9, EstadoID: ESTADO_VENTA.PENDIENTE });
        Venta.create.mockRejectedValue(new Error('Duplicate entry'));
        const res = await crear(cuerpo({ clavePedido }));
        expect(res.statusCode).toBe(200);
        expect(res.cuerpo.venta.VentaID).toBe(9);
    });
    test('sin clave (panel o versión anterior de la tienda) funciona como siempre', async () => {
        expect((await crear(cuerpo())).statusCode).toBe(201);
        expect(Venta.findOne).not.toHaveBeenCalled();
    });
});

describe('Comprobantes', () => {
    test('la huella depende del contenido, no del prefijo ni de los espacios', () => {
        expect(huellaComprobante('data:image/png;base64,QUJD')).toBe(huellaComprobante(' data:image/jpeg;base64,QU\nJD '));
        expect(huellaComprobante('data:image/png;base64,QUJD')).not.toBe(huellaComprobante('data:image/png;base64,QUJE'));
        expect(huellaComprobante('')).toBeNull();
    });
    test('solo el administrador ve en qué otros pedidos se usó', async () => {
        const venta = { VentaID: 5, ComprobanteHash: 'h' };
        Venta.findByPk.mockResolvedValue({ ...venta, toJSON: () => venta });
        Venta.findAll.mockResolvedValue([{ VentaID: 3 }]);
        const a = mockRes(); await ventas.getVentaById({ params: { id: 5 }, usuario: ADMIN }, a);
        expect(a.cuerpo.ComprobanteRepetidoEn).toEqual([3]);
        const c = mockRes(); await ventas.getVentaById({ params: { id: 5 }, usuario: CLIENTE }, c);
        expect(c.cuerpo.ComprobanteRepetidoEn).toBeUndefined();
    });
    test.each([['otro', 409], ['actual', 200], [undefined, 200]])('aprobar con la huella %s: %i', async (hash, estado) => {
        Estado.findByPk.mockResolvedValue({ EstadoID: ESTADO_VENTA.PAGADA, Tipo: 'venta' });
        const update = jest.fn();
        Venta.findByPk.mockResolvedValue({ VentaID: 5, EstadoID: ESTADO_VENTA.PENDIENTE, ComprobanteHash: 'actual', update });
        const res = mockRes();
        await ventas.updateEstadoVenta({ params: { id: 5 }, usuario: ADMIN, body: { EstadoID: ESTADO_VENTA.PAGADA, ComprobanteHash: hash } }, res);
        expect(res.statusCode).toBe(estado);
        expect(update).toHaveBeenCalledTimes(estado === 200 ? 1 : 0);
    });
});

describe('Stock de insumos', () => {
    const editar = async (body) => {
        const fila = { InsumoID: 1, Nombre: 'Hilo', Stock: 25, Estado: true, Tipo: 'Otro', update: jest.fn() };
        Insumo.findByPk.mockResolvedValue(fila);
        const res = mockRes(); await updateInsumo({ params: { id: 1 }, body }, res);
        return { res, fila };
    };
    test('sin tocar la cantidad conserva la real', async () => {
        const { fila } = await editar({ Stock: 10, StockAnterior: 10 });
        expect(fila.update.mock.calls[0][0].Stock).toBe(25);
    });
    test('cambiada con un dato viejo: 409', async () => {
        const { res, fila } = await editar({ Stock: 12, StockAnterior: 10 });
        expect(res.statusCode).toBe(409);
        expect(fila.update).not.toHaveBeenCalled();
    });
    test('dato vigente, o sin StockAnterior: se guarda', async () => {
        expect((await editar({ Stock: 12, StockAnterior: 25 })).fila.update.mock.calls[0][0].Stock).toBe(12);
        expect((await editar({ Stock: 12 })).fila.update.mock.calls[0][0].Stock).toBe(12);
    });
});

describe('Copia de seguridad diaria', () => {
    let base;
    const nombre = (dias) => new Date(Date.now() - dias * 864e5).toISOString().slice(0, 16).replace('T', '_').replace(':', '');
    const carpeta = (dias, automatica) => { const d = path.join(base, nombre(dias)); fs.mkdirSync(d); if (automatica) fs.writeFileSync(path.join(d, respaldo.MARCA), ''); return d; };
    beforeEach(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'respaldo-')); jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => { fs.rmSync(base, { recursive: true, force: true }); jest.restoreAllMocks(); });

    test('solo se ejecuta si la última tiene más de 24 h', async () => {
        const ejecutar = jest.fn().mockResolvedValue({ ok: true });
        const reciente = carpeta(0.5);
        await respaldo.revisar({ ejecutar, base });
        expect(ejecutar).not.toHaveBeenCalled();
        fs.rmSync(reciente, { recursive: true });
        carpeta(2);
        await respaldo.revisar({ ejecutar, base });
        expect(ejecutar).toHaveBeenCalledTimes(1);
    });
    test('borra las automáticas viejas, nunca las manuales ni otras carpetas', async () => {
        const vieja = carpeta(40, true); const manual = carpeta(50, false); const nueva = carpeta(5, true);
        const otra = path.join(base, 'mis-cosas'); fs.mkdirSync(otra);
        await respaldo.revisar({ ejecutar: async () => ({ ok: true }), base });
        expect([vieja, manual, nueva, otra].map((d) => fs.existsSync(d))).toEqual([false, true, true, true]);
    });
    test('si falla avisa al equipo y no borra nada', async () => {
        const vieja = carpeta(40, true);
        await respaldo.revisar({ ejecutar: async () => ({ ok: false, detalle: 'x' }), base });
        expect(fs.existsSync(vieja)).toBe(true);
        expect(avisos.paraAdmins).toHaveBeenCalledTimes(1);
    });
    test('sin RESPALDO_CLAVE no se activa', () => {
        const antes = { ...process.env };
        process.env.NODE_ENV = 'development'; delete process.env.RESPALDO_CLAVE; delete process.env.JOBS_DESACTIVADOS;
        expect(respaldo.activo()).toBe(false);
        process.env.RESPALDO_CLAVE = 'una-clave-larga-123';
        expect(respaldo.activo()).toBe(true);
        process.env = antes;
    });
});
