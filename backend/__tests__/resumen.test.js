const mockQuery = jest.fn();
jest.mock('../models', () => ({ sequelize: { query: (...a) => mockQuery(...a), QueryTypes: { SELECT: 'SELECT' } } }));
jest.mock('../services/config', () => ({ leer: jest.fn(() => ({ stockMinimo: 5 })) }));
const { ESTADO_COTIZACION: EC, ESTADO_VENTA: EV } = require('../config/estados');
const configuracion = require('../services/config');
const router = require('../routes/resumen');

const pedir = async (ruta) => {
    const manejador = router.stack.find((c) => c.route?.path === ruta).route.stack[0].handle;
    const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
    await manejador({}, res);
    return res;
};

beforeEach(() => {
    mockQuery.mockReset();
    configuracion.leer.mockReturnValue({ stockMinimo: 5 });
    mockQuery.mockImplementation(async (sql) => {
        if (/FROM cotizaciones GROUP BY/.test(sql)) return [{ EstadoID: EC.PENDIENTE, n: 3 }, { EstadoID: EC.EN_REVISION, n: 2 }, { EstadoID: EC.APROBADA, n: 4 }];
        if (/FROM ventas GROUP BY/.test(sql)) return [{ EstadoID: EV.PENDIENTE, n: '7' }, { EstadoID: EV.PAGADA, n: 1 }, { EstadoID: EV.EN_PRODUCCION, n: 5 }];
        if (/COUNT\(\*\) n FROM inventarioproducto/.test(sql)) return [{ n: 800 }];
        if (/COUNT.*detallecotizacion/s.test(sql)) return [{ n: 2 }];
        if (/COUNT.*ComprobanteTransferencia/s.test(sql)) return [{ n: 6 }];
        return [];
    });
});

test('pendientes: mismos números de siempre, y el stock bajo sin tope de 500', async () => {
    const { cuerpo } = await pedir('/pendientes');
    expect(cuerpo).toEqual({
        cotizacionesPendientes: 3, cotizacionesSinPrecio: 2, cotizacionesAprobadasSinRespuesta: 4, pedidosPendientes: 7, comprobantesPorRevisar: 6,
        pedidosPorProducir: 1, pedidosEnProduccion: 5, pedidosListos: 0, stockBajoCount: 800, cotizacionesPorAtender: 5, total: 5 + 6 + 1 + 5 + 0,
    });
    expect(mockQuery).toHaveBeenCalledTimes(5);
});

test('sin mínimo configurado no consulta inventario', async () => {
    configuracion.leer.mockReturnValue({ stockMinimo: 0 });
    const { cuerpo } = await pedir('/pendientes');
    expect(cuerpo.stockBajoCount).toBe(0);
    expect(mockQuery.mock.calls.some(([sql]) => /inventarioproducto/.test(sql))).toBe(false);
});

test('hoy: la lista va recortada pero el total es el real', async () => {
    const { cuerpo } = await pedir('/hoy');
    expect(cuerpo.totales.stockBajo).toBe(800);
    expect(mockQuery.mock.calls.some(([sql]) => /inventarioproducto.*LIMIT 30/s.test(sql))).toBe(true);
});

test('si la base falla responde 500 con mensaje genérico', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockQuery.mockRejectedValue(new Error('caída'));
    const res = await pedir('/pendientes');
    expect(res.codigo).toBe(500);
    expect(JSON.stringify(res.cuerpo)).not.toContain('caída');
    log.mockRestore();
});
