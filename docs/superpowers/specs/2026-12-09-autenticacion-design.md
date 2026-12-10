# Diseño: Autenticación con Better Auth (issue #15)

## Intención
Que una persona con cuenta pueda entrar al sistema, que la API distinga quién es en cada petición y que nadie más pueda hacerlo. Es la base de todo lo que sigue: RBAC (#16), bitácora (#34) y catálogos (#17).

## Objetivos
- Inicio y cierre de sesión con correo y contraseña, con cookie de sesión `HttpOnly` y `SameSite=Lax`.
- Todo `/api/v1` exige sesión salvo `salud`; una ruta inexistente sin sesión responde `401`, no `404`.
- Sin registro público: la ruta de alta de Better Auth no crea cuentas (BR-64).
- Bloqueo de la cuenta tras 5 intentos fallidos durante 15 minutos, con reinicio del contador (BR-64).
- Primer administrador creado por un *seed* idempotente que lee variables de entorno.
- Pantalla de inicio de sesión, cierre de sesión y cierre automático tras 30 minutos de inactividad en la SPA.
- Protección CSRF (`Origin` de confianza) y límite de 5 peticiones por minuto por IP en el inicio de sesión (docs/06 §8.1, §8.4).

## No objetivos
- Roles, permisos y menús por permiso (#16). Alta, baja y desbloqueo de usuarios por el administrador, contraseña temporal y cambio obligatorio en el primer acceso (#17). Parámetros configurables (#29). Eventos de bitácora (#34).
- Cambio de contraseña (`change-password`), recuperación por correo, proveedores externos.

## Anti-objetivos
- Código «para cuando llegue #16»: nada de permisos, roles ni tablas que este issue no usa.
- Revelar si un correo existe, o por qué falló un inicio de sesión.
- Guardar o registrar una contraseña, un token o una cookie.

## Restricciones
Stack de ADR-001; docs/06 §2, §8.1, §8.4, §8.6, §8.7; docs/05 §1.2, §1.3, §5.1; docs/04 §3.4; BR-61 y BR-64; criterios CA-AUT-01 a CA-AUT-08 de docs/09.

## Enfoques considerados
| Enfoque | A favor | En contra |
| --- | --- | --- |
| **A. El plan de siempre, sin repartir los criterios** (elegido por el product owner) | `docs/09` no cambia; cada criterio conserva su issue | CA-AUT-01, 05, 07 y 08 dependen de #16, #17, #29 y #34: se prueban cuando esas dependencias existan |
| B. Repartir ahora CA-AUT entre #15, #16, #17, #29 y #34 | Cada issue cierra sus criterios completos | Cambia `docs/09` y rompe la asignación acordada. Descartado |

Consecuencia de A: en #15 la trazabilidad exige CA-AUT-02, 03, 04 y 06. Los demás se agregan a `exigidos` en el issue que completa su dependencia: CA-AUT-01 con #16, CA-AUT-05 y 08 con #17, CA-AUT-07 con #34 (su escenario comprueba un evento de bitácora). Las pruebas del bloqueo de #15 llevan el prefijo `BR-64:`.

## Diseño

### Mecanismo
- **Better Auth 1.7** (paquete `better-auth` y CLI `auth`) con el adaptador Drizzle (`provider: 'pg'`), `emailAndPassword`, longitud 12 a 128 y sesión de 8 horas renovable cada hora. Se verificó en los paquetes publicados qué hace y qué no hace cada opción:
  - **Sin registro público:** `disableSignUp: true` solo devuelve `400`; CA-AUT-06 exige `403` o `404`, así que además `disabledPaths: ['/sign-up/email']` (`404`).
  - **Límite de peticiones:** `rateLimit.enabled: true` (por defecto solo se activa en producción), `storage: 'database'` y `customRules['/sign-in/email'] = { window: 60, max: 5 }` que reemplaza la regla por defecto (3 cada 10 s). El `429` de Better Auth no usa el formato de docs/05 §2: un middleware propio lo traduce a `DEMASIADAS_SOLICITUDES` con la cabecera `Retry-After`.
  - **Origen:** `advanced.disableOriginCheck: false` (en `NODE_ENV=test` viene en `true` y apagaría la comprobación en las pruebas) y `trustedOrigins` desde `TRUSTED_ORIGINS`.
  - **Sin caché de cookie:** no se activa. Con ella, la cookie anterior seguiría valiendo hasta 5 minutos después de cerrar sesión, contra CA-AUT-04. El middleware de `/api/v1` consulta la sesión en cada petición.
  - **Identificadores:** UUID v7 con una función propia en `advanced.database.generateId` (docs/04 §1 exige `uuid` v7 y `usuario.id = user.id`).
  - **IP del cliente:** Better Auth solo la lee de cabeceras. Un middleware propio fija la IP del socket en una cabecera interna y descarta la que mande el cliente; si hay un proxy de confianza se activa `TRUST_PROXY=true` y se usa `X-Forwarded-For`. Sin esto, producción compartiría un solo contador para toda la organización.
- Se monta en `/api/auth/*`.
- **Esquema:** la CLI genera el esquema de Drizzle (`user`, `account`, `session`, `verification` y `rate_limit`) como punto de partida; el esquema versionado se ajusta a docs/04: ids `uuid`, `timestamptz` y nombres en *snake_case*. Es un ajuste de tipos, no de estructura; docs/06 §2.1 se corrige en consecuencia. El archivo de configuración que lee la CLI no debe fallar por variables de entorno ausentes.
- **Bloqueo** con los *hooks* de Better Auth (§2.6; el *hook* `after` también corre cuando el inicio de sesión falla): antes de verificar la contraseña, rechaza si `bloqueado_hasta` es futuro, si no hay fila en `usuario` o si `activo = false` y, si no, incrementa `intentos_fallidos` de forma atómica (reserva el intento, con lo que intentos en paralelo no verifican más de `login_max_intentos` contraseñas). En cuanto la reserva fija el bloqueo revoca las sesiones de la cuenta, antes de verificar; después, si la contraseña era correcta, reinicia el contador (también en el último intento permitido). La respuesta es la misma para correo inexistente, contraseña incorrecta, cuenta bloqueada y usuario inactivo, y no se crea sesión en ninguno de esos casos.
- Los valores 5 y 15 se leen del puerto `Parametros` (docs/10 §5.2: los configurables no van en variables de entorno ni en constantes del caso de uso). Hasta #29 lo implementa un adaptador con los valores por defecto de BR-90; #29 lo cambia por la tabla.

### Perfil de negocio
Tabla `usuario`: `id` (= `user.id`), `area_id` (**sin clave foránea y nula** hasta #17, que crea `area` y la vincula), `nombre_completo`, `cargo`, `activo`, `intentos_fallidos`, `bloqueado_hasta` y columnas de auditoría. Sin fila en `usuario`, o con `activo = false`, el usuario no entra (`401`).

### API
- Cadena de `/api/v1`: `secureHeaders` → `requestId` → `csrf` propio → `sesion`. El `csrf()` de Hono 5 solo revisa tipos de contenido de formulario y lanza texto plano, así que no cumple docs/05 §1.3: el middleware propio compara `Origin` (o `Referer`) con `TRUSTED_ORIGINS` en todo método que no sea `GET`, `HEAD` u `OPTIONS`, sin importar el tipo de contenido, y responde `403 CSRF_INVALIDO` con el formato de error. Se aplica también a `/api/auth/*`. La ruta `salud` queda fuera de la sesión. `GET /api/v1/sesion` devuelve el perfil del usuario con `roles` y `permisos` vacíos hasta #16.
- Un caso de uso por intención; el dominio y la aplicación no importan Better Auth, Hono ni Drizzle. La capa de presentación traduce la sesión a un `ContextoUsuario` con `usuarioId`.

### Base de datos
Migración con las tablas de Better Auth y `usuario`, y los privilegios de `sgd_app` de docs/06 §8.7: `session` y `verification` con `SELECT`, `INSERT`, `UPDATE`, `DELETE`; `user`, `account` y `usuario` sin `DELETE`. La tabla `rate_limit` no figura en esa matriz: Better Auth borra las filas vencidas, así que se le dan `SELECT`, `INSERT`, `UPDATE` y `DELETE`, y se agrega a docs/06 §8.7.

### *Seed* del primer administrador
Script de *seed* (`pnpm seed:admin` en desarrollo; compilado a `dist/seed-admin.js` para la imagen) que crea `user`, `account` y `usuario` con `ADMIN_EMAIL`, `ADMIN_NOMBRE` y `ADMIN_PASSWORD` (docs/06 §8.6), solo si aún no existe, sin imprimir la contraseña y con la credencial del dueño (docs/06 §8.7). En Compose se ejecuta en el arranque del contenedor, después de las migraciones y solo si las tres variables están definidas, y antes de quitarle `DATABASE_URL_MIGRACIONES` a la API; así no hace falta un tercer servicio ni publicar la base. El administrador queda sin oficina y sin roles hasta #17 y #16; puede iniciar sesión.

### Web
Pantalla de inicio de sesión (shadcn/ui), guardia de rutas con `GET /api/v1/sesion`, botón de cierre de sesión y cierre automático tras 30 minutos sin actividad. Al cerrar sesión se limpia la caché de TanStack Query. El estado de salud pasa a ser visible solo con sesión, por lo que la prueba E2E de CA-INF-01 inicia sesión con el administrador del *seed*; también cambia la prueba de la app que hoy espera `404` en una ruta `/api/v1` inexistente: ahora lo espera con sesión y `401` sin ella.

### Pruebas
| Nivel | Qué |
| --- | --- |
| Unitarias | Casos de uso del bloqueo con el puerto `Parametros` en memoria y reloj controlado: 5 fallos bloquean 15 min, un éxito reinicia, el vencimiento reinicia el conteo |
| Integración | Inicio de sesión correcto y fallido, `401` sin sesión (también en una ruta inexistente), cierre de sesión invalida la cookie, `403`/`404` en el alta pública sin filas nuevas, usuario inactivo, bloqueo contra la base real, respuesta idéntica en los tres fallos, `403 CSRF_INVALIDO` (también con `Content-Type: application/json` y un `Origin` ajeno), `429` al sexto intento en un minuto con `Retry-After` (el limitador se activa solo en esa prueba; en las del bloqueo está apagado para que 5 fallos y un acceso correcto en el mismo minuto no choquen con él), la cookie anterior deja de valer tras cerrar sesión, un usuario inexistente o inactivo recibe la misma respuesta y no obtiene sesión, privilegios de `sgd_app` sobre las tablas nuevas, *seed* idempotente |
| Componentes | Formulario de inicio de sesión, mensaje de error, sin «Crear cuenta», cierre por inactividad con reloj simulado |
| E2E | CA-AUT-02, 03, 04 y 06 sobre Compose con el administrador del *seed* ficticio de `.env.test` |

### Trabajo previo dentro del issue: endurecer la trazabilidad (R10 del #14)
Primera tarea del plan: para los CA exigidos, `pnpm trazabilidad` cuenta solo pruebas de integración (`*.int.test.ts`) y E2E (`*.spec.ts`), como pide docs/10 §4; las pruebas técnicas pasan al prefijo `TEC:` (docs/10 §5.2), incluidos los títulos `CA-INF-01:` y `CA-INF-03:` que hoy lo son. Sin esto, borrar una prueba E2E dejaría el *gate* en verde.

## Decisiones mías que puedes corregir
1. El mensaje de fallo de inicio de sesión es «Credenciales inválidas o cuenta bloqueada» (docs/06 §2.6), porque es el único que cubre también el bloqueo sin revelarlo. docs/09 CA-AUT-02 dice «Usuario o contraseña incorrectos»: se ajusta ese texto en este issue.
2. `usuario.area_id` nula y sin clave foránea hasta #17; el administrador del *seed* no tiene oficina.
3. `rate_limit` recibe `SELECT`, `INSERT`, `UPDATE` y `DELETE` y se documenta en docs/06 §8.7.
4. `GET /api/v1/sesion` se adelanta aquí, con `roles` y `permisos` vacíos, porque la SPA lo necesita para saber si hay sesión.
5. Sin cambio de contraseña en este issue. docs/06 §2.4 exige cambiar la contraseña temporal en el primer acceso y docs/04 no tiene una columna para eso: queda para #17, que debe resolverlo.
6. Un usuario sin fila en `usuario` o inactivo no obtiene sesión: el inicio de sesión lo rechaza con la misma respuesta genérica (sin esto, la SPA entraría en bucle entre el inicio de sesión y un `401`).
7. Sin caché de cookie de Better Auth (CA-AUT-04 lo exige).
8. UUID v7 con función propia y esquema versionado ajustado (`uuid`, `timestamptz`); docs/06 §2.1 («no se modifican a mano») se matiza. Si Better Auth cambia su esquema en una actualización, hay que regenerar y volver a ajustar.
9. IP del cliente desde el socket, con `TRUST_PROXY=true` opcional si algún día hay un proxy delante. #14 no incluyó proxy ni TLS.
10. El *seed* del administrador corre en el arranque del contenedor (sin tercer servicio), solo si `ADMIN_EMAIL`, `ADMIN_NOMBRE` y `ADMIN_PASSWORD` están definidas.
11. Middleware CSRF propio, porque el de Hono 5 no protege peticiones JSON; el `429` de Better Auth se traduce al formato de error de docs/05.

## Queda a criterio de quien implementa
Nombres internos de archivos y casos de uso, forma de los *hooks*, estructura de la pantalla de inicio de sesión y orden de las tareas.
