const { leerPaginacion, listarPaginado, LIMITE_MAXIMO } = require('../utils/paginacion');

describe('leerPaginacion', () => {
    test('sin page ni limit no pagina (comportamiento anterior)', () => {
        expect(leerPaginacion({})).toBeNull();
        expect(leerPaginacion(undefined)).toBeNull();
        expect(leerPaginacion({ search: 'x' })).toBeNull();
    });
    test('page solo: 20 por página; calcula el offset', () => {
        expect(leerPaginacion({ page: '3' })).toEqual({ pagina: 3, limit: 20, offset: 40 });
    });
    test('valores inválidos o extremos se corrigen', () => {
        expect(leerPaginacion({ page: '-5', limit: 'abc' })).toEqual({ pagina: 1, limit: 20, offset: 0 });
        expect(leerPaginacion({ page: '1', limit: '999999' }).limit).toBe(LIMITE_MAXIMO);
        expect(leerPaginacion({ page: '1', limit: '0' }).limit).toBe(20);
    });
});

describe('listarPaginado', () => {
    const modelo = () => ({
        primaryKeyAttribute: 'Id',
        findAll: jest.fn().mockResolvedValue([{ a: 1 }]),
        findAndCountAll: jest.fn().mockResolvedValue({ count: 45, rows: [{ a: 1 }] }),
    });
    test('sin paginación devuelve el arreglo de findAll con las mismas opciones', async () => {
        const m = modelo();
        const r = await listarPaginado(m, { include: [] }, {});
        expect(r).toEqual([{ a: 1 }]);
        expect(m.findAll).toHaveBeenCalledWith({ include: [] });
        expect(m.findAndCountAll).not.toHaveBeenCalled();
    });
    test('con paginación devuelve el sobre y cuenta distinct, ordenado por clave', async () => {
        const m = modelo();
        const r = await listarPaginado(m, {}, { page: '2', limit: '20' });
        expect(r).toEqual({ datos: [{ a: 1 }], total: 45, pagina: 2, totalPaginas: 3, limit: 20 });
        expect(m.findAndCountAll).toHaveBeenCalledWith({ order: [['Id', 'ASC']], limit: 20, offset: 20, distinct: true });
    });
    test('respeta el order que ya trae el listado', async () => {
        const m = modelo();
        await listarPaginado(m, { order: [['CompraID', 'DESC']] }, { page: '1' });
        expect(m.findAndCountAll.mock.calls[0][0].order).toEqual([['CompraID', 'DESC']]);
    });
});
