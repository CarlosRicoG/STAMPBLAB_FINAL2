'use strict';
/**
 * ventas.ComprobanteHash: huella (SHA-256 del contenido) del comprobante de transferencia. Permite avisar si el mismo archivo
 *   ya se usó en otro pedido y comprobar que se aprueba el comprobante que se revisó, sin leer megas. Se rellena la de los
 *   comprobantes existentes con la misma fórmula que utils/comprobante.huellaComprobante.
 * ventas.ClavePedido: identificador que manda el navegador en cada compra; si reintenta por un corte de red, el índice único
 *   impide crear el pedido dos veces. NULL en los pedidos anteriores y en los del panel.
 * Idempotente y reversible.
 */
const HUELLA = 'ventas_comprobante_hash';
const CLAVE = 'ventas_clave_pedido';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columnas = await queryInterface.describeTable('ventas');
    if (!columnas.ComprobanteHash) await queryInterface.addColumn('ventas', 'ComprobanteHash', { type: Sequelize.STRING(64), allowNull: true });
    if (!columnas.ClavePedido) await queryInterface.addColumn('ventas', 'ClavePedido', { type: Sequelize.STRING(64), allowNull: true });
    await queryInterface.sequelize.query(
      "UPDATE ventas SET ComprobanteHash = SHA2(REPLACE(REPLACE(REPLACE(REPLACE(SUBSTRING_INDEX(ComprobanteTransferencia, ',', -1), ' ', ''), '\\r', ''), '\\n', ''), '\\t', ''), 256) "
      + "WHERE ComprobanteHash IS NULL AND ComprobanteTransferencia IS NOT NULL AND ComprobanteTransferencia <> ''",
    );
    const indices = (await queryInterface.showIndex('ventas')).map((i) => i.name);
    if (!indices.includes(HUELLA)) await queryInterface.addIndex('ventas', ['ComprobanteHash'], { name: HUELLA });
    // ClavePedido primero: si empezara por DocumentoID, MySQL lo usaría para la llave foránea y no se podría quitar
    if (!indices.includes(CLAVE)) await queryInterface.addIndex('ventas', ['ClavePedido', 'DocumentoID'], { name: CLAVE, unique: true });
  },

  async down(queryInterface) {
    const indices = (await queryInterface.showIndex('ventas')).map((i) => i.name);
    for (const nombre of [CLAVE, HUELLA]) if (indices.includes(nombre)) await queryInterface.removeIndex('ventas', nombre);
    const columnas = await queryInterface.describeTable('ventas');
    for (const columna of ['ClavePedido', 'ComprobanteHash']) if (columnas[columna]) await queryInterface.removeColumn('ventas', columna);
  },
};
