/**
 * Paginación opcional de compras, insumos y proveedores contra MySQL real (los listados con include
 * uno-a-muchos + limit generan subconsultas: los mocks no las ejercitan). Solo lectura.
 */
try { require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') }); } catch { /* sin dotenv */ }
const U = process.env.API_URL || 'http://127.0.0.1:3000/api';
const call = async (m, p, b, t) => {
    const r = await fetch(U + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
    let j; try { j = await r.json(); } catch { j = null; }
    return { s: r.status, j };
};
let bad = 0;
const si = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK   ' : 'FALLA') + ' ' + n + (!c && d ? '  -> ' + d : '')); };

(async () => {
    const adm = (await call('POST', '/login', { Correo: 'admin@stamplab.com', 'Contraseña': process.env.ADMIN_PASSWORD_PRUEBAS || 'Admin123*' })).j.token;
    for (const ruta of ['/compras', '/insumos', '/proveedores']) {
        console.log('--- ' + ruta);
        const todo = await call('GET', ruta, null, adm);
        si(ruta + ' sin parámetros sigue devolviendo un arreglo', todo.s === 200 && Array.isArray(todo.j), 'status ' + todo.s);
        const total = Array.isArray(todo.j) ? todo.j.length : -1;

        const p1 = await call('GET', ruta + '?page=1&limit=2', null, adm);
        si(ruta + '?page=1&limit=2 responde 200 con el sobre', p1.s === 200 && Array.isArray(p1.j?.datos), 'status ' + p1.s);
        si('  total coincide con el listado completo', p1.j?.total === total, p1.j?.total + ' vs ' + total);
        si('  no devuelve más de 2 filas', (p1.j?.datos || []).length <= 2);
        si('  totalPaginas = ceil(total/2)', p1.j?.totalPaginas === Math.max(1, Math.ceil(total / 2)));

        // recorrer todas las páginas: sin repetidos y sumando el total
        const ids = [];
        const clave = (f) => f.CompraID ?? f.InsumoID ?? f.Nit ?? f.ProveedorID ?? JSON.stringify(f);
        for (let pg = 1; pg <= (p1.j?.totalPaginas || 1); pg++) {
            const r = await call('GET', `${ruta}?page=${pg}&limit=2`, null, adm);
            (r.j?.datos || []).forEach((f) => ids.push(clave(f)));
        }
        si('  recorrer las páginas da el total sin repetidos', ids.length === total && new Set(ids).size === total, `${ids.length}/${new Set(ids).size}/${total}`);

        const fuera = await call('GET', ruta + '?page=9999&limit=2', null, adm);
        si('  una página inexistente devuelve datos vacíos, no error', fuera.s === 200 && (fuera.j?.datos || []).length === 0);
        const raro = await call('GET', ruta + '?page=abc&limit=-3', null, adm);
        si('  valores raros no rompen (200)', raro.s === 200);
    }
    console.log(bad ? ('\n' + bad + ' FALLOS') : '\nTODO OK');
})().catch((e) => { console.log('EXC', e); process.exit(1); });
