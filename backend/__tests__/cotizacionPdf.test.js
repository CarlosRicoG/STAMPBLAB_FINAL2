// PDF de cotización: 404, exige precio en todos los diseños, genera un PDF válido y no descarga URLs del cliente
const { Writable } = require('stream');
jest.mock('../models', () => ({
    Cotizacion: { findByPk: jest.fn(), create: jest.fn() },
    DetalleCotizacion: { create: jest.fn() }, Usuario: { findByPk: jest.fn() },
    Estado: {}, Color: {}, Parte: {}, Tecnica: {}, SubParte: undefined,
    CotizacionTecnica: { bulkCreate: jest.fn(), count: jest.fn() },
    CotizacionTalla: { bulkCreate: jest.fn() }, CotizacionColor: { bulkCreate: jest.fn() }, CotizacionInsumo: { bulkCreate: jest.fn() },
    Talla: {}, Insumo: {}, Producto: { findAll: jest.fn() }, Venta: {}, DetalleVenta: {}, InventarioProducto: {},
    sequelize: { transaction: jest.fn() },
}));
jest.mock('../services/inventario', () => ({ ErrorNegocio: class extends Error {} }));
jest.mock('../services/historial', () => ({ registrar: jest.fn() }));
jest.mock('../services/notificaciones', () => ({ cotizacionRecibida: jest.fn(), cotizacionEstado: jest.fn() }));
jest.mock('../utils/log', () => jest.fn());

const { Cotizacion } = require('../models');
const { descargarPdfCotizacion } = require('../controllers/cotizacionPdfController');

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

const cotizacion = (tecnicas) => ({
    CotizacionID: 15, ValorTotal: 126000, FechaCotizacion: '2026-12-01T10:00:00Z',
    usuario: { Nombre: 'Cliente Prueba', Correo: 'c@test.com', Telefono: '3001234567' }, estado: { Nombre: 'Pendiente' },
    detalles: [{
        Cantidad: 3, TraePrenda: false, producto: { Nombre: 'Camiseta', PrecioBase: 30000 },
        tecnicas, insumos: [], tallas: [{ Cantidad: 3, talla: { Nombre: 'M', Precio: 0 } }], colores: [{ color: { Nombre: 'Rojo' } }],
    }],
});
const tec = (extra = {}) => ({ CostoTecnica: 12000, tecnica: { Nombre: 'Serigrafía' }, parte: { Nombre: 'Pecho' }, ...extra });

beforeEach(() => Cotizacion.findByPk.mockReset());

describe('descargarPdfCotizacion', () => {
    test('cotización inexistente: 404', async () => {
        Cotizacion.findByPk.mockResolvedValue(null);
        const res = resFalso();
        await descargarPdfCotizacion({ params: { cotizacionID: '99' } }, res);
        expect(res.codigo).toBe(404);
    });

    test('un diseño sin precio: 400 y lista cuáles, sin generar PDF', async () => {
        Cotizacion.findByPk.mockResolvedValue(cotizacion([tec(), tec({ CostoTecnica: 0 })]));
        const res = resFalso();
        await descargarPdfCotizacion({ params: { cotizacionID: '15' } }, res);
        expect(res.codigo).toBe(400);
        expect(res.cuerpo.tecnicasSinCosto).toEqual(['Serigrafía en Pecho']);
        expect(res.headers['Content-Type']).toBeUndefined();
    });

    test('todo con precio: genera un PDF válido con cabeceras de descarga', async () => {
        Cotizacion.findByPk.mockResolvedValue(cotizacion([tec()]));
        const res = resFalso();
        const fin = terminado(res);
        await descargarPdfCotizacion({ params: { cotizacionID: '15' } }, res);
        await fin;
        expect(res.headers['Content-Type']).toBe('application/pdf');
        expect(res.headers['Content-Disposition']).toContain('cotizacion_15.pdf');
        const pdf = res.pdf();
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        expect(pdf.length).toBeGreaterThan(1500);
    });

    test('una imagen de diseño con URL externa se ignora (no se descarga) y el PDF sale igual', async () => {
        const fetchOriginal = global.fetch;
        global.fetch = jest.fn();
        Cotizacion.findByPk.mockResolvedValue(cotizacion([tec({ 'ImagenDiseño': 'http://169.254.169.254/latest/meta-data' })]));
        const res = resFalso();
        const fin = terminado(res);
        await descargarPdfCotizacion({ params: { cotizacionID: '15' } }, res);
        await fin;
        expect(global.fetch).not.toHaveBeenCalled();
        expect(res.pdf().subarray(0, 5).toString()).toBe('%PDF-');
        global.fetch = fetchOriginal;
    });

    test('una imagen de diseño que no existe en disco no rompe el PDF', async () => {
        Cotizacion.findByPk.mockResolvedValue(cotizacion([tec({ 'ImagenDiseño': '../../etc/passwd-no-existe.png' })]));
        const res = resFalso();
        const fin = terminado(res);
        await descargarPdfCotizacion({ params: { cotizacionID: '15' } }, res);
        await fin;
        expect(res.pdf().subarray(0, 5).toString()).toBe('%PDF-');
    });

    test('si la base falla: 500', async () => {
        Cotizacion.findByPk.mockRejectedValue(new Error('db caída'));
        const res = resFalso();
        await descargarPdfCotizacion({ params: { cotizacionID: '1' } }, res);
        expect(res.codigo).toBe(500);
    });
});
