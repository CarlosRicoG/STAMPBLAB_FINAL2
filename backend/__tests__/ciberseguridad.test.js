jest.mock('../models', () => ({})); // los límites no tocan la base
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crearLimiteLogin, crearLimiteClaveActual, claveCorreo } = require('../middleware/limites');
const { validarContrasena } = require('../utils/contrasenas');
const { esArchivoImagen } = require('../utils/imagenes');
const { revisarTexto, esEnvReal } = require('../../.github/scripts/buscar-secretos');

let servidor;
const levantar = (app) => new Promise((ok) => { servidor = app.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${servidor.address().port}`)); });
afterEach(() => new Promise((ok) => { if (!servidor) return ok(); servidor.close(ok); servidor = null; }));
const post = (url, cuerpo, cabeceras = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: JSON.stringify(cuerpo) }).then((r) => r.status);

describe('límites por cuenta', () => {
    const antes = { ...process.env };
    afterEach(() => { process.env = { ...antes }; });

    test('login: bloquea la cuenta atacada (aunque varíe el correo) y no a las demás', async () => {
        process.env.LOGIN_MAX_FALLOS_CUENTA = '3';
        const app = express(); app.use(express.json());
        app.post('/login', crearLimiteLogin(), (req, res) => res.status(req.body.ok ? 200 : 401).json({}));
        const url = (await levantar(app)) + '/login';
        for (const Correo of ['ana@x.com', 'ANA@x.com', ' ána@x.com ']) expect(await post(url, { Correo })).toBe(401);
        expect(await post(url, { Correo: 'ana@x.com', ok: true })).toBe(429);
        expect(await post(url, { Correo: 'luis@x.com', ok: true })).toBe(200);
    });

    test('login: entrar bien muchas veces no bloquea', async () => {
        process.env.LOGIN_MAX_FALLOS_CUENTA = '2';
        const app = express(); app.use(express.json());
        app.post('/login', crearLimiteLogin(), (req, res) => res.json({}));
        const url = (await levantar(app)) + '/login';
        for (let i = 0; i < 6; i++) expect(await post(url, { Correo: 'ana@x.com' })).toBe(200);
    });

    test('sin variable propia, el tope por cuenta es el triple del tope por IP', () => {
        expect(claveCorreo({ body: { Correo: 'Ána@X.com' } })).toBe('login:ana@x.com');
        expect(claveCorreo({ body: {} })).toBe('login:');
        expect(claveCorreo({ body: { Correo: { x: 1 } } })).toBe('login:');
    });

    test('contraseña actual: solo cuentan las incorrectas, por usuario, y el administrador no tiene límite', async () => {
        process.env.CLAVE_ACTUAL_MAX_FALLOS = '2';
        const app = express(); app.use(express.json());
        app.use((req, res, next) => { req.usuario = { id: req.headers['x-id'], rol: Number(req.headers['x-rol'] || 2) }; next(); });
        app.post('/u', crearLimiteClaveActual(), (req, res) => { if (req.body.mala) res.locals.claveActualIncorrecta = true; res.status(req.body.mala ? 400 : 200).json({}); });
        const url = (await levantar(app)) + '/u';
        for (let i = 0; i < 4; i++) expect(await post(url, {}, { 'x-id': '1' })).toBe(200);
        expect(await post(url, { mala: true }, { 'x-id': '1' })).toBe(400);
        expect(await post(url, { mala: true }, { 'x-id': '1' })).toBe(400);
        expect(await post(url, {}, { 'x-id': '1' })).toBe(429);
        expect(await post(url, {}, { 'x-id': '2' })).toBe(200);
        for (let i = 0; i < 4; i++) expect(await post(url, { mala: true }, { 'x-id': '9', 'x-rol': '1' })).toBe(400);
    });
});

describe('contraseñas comunes', () => {
    test.each(['password1', 'Password123', 'Stamplab2026', '12345678a', 'COLOMBIA123'])('%s se rechaza', (c) => expect(validarContrasena(c)).toMatch(/muy común/));
    test.each(['Nueva12345', 'Cliente123*', 'mi perro 4 patas'])('%s se acepta', (c) => expect(validarContrasena(c)).toBeNull());
});

describe('JWT_SECRET', () => {
    const antes = { ...process.env };
    afterEach(() => { process.env = { ...antes }; jest.resetModules(); jest.restoreAllMocks(); });
    const cargar = (secreto, entorno) => { jest.resetModules(); process.env.JWT_SECRET = secreto; process.env.NODE_ENV = entorno; return require('../config/jwt'); };

    test('corto: en producción no arranca; en desarrollo solo avisa', () => {
        expect(() => cargar('corto-pero-propio', 'production')).toThrow(/32 caracteres/);
        const aviso = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(cargar('corto-pero-propio', 'development')).toBe('corto-pero-propio');
        expect(aviso).toHaveBeenCalled();
    });
    test('largo: arranca en producción', () => { const s = 'x9'.repeat(20); expect(cargar(s, 'production')).toBe(s); });
});

describe('contenido real de la imagen subida', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'img-'));
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
    const archivo = (nombre, datos) => { const r = path.join(dir, nombre); fs.writeFileSync(r, datos); return r; };

    test('acepta una imagen aunque la extensión no coincida', async () => {
        const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
        expect(await esArchivoImagen(archivo('a.jpg', png))).toBe(true);
    });
    test('rechaza texto disfrazado y archivos vacíos', async () => {
        expect(await esArchivoImagen(archivo('b.png', '<?php echo 1; ?> hola mundo'))).toBe(false);
        expect(await esArchivoImagen(archivo('c.png', ''))).toBe(false);
    });
});

describe('buscador de secretos del CI', () => {
    test('detecta claves y no marca ejemplos', () => {
        expect(revisarTexto('MAIL_PASS=' + 'abcd '.repeat(4).trim())).toHaveLength(1);
        expect(revisarTexto('x\n-----BEGIN RSA ' + 'PRIVATE KEY-----')).toEqual([{ linea: 2, tipo: 'clave privada' }]);
        expect(revisarTexto('gh' + 'p_' + 'a1'.repeat(18))).toHaveLength(1);
        expect(revisarTexto('MAIL_PASS=\nMAIL_PASS: ${MAIL_PASS:-}\npass: process.env.MAIL_PASS')).toEqual([]);
        expect(esEnvReal('backend/.env')).toBe(true);
        expect(esEnvReal('.env.example')).toBe(false);
    });
});
