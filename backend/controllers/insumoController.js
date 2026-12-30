const { listarPaginado } = require('../utils/paginacion');
const { sequelize, Insumo, Producto, DetalleCompra, InventarioProducto } = require('../models');
const { existeNombreEquivalente } = require('../utils/nombres');

// =========================================================
// Obtener todos los insumos (Nodos: 1 al 4)
// =========================================================
// La tienda solo necesita las telas y su recargo; existencias y demás insumos son datos internos del negocio
// (la base compara 'Tela' sin distinguir mayúsculas)
const CAMPOS_PUBLICOS = ['InsumoID', 'Nombre', 'Tipo', 'PrecioTela', 'Estado'];

exports.getAllInsumos = async (req, res) => {
  try {                                                                               // 1
    res.json(await listarPaginado(Insumo, req.vistaPublica ? { where: { Tipo: 'Tela' }, attributes: CAMPOS_PUBLICOS } : {}, req.query));                          // 2-3
  } catch (error) {                                                                   // 4
    res.status(500).json({
      message: 'Error al obtener insumos',
      error: error.message
    });
  }
};

// =========================================================
// Obtener un insumo por ID (Nodos: 1 al 7)
// =========================================================
exports.getInsumoById = async (req, res) => {
  try {
    const insumo = await Insumo.findByPk(req.params.id, req.vistaPublica ? { attributes: CAMPOS_PUBLICOS } : undefined);

    if (!insumo || (req.vistaPublica && String(insumo.Tipo).toLowerCase() !== 'tela')) {
      return res.status(404).json({ message: 'Insumo no encontrado' });
    }

    res.json(insumo);
  } catch (error) {
    res.status(500).json({
      message: 'Error al obtener insumo',
      error: error.message
    });
  }
};

// =========================================================
// Crear un nuevo insumo (Nodos: 1 al 17)
// =========================================================
exports.createInsumo = async (req, res) => {
  try {                                                                                 // 1
    const { Nombre, Stock, Estado, Tipo, PrecioTela } = req.body;                       // 2

    // validaciones básicas
    if (!Nombre || !Nombre.toString().trim()) {                                         // 3
      return res.status(400).json({ message: 'El Nombre es obligatorio.' });            // 4
    }

    if (!Tipo || !Tipo.toString().trim()) {                                             // 5
      return res.status(400).json({ message: 'El Tipo de insumo es obligatorio.' });    // 6
    }


    if (Stock !== undefined && Stock !== null && Stock !== '') {
      const st = Number(Stock);
      if (!Number.isInteger(st) || st < 0) {
        return res.status(400).json({ message: 'El Stock debe ser un número entero mayor o igual a 0.' });
      }
    }

    if (await existeNombreEquivalente(Insumo, 'InsumoID', Nombre, null)) {
      return res.status(400).json({ message: 'Ya existe un insumo con ese nombre (se ignoran mayúsculas y tildes).' });
    }

    // Si es tela, PrecioTela es obligatorio y debe ser número >= 0
    if (String(Tipo).toLowerCase() === 'tela') {                                        // 7
      if (PrecioTela === undefined || PrecioTela === null || PrecioTela === '') {       // 8
        return res.status(400).json({ message: 'El precio de la tela es obligatorio para insumos de tipo Tela.' });       // 9
      }
      const p = parseFloat(PrecioTela);
      if (Number.isNaN(p) || p < 0) {                                                   // 10
        return res.status(400).json({ message: 'El precio de la tela debe ser un número mayor o igual a 0.' });   // 11
      }
    }

    // Preprocesar precio si viene
    let precioTelaProcessed = undefined;
    if (PrecioTela !== undefined && PrecioTela !== null && PrecioTela !== '') {         // 12
      precioTelaProcessed = parseFloat(PrecioTela);                                     // 13
    }

    const nuevoInsumo = await Insumo.create({                                           // 14
      Nombre: Nombre.trim(),
      Stock: parseInt(Stock, 10) || 0,
      Estado: Estado !== undefined ? Estado : true,
      Tipo: Tipo,
      ...(precioTelaProcessed !== undefined ? { PrecioTela: precioTelaProcessed } : {})
    });

    res.status(201).json({                                                              // 15
      message: 'Insumo creado exitosamente',
      insumo: nuevoInsumo
    });
  } catch (error) {                                                                     // 16
    res.status(500).json({
      message: 'Error al crear insumo',
      error: error.message
    });
  }
};

