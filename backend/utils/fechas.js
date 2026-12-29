/**
 * Fechas para mostrar (PDF, correos, avisos) siempre en la hora del negocio, sin depender de la zona del servidor:
 * en Docker el reloj va en UTC y un pedido de las 8 p. m. en Colombia saldría con la fecha del día siguiente.
 * Zona: ZONA_HORARIA (por defecto Colombia, -05:00).
 */
const zonaNegocio = () => (/^[+-]\d{2}:\d{2}$/.test(process.env.ZONA_HORARIA || '') ? process.env.ZONA_HORARIA : '-05:00');

// Una fecha sin hora ("2026-10-28") es ese día del calendario: se toma a mediodía del negocio para que no se corra
const aFecha = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00${zonaNegocio()}`) : new Date(d));

const formatear = (d, opciones) => aFecha(d).toLocaleString('es-CO', { ...opciones, timeZone: zonaNegocio() });

module.exports = { zonaNegocio, aFecha, formatear };
