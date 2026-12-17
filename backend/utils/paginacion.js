/**
 * Paginación opcional para listados. Sin `page` ni `limit` en la consulta devuelve el arreglo completo
 * (igual que antes: no cambia nada para quien ya consume el listado). Con alguno de los dos devuelve
 * { datos, total, pagina, totalPaginas, limit }.
 */
const LIMITE_MAXIMO = 500;
const LIMITE_POR_DEFECTO = 20;

const leerPaginacion = (query = {}) => {
    if (query.page === undefined && query.limit === undefined) return null;
    const pagina = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(LIMITE_MAXIMO, Math.max(1, parseInt(query.limit, 10) || LIMITE_POR_DEFECTO));
    return { pagina, limit, offset: (pagina - 1) * limit };
};

/** Ejecuta el listado de un modelo, paginado solo si la consulta lo pide. `opciones` son las de findAll. */
const listarPaginado = async (modelo, opciones, query) => {
    const pag = leerPaginacion(query);
    if (!pag) return modelo.findAll(opciones);
    const { count, rows } = await modelo.findAndCountAll({ order: [[modelo.primaryKeyAttribute, 'ASC']], ...opciones, limit: pag.limit, offset: pag.offset, distinct: true });
    return { datos: rows, total: count, pagina: pag.pagina, totalPaginas: Math.max(1, Math.ceil(count / pag.limit)), limit: pag.limit };
};

module.exports = { leerPaginacion, listarPaginado, LIMITE_MAXIMO, LIMITE_POR_DEFECTO };