// =========================================================
// Actualizar un insumo (Nodos: 1 al 17)
// =========================================================
exports.updateInsumo = async (req, res) => {
  const t = await sequelize.transaction();
  try {                                                                                 // 1
    const { Nombre, Stock, StockAnterior, Estado, Tipo, PrecioTela } = req.body;

    // Se bloquea la fila: el Stock se escribe en valor absoluto y no debe pisar una compra simultánea
    const insumo = await Insumo.findByPk(req.params.id, { transaction: t, lock: t.LOCK?.UPDATE });   // 2

    if (!insumo) {                                                                      // 3
      await t.rollback();
      return res.status(404).json({ message: 'Insumo no encontrado' });                 // 4
    }

    if (Stock !== undefined && Stock !== null && Stock !== '') {
      const st = Number(Stock);
      if (!Number.isInteger(st) || st < 0) {
        await t.rollback();
        return res.status(400).json({ message: 'El Stock debe ser un número entero mayor o igual a 0.' });
      }
    }

    // StockAnterior = lo que el formulario mostraba al abrirse (opcional), igual que en las variantes de producto: si nadie
    // tocó el campo no se escribe; si lo cambiaron pero hubo una compra mientras tanto, se avisa en vez de borrarla.
    const enviado = (v) => v !== undefined && v !== null && v !== '';
    const conAnterior = enviado(Stock) && enviado(StockAnterior) && Number.isInteger(Number(StockAnterior));
    const sinTocar = conAnterior && Number(Stock) === Number(StockAnterior);
    if (conAnterior && !sinTocar && Number(StockAnterior) !== Number(insumo.Stock)) {
      const actual = Number(insumo.Stock);
      await t.rollback();
      const message = `El stock cambió mientras editabas (ahora hay ${actual}). Cierra, vuelve a abrir el insumo y revisa la cantidad.`;
      return res.status(409).json({ message, mensaje: message, StockActual: actual });
    }

    const nombreLimpio = Nombre ? String(Nombre).trim() : '';
    if (nombreLimpio && await existeNombreEquivalente(Insumo, 'InsumoID', nombreLimpio, insumo.InsumoID)) {
      await t.rollback();
      return res.status(400).json({ message: 'Ya existe un insumo con ese nombre (se ignoran mayúsculas y tildes).' });
    }

    // Si el tipo se cambia a 'Tela', entonces precio debe ser válido
    if (Tipo && String(Tipo).toLowerCase() === 'tela') {                                // 5
      if (PrecioTela === undefined || PrecioTela === null || PrecioTela === '') {       // 6
        await t.rollback();
        return res.status(400).json({ message: 'El precio de la tela es obligatorio para insumos de tipo Tela.' });       // 7
      }
      const p = parseFloat(PrecioTela);
      if (Number.isNaN(p) || p < 0) {                                                   // 8
        await t.rollback();
        return res.status(400).json({ message: 'El precio de la tela debe ser un número mayor o igual a 0.' });          // 9
      }
    }

    // Preprocesar precio si viene (permitir limpiar con null o '' -> null)
    let precioTelaProcessed = undefined;
    if (PrecioTela !== undefined) {                                                     // 10
      if (PrecioTela === null || PrecioTela === '') {                                   // 11
        precioTelaProcessed = null;                                                     // 12
      } else {
        precioTelaProcessed = parseFloat(PrecioTela);                                   // 13
      }
    }

    const nuevoEstado = Estado === undefined
      ? insumo.Estado
      : (Estado === true || Estado === 1 || Estado === '1' || String(Estado).toLowerCase() === 'true');

    await insumo.update({                                                               // 14
      Nombre: nombreLimpio || insumo.Nombre,
      Stock: enviado(Stock) && !sinTocar ? parseInt(Stock, 10) : insumo.Stock,
      Estado: nuevoEstado,
      Tipo: Tipo || insumo.Tipo,
      ...(precioTelaProcessed !== undefined ? { PrecioTela: precioTelaProcessed } : {})
    }, { transaction: t });
    await t.commit();

    res.json({                                                                          // 15
      message: 'Insumo actualizado exitosamente',
      insumo
    });
  } catch (error) {                                                                     // 16
    await t.rollback().catch(() => {});
    res.status(500).json({
      message: 'Error al actualizar insumo',
      error: error.message
    });
  }
};

