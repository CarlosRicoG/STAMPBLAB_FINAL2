// createVenta: Total + envío sobre el máximo DECIMAL(10,2) -> 400 (antes 500 al insertar). Sin base de datos.
jest.mock('../models', () => ({
    Venta: {}, Usuario: { findByPk: jest.fn().mockResolvedValue({ RolID: 2 }) }, DetalleVenta: {}, DetalleCompra: {}, Carrito: {},
    sequelize: { transaction: jest.fn() },
}));

const res = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
const codigo = (r) => r.status.mock.calls[0]?.[0];

describe('ventaController.crearVenta', () => {
    test('Total + envío sobre el máximo -> 400 antes de transaccionar', async () => {
        const { sequelize } = require('../models');
        const c = require('../controllers/ventaController');
        const r = res();
        await c.crearVenta({ body: { DocumentoID: 1, Subtotal: 1, Total: 100000000, detalles: [{}], tipoEntrega: 'retiro' }, usuario: { rol: 1, RolID: 1, id: 1 } }, r);
        expect(codigo(r)).toBe(400); expect(sequelize.transaction).not.toHaveBeenCalled();
    });
});

