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
- **Better Auth** con el adaptador Drizzle, `emailAndPassword` con `disableSignUp: true`, longitud 12 a 128, sesión de 8 horas renovable cada hora, caché de cookie de 5 minutos como máximo y el *rate limiter* en la base de datos. Sus tablas (`user`, `account`, `session`, `verification` y la del limitador) las genera su CLI y no se editan a mano.
- Se monta en `/api/auth/*`. `trustedOrigins` sale de `TRUSTED_ORIGINS`.
- **Bloqueo** con los *hooks* de Better Auth (§2.6): antes, rechaza si `bloqueado_hasta` es futuro; después, incrementa `intentos_fallidos` o lo reinicia. La respuesta es la misma para correo inexistente, contraseña incorrecta y cuenta bloqueada.
- Los valores 5 y 15 se leen del puerto `Parametros` (docs/10 §5.2: los configurables no van en variables de entorno ni en constantes del caso de uso). Hasta #29 lo implementa un adaptador con los valores por defecto de BR-90; #29 lo cambia por la tabla.

### Perfil de negocio
Tabla `usuario`: `id` (= `user.id`), `area_id` (**sin clave foránea y nula** hasta #17, que crea `area` y la vincula), `nombre_completo`, `cargo`, `activo`, `intentos_fallidos`, `bloqueado_hasta` y columnas de auditoría. Sin fila en `usuario`, o con `activo = false`, el usuario no entra (`401`).

### API
- Cadena de `/api/v1`: `secureHeaders` → `requestId` → `csrf` → `sesion`. La ruta `salud` queda fuera de la sesión. `GET /api/v1/sesion` devuelve el perfil del usuario con `roles` y `permisos` vacíos hasta #16.
- Un caso de uso por intención; el dominio y la aplicación no importan Better Auth, Hono ni Drizzle. La capa de presentación traduce la sesión a un `ContextoUsuario` con `usuarioId`.

### Base de datos
Migración con las tablas de Better Auth y `usuario`, y los privilegios de `sgd_app` de docs/06 §8.7: `session` y `verification` con `SELECT`, `INSERT`, `UPDATE`, `DELETE`; `user`, `account` y `usuario` sin `DELETE`. La tabla del limitador no figura en esa matriz: se le dan `SELECT`, `INSERT`, `UPDATE` y se agrega a docs/06 §8.7.

### *Seed* del primer administrador
Script `pnpm seed:admin` que crea `user`, `account` y `usuario` con `ADMIN_EMAIL`, `ADMIN_NOMBRE` y `ADMIN_PASSWORD` (docs/06 §8.6), una sola vez e idempotente, sin imprimir la contraseña. El administrador queda sin oficina y sin roles hasta #17 y #16; puede iniciar sesión.

### Web
Pantalla de inicio de sesión (shadcn/ui), guardia de rutas con `GET /api/v1/sesion`, botón de cierre de sesión y cierre automático tras 30 minutos sin actividad. Al cerrar sesión se limpia la caché de TanStack Query. El estado de salud pasa a ser visible solo con sesión.

### Pruebas
| Nivel | Qué |
| --- | --- |
| Unitarias | Casos de uso del bloqueo con el puerto `Parametros` en memoria y reloj controlado: 5 fallos bloquean 15 min, un éxito reinicia, el vencimiento reinicia el conteo |
| Integración | Inicio de sesión correcto y fallido, `401` sin sesión (también en una ruta inexistente), cierre de sesión invalida la cookie, `403`/`404` en el alta pública sin filas nuevas, usuario inactivo, bloqueo contra la base real, respuesta idéntica en los tres fallos, `403 CSRF_INVALIDO`, `429` al sexto intento en un minuto, privilegios de `sgd_app` sobre las tablas nuevas, *seed* idempotente |
| Componentes | Formulario de inicio de sesión, mensaje de error, sin «Crear cuenta», cierre por inactividad con reloj simulado |
| E2E | CA-AUT-02, 03, 04 y 06 sobre Compose con el administrador del *seed* ficticio de `.env.test` |

### Trabajo previo dentro del issue: endurecer la trazabilidad (R10 del #14)
Primera tarea del plan: para los CA exigidos, `pnpm trazabilidad` cuenta solo pruebas de integración (`*.int.test.ts`) y E2E (`*.spec.ts`), como pide docs/10 §4; las pruebas técnicas pasan al prefijo `TEC:` (docs/10 §5.2), incluidos los títulos `CA-INF-01:` y `CA-INF-03:` que hoy lo son. Sin esto, borrar una prueba E2E dejaría el *gate* en verde.

## Decisiones mías que puedes corregir
1. El mensaje de fallo de inicio de sesión es «Credenciales inválidas o cuenta bloqueada» (docs/06 §2.6), porque es el único que cubre también el bloqueo sin revelarlo. docs/09 CA-AUT-02 dice «Usuario o contraseña incorrectos»: se ajusta ese texto en este issue.
2. `usuario.area_id` nula y sin clave foránea hasta #17; el administrador del *seed* no tiene oficina.
3. La tabla del limitador de Better Auth recibe `SELECT`, `INSERT`, `UPDATE` y se documenta en docs/06 §8.7.
4. `GET /api/v1/sesion` se adelanta aquí, con `roles` y `permisos` vacíos, porque la SPA lo necesita para saber si hay sesión.
5. Sin cambio de contraseña en este issue. docs/06 §2.4 exige cambiar la contraseña temporal en el primer acceso y docs/04 no tiene una columna para eso: queda para #17, que debe resolverlo.

## Queda a criterio de quien implementa
Nombres internos de archivos y casos de uso, forma de los *hooks*, estructura de la pantalla de inicio de sesión y orden de las tareas.
