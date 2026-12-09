const { listarPaginado } = require('../utils/paginacion');
const { sequelize, Proveedor, Compra } = require('../models');

const aBooleano = v => v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true' || String(v).toLowerCase() === 'activo';

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Valida los campos de texto de un proveedor (solo los enviados); devuelve el mensaje de error o null
const errorCampos = ({ Nit, Nombre, Correo, Telefono, Direccion }) => {
  for (const [campo, valor, etiqueta] of [['Nit', Nit, 'El Nit'], ['Nombre', Nombre, 'El nombre']]) {
    if (valor !== undefined && valor !== null && valor !== '' && typeof valor !== 'string') return `${etiqueta} debe ser texto`;
    if (typeof valor === 'string' && valor.length > 255) return `${etiqueta} no puede pasar de 255 caracteres`;
  }
  for (const [valor, etiqueta] of [[Correo, 'El correo'], [Telefono, 'El teléfono'], [Direccion, 'La dirección']]) {
    if (valor !== undefined && valor !== null && typeof valor !== 'string') return `${etiqueta} debe ser texto`;
    if (typeof valor === 'string' && valor.length > 255) return `${etiqueta} no puede pasar de 255 caracteres`;
  }
  if (typeof Correo === 'string' && Correo.trim() && !CORREO_RE.test(Correo.trim())) return 'El correo no tiene un formato válido';
  return null;
};

// Obtener todos los proveedores
exports.getAllProveedores = async (req, res) => {
  try {
    res.json(await listarPaginado(Proveedor, {
      include: [
        {
          model: Compra,
          as: 'compras'
        }
      ]
    }, req.query));
  } catch (error) {
    res.status(500).json({
      message: 'Error al obtener proveedores',
      error: error.message
    });
  }
};

// Obtener un proveedor por NIT
exports.getProveedorByNit = async (req, res) => {
  try {
    const nitParam = (req.params.nit || '').trim();
    const proveedor = await Proveedor.findOne({
      where: { Nit: nitParam },
      include: [
        {
          model: Compra,
          as: 'compras'
        }
      ]
    });

    if (!proveedor) {
      return res.status(404).json({ message: 'Proveedor no encontrado' });
    }

    res.json(proveedor);
  } catch (error) {
    res.status(500).json({
      message: 'Error al obtener proveedor',
      error: error.message
    });
  }
};

// Crear un nuevo proveedor
exports.createProveedor = async (req, res) => {
  try {
    let { Nit, Nombre, Correo, Telefono, Direccion, Estado } = req.body;
    if (!Nit || !Nombre) {
      return res.status(400).json({ message: 'Nit y Nombre son requeridos' });
    }
    const errCampos = errorCampos({ Nit, Nombre, Correo, Telefono, Direccion });
    if (errCampos) return res.status(400).json({ message: errCampos });

    Nit = Nit.trim();
    if (!Nit) return res.status(400).json({ message: 'Nit y Nombre son requeridos' });

    // verificar unicidad de Nit
    const existe = await Proveedor.findOne({ where: { Nit } });
    if (existe) {
      return res.status(409).json({ message: 'Nit ya registrado' });
    }

    const nuevoProveedor = await Proveedor.create({
      Nit,
      Nombre,
      Correo,
      Telefono,
      Direccion,
      Estado: Estado !== undefined && Estado !== null ? aBooleano(Estado) : true
    });

    res.status(201).json({
      message: 'Proveedor creado exitosamente',
      proveedor: nuevoProveedor
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error al crear proveedor',
      error: error.message
    });
  }
};

