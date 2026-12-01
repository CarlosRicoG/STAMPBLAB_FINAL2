// Entradas inválidas -> 400 con mensaje (antes eran 500 o pasaban sin validar). Sin base de datos.
jest.mock('../models', () => {
    const mk = () => ({ findAll: jest.fn().mockResolvedValue([]), findByPk: jest.fn(), findOne: jest.fn(), create: jest.fn(), count: jest.fn(), findAndCountAll: jest.fn() });
    return {
        Producto: mk(), Proveedor: mk(), Compra: mk(), Parte: mk(), Color: mk(), Tecnica: mk(), Talla: mk(), Estado: mk(),
        CotizacionTecnica: mk(), DetalleCotizacion: mk(), Cotizacion: mk(), CotizacionTalla: mk(), CotizacionColor: mk(), CotizacionInsumo: mk(),
        InventarioProducto: mk(), Insumo: mk(), sequelize: { transaction: jest.fn() },
    };
});
jest.mock('../controllers/cotizacionController', () => ({ calcularValorTotalCotizacion: jest.fn().mockResolvedValue(100) }));

const db = require('../models');
const { calcularValorTotalCotizacion } = require('../controllers/cotizacionController');
const res = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
const codigo = (r) => r.status.mock.calls[0]?.[0];

describe('productoController', () => {
    const c = require('../controllers/productoController');
    beforeEach(() => jest.clearAllMocks());
    test('crear: precio sobre el máximo -> 400', async () => {
        const r = res(); await c.createProducto({ body: { Nombre: 'A', PrecioBase: 1e10 } }, r);
        expect(codigo(r)).toBe(400); expect(db.Producto.create).not.toHaveBeenCalled();
    });
    test('crear: nombre no texto -> 400', async () => {
        const r = res(); await c.createProducto({ body: { Nombre: 5, PrecioBase: 1 } }, r); expect(codigo(r)).toBe(400);
    });
    test('crear válido sigue funcionando', async () => {
        db.Producto.create.mockResolvedValue({ ProductoID: 1 });
        const r = res(); await c.createProducto({ body: { Nombre: ' A ', PrecioBase: 99999999.99 } }, r);
        expect(codigo(r)).toBe(201); expect(db.Producto.create.mock.calls[0][0].Nombre).toBe('A');
    });
    test('editar: nombre solo espacios -> 400; sin nombre conserva', async () => {
        const p = { Nombre: 'X', getDataValue: jest.fn(), update: jest.fn() };
        db.Producto.findByPk.mockResolvedValue(p);
        let r = res(); await c.updateProducto({ params: { id: 1 }, body: { Nombre: '   ' } }, r);
        expect(codigo(r)).toBe(400); expect(p.update).not.toHaveBeenCalled();
        r = res(); await c.updateProducto({ params: { id: 1 }, body: { PrecioBase: 5 } }, r);
        expect(p.update).toHaveBeenCalledWith(expect.objectContaining({ Nombre: 'X', PrecioBase: 5 }));
    });
    test('editar: precio sobre el máximo -> 400', async () => {
        db.Producto.findByPk.mockResolvedValue({ getDataValue: jest.fn(), update: jest.fn() });
        const r = res(); await c.updateProducto({ params: { id: 1 }, body: { PrecioBase: 100000000 } }, r); expect(codigo(r)).toBe(400);
    });
    test('listar: limit tiene tope de 1000', async () => {
        db.Producto.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
        await c.getAllProductos({ query: { limit: '999999', page: '1' } }, res());
        expect(db.Producto.findAndCountAll.mock.calls[0][0].limit).toBe(1000);
    });
});

