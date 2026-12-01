// Recuperación de contraseña: usa services/correo (modo archivo/SMTP/consola) y responde igual exista o no el correo.
jest.mock('../models', () => ({ Usuario: { findOne: jest.fn() } }));
process.env.JWT_SECRET = 'secreto-de-prueba-largo';
process.env.MAIL_MODO = 'archivo';
process.env.NODE_ENV = 'test';
const db = require('../models');
const correo = require('../services/correo');
const router = require('../routes/auth');

const handler = router.stack.find((l) => l.route && l.route.path === '/recuperar-password').route.stack.slice(-1)[0].handle;
const mockRes = () => { const r = {}; r.status = jest.fn().mockReturnValue(r); r.json = jest.fn().mockReturnValue(r); return r; };
const esperarCorreo = async () => { for (let i = 0; i < 20 && correo.buzon.length === 0; i++) await new Promise((r) => setImmediate(r)); };
beforeEach(() => { correo.buzon.length = 0; db.Usuario.findOne.mockReset(); });

test('correo no texto: 400', async () => {
    for (const Correo of [undefined, { $ne: 1 }, 123]) {
        const res = mockRes();
        await handler({ body: { Correo } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
    }
    expect(db.Usuario.findOne).not.toHaveBeenCalled();
});
test('correo inexistente: misma respuesta y no envía', async () => {
    db.Usuario.findOne.mockResolvedValue(null);
    const res = mockRes();
    await handler({ body: { Correo: 'no@x.com' } }, res);
    expect(res.json).toHaveBeenCalledWith({ mensaje: 'Si el correo existe, recibirás un enlace de recuperación' });
    expect(correo.buzon).toHaveLength(0);
});
test('correo existente: responde igual y el correo (con enlace) queda en el buzón del modo archivo', async () => {
    db.Usuario.findOne.mockResolvedValue({ DocumentoID: 20000, Nombre: 'Ana', Correo: 'ana@x.com', Contraseña: 'h' });
    const res = mockRes();
    await handler({ body: { Correo: 'ana@x.com' } }, res);
    expect(res.json).toHaveBeenCalledWith({ mensaje: 'Si el correo existe, recibirás un enlace de recuperación', estado: true });
    await esperarCorreo();
    expect(correo.buzon[0].para).toBe('ana@x.com');
    expect(correo.buzon[0].asunto).toBe('Recuperación de Contraseña - STAMPLAB');
    expect(correo.buzon[0].html).toMatch(/restablecercontraseña\?token=[\w.-]+/);
});
