/**
 * Puntos críticos contra la base real: contraseña actual del administrador, tope de pedidos pendientes (también con compras
 * simultáneas), reintento de compra sin duplicar, comprobante repetido o cambiado y stock de insumos.
 * El tope se prueba en una segunda API (puerto 3101, MAX_PEDIDOS_PENDIENTES=3): la principal corre sin tope para las demás.
 * Requisitos: como los demás conjuntos, y las variables DB_* / JWT_SECRET del backend (en CI o en backend/.env).
 */
const { spawn } = require('child_process');
const path = require('path');
const U = process.env.API_URL || 'http://127.0.0.1:3000/api';
const PUERTO = 3101;
const U2 = `http://127.0.0.1:${PUERTO}/api`;
const llamar = (base) => async (m, p, b, t) => {
    const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
    let j; try { j = await r.json(); } catch { j = null; }
    return { s: r.status, j };
};
const call = llamar(U);
const conTope = llamar(U2);
let bad = 0;
const si = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK   ' : 'FALLA') + ' ' + n + (!c ? '  -> ' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 250) : '')); };
const png = (n) => 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, n), Buffer.from(String(Date.now() + n))]).toString('base64');

(async () => {
    const ADM = '1000000001', CLI = '1000000002';
    const adm = (await call('POST', '/login', { Correo: 'admin@stamplab.com', 'Contraseña': 'Admin123*' })).j.token;
    const cli = (await call('POST', '/login', { Correo: 'cliente@stamplab.com', 'Contraseña': 'Cliente123*' })).j.token;
    const stock = async () => { const a = (await call('GET', '/inventarioproducto/1')).j; return a.Stock ?? a.datos?.Stock; };
    const fijarStock = (n) => call('PUT', '/inventarioproducto/1', { Stock: n }, adm);
    const original = await stock();
    const pedido = (extra = {}) => ({ Subtotal: 25000, Total: 25000, detalles: [{ ProductoID: 1, ColorID: 1, TallaID: 1, Cantidad: 1, PrecioUnitario: 25000, InventarioID: 1 }], ...extra });
    const creadas = [];
    const anotar = (r) => { if (r.s === 201) creadas.push(r.j.venta.VentaID); return r; };
    let api2 = null;
    let insumo = null;
    try {
        await fijarStock(50);

        console.log('--- 1. El administrador confirma su contraseña para cambiar correo o clave');
        let r = await call('PUT', '/usuarios/' + ADM, { Correo: 'ladron@prueba.com' }, adm); si('cambiar su correo sin la contraseña actual: 400', r.s === 400, r);
        r = await call('PUT', '/usuarios/' + ADM, { 'Contraseña': 'Robada12345', 'ContraseñaActual': 'no-es' }, adm); si('cambiar su clave con la actual equivocada: 400', r.s === 400, r);
        r = await call('PUT', '/usuarios/' + ADM, { Correo: 'admin@stamplab.com' }, adm); si('guardar el perfil sin cambiar el correo no la pide', r.s === 200, r);
        r = await call('PUT', '/usuarios/' + CLI, { Correo: 'cliente@stamplab.com', Nombre: 'Cliente Demo' }, adm); si('editar a otro usuario no la pide', r.s === 200, r);

        console.log('--- 2. Reintentar la misma compra no crea dos pedidos');
        const clavePedido = 'prueba-' + Date.now();
        const antes = await stock();
        const p1 = anotar(await call('POST', '/ventas', pedido({ clavePedido }), cli)); si('la primera vez se crea', p1.s === 201, p1);
        const p2 = await call('POST', '/ventas', pedido({ clavePedido }), cli);
        si('el reintento devuelve el mismo pedido', p2.s === 200 && p2.j.venta.VentaID === p1.j.venta.VentaID, p2);
        const clave2 = clavePedido + '-b';
        const varios = await Promise.all(Array.from({ length: 6 }, () => call('POST', '/ventas', pedido({ clavePedido: clave2 }), cli))); varios.forEach(anotar);
        si('seis envíos simultáneos: un solo pedido y ningún error', varios.filter((x) => x.s === 201).length === 1 && varios.filter((x) => x.s === 200).length === 5, varios.map((x) => x.s));
        si('el stock bajó solo 2', (await stock()) === antes - 2, String(await stock()));
        await call('PATCH', `/ventas/${p1.j.venta.VentaID}/cancelar`, null, cli);
        const p3 = anotar(await call('POST', '/ventas', pedido({ clavePedido }), cli)); si('si el primero se canceló, la compra crea otro pedido', p3.s === 201, p3);
        r = await call('POST', '/ventas', pedido({ clavePedido: "x' OR 1=1" }), cli); si('una clave con formato raro se rechaza', r.s === 400, r);

        console.log('--- 3 y 4. Comprobante repetido o cambiado');
        const A = png(1), B = png(2);
        const v1 = anotar(await call('POST', '/ventas', pedido({ metodoPago: 'transferencia', comprobanteTransferencia: A }), cli));
        const v2 = anotar(await call('POST', '/ventas', pedido({ metodoPago: 'transferencia', comprobanteTransferencia: A }), cli));
        si('el mismo comprobante no bloquea al cliente', v1.s === 201 && v2.s === 201, v2);
        const id2 = v2.j.venta.VentaID;
        const det = (await call('GET', '/ventas/' + id2, null, adm)).j;
        si('el administrador ve en qué otro pedido se usó', det.ComprobanteRepetidoEn?.includes(v1.j.venta.VentaID), det.ComprobanteRepetidoEn);
        si('el cliente no recibe ese aviso', !('ComprobanteRepetidoEn' in (await call('GET', '/ventas/' + id2, null, cli)).j));
        await call('PATCH', `/ventas/${id2}/comprobante`, { comprobanteTransferencia: B }, cli);
        r = await call('PATCH', `/ventas/${id2}/estado`, { EstadoID: 9, ComprobanteHash: det.ComprobanteHash }, adm); si('aprobar habiendo revisado el anterior: 409', r.s === 409, r);
        const det2 = (await call('GET', '/ventas/' + id2, null, adm)).j;
        si('con el comprobante nuevo ya no hay repetido', !det2.ComprobanteRepetidoEn, det2.ComprobanteRepetidoEn);
        r = await call('PATCH', `/ventas/${id2}/estado`, { EstadoID: 9, ComprobanteHash: det2.ComprobanteHash }, adm); si('aprobar el que se revisó funciona', r.s === 200, r);
        const hoy = (await call('GET', '/resumen/hoy', null, adm)).j;
        si('la bandeja "Hoy" trae la huella del comprobante', hoy.comprobantesPorRevisar.some((c) => c.comprobanteHash), hoy.comprobantesPorRevisar);

        console.log('--- 5. Editar un insumo no borra una compra');
        insumo = (await call('POST', '/insumos', { Nombre: 'ZZ Critico ' + Date.now(), Stock: 10, Tipo: 'Otro', Estado: true }, adm)).j?.insumo;
        const verInsumo = async () => { const x = (await call('GET', '/insumos/' + insumo.InsumoID, null, adm)).j; return Number((x.datos || x).Stock); };
        await call('PUT', '/insumos/' + insumo.InsumoID, { Stock: 25 }, adm); // entra mercancía mientras el formulario sigue abierto con 10
        r = await call('PUT', '/insumos/' + insumo.InsumoID, { Nombre: insumo.Nombre + ' b', Stock: 10, StockAnterior: 10 }, adm);
        si('guardar sin tocar la cantidad conserva 25', r.s === 200 && (await verInsumo()) === 25, r);
        r = await call('PUT', '/insumos/' + insumo.InsumoID, { Stock: 12, StockAnterior: 10 }, adm); si('cambiarla con un dato viejo: 409', r.s === 409 && (await verInsumo()) === 25, r);

        console.log('--- 6. Tope de pedidos pendientes por cliente');
        api2 = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PUERTO), MAX_PEDIDOS_PENDIENTES: '3', JOBS_DESACTIVADOS: '1' }, stdio: 'ignore' });
        for (let i = 0; i < 40; i++) { if (await fetch(U2 + '/salud').then((x) => x.ok).catch(() => false)) break; await new Promise((ok) => setTimeout(ok, 500)); }
        const doc = String(3e9 + (Date.now() % 1e9));
        const nuevo = (await conTope('POST', '/registro', { DocumentoID: doc, Nombre: 'ZZ Tope', Correo: `tope${doc}@prueba.com`, Telefono: '3001112222', Direccion: 'x', 'Contraseña': 'Tope12345x', AceptaPrivacidad: true, VersionPolitica: 'prueba' })).j?.token;
        const base = await stock();
        const rafaga = await Promise.all(Array.from({ length: 8 }, () => conTope('POST', '/ventas', pedido(), nuevo))); rafaga.forEach(anotar);
        si('ocho compras simultáneas: solo entran 3 y las demás reciben 409', rafaga.filter((x) => x.s === 201).length === 3 && rafaga.filter((x) => x.s === 409).length === 5, rafaga.map((x) => x.s));
        si('las rechazadas no apartan stock', (await stock()) === base - 3, String(await stock()));
        r = anotar(await conTope('POST', '/cotizaciones/inteligente', { detalles: [{ ProductoID: 1, Cantidad: 1, TraePrenda: false, tallas: [{ TallaID: 1, Cantidad: 1 }], colores: [{ ColorID: 1, Cantidad: 1 }], insumos: [], tecnicas: [] }] }, nuevo));
        si('el cotizador sin diseños tampoco lo esquiva', r.s === 409, r);
        r = anotar(await conTope('POST', '/ventas', pedido({ DocumentoID: doc }), adm)); si('el administrador sí puede crearle otro', r.s === 201, r);
        await conTope('PATCH', `/ventas/${r.j?.venta?.VentaID}/cancelar`, null, adm);
        await conTope('PATCH', `/ventas/${rafaga.find((x) => x.s === 201)?.j.venta.VentaID}/cancelar`, null, nuevo);
        r = anotar(await conTope('POST', '/ventas', pedido(), nuevo)); si('al cancelar uno puede volver a comprar', r.s === 201, r);
        for (const id of creadas) { await call('PATCH', `/ventas/${id}/cancelar`, null, adm); }
        await call('DELETE', '/usuarios/' + doc, null, adm);
    } catch (e) { bad++; console.log('EXC', e.stack); } finally {
        for (const id of creadas) {
            await call('PATCH', `/ventas/${id}/cancelar`, null, adm);
            await call('PATCH', `/ventas/${id}/reembolsado`, null, adm);
            await call('DELETE', '/ventas/' + id, null, adm);
        }
        if (insumo) await call('DELETE', '/insumos/' + insumo.InsumoID, null, adm);
        await fijarStock(original);
        if (api2) api2.kill();
    }
    console.log(bad ? `${bad} FALLAS` : 'TODO OK');
    process.exit(bad ? 1 : 0);
})();
