# Qué hacer si nos hackean o roban información

Sigue los pasos en orden. Lo primero es cortar el acceso; investigar viene después.

## 1. Cortar el acceso (primeros minutos)
Los comandos se corren dentro de `backend/`.

| Situación | Qué hacer |
|---|---|
| Alguien entró a una cuenta | Cambiar su contraseña en el panel (Usuarios). Eso cierra todas sus sesiones |
| No se sabe qué cuentas están afectadas | `npm run emergencia:cerrar-sesiones -- --confirmar`. Todos deben volver a entrar; nadie pierde datos |
| Pudieron ver el `.env` o el servidor | Apagar la API, cambiar **todas** las claves del punto 2 y volver a encender |
| El ataque sigue en curso | Apagar la API (`docker compose stop backend` o Ctrl + C). La tienda deja de vender, pero deja de salir información |

**No borres nada**: ni registros, ni archivos, ni la base. Son la prueba de lo que pasó. Haz una copia (`npm run respaldo`) antes de restaurar.

## 2. Cambiar las claves
- [ ] Contraseña del administrador (en el panel).
- [ ] `JWT_SECRET` en `.env`: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Cierra todas las sesiones.
- [ ] Contraseña de MySQL (`DB_PASSWORD`, `DB_ROOT_PASSWORD`): cambiarla en MySQL **y** en `.env`.
- [ ] Contraseña de aplicación de Gmail (`MAIL_PASS`): revocarla en https://myaccount.google.com/apppasswords y crear otra.
- [ ] Contraseñas de GitHub, Gmail y del proveedor del servidor, con verificación en dos pasos.
- [ ] Reiniciar la API para que tome el `.env` nuevo.

## 3. Saber qué se llevaron
Qué guarda el sistema:

| Dato | Riesgo |
|---|---|
| Nombre, documento, correo, teléfono y dirección de clientes | **Alto**: suplantación y estafas |
| Comprobantes de transferencia | **Alto**: muestran datos bancarios |
| Pedidos, cotizaciones y diseños | Medio |
| Contraseñas | Se guardan con bcrypt, no en texto; aun así hay que pedir que las cambien |
| Tarjetas de crédito | No se guardan |

Anota: cuándo empezó, cuándo se detectó, por dónde entraron, qué datos y cuántas personas.

## 4. Avisar
- **Superintendencia de Industria y Comercio (SIC):** la Ley 1581 de 2012 obliga a informar los incidentes de seguridad con datos personales. El plazo que indica la SIC es de 15 días hábiles desde que se detectan. Confírmalo con un abogado.
- **Clientes afectados:** decirles qué pasó, qué datos y qué deben hacer (cambiar la contraseña, desconfiar de mensajes que pidan pagos).
- **Banco**, si se vieron comprobantes o la cuenta de la tienda.

## 5. Recuperar
1. Corregir por donde entraron **antes** de volver a publicar.
2. Si alteraron datos, abrir el último respaldo bueno: `npm run respaldo:abrir -- respaldos/<carpeta>`.
3. Importarlo primero en una base **nueva** y revisarlo; solo entonces reemplazar la actual.

## Para estar preparados
- [ ] `RESPALDO_CLAVE` en `.env` y guardada también **fuera** del equipo (sin ella el respaldo no se abre).
- [ ] `npm run respaldo` cada día, y una copia en otro lugar (disco externo o nube).
- [ ] Una vez al mes, probar que un respaldo se abre.
- [ ] Verificación en dos pasos en GitHub, Gmail y el servidor.
- [ ] Revisar la campana del panel: avisa si alguien prueba contraseñas sobre una cuenta.
