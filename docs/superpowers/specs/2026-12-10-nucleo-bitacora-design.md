# Diseño: Núcleo de la bitácora (issue #34)

## Intención
Que desde antes del primer catálogo exista un registro que nadie pueda editar ni borrar desde el sistema, y una forma única de escribir en él, para que #16 y #17 nazcan registrando sus cambios.

## Objetivos
- Tabla `bitacora` de solo inserción (BR-71) con cadena de hash (BR-72).
- Un servicio que registra el evento **en la misma transacción** que el cambio (BR-70).
- Primeros eventos: bloqueo y desbloqueo de cuentas (BR-63), alta del primer administrador, inicio y cierre de sesión.
- Registro en el log de la aplicación de cada intento fallido, con la IP (docs/06 §2.6).

## No objetivos
Verificación de integridad y sello diario (#25), consulta y exportación (#25), eventos de documentos, catálogos o permisos (los agrega cada issue), pantallas.

## Anti-objetivos
- Una forma de escribir en la bitácora fuera de la transacción del cambio que registra.
- Contraseñas, tokens, cookies o hashes de contraseña en `antes`, `despues` o en el log.

## Restricciones
Stack de ADR-001; docs/04 §3.5 y §5; docs/05 §1.3; docs/06 §2.6, §8.7, §8.8; BR-63, BR-70, BR-71, BR-72; CA-BIT-01 a CA-BIT-03, CA-AUT-07 y CA-INF-02 (filas de `bitacora`).

## Enfoques considerados
| Enfoque | A favor | En contra |
| --- | --- | --- |
| **A. La aplicación registra** (elegido por el product owner): los cambios propios van en la misma transacción; el inicio de sesión, que escribe Better Auth, se registra a continuación y, si falla, la sesión se anula | Sencillo; sigue docs/04; nadie queda dentro sin evento | El inicio y el cierre de sesión no son atómicos |
| B. Meter las escrituras de Better Auth en nuestra transacción | Atómico también en sesiones | Depende del interior de la librería |
| C. *Triggers* de la base escriben los eventos | No se puede saltar desde la aplicación | No conocen actor ni IP; el hash habría que calcularlo en SQL |

## Diseño

### Tabla
Las columnas de docs/04 §3.5, sin cambios. `usuario_id` y `documento_id` sin clave foránea (el evento sobrevive a todo y `documento` aún no existe). `sgd_app` recibe `SELECT`, `INSERT` en todas las columnas menos `id` (lo asigna la secuencia) y el uso de esa secuencia; nada más. *Triggers* rechazan `UPDATE`, `DELETE` y `TRUNCATE` aunque los intente el dueño.

### Cadena de hash
`hash = SHA-256(hash_anterior ‖ JSON canónico)`, en hexadecimal; el primer `hash_anterior` son 64 ceros. El JSON canónico incluye `ocurrido_en` (ISO 8601 UTC con milisegundos), `usuario_id`, `accion`, `entidad`, `entidad_id`, `documento_id`, `antes`, `despues`, `ip` y `user_agent`, con las claves ordenadas en todos los niveles. No incluye `id` (se asigna al insertar; el orden ya lo fija la cadena). Tiene que poder **recalcularse leyendo la fila de la base**: es lo que hará #25. La inserción toma `pg_advisory_xact_lock` antes de leer el último hash. El cálculo es una función pura de dominio.

Para que ese recálculo sea siempre posible, los valores se normalizan **antes** de calcular el hash y se guardan igual: `ocurrido_en` sale del `Reloj` de la aplicación (milisegundos, nunca `DEFAULT now()`); la IP se escribe en su forma canónica y, si no es válida, queda nula; el `user_agent` se recorta a 255. Un dato raro del cliente nunca hace fallar el registro.

### Servicio y transacción
- La aplicación define dos puertos: una unidad de trabajo, que ejecuta una función dentro de una transacción, y `Bitacora`, cuyo `registrar` **exige** esa transacción: no se puede llamar sin una.
- El contexto de auditoría (actor, IP, `user_agent`, `X-Request-Id`) lo arma la presentación y viaja como dato.
- La unidad de trabajo maneja ella misma la conexión (`connect`, `BEGIN`, `COMMIT` o `ROLLBACK`, `release`): `db.transaction` de Drizzle devuelve al *pool* también las conexiones rotas. Una conexión que falló se destruye. El aislamiento es **READ COMMITTED** (con otro, la cadena repetiría `hash_anterior`) y `registrar` va al final de la transacción, porque su candado serializa todas las escrituras auditadas hasta el `COMMIT`.
- Límites que aplica el servidor, como parámetros de conexión de la API y del *seed* (no de las migraciones): `statement_timeout` 2 s, `lock_timeout` 2 s e `idle_in_transaction_session_timeout` 3 s, por debajo o alrededor de los 2,5 s del `query_timeout` actual. Es la deuda aplazada desde #14.

### Eventos
| Acción | Entidad (`entidad_id`) | Actor | Atomicidad |
| --- | --- | --- | --- |
| `usuario.bloquear` | `usuario` (su id) | sistema | Misma transacción que el contador |
| `usuario.desbloquear` | `usuario` | sistema | Misma transacción que el contador: al primer intento posterior al vencimiento, o cuando un inicio correcto levanta un bloqueo vigente |
| `usuario.crear` | `usuario` | sistema (*seed*) | Misma transacción que el alta |
| `sesion.iniciar` | `session` (id de la fila, nunca el token) | el usuario | Después de Better Auth; si no se puede registrar, se borra la sesión, no se entrega la cookie y la respuesta es `500` |
| `sesion.cerrar` | `session` | el usuario | Después de cerrar; si no se puede registrar, la sesión **igual queda cerrada** y el fallo va al log |

`antes` y `despues` de los eventos de bloqueo llevan `intentos_fallidos` y `bloqueado_hasta`; los de `usuario.crear`, el perfil sin datos de la credencial.

**Contraseña correcta:** el reinicio del contador, el `usuario.desbloquear` (si había bloqueo) y el `sesion.iniciar` van en **una sola transacción**. Si falla, no queda nada de eso y la sesión recién creada se borra; si era el quinto intento, la cuenta queda bloqueada como la dejó la reserva. Se mantiene que cualquier inicio correcto levanta el bloqueo, aunque lo haya fijado otro intento en paralelo.

**Cierre de sesión:** Better Auth responde `200` y borra la cookie aunque no haya podido borrar la sesión. Por eso se lee la sesión antes y `sesion.cerrar` se registra solo si la fila **desapareció de verdad**. Sin sesión no hay evento. Si falla el registro, la respuesta sigue siendo `200` con la cookie borrada.

### Intentos fallidos
Una línea en el log de la aplicación por cada inicio de sesión rechazado por credenciales (contraseña incorrecta, correo inexistente, cuenta bloqueada o inactiva, cuerpo inválido): IP, `X-Request-Id` y el id del usuario si existe. Sin correo ni contraseña. Se escribe donde se ve la respuesta final, porque los *hooks* `after` no corren cuando rechaza el `before`. El `429` del límite y el `403` de CSRF no cuentan como intentos. La respuesta al cliente no cambia.

### Pruebas y trazabilidad
- Unitarias: contenido canónico, encadenado y qué eventos produce cada caso, con la bitácora en memoria.
- Integración (PostgreSQL real): privilegios y *triggers*, hash recalculado desde las filas, 50 escrituras en paralelo sin `hash_anterior` repetido, si la inserción del evento falla no queda el cambio (bloqueo y *seed*) ni la sesión (inicio), y los tres escenarios de CA-AUT-07.
- Se agregan a `exigidos`: CA-AUT-07, CA-BIT-02 y CA-BIT-03. CA-BIT-01 espera a los documentos (#19 y #21) y CA-INF-02 a #19. La verificación «íntegra» de CA-BIT-03 se comprueba aquí recalculando la cadena en la prueba; el endpoint es de #25.

## Decisiones mías que puedes corregir
1. `usuario.desbloquear` también cuando el quinto intento es correcto: sin él, la bitácora mostraría un bloqueo que nunca terminó.
2. El cierre de sesión prevalece sobre su registro: nadie debe quedarse sin poder salir.
3. El alta del administrador por *seed* se registra (BR-63 incluye los usuarios).
4. `X-Request-Id` no se guarda en la tabla, porque docs/04 no tiene columna para él; queda en el log. docs/05 §1.3 dice que «se guarda en el contexto de auditoría»: se aclara ese texto.
5. El log de intentos fallidos no lleva el correo.
6. No generan evento: una sesión que vence sola ni las sesiones revocadas al bloquear (las cubre `usuario.bloquear`). El cierre por inactividad usa el cierre normal, así que sí aparece como `sesion.cerrar`.

## Queda a criterio de quien implementa
Nombres de archivos y tipos, forma de la unidad de trabajo y orden de las tareas.
