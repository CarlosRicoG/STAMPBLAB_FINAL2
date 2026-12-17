const { Writable } = require('stream');
jest.mock('../models', () => ({
    Venta: { findByPk: jest.fn() }, Usuario: {}, Estado: {}, DetalleVenta: {}, Producto: {},
    Color: { findAll: jest.fn().mockResolvedValue([{ ColorID: 1, Nombre: 'Rojo' }]) },
    Talla: { findAll: jest.fn().mockResolvedValue([{ TallaID: 1, Nombre: 'M' }]) },
}));
const { Venta } = require('../models');
const { descargarComprobante } = require('../controllers/facturaController');

const resFalso = () => {
    const trozos = [];
    const res = new Writable({ write(c, _e, cb) { trozos.push(c); cb(); } });
    res.headers = {};
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = jest.fn((c) => { res.codigo = c; return res; });
    res.json = jest.fn((b) => { res.cuerpo = b; return res; });
    res.pdf = () => Buffer.concat(trozos);
    return res;
};
const terminado = (res) => new Promise((ok) => res.on('finish', ok));

const ventaBase = (extra = {}) => ({
    VentaID: 42, FechaVenta: '2026-12-01T10:00:00Z', DocumentoID: '1001', EstadoID: 1,
    MetodoPago: 'transferencia', TipoEntrega: 'envio', NombreReceptor: 'Ana', TelefonoEntrega: '3001234567',
    usuario: { Nombre: 'Cliente Prueba', Correo: 'c@test.com' }, estado: { Nombre: 'Pendiente' },
    detalles: [{ Cantidad: 2, PrecioUnitario: 25000, ColorID: 1, TallaID: 1, producto: { Nombre: 'Camiseta' } }],
    Total: 50000, ...extra,
});

describe('descargarComprobante', () => {
    beforeEach(() => Venta.findByPk.mockReset());

    test('venta inexistente: 404 y sin PDF', async () => {
        Venta.findByPk.mockResolvedValue(null);
        const res = resFalso();
        await descargarComprobante({ params: { id: '999' } }, res);
        expect(res.codigo).toBe(404);
        expect(res.cuerpo.message).toMatch(/no encontrada/i);
    });

    test('genera un PDF válido con cabeceras de descarga', async () => {
        Venta.findByPk.mockResolvedValue(ventaBase());
        const res = resFalso();
        const fin = terminado(res);
        await descargarComprobante({ params: { id: '42' } }, res);
        await fin;
        expect(res.headers['Content-Type']).toBe('application/pdf');
        expect(res.headers['Content-Disposition']).toContain('comprobante_venta_42.pdf');
        const pdf = res.pdf();
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        expect(pdf.length).toBeGreaterThan(1500);
    });

    test('no pide el comprobante base64 a la base (excluido del SELECT)', async () => {
        Venta.findByPk.mockResolvedValue(ventaBase());
        const res = resFalso();
        const fin = terminado(res);
        await descargarComprobante({ params: { id: '42' } }, res);
        await fin;
        expect(Venta.findByPk.mock.calls[0][1].attributes.exclude).toContain('ComprobanteTransferencia');
    });

    test('contraentrega sin envío, sin detalles ni datos opcionales: no revienta', async () => {
        Venta.findByPk.mockResolvedValue(ventaBase({ MetodoPago: 'contraentrega', TipoEntrega: 'retiro', detalles: [], usuario: null, estado: null }));
        const res = resFalso();
        const fin = terminado(res);
        await descargarComprobante({ params: { id: '7' } }, res);
        await fin;
        expect(res.pdf().subarray(0, 5).toString()).toBe('%PDF-');
    });

    test('si la base falla: 500 con mensaje, sin colgarse', async () => {
        Venta.findByPk.mockRejectedValue(new Error('db caída'));
        const res = resFalso();
        await descargarComprobante({ params: { id: '1' } }, res);
        expect(res.codigo).toBe(500);
    });
});