// Actualizar un proveedor (incluye posibilidad de cambiar el Nit)
exports.updateProveedor = async (req, res) => {
  try {
    const nitParam = (req.params.nit || '').trim();
    const { Nit: nuevoNit, Nombre, Correo, Telefono, Direccion, Estado } = req.body;

    const proveedor = await Proveedor.findOne({ where: { Nit: nitParam } });

    if (!proveedor) {
      return res.status(404).json({ message: 'Proveedor no encontrado' });
    }
    const nitAnterior = proveedor.Nit;
    const errCampos = errorCampos({ Nit: nuevoNit, Nombre, Correo, Telefono, Direccion });
    if (errCampos) return res.status(400).json({ message: errCampos });

    // Si intentan cambiar Nit, verificar unicidad
    if (nuevoNit && nuevoNit.trim() !== proveedor.Nit) {
      const nitTrim = nuevoNit.trim();
      const conflicto = await Proveedor.findOne({ where: { Nit: nitTrim } });
      if (conflicto) {
        return res.status(409).json({ message: 'El nuevo Nit ya está en uso por otro proveedor' });
      }
      proveedor.Nit = nitTrim;
    }

    // Actualizar otros campos
    proveedor.Nombre = Nombre || proveedor.Nombre;
    // Correo, Teléfono y Dirección son opcionales: si se envían (incluso vacíos) se actualizan
    if (Correo !== undefined) proveedor.Correo = Correo === null ? null : Correo.trim();
    if (Telefono !== undefined) proveedor.Telefono = Telefono;
    if (Direccion !== undefined) proveedor.Direccion = Direccion;
    proveedor.Estado = Estado !== undefined && Estado !== null ? aBooleano(Estado) : proveedor.Estado;

    await sequelize.transaction(async (transaction) => {
      await proveedor.save({ transaction });
      // Mantener sincronizado el NIT "legacy" guardado en las compras del proveedor
      if (proveedor.Nit !== nitAnterior) {
        await Compra.update({ ProveedorID: proveedor.Nit }, { where: { ProveedorRefId: proveedor.id }, transaction });
      }
    });

    res.json({
      message: 'Proveedor actualizado exitosamente',
      proveedor
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error al actualizar proveedor',
      error: error.message
    });
  }
};

// Eliminar (o desactivar si tiene compras) un proveedor
exports.deleteProveedor = async (req, res) => {
  try {
    const nitParam = (req.params.nit || '').trim();
    const proveedor = await Proveedor.findOne({ where: { Nit: nitParam } });

    if (!proveedor) {
      return res.status(404).json({ message: 'Proveedor no encontrado' });
    }

    // Comprobar compras relacionadas: si existe proveedor.id, usar ProveedorRefId; si no, usar Nit legacy
    let comprasCount = 0;
    if (proveedor.id) {
      comprasCount = await Compra.count({ where: { ProveedorRefId: proveedor.id } });
    } else {
      comprasCount = await Compra.count({ where: { ProveedorID: proveedor.Nit } });
    }

    if (comprasCount > 0) {
      // Bloquear: un proveedor con compras no se puede eliminar (se perdería la trazabilidad)
      return res.status(400).json({
        estado: false,
        message: `No se puede eliminar el proveedor "${proveedor.Nombre}" porque tiene ${comprasCount} compra(s) asociada(s). Puede desactivarlo en su lugar.`,
        mensaje: `No se puede eliminar el proveedor "${proveedor.Nombre}" porque tiene ${comprasCount} compra(s) asociada(s). Puede desactivarlo en su lugar.`,
        comprasAsociadas: comprasCount,
        accion: 'bloqueado'
      });
    }

    // Si no tiene compras, se puede eliminar físicamente
    await proveedor.destroy();

    res.json({ 
      message: 'Proveedor eliminado exitosamente',
      accion: 'eliminado' // Indicador para el frontend
    });
  } catch (error) {
        if (error.name === 'SequelizeForeignKeyConstraintError') {
            return res.status(400).json({
                estado: false,
                mensaje: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)',
                message: 'No se puede eliminar: el registro está en uso en otros módulos (ventas, cotizaciones, compras, etc.)'
            });
        }
        
    res.status(500).json({
      message: 'Error al eliminar proveedor',
      error: error.message
    });
  }
};

// Cambiar solo el estado (activo/inactivo) de un proveedor
exports.cambiarEstadoProveedor = async (req, res) => {
  try {
    const nitParam = (req.params.nit || '').trim();
    const { Estado } = req.body;
    if (Estado === undefined || Estado === null) {
      return res.status(400).json({ message: 'Estado es requerido' });
    }
    const proveedor = await Proveedor.findOne({ where: { Nit: nitParam } });
    if (!proveedor) return res.status(404).json({ message: 'Proveedor no encontrado' });
    await proveedor.update({ Estado: aBooleano(Estado) });
    res.json({ message: 'Estado actualizado', proveedor });
  } catch (error) {
    res.status(500).json({ message: 'Error al cambiar estado', error: error.message });
  }
};
