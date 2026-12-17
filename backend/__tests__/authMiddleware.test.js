jest.mock('../services/sesion', () => ({ estaVigente: jest.fn(), renovacion: jest.fn() }));
const jwt = require('jsonwebtoken');
const sesion = require('../services/sesion');
const SECRET = require('../config/jwt');
const { verificarToken, soloAdmin, adminParaEscritura, propioOAdmin, esAdmin, admin } = require('../middleware/authMiddleware');

const resFalso = () => {
    const res = { headers: {} };
    res.status = jest.fn((c) => { res.codigo = c; return res; });
    res.json = jest.fn((b) => { res.cuerpo = b; return res; });
    res.setHeader = jest.fn((k, v) => { res.headers[k] = v; });
    return res;
};
const firmar = (extra = {}, opts = {}) => jwt.sign({ id: '123', rol: 2, ...extra }, SECRET, { expiresIn: '1h', ...opts });
const pedir = (mw, req) => new Promise((resolve) => {
    const res = resFalso();
    const fin = () => resolve({ res, siguio: true });
    Promise.resolve(mw(req, res, fin)).then(() => { if (res.codigo) resolve({ res, siguio: false }); });
});

beforeEach(() => { sesion.estaVigente.mockReset().mockResolvedValue(true); sesion.renovacion.mockReset().mockReturnValue(null); });

describe('verificarToken', () => {
    test('sin Authorization: 403', async () => {
        const { res, siguio } = await pedir(verificarToken, { headers: {} });
        expect(res.codigo).toBe(403); expect(siguio).toBe(false);
    });
    test('token basura: 401', async () => {
        const { res } = await pedir(verificarToken, { headers: { authorization: 'Bearer basura' } });
        expect(res.codigo).toBe(401);
    });
    test('token firmado con otro secreto: 401', async () => {
        const t = jwt.sign({ id: '1', rol: 1 }, 'otro-secreto');
        const { res } = await pedir(verificarToken, { headers: { authorization: 'Bearer ' + t } });
        expect(res.codigo).toBe(401);
    });
    test('token vencido: 401', async () => {
        const { res } = await pedir(verificarToken, { headers: { authorization: 'Bearer ' + firmar({}, { expiresIn: -10 }) } });
        expect(res.codigo).toBe(401);
    });
    test('token de otro tipo (recuperación) no sirve como sesión', async () => {
        const { res } = await pedir(verificarToken, { headers: { authorization: 'Bearer ' + firmar({ tipo: 'recuperacion' }) } });
        expect(res.codigo).toBe(401);
        expect(sesion.estaVigente).not.toHaveBeenCalled();
    });
    test('sesión cerrada o invalidada: 401', async () => {
        sesion.estaVigente.mockResolvedValue(false);
        const { res, siguio } = await pedir(verificarToken, { headers: { authorization: 'Bearer ' + firmar() } });
        expect(res.codigo).toBe(401); expect(siguio).toBe(false);
    });
    test('token válido: deja req.usuario y continúa', async () => {
        const req = { headers: { authorization: 'Bearer ' + firmar() } };
        const { siguio } = await pedir(verificarToken, req);
        expect(siguio).toBe(true);
        expect(req.usuario).toMatchObject({ id: '123', rol: 2 });
    });
    test('acepta el token sin el prefijo Bearer', async () => {
        const { siguio } = await pedir(verificarToken, { headers: { authorization: firmar() } });
        expect(siguio).toBe(true);
    });
    test('si toca renovar, manda el token nuevo en X-Token-Renovado', async () => {
        sesion.renovacion.mockReturnValue('token-nuevo');
        const { res, siguio } = await pedir(verificarToken, { headers: { authorization: 'Bearer ' + firmar() } });
        expect(siguio).toBe(true);
        expect(res.headers['X-Token-Renovado']).toBe('token-nuevo');
    });
});

describe('roles', () => {
    test('esAdmin: solo rol 1 (también como texto)', () => {
        expect(esAdmin({ usuario: { rol: 1 } })).toBe(true);
        expect(esAdmin({ usuario: { rol: '1' } })).toBe(true);
        expect(esAdmin({ usuario: { rol: 2 } })).toBe(false);
        expect(esAdmin({})).toBe(false);
    });
    test('soloAdmin: un cliente recibe 403', async () => {
        const { res, siguio } = await pedir(soloAdmin, { usuario: { rol: 2 } });
        expect(res.codigo).toBe(403); expect(siguio).toBe(false);
    });
    test('soloAdmin: el admin pasa', async () => {
        expect((await pedir(soloAdmin, { usuario: { rol: 1 } })).siguio).toBe(true);
    });
    test('admin es token + rol, en ese orden', () => {
        expect(admin).toEqual([verificarToken, soloAdmin]);
    });
});

describe('adminParaEscritura', () => {
    test('las lecturas (GET/HEAD/OPTIONS) son públicas', async () => {
        for (const method of ['GET', 'HEAD', 'OPTIONS']) {
            expect((await pedir(adminParaEscritura, { method, headers: {} })).siguio).toBe(true);
        }
    });
    test('escribir sin token: 403', async () => {
        const { res, siguio } = await pedir(adminParaEscritura, { method: 'POST', headers: {} });
        expect(res.codigo).toBe(403); expect(siguio).toBe(false);
    });
    test('escribir como cliente: 403', async () => {
        const { res, siguio } = await pedir(adminParaEscritura, { method: 'DELETE', headers: { authorization: 'Bearer ' + firmar({ rol: 2 }) } });
        expect(res.codigo).toBe(403); expect(siguio).toBe(false);
    });
    test('escribir como admin: pasa', async () => {
        expect((await pedir(adminParaEscritura, { method: 'PUT', headers: { authorization: 'Bearer ' + firmar({ rol: 1 }) } })).siguio).toBe(true);
    });
});

describe('propioOAdmin', () => {
    const mw = propioOAdmin('documento');
    test('el propio usuario pasa', async () => {
        expect((await pedir(mw, { usuario: { id: '123', rol: 2 }, params: { documento: '123' } })).siguio).toBe(true);
    });
    test('otro cliente: 403', async () => {
        const { res, siguio } = await pedir(mw, { usuario: { id: '123', rol: 2 }, params: { documento: '999' } });
        expect(res.codigo).toBe(403); expect(siguio).toBe(false);
    });
    test('el admin ve a cualquiera', async () => {
        expect((await pedir(mw, { usuario: { id: '1', rol: 1 }, params: { documento: '999' } })).siguio).toBe(true);
    });
    test('compara como texto (número vs cadena)', async () => {
        expect((await pedir(mw, { usuario: { id: 123, rol: 2 }, params: { documento: '123' } })).siguio).toBe(true);
    });
});
