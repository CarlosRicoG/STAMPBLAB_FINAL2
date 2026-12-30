# Estado del proyecto — STAMPLAB_UNIFICADO

Al 2026-12-30. Tienda + panel administrativo para estampados (monorepo backend / frontend / e2e). Criticidad **alta**: ventas, pagos y datos personales. Las etapas anteriores están en `docs/HISTORIAL.md`; los hallazgos, en `docs/AUDITORIA.md`.

## Dónde estamos
- Todo lo hecho está en `main` (PRs #1 a #22) y el CI pasa completo: unitarias, MySQL real, Docker y navegador.
- Solo corre en local: no hay servidor de producción ni dominio.
- Lo último que entró: bloqueos de stock, ciberseguridad y plan de incidentes, PWA instalable, siete puntos críticos (tope de pedidos, comprobantes repetidos, reintentos sin duplicar, copia diaria).

## Urgente (lo hace el dueño, no el código)
- Poner el repositorio en privado y proteger `main`.
- Renovar las claves y contraseñas usadas durante el desarrollo.
- Definir `RESPALDO_CLAVE` en `backend/.env` para activar la copia diaria.

## Antes de publicar
- Dominio con HTTPS (`VITE_SITE_URL`, `PUBLIC_URL`, `CORS_ORIGIN`), `NODE_ENV=production` y claves propias en `.env`.
- Completar los marcadores de `frontend/src/config/privacidad.js` y pasar la política por un asesor legal.
- Teléfono, dirección, redes e imagen 1200×630 para buscadores.
- Pasar la cuenta de administrador a la persona definitiva.

## Decisiones pendientes del negocio
- Qué variante se descuenta cuando no se elige tela, y si la compra directa cobra el recargo de la tela.
- Empleados con permisos limitados: hoy el servidor solo distingue `RolID === 1`.
- Contraentrega: hoy hay que marcar "Pagada" para producir.

## Deuda técnica
- Partir `FormularioCotizacion.jsx` y `CotizacionesL.jsx` (más de 1000 líneas cada uno).
- Guardar los comprobantes como archivo privado en vez de base64 en la base.
- El cotizador no envía clave de reintento (`ClavePedido`): un corte de red puede duplicar un pedido sin diseños.
- Diseños de prueba versionados en `backend/uploads/disenos`. No basta con `git rm --cached`: al actualizar, git los borraría de los demás equipos.
- Tabla `cotizacionproducto` sin uso y `tarifas_tecnica` sin claves foráneas.