describe('proveedorController', () => {
    const c = require('../controllers/proveedorController');
    beforeEach(() => jest.clearAllMocks());
    test('crear: Nit numérico -> 400 (antes 500)', async () => {
        const r = res(); await c.createProveedor({ body: { Nit: 123, Nombre: 'A' } }, r); expect(codigo(r)).toBe(400);
    });
    test('crear: correo inválido -> 400', async () => {
        const r = res(); await c.createProveedor({ body: { Nit: '1', Nombre: 'A', Correo: 'nope' } }, r); expect(codigo(r)).toBe(400);
    });
    test('crear válido', async () => {
        db.Proveedor.findOne.mockResolvedValue(null); db.Proveedor.create.mockResolvedValue({});
        const r = res(); await c.createProveedor({ body: { Nit: ' 1 ', Nombre: 'A', Correo: 'a@b.co' } }, r); expect(codigo(r)).toBe(201);
    });
    test('editar: Nit no texto -> 400; permite vaciar correo', async () => {
        const p = { Nit: '1', Nombre: 'A', Correo: 'a@b.co', Telefono: '3', Direccion: 'x', Estado: true, save: jest.fn() };
        db.Proveedor.findOne.mockResolvedValue(p);
        db.sequelize.transaction.mockImplementation(async (fn) => fn({}));
        let r = res(); await c.updateProveedor({ params: { nit: '1' }, body: { Nit: 5 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.updateProveedor({ params: { nit: '1' }, body: { Correo: '', Telefono: '' } }, r);
        expect(p.Correo).toBe(''); expect(p.Telefono).toBe(''); expect(p.Direccion).toBe('x');
    });
});

describe('parteController', () => {
    const c = require('../controllers/parteController');
    beforeEach(() => jest.clearAllMocks());
    test.each([undefined, '  ', 5, 'x'.repeat(300)])('crear con Nombre %p -> 400', async (n) => {
        const r = res(); await c.createParte({ body: { Nombre: n } }, r); expect(codigo(r)).toBe(400); expect(db.Parte.create).not.toHaveBeenCalled();
    });
    test('crear duplicado -> 400; válido -> 201', async () => {
        db.Parte.findAll.mockResolvedValue([{ ParteID: 1, Nombre: 'Frente' }]);
        let r = res(); await c.createParte({ body: { Nombre: ' frente ' } }, r); expect(codigo(r)).toBe(400);
        db.Parte.findAll.mockResolvedValue([]); db.Parte.create.mockResolvedValue({});
        r = res(); await c.createParte({ body: { Nombre: ' Espalda ' } }, r);
        expect(codigo(r)).toBe(201); expect(db.Parte.create).toHaveBeenCalledWith({ Nombre: 'Espalda' });
    });
    test('editar: inválido -> 400', async () => {
        const p = { ParteID: 1, update: jest.fn() }; db.Parte.findByPk.mockResolvedValue(p);
        const r = res(); await c.updateParte({ params: { id: 1 }, body: { Nombre: {} } }, r); expect(codigo(r)).toBe(400); expect(p.update).not.toHaveBeenCalled();
    });
});

describe('color / talla / técnica', () => {
    beforeEach(() => jest.clearAllMocks());
    test('color: Nombre no string -> 400 en crear y editar', async () => {
        const c = require('../controllers/colorController');
        let r = res(); await c.createColor({ body: { Nombre: 123 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.updateColor({ params: { id: 1 }, body: { Nombre: ['a'] } }, r); expect(codigo(r)).toBe(400);
    });
    test('talla: Nombre no string o muy largo -> 400', async () => {
        const c = require('../controllers/tallaController');
        let r = res(); await c.createTalla({ body: { Nombre: 5 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.createTalla({ body: { Nombre: 'x'.repeat(256) } }, r); expect(codigo(r)).toBe(400);
        db.Talla.findByPk.mockResolvedValue({ Nombre: 'S', Precio: null, TallaID: 1, update: jest.fn() });
        r = res(); await c.updateTalla({ params: { id: 1 }, body: { Nombre: 'x'.repeat(256) } }, r); expect(codigo(r)).toBe(400);
    });
    test('técnica: tipos inválidos -> 400; Estado "false" -> false', async () => {
        const c = require('../controllers/tecnicaController');
        let r = res(); await c.createTecnica({ body: { Nombre: 5, imagenTecnica: 'a' } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.createTecnica({ body: { Nombre: 'A', imagenTecnica: 'a', Descripcion: 7 } }, r); expect(codigo(r)).toBe(400);
        const t = { TecnicaID: 1, update: jest.fn() }; db.Tecnica.findByPk.mockResolvedValue(t);
        r = res(); await c.updateTecnica({ params: { id: 1 }, body: { Descripcion: 7 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.updateTecnica({ params: { id: 1 }, body: { Estado: 'false' } }, r);
        expect(t.update).toHaveBeenCalledWith({ Estado: false });
    });
});

describe('estadoController', () => {
    const c = require('../controllers/estadoController');
    beforeEach(() => jest.clearAllMocks());
    test('no renombra estados del sistema, sí permite el mismo nombre', async () => {
        const e = { EstadoID: 9, Nombre: 'Pagada', Tipo: 'venta', update: jest.fn() }; db.Estado.findByPk.mockResolvedValue(e);
        let r = res(); await c.updateEstado({ params: { id: 9 }, body: { Nombre: 'Cobrada' } }, r);
        expect(codigo(r)).toBe(400); expect(e.update).not.toHaveBeenCalled();
        r = res(); await c.updateEstado({ params: { id: 9 }, body: { Nombre: 'Pagada', Descripcion: 'x' } }, r);
        expect(e.update).toHaveBeenCalled();
    });
    test('estado propio: renombra, pero no a un duplicado del mismo tipo', async () => {
        const e = { EstadoID: 20, Nombre: 'A', Tipo: 'venta', update: jest.fn() }; db.Estado.findByPk.mockResolvedValue(e);
        db.Estado.findAll.mockResolvedValue([{ EstadoID: 9, Nombre: 'Pagada', Tipo: 'venta' }, { EstadoID: 3, Nombre: 'Libre', Tipo: 'cotizacion' }]);
        let r = res(); await c.updateEstado({ params: { id: 20 }, body: { Nombre: ' pagada ' } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.updateEstado({ params: { id: 20 }, body: { Nombre: 'Libre' } }, r); expect(e.update).toHaveBeenCalled();
    });
    test('crear: nombre inválido o muy largo -> 400', async () => {
        let r = res(); await c.createEstado({ body: { Nombre: 5, Tipo: 'venta' } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.createEstado({ body: { Nombre: 'x'.repeat(300), Tipo: 'venta' } }, r); expect(codigo(r)).toBe(400);
    });
});

describe('cotizaciontecnicaController.create', () => {
    const c = require('../controllers/cotizaciontecnicaController');
    beforeEach(() => { jest.clearAllMocks(); });
    const ok = { DetalleCotizacionID: 1, TecnicaID: 2, ParteID: 3, CostoTecnica: 50 };
    test.each([
        [{}], [{ ...ok, TecnicaID: 'a' }], [{ ...ok, CostoTecnica: -1 }], [{ ...ok, CostoTecnica: 1e10 }], [{ ...ok, Observaciones: {} }],
    ])('body inválido %j -> 400', async (body) => {
        const r = res(); await c.createCotizacionTecnica({ body }, r); expect(codigo(r)).toBe(400); expect(db.CotizacionTecnica.create).not.toHaveBeenCalled();
    });
    test('ids inexistentes -> 400', async () => {
        db.DetalleCotizacion.findByPk.mockResolvedValue(null);
        let r = res(); await c.createCotizacionTecnica({ body: ok }, r); expect(codigo(r)).toBe(400);
        db.DetalleCotizacion.findByPk.mockResolvedValue({ CotizacionID: 7, cotizacion: { EstadoID: 1 } });
        db.Tecnica.findByPk.mockResolvedValue(null);
        r = res(); await c.createCotizacionTecnica({ body: ok }, r); expect(codigo(r)).toBe(400);
    });
    test('cotización congelada -> 400', async () => {
        db.DetalleCotizacion.findByPk.mockResolvedValue({ CotizacionID: 7, cotizacion: { EstadoID: 2 } });
        const r = res(); await c.createCotizacionTecnica({ body: ok }, r); expect(codigo(r)).toBe(400);
    });
    test('válido: solo campos permitidos y recalcula total', async () => {
        db.DetalleCotizacion.findByPk.mockResolvedValue({ CotizacionID: 7, cotizacion: { EstadoID: 1 } });
        db.Tecnica.findByPk.mockResolvedValue({}); db.Parte.findByPk.mockResolvedValue({});
        db.CotizacionTecnica.create.mockResolvedValue({ CotizacionTecnicaID: 9 });
        const r = res(); await c.createCotizacionTecnica({ body: { ...ok, CotizacionTecnicaID: 99, extra: 'x' } }, r);
        expect(codigo(r)).toBe(201);
        expect(db.CotizacionTecnica.create).toHaveBeenCalledWith({ DetalleCotizacionID: 1, TecnicaID: 2, ParteID: 3, ImagenDiseño: null, Observaciones: null, CostoTecnica: 50 });
        expect(calcularValorTotalCotizacion).toHaveBeenCalledWith(7);
    });
});

describe('detalle / talla / color / insumo de cotización: cantidades y precios', () => {
    beforeEach(() => jest.clearAllMocks());
    test('detalle: Cantidad 0 o decimal -> 400 al crear y editar (no se ignora)', async () => {
        const c = require('../controllers/detallecotizacionController');
        for (const Cantidad of [0, 1.5, -2, 'x', undefined]) {
            const r = res(); await c.createDetalleCotizacion({ body: { CotizacionID: 1, ProductoID: 1, Cantidad } }, r); expect(codigo(r)).toBe(400);
        }
        db.DetalleCotizacion.findByPk.mockResolvedValue({ CotizacionID: 1, Cantidad: 4, update: jest.fn() });
        db.Cotizacion.findByPk.mockResolvedValue({ EstadoID: 1 });
        const r = res(); await c.updateDetalleCotizacion({ params: { id: 1 }, body: { Cantidad: 0 } }, r); expect(codigo(r)).toBe(400);
    });
    test('talla: cantidad y precio inválidos -> 400; update sin Cantidad conserva', async () => {
        const c = require('../controllers/cotizaciontallaController');
        let r = res(); await c.createCotizacionTalla({ body: { Cantidad: 0, PrecioTalla: 1 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.createCotizacionTalla({ body: { Cantidad: 2, PrecioTalla: -1 } }, r); expect(codigo(r)).toBe(400);
        const t = { Cantidad: 3, PrecioTalla: 1, update: jest.fn() }; db.CotizacionTalla.findByPk.mockResolvedValue(t);
        r = res(); await c.updateCotizacionTalla({ params: { id: 1 }, body: { Cantidad: 0 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await c.updateCotizacionTalla({ params: { id: 1 }, body: { PrecioTalla: 0 } }, r);
        expect(t.update).toHaveBeenCalledWith({ Cantidad: 3, PrecioTalla: 0 });
    });
    test('color e insumo: cantidad inválida -> 400', async () => {
        const col = require('../controllers/cotizacioncolorController');
        const ins = require('../controllers/cotizacioninsumoController');
        let r = res(); await col.createCotizacionColor({ body: { Cantidad: 0 } }, r); expect(codigo(r)).toBe(400);
        r = res(); await ins.createCotizacionInsumo({ body: { CantidadRequerida: -1 } }, r); expect(codigo(r)).toBe(400);
        db.CotizacionColor.findByPk.mockResolvedValue({ Cantidad: 1, update: jest.fn() });
        r = res(); await col.updateCotizacionColor({ params: { id: 1 }, body: { Cantidad: 0 } }, r); expect(codigo(r)).toBe(400);
        db.CotizacionInsumo.findByPk.mockResolvedValue({ CantidadRequerida: 1, update: jest.fn() });
        r = res(); await ins.updateCotizacionInsumo({ params: { id: 1 }, body: { CantidadRequerida: 0 } }, r); expect(codigo(r)).toBe(400);
    });
});
