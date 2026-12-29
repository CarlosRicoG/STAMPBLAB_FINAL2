const { formatear } = require('../utils/fechas');
const plantillas = require('../services/plantillas');
const { fechaLarga } = require('../utils/pdfEstilo');

describe('fechas en la hora del negocio (sin depender del reloj del servidor)', () => {
    const antes = process.env.ZONA_HORARIA;
    beforeEach(() => { delete process.env.ZONA_HORARIA; });
    afterAll(() => { if (antes === undefined) delete process.env.ZONA_HORARIA; else process.env.ZONA_HORARIA = antes; });

    test('un pedido de las 8 p. m. en Colombia conserva su día y su hora', () => {
        const t = formatear('2026-12-29T01:00:00Z', { dateStyle: 'long', timeStyle: 'short' });
        expect(t).toMatch(/28 de diciembre de 2026/);
        expect(t).toMatch(/8:00/);
        expect(fechaLarga(new Date('2026-12-29T01:00:00Z'))).toMatch(/28 de diciembre/);
    });

    test('una fecha sin hora no se corre de día, en ninguna zona', () => {
        for (const z of ['-05:00', '+00:00', '+09:00', '-11:00']) {
            process.env.ZONA_HORARIA = z;
            expect(fechaLarga('2026-10-28')).toMatch(/28 de octubre/);
        }
    });

    test('una zona mal escrita usa Colombia', () => {
        process.env.ZONA_HORARIA = 'Bogota';
        expect(formatear('2026-12-29T01:00:00Z', { day: 'numeric' })).toBe('28');
    });

    test('el correo del pedido muestra la entrega estimada en hora de Colombia', () => {
        const { html } = plantillas.pedidoEstado({ usuario: { Nombre: 'Ana' }, venta: { VentaID: 1, Total: 1000 }, estadoNombre: 'En Producción', fechaEstimada: '2026-12-31T03:00:00Z' });
        expect(html).toContain('30 de diciembre de 2026');
    });
});
