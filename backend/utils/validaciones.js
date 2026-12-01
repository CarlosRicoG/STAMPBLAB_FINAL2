// Validaciones numéricas compartidas (devuelven true/false; el controlador arma el mensaje 400)
const MAX_DECIMAL = 99999999.99; // DECIMAL(10,2)

const esNumero = (v) => v !== null && v !== '' && typeof v !== 'boolean' && (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v));

/** Entero >= 1 (acepta "5") */
const esCantidadEntera = (v) => esNumero(v) && Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 2147483647;
/** Número > 0 con tope de la columna DECIMAL(10,2) */
const esCantidadDecimal = (v) => esNumero(v) && Number(v) > 0 && Number(v) <= MAX_DECIMAL;
/** Número >= 0 con tope de la columna DECIMAL(10,2) */
const esPrecio = (v) => esNumero(v) && Number(v) >= 0 && Number(v) <= MAX_DECIMAL;

module.exports = { MAX_DECIMAL, esNumero, esCantidadEntera, esCantidadDecimal, esPrecio };