// =========================================================
// Cambiar estado del insumo (Nodos: 1 al 14)
// =========================================================
exports.cambiarEstadoInsumo = async (req, res) => {
  try {                                                                               // 1
    const { id } = req.params;
    const { Estado } = req.body;                                                    // 2

    if (Estado === undefined || Estado === null) {                                  // 3
      return res.status(400).json({ message: 'El campo Estado es requerido' });   // 4
    }

    const insumo = await Insumo.findByPk(id);                                       // 5

    if (!insumo) {                                                                  // 6
      return res.status(404).json({ message: 'Insumo no encontrado' });           // 7
    }

    // Nota: desactivar SIEMPRE está permitido (es la alternativa a eliminar un insumo
    // con compras asociadas). Un insumo inactivo deja de ofrecerse en nuevas compras.
    const nuevoEstado = Estado === true || Estado === 1 || Estado === '1' || String(Estado).toLowerCase() === 'true';

    // Cambiar el estado
    await insumo.update({ Estado: nuevoEstado });                                                // 12

    res.json({                                                                        // 13
      message: 'Estado del insumo actualizado correctamente',
      insumo
    });
  } catch (error) {                                                                   // 14
    console.error("Error al cambiar estado del insumo:", error);
    res.status(500).json({
      message: 'Error al cambiar estado del insumo',
      error: error.message
    });
  }
};

// =========================================================
// Eliminar un insumo (Nodos: 1 al 11)
// =========================================================
exports.deleteInsumo = async (req, res) => {
  try {                                                                               // 1
    const insumo = await Insumo.findByPk(req.params.id);                            // 2

    if (!insumo) {                                                                  // 3
      return res.status(404).json({ message: 'Insumo no encontrado' });           // 4
    }

    // Validar si tiene compras asociadas antes de eliminar
    const comprasCount = await DetalleCompra.count({                                // 5
      where: { InsumoID: req.params.id }
    });

    if (comprasCount > 0) {                                                         // 6
      return res.status(400).json({                                               // 7
        message: `No se puede eliminar el insumo porque tiene ${comprasCount} compra(s) asociada(s). Puede desactivarlo en su lugar.`,
        comprasAsociadas: comprasCount
      });
    }

    // Una tela usada en variantes de producto tampoco se puede eliminar
    // (la BD pondría TelaID en NULL y las variantes quedarían sin tela).
    const variantesCount = await InventarioProducto.count({ where: { TelaID: req.params.id } });
    if (variantesCount > 0) {
      return res.status(400).json({
        message: `No se puede eliminar el insumo porque está usado como tela en ${variantesCount} variante(s) de producto. Puede desactivarlo en su lugar.`,
        variantesAsociadas: variantesCount
      });
    }

    await insumo.destroy();                                                         // 8

    res.json({ message: 'Insumo eliminado exitosamente' });                         // 9
  } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({
                estado: false,
                mensaje: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)',
                message: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
                                                                           // 10
    res.status(500).json({
      message: 'Error al eliminar insumo',
      error: error.message
    });
  }
};
