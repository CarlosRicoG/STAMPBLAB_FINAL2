// Editar perfil: un cliente necesita su contraseña actual para cambiar correo o contraseña; el administrador también para SU cuenta, no para la de otros.
jest.mock('../models', () => ({
    Usuario: { findByPk: jest.fn(), findOne: jest.fn() },
    Rol: {},
    sequelize: {},
}));
jest.mock('bcryptjs', () => ({ hash: jest.fn().mockResolvedValue('hash_nuevo'), compare: jest.fn() }));
jest.mock('../services/sesion', () => ({ revocarTodas: jest.fn().mockResolvedValue() }));

const { Usuario } = require('../models');
const bcrypt = require('bcryptjs');
const sesion = require('../services/sesion');
const { updateUsuario } = require('../controllers/usuarioController');

const mockRes = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
let fila;
beforeEach(() => {
    jest.clearAllMocks();
    fila = { DocumentoID: 20000, Nombre: 'Ana', Correo: 'ana@x.com', Contraseña: 'hash_guardado', RolID: 2, Direccion: 'a', Telefono: '1', update: jest.fn().mockResolvedValue() };
    Usuario.findByPk.mockResolvedValue(fila);
    Usuario.findOne.mockResolvedValue(null);
});
const llamar = async (body, rol = 2, id = rol === 1 ? 1 : 20000) => { const res = mockRes(); await updateUsuario({ params: { id: '20000' }, body, usuario: { id, rol } }, res); return res; };

describe('updateUsuario: contraseña actual', () => {
    test('cliente cambia el correo sin contraseña actual: 400', async () => {
        const res = await llamar({ Correo: 'otro@x.com' });
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].mensaje).toMatch(/contraseña actual/);
        expect(fila.update).not.toHaveBeenCalled();
    });
    test('cliente cambia la contraseña sin la actual: 400', async () => {
        const res = await llamar({ Contraseña: 'Nueva12345' });
        expect(res.status).toHaveBeenCalledWith(400);
        expect(fila.update).not.toHaveBeenCalled();
    });
    test('contraseña actual incorrecta: 400 y no guarda', async () => {
        bcrypt.compare.mockResolvedValue(false);
        const res = await llamar({ Correo: 'otro@x.com', ContraseñaActual: 'mala' });
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].mensaje).toMatch(/no es correcta/);
        expect(bcrypt.compare).toHaveBeenCalledWith('mala', 'hash_guardado');
        expect(fila.update).not.toHaveBeenCalled();
    });
    test('contraseña actual correcta: cambia correo y clave y revoca sesiones', async () => {
        bcrypt.compare.mockResolvedValue(true);
        const res = await llamar({ Correo: 'otro@x.com', Contraseña: 'Nueva12345', ContraseñaActual: 'Vieja12345' });
        expect(res.status).not.toHaveBeenCalledWith(400);
        expect(fila.update).toHaveBeenCalled();
        expect(sesion.revocarTodas).toHaveBeenCalledWith(20000);
    });
    test('cliente cambia solo nombre/teléfono/dirección o repite su mismo correo: no pide la actual', async () => {
        const res = await llamar({ Nombre: 'Ana B', Telefono: '3001112222', Direccion: 'x', Correo: 'ana@x.com', Contraseña: '' });
        expect(res.status).not.toHaveBeenCalledWith(400);
        expect(bcrypt.compare).not.toHaveBeenCalled();
        expect(fila.update).toHaveBeenCalled();
        expect(sesion.revocarTodas).not.toHaveBeenCalled();
    });
    test('admin cambia su propio correo o clave sin la actual: 400', async () => {
        for (const body of [{ Correo: 'otro@x.com' }, { Contraseña: 'Nueva12345' }]) {
            const res = await llamar(body, 1, 20000);
            expect(res.status).toHaveBeenCalledWith(400);
        }
        expect(fila.update).not.toHaveBeenCalled();
    });
    test('admin edita a otro usuario sin contraseña actual', async () => {
        const res = await llamar({ Correo: 'otro@x.com', Contraseña: 'Nueva12345' }, 1);
        expect(res.status).not.toHaveBeenCalledWith(400);
        expect(bcrypt.compare).not.toHaveBeenCalled();
        expect(fila.update).toHaveBeenCalled();
    });
    test('cambio de rol por el admin revoca las sesiones del usuario', async () => {
        await llamar({ RolID: 3 }, 1);
        expect(sesion.revocarTodas).toHaveBeenCalledWith(20000);
    });
});
