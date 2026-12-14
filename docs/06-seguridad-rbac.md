---
title: "SGD — Seguridad y RBAC"
version: "0.13"
date: 2026-12-14
---

# Seguridad y RBAC

Este documento explica cómo el SGD autentica a los usuarios, cómo decide qué puede ver y hacer cada uno, y qué controles lo protegen de las amenazas más comunes. Desarrolla las reglas BR-60 a BR-65 de [03-reglas-de-negocio.md](03-reglas-de-negocio.md), junto con las que dependen de ellas (BR-06, BR-08, BR-17, BR-36, BR-41, BR-42, BR-50, BR-51, BR-52, BR-73, BR-74, BR-75, BR-90), y usa las tablas `user`, `usuario`, `area`, `rol`, `usuario_rol`, `permiso`, `parametro` y `bitacora` de [04-modelo-de-datos.md](04-modelo-de-datos.md). Corresponde al elemento 6 (*RBAC y auditoría*) y al 10 (*Better Auth*) de [02-arquitectura.md](02-arquitectura.md). Las rutas y los códigos de error están en [05-api.md](05-api.md), el recorrido de los documentos en [07-flujos-tramitacion.md](07-flujos-tramitacion.md), la seguridad del SIG en [08-indicadores-sig.md §9](08-indicadores-sig.md), los escenarios de aceptación en [09-criterios-de-aceptacion.md §4 y §5](09-criterios-de-aceptacion.md) y las pruebas en [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md).

## 1. Principios

| Principio | Cómo se aplica |
| --- | --- |
| Denegado por defecto | Si un permiso no está otorgado, no existe (BR-61). Una ruta sin `requierePermiso` ni `soloSesion` no pasa la revisión de código (§6.1) |
| Defensa en el servidor | La API decide siempre. La SPA solo oculta lo que el usuario no puede usar (§7) |
| Menor privilegio | Cada rol recibe lo mínimo para su trabajo (§5). Los jefes de oficina solo ven los datos de su oficina (BR-65). El usuario de la base de datos tampoco puede modificar la bitácora (§8.7) |
| Solo permisos, nunca nombres de rol | Ninguna regla pregunta «¿es `ADMIN`?» o «¿es `AUDITOR`?»: todo se decide con módulo + acción + alcance + alcance de oficina (BR-60). Los roles son solo agrupaciones de permisos |
| Segregación de funciones | No se aplica: un mismo usuario puede registrar, revisar y aprobar un documento si tiene el rol, la oficina y el permiso de la etapa (BR-37, decisión del 14 de diciembre de 2026). Cada acción queda en los movimientos y en la bitácora |
| Todo deja rastro | Los cambios de usuarios, roles, permisos, parámetros y configuración, los bloqueos y desbloqueos, las verificaciones y las exportaciones quedan en la bitácora (BR-63, BR-70, BR-73, BR-74) |
| Nada se borra | Usuarios, roles, asignaciones de roles y permisos se desactivan; no se borran (BR-50) |
| Configuración como datos | Los permisos se guardan en la tabla `permiso` y los parámetros en `parametro`; se editan desde una pantalla, sin cambiar código |

## 2. Autenticación con Better Auth

### 2.1 Método

- **Email y contraseña** (`emailAndPassword` de Better Auth). No hay inicio de sesión con proveedores externos en el MVP.
- **Sin registro público** (BR-64): se configura `disableSignUp: true` y, como eso solo responde `400`, la ruta de alta se desactiva (`disabledPaths`) y responde `404`. La API solo atiende `sign-in/email`, `sign-out` y `get-session` ([05-api.md §1.2](05-api.md)). La pantalla de login no ofrece «Crear cuenta».
- Better Auth usa su adaptador Drizzle y guarda usuarios, credenciales y sesiones en PostgreSQL (tablas `user`, `account`, `session`, `verification`). Su CLI genera el esquema de Drizzle como punto de partida y el esquema versionado se ajusta a [04-modelo-de-datos.md](04-modelo-de-datos.md): ids `uuid` v7, `timestamptz` y nombres en *snake_case*. Son cambios de tipos y nombres, no de estructura; si una versión de Better Auth cambia su esquema, hay que regenerarlo y volver a ajustarlo. El límite de peticiones usa además la tabla `rate_limit`.

### 2.2 Relación entre `user` y `usuario`

| Tabla | Dueño | Contenido |
| --- | --- | --- |
| `user` | Better Auth | Identidad: email, nombre y estado de verificación |
| `account` | Better Auth | Credencial (hash de la contraseña) |
| `session` | Better Auth | Sesiones activas |
| `usuario` | SGD | Perfil de negocio: `id` (= `user.id`), `area_id` (su oficina), `nombre_completo`, `cargo`, `activo`, `intentos_fallidos`, `bloqueado_hasta` y auditoría |

- La relación es **1 a 1** y comparte el mismo `id`. Un `user` sin fila en `usuario`, o con `usuario.activo = false`, no puede usar la API: el middleware de sesión responde `401 NO_AUTENTICADO` ([05-api.md §1.2](05-api.md)).
- Los roles se asignan en `usuario_rol` (solo cuentan las filas con `activo = true`) y los permisos se leen de `permiso`. El SGD **no** usa campos de rol de Better Auth para autorizar.
- El dominio no conoce Better Auth (ver [02-arquitectura.md §3](02-arquitectura.md)). La capa de presentación traduce la sesión de Better Auth a un `ContextoUsuario` con `usuarioId`, `areaId` (la **oficina propia** que usa el alcance `PROPIA`, BR-65), las oficinas de las que es jefe y los permisos efectivos. Los códigos de rol se cargan solo para mostrarlos; no se usan para decidir.

### 2.3 Alta, baja y desbloqueo de usuarios

Solo un usuario con `SEGURIDAD · CREAR` da de alta usuarios (`POST /usuarios`). El caso de uso `CrearUsuario`:

1. Valida los datos con Zod (email, nombre completo, cargo, oficina y roles).
2. Dentro de una transacción crea el `user` y su `account` mediante la API de servidor de Better Auth, crea la fila de `usuario` y asigna los roles en `usuario_rol`.
3. Fija una **contraseña temporal** que el usuario debe cambiar en su primer inicio de sesión.
4. Registra los eventos `usuario.crear` y `usuario_rol.asignar` en la bitácora (BR-63).

Un usuario **no se borra** (BR-50): se desactiva (`usuario.activo = false`). Al desactivarlo:

- se **revocan todas sus sesiones** (los permisos se calculan en cada petición, §6.3);
- sus documentos **asignados** (`documento.responsable_usuario_id`) vuelven a la bandeja de la oficina: la columna queda en `null` (BR-41);
- los documentos que le estaban **devueltos como registrador** pasan a los usuarios de la oficina de origen con `REGISTRO · EDITAR` (BR-41);
- si es el **jefe** de una oficina activa, no se puede desactivar hasta que se nombre otro jefe, porque toda oficina activa tiene jefe (BR-42).

Quitarle un rol a un usuario desactiva la fila de `usuario_rol` (`activo = false`); no se borra (BR-50).

El desbloqueo manual (`POST /usuarios/:id/desbloquear`) y el restablecimiento de contraseña (`POST /usuarios/:id/restablecer-contrasena`) exigen `SEGURIDAD · EDITAR`. El primer administrador se crea con un script de *seed* que lee `ADMIN_EMAIL`, `ADMIN_NOMBRE` y `ADMIN_PASSWORD`. En Docker corre en cada arranque del contenedor, después de las migraciones, y en desarrollo con `pnpm seed:admin`. Es idempotente: si el correo ya existe no cambia nada, y si falta alguna variable se omite. Un valor no válido detiene el arranque. El administrador queda sin oficina; el *seed* le asigna el rol `ADMIN` al crearlo (con el evento `usuario_rol.asignar`, del sistema). Además, en cada arranque, si ningún usuario activo tiene `SEGURIDAD · CONFIGURAR` (*todos*, `TODAS`), devuelve `ADMIN` al usuario de `ADMIN_EMAIL`; si queda otro administrador, no se lo vuelve a dar a quien se lo quitó.

### 2.4 Política de contraseñas

**Estado (#17):** implementada por completo: longitud, lista de contraseñas comunes (de 12 o más caracteres, sin mayúsculas ni separadores), comprobación contra el correo y el nombre (fragmentos de 4 o más letras), cambio obligatorio en el primer acceso, cambio y restablecimiento.

| Regla | Valor por defecto |
| --- | --- |
| Longitud | Mínimo 12 y máximo 128 caracteres (`minPasswordLength`, `maxPasswordLength`) |
| Composición | Sin reglas de composición forzada. Se rechazan contraseñas de una lista de contraseñas comunes y las que contienen el email o el nombre del usuario |
| Almacenamiento | Hash con el algoritmo de Better Auth (scrypt). Nunca se guarda ni se registra en texto plano, tampoco en la bitácora |
| Primer acceso | La contraseña temporal del alta (16 caracteres aleatorios, sin los que se confunden) obliga a cambiarla: `usuario.debe_cambiar_contrasena` deja pasar solo `GET /sesion` y `POST /sesion/contrasena` (`403 CAMBIO_CONTRASENA_REQUERIDO` en el resto) |
| Cambio | `POST /api/v1/sesion/contrasena` (la ruta de Better Auth sigue cerrada). Exige la contraseña actual, que cuenta como intento del inicio de sesión (BR-64: al llegar al máximo bloquea la cuenta y cierra sus sesiones). Al cambiarla se revocan las demás sesiones del usuario |
| Restablecimiento | Lo inicia el administrador, que genera una nueva contraseña temporal (`POST /usuarios/:id/restablecer-contrasena`), cierra las sesiones y obliga a cambiarla. Restablecer da acceso a la cuenta, así que quien no tiene `SEGURIDAD · CONFIGURAR` solo puede hacerlo con usuarios cuyos permisos cubre con alcance `TODAS` (la oficina propia no sirve para comparar: se puede cambiar). Los permisos se leen con el candado de seguridad ya tomado. El MVP no envía correos de recuperación |

### 2.5 Sesiones

| Aspecto | Configuración |
| --- | --- |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` si `BETTER_AUTH_URL` es `https`, con el prefijo de Better Auth. El token nunca se expone a JavaScript: tampoco va en el cuerpo de las respuestas |
| Almacenamiento | Tabla `session` de PostgreSQL. Se puede revocar del lado del servidor |
| Expiración | **8 horas** (`expiresIn`), una jornada laboral. La sesión se renueva al usarla, como máximo una vez por hora (`updateAge`). El campo `rememberMe` que envíe el cliente se ignora |
| Inactividad | La SPA cierra la sesión después de 30 minutos sin actividad, contados entre todas las pestañas, también si al recargar o reabrir la página el plazo ya venció. Si el cierre falla, oculta el contenido y reintenta. Es un control del navegador: el servidor no mide la inactividad y rechaza la sesión cuando expira |
| Cierre de sesión | `POST /api/auth/sign-out` borra la sesión en la base de datos y la cookie. La SPA limpia la caché de TanStack Query |
| Revocación | Al desactivar un usuario, al restablecer su contraseña o al bloquearlo se revocan sus sesiones; al cambiar su propia contraseña se cierran las demás y queda la actual. Si el intento que bloquea trae la contraseña correcta, se cierran las anteriores y queda la nueva. Además, a un usuario inactivo `/api/v1` lo rechaza en cada petición |
| Caché de cookie | Desactivada: la sesión se consulta en la base en cada petición, así una sesión cerrada o revocada deja de valer al instante (CA-AUT-04) |

### 2.6 Bloqueo por intentos fallidos (BR-64)

- **Por cuenta:** cada inicio de sesión fallido de un usuario activo incrementa `usuario.intentos_fallidos`. Al llegar a `login_max_intentos` (5 por defecto, entero de 1 a 20), la cuenta se bloquea durante `login_bloqueo_minutos` (15 por defecto, entero de 1 a 1440): se fija `usuario.bloqueado_hasta = ahora + N minutos`. Ambos valores son parámetros de la tabla `parametro` (BR-90).
- Mientras `bloqueado_hasta` sea posterior a la hora actual, el inicio de sesión se rechaza aunque la contraseña sea correcta. Al vencer el plazo, la cuenta se desbloquea sola.
- **Reinicio del contador** (BR-64): `intentos_fallidos` vuelve a 0 con un inicio de sesión correcto o cuando vence el bloqueo (en el primer intento posterior a `bloqueado_hasta`, que vuelve a contar desde cero). El administrador puede desbloquear antes de tiempo con `POST /usuarios/:id/desbloquear` (§2.3), que también lo pone en 0.
- La respuesta de error es **la misma** para email inexistente, contraseña incorrecta y cuenta bloqueada («Credenciales inválidas o cuenta bloqueada»), para no revelar qué cuentas existen. Un email inexistente no tiene contador que incrementar.
- Al bloquearse la cuenta se **revocan sus sesiones abiertas** (§2.5). Consecuencia: quien conozca un correo puede cerrar la sesión de esa persona y bloquearla fallando 5 veces.
- El bloqueo y el desbloqueo se registran en la bitácora (BR-63), en la misma transacción que el contador (BR-70): `usuario.bloquear` como evento del sistema (`usuario_id` nulo) y `usuario.desbloquear`, también del sistema, en el primer intento posterior al vencimiento o cuando un inicio correcto levanta el bloqueo (incluido el que fija el propio intento al ser el último permitido). Un bloqueo que vence sin que la cuenta se vuelva a usar no deja evento.
- Cada inicio de sesión rechazado por credenciales (contraseña incorrecta, correo inexistente, cuenta bloqueada o inactiva, cuerpo inválido) deja una línea en el log de la aplicación: `[X-Request-Id] Inicio de sesión rechazado: ip=… usuario=…`, con `desconocida` o `desconocido` si falta el dato, y sin correo ni contraseña. El `429` del límite (§8.4) y el `403` de CSRF no cuentan como intentos, y un `415` por tipo de contenido tampoco deja línea. La respuesta al cliente no cambia.
- El desbloqueo manual (`POST /usuarios/:id/desbloquear`) registra `usuario.desbloquear` con el administrador como actor. `login_max_intentos` y `login_bloqueo_minutos` se leen de `parametro` en cada intento.
- Se implementa con los *hooks* de Better Auth sobre el endpoint de inicio de sesión. El hook *before* rechaza si la cuenta está bloqueada, si no tiene perfil o si está inactiva; si no, **reserva el intento antes de verificar la contraseña** (lo cuenta como fallido de forma atómica), de modo que en paralelo no se verifiquen más de `login_max_intentos` contraseñas. El hook *after* reinicia el contador si la contraseña era correcta, también en el último intento permitido, y registra en esa misma transacción el desbloqueo (si lo hubo) y `sesion.iniciar` (§8.8). Las sesiones se revocan en el hook *before*, en cuanto la reserva fija el bloqueo y antes de verificar: así vale aunque la petición falle después, y si ese intento era correcto se cierran las sesiones anteriores y la nueva se conserva. Complementa la limitación por IP de §8.4.

## 3. Modelo RBAC

### 3.1 Permiso = módulo + acción + alcance + alcance de oficina

Un permiso es una fila **activa** de `permiso` que otorga a un `rol` la combinación **módulo + acción + alcance**, con un **alcance de oficina** (BR-60, BR-65).

**Módulos** (enum `modulo`):

| Módulo | Qué cubre |
| --- | --- |
| `REGISTRO` | Registro de documentos administrativos y de valor (manual o extrayendo los datos de un PDF), con el que empieza el trámite, y edición de los documentos devueltos |
| `TRAMITACION` | Bandejas y acciones del flujo: aprobar, rechazar, devolver, reenviar, reasignar, archivar y anular |
| `SEGUIMIENTO` | Estado, etapa, oficina, responsable, semáforo, línea de tiempo y exportación de listados |
| `EXPEDIENTES` | Búsqueda y consulta de expedientes y su línea de tiempo, y acceso a documentos confidenciales |
| `TIPOS_CAMPOS` | Mantenimiento de tipos, subtipos, campos adicionales y reglas de extracción desde PDF |
| `ADMINISTRACION` | Catálogos (oficinas con su jefe, terceros, feriados, motivos), parámetros y flujos |
| `SEGURIDAD` | Usuarios, roles y permisos |
| `AUDITORIA` | Bitácora, sellos, verificación de integridad y exportación |
| `SIG` | Indicadores gerenciales |

**Acciones** (enum `accion_permiso`): `VER`, `VER_CONFIDENCIAL`, `CREAR`, `EDITAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `EXPORTAR`, `VERIFICAR`, `CONFIGURAR`. No existe una acción de envío: el trámite empieza al registrar (BR-32).

**Alcance:** se expresa con las columnas `categoria` y `tipo_documento_id`, **nunca las dos a la vez** (BR-60; `CHECK (categoria IS NULL OR tipo_documento_id IS NULL)`).

| `categoria` | `tipo_documento_id` | Alcance | Ejemplo |
| --- | --- | --- | --- |
| null | null | *Todos* | `SEGUIMIENTO · VER · todos` |
| `ADMINISTRATIVO` o `VALOR` | null | Una categoría, con todos sus tipos, incluidos los que se creen después | `REGISTRO · CREAR · VALOR` |
| null | id de un tipo | Un tipo concreto | `TRAMITACION · APROBAR · Memorando` |

**Alcance de oficina** (`alcance_oficina`, BR-65):

| Valor | Qué cubre |
| --- | --- |
| `TODAS` | Los datos de todas las oficinas (p. ej. el rol `GERENCIA`) |
| `PROPIA` | Solo los **datos de la oficina del usuario** (`usuario.area_id`): los documentos que se **originaron** en ella (`documento.area_origen_id`), los que **están** en ella (`documento.area_actual_id`) y los que **pasaron** por ella según sus movimientos (`movimiento.area_id`). Es el alcance de los jefes de oficina (rol `APROBADOR`) |

**Combinaciones válidas.** La lista vive en `packages/shared`, la usa la pantalla de permisos y la valida el caso de uso `OtorgarPermiso` (`422` si no se cumple):

| Módulo | Acciones | Alcances admitidos | Alcance de oficina |
| --- | --- | --- | --- |
| `REGISTRO` | `VER`, `CREAR`, `EDITAR` | todos, categoría, tipo | `TODAS`, `PROPIA` |
| `TRAMITACION` | `VER`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR` | todos, categoría, tipo | `TODAS`, `PROPIA` |
| `SEGUIMIENTO` | `VER`, `EXPORTAR` | todos, categoría, tipo | `TODAS`, `PROPIA` |
| `EXPEDIENTES` | `VER`, `CREAR`, `EDITAR`, `EXPORTAR` | todos | `TODAS`, `PROPIA` |
| `EXPEDIENTES` | `VER_CONFIDENCIAL` | todos, categoría, tipo | `TODAS`, `PROPIA` |
| `TIPOS_CAMPOS` | `VER`, `CREAR`, `EDITAR` | todos, categoría, tipo | `TODAS` |
| `ADMINISTRACION` | `VER`, `CONFIGURAR` | todos, categoría, tipo (la categoría o el tipo solo sirven para los flujos de ese tipo; los demás catálogos y los parámetros exigen *todos*) | `TODAS` |
| `ADMINISTRACION` | `CREAR` | todos, `VALOR` (la categoría `VALOR` solo permite crear terceros, BR-17) | `TODAS` |
| `ADMINISTRACION` | `EDITAR` | todos | `TODAS` |
| `SEGURIDAD` | `VER`, `CREAR`, `EDITAR`, `CONFIGURAR` | todos | `TODAS` |
| `AUDITORIA` | `VER`, `VERIFICAR`, `EXPORTAR` | todos | `TODAS` |
| `SIG` | `VER`, `EXPORTAR` | todos, categoría, tipo (filtra los indicadores) | `TODAS`, `PROPIA` |

Los módulos de configuración, seguridad y auditoría no tratan datos de una oficina, por eso solo admiten `TODAS`.

Otras reglas de `OtorgarPermiso`: si se indica un tipo, la categoría **no** se guarda (se deduce del tipo); un permiso que ya existe inactivo se **reactiva** en lugar de duplicarse (`UNIQUE NULLS NOT DISTINCT (rol_id, modulo, accion, categoria, tipo_documento_id)`). Como `alcance_oficina` no forma parte de esa clave, un rol tiene un solo alcance de oficina por permiso; cambiarlo actualiza la fila y queda en la bitácora como `permiso.editar`.

### 3.2 Denegado por defecto

- Sin fila **activa** en `permiso`, la respuesta es **no** (BR-61). No existen permisos de denegación: el modelo solo **suma** permisos.
- Revocar un permiso es desactivarlo (`permiso.activo = false`); la fila se conserva (BR-50) y la bitácora registra `permiso.revocar`.
- Un usuario sin roles, o solo con roles inactivos (`rol.activo = false`) o asignaciones inactivas (`usuario_rol.activo = false`), no puede hacer nada salvo cerrar sesión y cambiar su contraseña.
- Un tipo desactivado (BR-23) no quita permisos sobre los documentos que ya existen de ese tipo.

### 3.3 Resolución del alcance

Para decidir si el usuario puede hacer `módulo · acción` sobre un documento de tipo `T` y categoría `C`, se busca entre sus permisos activos **alguno** que cumpla las dos condiciones siguientes:

1. **Alcance de tipo o categoría**, de la más específica a la más general: alcance de **tipo** con `tipo_documento_id = T`; alcance de **categoría** con `categoria = C`; o alcance *todos*.
2. **Alcance de oficina**: `TODAS`, o `PROPIA` y el documento es de la oficina del usuario (§3.5).

Como no hay denegaciones, la especificidad no sirve para restringir, sino para **acotar lo que se otorga**:

- Un permiso por tipo cubre **solo ese tipo**. Por ejemplo, `TRAMITACION · APROBAR · Contrato` no permite aprobar órdenes de compra.
- Un permiso por categoría cubre todos los tipos de la categoría, también los que se creen más adelante.
- Si un usuario tiene un permiso por tipo y otro por categoría que lo contiene, el resultado es el mismo: está permitido. El permiso por tipo resulta **redundante** y la pantalla de permisos lo señala.

Cuando la ruta exige alcance *todos* (catálogos generales, seguridad, auditoría), solo lo satisface un permiso con `categoria` y `tipo_documento_id` nulos. Cuando la operación todavía no trata un documento concreto (por ejemplo, abrir una bandeja o buscar), el middleware solo comprueba que el usuario tenga el permiso con **algún** alcance. Después, la consulta se filtra por alcance y por oficina (§6.2).

### 3.4 Permisos combinados de varios roles

Un usuario puede tener varios roles (`usuario_rol` activos). Sus **permisos efectivos** son la **unión** de los permisos activos de todos sus roles activos (BR-60: «alguno de sus roles»). Si el mismo permiso le llega con `PROPIA` por un rol y con `TODAS` por otro, prevalece `TODAS`.

> Ejemplo: Ana tiene `REGISTRADOR` y `REVISOR` con alcance `ADMINISTRATIVO`. Puede registrar documentos de ambas categorías (permiso de `REGISTRADOR`) y aprobar etapas solo de documentos administrativos (permiso de `REVISOR`). No hay segregación de funciones (BR-37): si Ana aprueba la etapa 1 de un memorando, también puede aprobar la etapa 2 del mismo memorando, siempre que tenga el rol y la oficina de esa etapa.

### 3.5 Alcance de oficina (BR-65)

Los jefes de oficina solo ven los datos de su oficina: **bandejas, seguimiento, expedientes, reportes y SIG**. Se resuelve con el alcance de oficina de cada permiso, no con el nombre del rol ni con `area.jefe_usuario_id`:

- Un documento es **de la oficina** `O` si `documento.area_origen_id = O`, si `documento.area_actual_id = O` o si existe un `movimiento` del documento con `area_id = O`. Las oficinas hijas no cuentan: nada se escala ni se agrega por `area_padre_id`.
- Un documento **asignado** al usuario (`responsable_usuario_id`) también es visible para él (BR-65, SEG-08 en §10), porque la asignación reemplaza la condición de oficina (BR-36).
- `PROPIA` se aplica a la lectura (detalle, listados, bandejas, seguimiento, expedientes, exportaciones y SIG) y a las acciones: un jefe con `TRAMITACION · ANULAR` en `PROPIA` solo anula documentos de su oficina.
- Un documento que el usuario no puede ver por su alcance de oficina se responde con **`404`**, igual que en la confidencialidad (§4.2).
- En el SIG, `PROPIA` limita los indicadores a los datos de la oficina del usuario, y `TODAS` deja ver todas las oficinas ([05-api.md §5.16](05-api.md), [08-indicadores-sig.md §9](08-indicadores-sig.md)).

## 4. RBAC, tramitación y confidencialidad

### 4.1 Las verificaciones de una acción de tramitación

Tener el permiso no basta para actuar sobre una etapa. Para aprobar, rechazar o devolver, se deben cumplir **las dos** condiciones:

| # | Verificación | Dónde se hace | Regla | Error |
| --- | --- | --- | --- | --- |
| 1 | El usuario tiene `TRAMITACION · APROBAR` (o `RECHAZAR`, `DEVOLVER`) con un alcance que cubre el tipo del documento y un alcance de oficina que cubre el documento | Middleware `requierePermiso` | BR-60, BR-61, BR-65 | `403 SIN_PERMISO` (o `404` si el documento no es visible) |
| 2 | El usuario es **responsable** de la etapa actual: si el documento tiene un asignado (`documento.responsable_usuario_id`), es ese usuario, aunque sea de otra oficina; si no, tiene el rol de la etapa (`etapa.rol_id`) y pertenece a su oficina (`etapa.area_id = usuario.area_id`) | Entidad del dominio, dentro del caso de uso | BR-36, BR-41 | `403 SIN_PERMISO`, `regla: "BR-36"` |

No hay segregación de funciones (BR-37): quien registró o aprobó antes puede aprobar. Si no queda ningún usuario habilitado, el jefe reasigna el documento (BR-41). Además, el dominio exige un comentario de al menos 20 caracteres en toda acción (BR-33) y aplica las validaciones de la etapa, el motivo obligatorio (BR-34, BR-35, BR-51), el destino de la devolución (BR-35) y la etapa adicional por umbral (BR-38). Los códigos de error están en [05-api.md §2.1](05-api.md).

**Correspondencia de las acciones de trámite.** Cada valor de `accion_tramite` tiene su acción de permiso:

| `accion_tramite` | Permiso exigido | Comprobaciones adicionales |
| --- | --- | --- |
| `REGISTRAR` | `REGISTRO · CREAR · <tipo>` | BR-05 a BR-08, BR-13 a BR-17. Crear el tercero en línea exige además `ADMINISTRACION · CREAR · VALOR` (BR-17). El documento queda `EN_TRAMITE` en la primera etapa que aplica (BR-32) |
| `APROBAR` | `TRAMITACION · APROBAR · <tipo>` | Verificaciones 2 y 3; BR-33, BR-38 |
| `RECHAZAR` | `TRAMITACION · RECHAZAR · <tipo>` | Verificación 2; motivo y comentario (BR-34) |
| `DEVOLVER` | `TRAMITACION · DEVOLVER · <tipo>` | Verificación 2; motivo, comentario y destino: etapa anterior u oficina de origen (BR-35) |
| `REENVIAR` | `TRAMITACION · REENVIAR · <tipo>` | Documento en `DEVUELTO` y tenerlo a cargo según BR-35 (§4.3); reevalúa el umbral (BR-38) |
| `REASIGNAR` | `TRAMITACION · REASIGNAR · <tipo>` | Documento en `EN_TRAMITE` o `DEVUELTO`; ser el jefe de la oficina actual del documento (`area.jefe_usuario_id` de `area_actual_id`); el destino está activo y tiene el rol de la etapa (BR-41) |
| `ARCHIVAR` | `TRAMITACION · ARCHIVAR · <tipo>` | Documento en `FINALIZADO` (BR-40). No exige rol ni oficina de una etapa |
| `ANULAR` | `TRAMITACION · ANULAR · <tipo>` | Documento en `EN_TRAMITE` o `DEVUELTO`; motivo de tipo `ANULACION` y comentario, que quedan en el movimiento (BR-51). No depende del rol ni de la categoría por sí misma: quién anula documentos de valor lo decide el alcance del permiso |

Editar los datos de un documento exige **siempre** `REGISTRO · EDITAR · <tipo>`, que el documento esté en `DEVUELTO` y que el usuario lo tenga a su cargo (§4.3, BR-52). En `EN_TRAMITE` nadie edita los datos.

Las **bandejas** muestran los documentos asignados al usuario y los no asignados cuya etapa actual corresponde a un rol del usuario y a su oficina, siempre dentro del alcance de sus permisos de `TRAMITACION · VER`, incluido el de oficina. Los documentos devueltos a la oficina de origen aparecen en la bandeja de devueltos de su responsable ([05-api.md §5.7](05-api.md)).

### 4.2 Confidencialidad y visibilidad (BR-62)

La visibilidad de un documento se decide en tres pasos:

1. **Por alcance:** el usuario ve un documento si tiene `VER` en `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` con un alcance que cubre su tipo.
2. **Por oficina:** ese permiso tiene alcance de oficina `TODAS`, o `PROPIA` y el documento es de la oficina del usuario (§3.5, BR-65).
3. **Por confidencialidad:** si `documento.confidencial = true`, además debe cumplir una de estas condiciones:
   - es el **registrador** (`creado_por`);
   - **actuó** sobre el documento: tiene algún `movimiento` del documento con su `usuario_id`;
   - es **responsable de la etapa actual**: el asignado (`responsable_usuario_id`) o, si no hay, un usuario con el rol y la oficina de `etapa_actual_id`; en un documento devuelto a la oficina de origen, su responsable;
   - tiene `EXPEDIENTES · VER_CONFIDENCIAL` con un alcance que cubre el tipo del documento y con un alcance de oficina que cubre el documento.

Reglas complementarias:

- Un documento no visible, por cualquiera de los tres pasos, responde **`404`**, no `403`. Así no se revela que existe un número de registro.
- La regla se aplica en todos los caminos de lectura: detalle, bandejas, búsqueda, expedientes (se informan como `documentosOcultos`), notificaciones y exportaciones.
- En el SIG los documentos confidenciales **cuentan** en los indicadores agregados (BR-80), pero su detalle no se muestra a quien no puede verlos ([08-indicadores-sig.md §9.2](08-indicadores-sig.md)).
- `confidencial` hereda su valor de `tipo_documento.confidencial_por_defecto` al registrar. El registrador puede activarla, pero nadie la puede quitar si el tipo la exige. Después del registro, solo quien puede editar el documento (§4.3) la cambia, y el cambio queda en la bitácora (BR-08).

### 4.3 Quién tiene el documento a su cargo (BR-35, BR-41, BR-52)

| Estado | A cargo | Qué puede hacer |
| --- | --- | --- |
| `EN_TRAMITE` | El asignado (`responsable_usuario_id`) o, si no hay, los usuarios con el rol y la oficina de la etapa actual | Ejecutar las acciones de la etapa; **no** editar datos |
| `DEVUELTO` a una etapa | Igual que en `EN_TRAMITE`, para la etapa de destino. Al devolver queda **sin asignado**, en la bandeja de esa oficina | Editar datos (con `REGISTRO · EDITAR`) y reenviar (con `TRAMITACION · REENVIAR`) |
| `DEVUELTO` a la oficina de origen | El registrador (`responsable_usuario_id = creado_por`) o a quien lo haya reasignado el jefe de la oficina de origen. Si el registrador se desactivó, los usuarios de la oficina de origen con `REGISTRO · EDITAR` (BR-41) | Editar datos (con `REGISTRO · EDITAR`) y reenviar (con `TRAMITACION · REENVIAR`) |
| `FINALIZADO`, `ARCHIVADO`, `RECHAZADO`, `ANULADO` | Nadie | Solo archivar un `FINALIZADO`, con `TRAMITACION · ARCHIVAR` |

El jefe de la oficina actual del documento puede cambiar el asignado en `EN_TRAMITE` o `DEVUELTO` con `REASIGNAR` (BR-41); la reasignación no reinicia el plazo (BR-49). Toda oficina activa tiene jefe (BR-42), así que nunca se escala a una oficina padre.

## 5. Matriz por defecto de los roles

La migración inicial crea los 7 roles con estos permisos. El administrador puede ajustarlos, y cada cambio queda en la bitácora (BR-63). Como ninguna regla depende del nombre del rol (BR-60), un rol personalizado con los mismos permisos se comporta igual. Convenciones:

- **T** = alcance *todos* con alcance de oficina `TODAS`. **P** = alcance *todos* con alcance de oficina `PROPIA` (solo los datos de la oficina del usuario, BR-65). **ADM** = categoría `ADMINISTRATIVO`. **VAL** = categoría `VALOR` (ambas con `TODAS`). **—** = sin permiso.
- `APROBADOR` es el rol del **jefe de oficina**: todos sus permisos tienen alcance `PROPIA`. `GERENCIA` tiene `TODAS` y ve todas las oficinas.
- La matriz otorga permisos (verificación 1 de §4.1). Las reglas de rol de etapa, oficina, asignación y jefatura se aplican aparte.

### 5.1 Documentos

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `REGISTRO · VER` | T | T | P | — | — | T | T |
| `REGISTRO · CREAR` | T | — | — | — | — | — | — |
| `REGISTRO · EDITAR` | T | T | P | — | — | — | — |
| `TRAMITACION · VER` | — | T | P | — | — | — | — |
| `TRAMITACION · APROBAR` | — | T | P | — | — | — | — |
| `TRAMITACION · RECHAZAR` | — | T | P | — | — | — | — |
| `TRAMITACION · DEVOLVER` | — | T | P | — | — | — | — |
| `TRAMITACION · REENVIAR` | T | T | P | — | — | — | — |
| `TRAMITACION · REASIGNAR` | — | — | P | — | — | — | — |
| `TRAMITACION · ARCHIVAR` | — | — | P | — | — | — | — |
| `TRAMITACION · ANULAR` | ADM | — | P | — | — | T | — |
| `SEGUIMIENTO · VER` | T | T | P | T | T | T | T |
| `SEGUIMIENTO · EXPORTAR` | — | — | P | — | T | — | T |
| `EXPEDIENTES · VER` | T | T | P | T | T | T | T |
| `EXPEDIENTES · VER_CONFIDENCIAL` | — | — | — | — | — | T | T |
| `EXPEDIENTES · CREAR` | T | T | P | — | — | — | — |
| `EXPEDIENTES · EDITAR` | T | T | P | — | — | — | — |
| `EXPEDIENTES · EXPORTAR` | — | — | P | — | T | — | T |

Notas:

- `TRAMITACION · ANULAR` con alcance `ADMINISTRATIVO` hace que el `REGISTRADOR` anule solo documentos administrativos; los de valor los anulan quienes tienen el permiso con alcance `VALOR` o *todos* (por defecto `APROBADOR`, solo en su oficina, y `ADMIN`). Es una decisión de la matriz, no una regla que dependa del rol (BR-51, BR-60).
- `REGISTRADOR` tiene `REGISTRO · EDITAR` y `TRAMITACION · REENVIAR` porque un documento se puede devolver a la oficina de origen (BR-35, BR-52). `REVISOR` y `APROBADOR` los necesitan para las devoluciones a sus etapas.
- `REASIGNAR` solo surte efecto si el usuario es además jefe de la oficina actual del documento (`area.jefe_usuario_id`, BR-41). Por eso se otorga al rol de la jefatura (`APROBADOR`).
- `REVISOR` recibe alcance *todos* con `TODAS`, pero en la práctica solo actúa donde una etapa lo nombra responsable y pertenece a su oficina, o donde el jefe se lo asigna (BR-36). El alcance de oficina por defecto de los roles que no son de jefatura es un supuesto (ver SEG-07 en §10). El administrador puede acotarlos por categoría, tipo u oficina.
- `ADMIN` no tramita por defecto: configura el sistema, pero no aprueba documentos. Si una organización lo necesita, debe asignarle además `REVISOR` o `APROBADOR`.
- `EXPEDIENTES · VER_CONFIDENCIAL` reemplaza la antigua excepción por nombre de rol: `ADMIN` y `AUDITOR` ven los confidenciales porque tienen ese permiso.

### 5.2 Configuración y seguridad

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `TIPOS_CAMPOS · VER` | — | — | — | — | — | T | T |
| `TIPOS_CAMPOS · CREAR` | — | — | — | — | — | T | — |
| `TIPOS_CAMPOS · EDITAR` | — | — | — | — | — | T | — |
| `ADMINISTRACION · VER` | — | — | — | — | — | T | T |
| `ADMINISTRACION · CREAR` | VAL | — | — | — | — | T | — |
| `ADMINISTRACION · EDITAR` | — | — | — | — | — | T | — |
| `ADMINISTRACION · CONFIGURAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · VER` | — | — | — | — | — | T | T |
| `SEGURIDAD · CREAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · EDITAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · CONFIGURAR` | — | — | — | — | — | T | — |

- `ADMINISTRACION · CREAR` con alcance `VALOR` permite al `REGISTRADOR` crear un proveedor o acreedor desde el registro de un documento de valor (BR-17), pero no otros catálogos, que exigen alcance *todos*.
- `TIPOS_CAMPOS` cubre también las **reglas de extracción** desde PDF de cada tipo (BR-25).
- `ADMINISTRACION · CREAR` y `EDITAR` cubren el mantenimiento de **feriados** (BR-46) y de oficinas con su jefe (BR-42). `ADMINISTRACION · CONFIGURAR` cubre la configuración de flujos, etapas y umbrales (BR-30, BR-31, BR-38) y los **parámetros** del sistema (BR-90). `SEGURIDAD · CONFIGURAR` cubre otorgar, editar y revocar permisos y asignar roles.
- Desactivar un campo adicional o una regla de extracción es una edición (`TIPOS_CAMPOS · EDITAR`): nunca se eliminan (BR-21, BR-50), por lo que no hace falta un permiso especial.
- Los catálogos de solo lectura que necesitan los formularios se entregan sin exigir `ADMINISTRACION · VER`: el esquema del formulario (tipos activos, subtipos y campos) con `REGISTRO · CREAR` o `REGISTRO · EDITAR`; los terceros con `REGISTRO · CREAR · VALOR`; y las oficinas y los motivos activos a cualquier usuario con sesión.

### 5.3 Control e información gerencial

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `AUDITORIA · VER` | — | — | — | — | — | — | T |
| `AUDITORIA · VERIFICAR` | — | — | — | — | — | — | T |
| `AUDITORIA · EXPORTAR` | — | — | — | — | — | — | T |
| `SIG · VER` | — | — | P | — | T | — | T |
| `SIG · EXPORTAR` | — | — | P | — | T | — | — |

- `SIG · VER` y `SIG · EXPORTAR` con `PROPIA` dan al jefe de oficina los indicadores y reportes **de su oficina**; `GERENCIA` los ve de todas las oficinas (BR-65).
- `AUDITORIA · VER` cubre la consulta con filtros y la lista de sellos diarios. `AUDITORIA · VERIFICAR` cubre la **verificación de integridad**, cuyo resultado queda en la bitácora (BR-73), y la descarga de los sellos: quienes la tienen reciben cada día, dentro del sistema, el aviso del sello de las 23:59 (BR-75). `AUDITORIA · EXPORTAR` cubre la exportación a CSV.
- Toda exportación, de cualquier módulo, queda en la bitácora (BR-74).
- Quien configura no audita: `ADMIN` no tiene `AUDITORIA` por defecto, y `AUDITOR` solo tiene permisos de lectura, verificación y exportación. Así, los cambios del administrador los revisa otra persona.

### 5.4 Resumen por rol

| Rol | Puede | No puede (por defecto) |
| --- | --- | --- |
| `REGISTRADOR` | Registrar en ambas categorías (a mano o desde un PDF), con lo que empieza el trámite; crear terceros desde el registro; editar y reenviar lo que se devuelve a su oficina de origen; anular administrativos | Aprobar, anular documentos de valor, ver confidenciales ajenos |
| `REVISOR` | Ver su bandeja, aprobar, rechazar, devolver, y editar y reenviar lo devuelto a sus etapas | Registrar, anular, reasignar, configurar |
| `APROBADOR` (jefe de oficina) | Lo mismo que el revisor, más reasignar (si es jefe de la oficina), archivar, anular, exportar el seguimiento y ver y exportar el SIG, **solo con los datos de su oficina** | Ver datos de otras oficinas, configurar, ver la bitácora |
| `CONSULTA` | Ver el seguimiento y los expedientes de su alcance | Cualquier acción que cambie datos |
| `GERENCIA` | Ver y exportar los indicadores del SIG y el seguimiento de **todas las oficinas** | Tramitar, registrar |
| `ADMIN` | Tipos, campos, reglas de extracción, catálogos (incluidos los feriados), parámetros, flujos, usuarios, roles y permisos; anular; ver confidenciales | Tramitar, auditar la bitácora |
| `AUDITOR` | Consultar, verificar y exportar la bitácora; descargar los sellos; ver los confidenciales; leer todo lo demás | Cualquier acción que cambie datos |

## 6. Implementación en la API

### 6.1 Middleware `requierePermiso`

La cadena de middleware de `/api/v1` es: `secureHeaders` → `csrf` → `sesion` (Better Auth) → `contextoAuditoria` → ruta con `requierePermiso` o `soloSesion` → validación Zod → caso de uso.

```ts
// apps/api/src/presentacion/middleware/rbac.ts
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import type { Modulo, AccionPermiso, CategoriaDocumento } from '@sgd/shared';

/** Alcance que exige la operación. */
export type Alcance =
  | { clase: 'cualquiera' }                                   // listados: se filtra después (§6.2)
  | { clase: 'todos' }                                        // catálogos generales, seguridad, auditoría
  | { clase: 'documento'; categoria: CategoriaDocumento; tipoDocumentoId?: string;
      esDeLaOficina: boolean };                               // §3.5, lo calcula el resolver
export type AlcanceResolver = (c: Context<Env>) => Promise<Alcance>;

export const sinAlcance: AlcanceResolver = async () => ({ clase: 'cualquiera' });
export const alcanceTodos: AlcanceResolver = async () => ({ clase: 'todos' });

export const requierePermiso = (
  modulo: Modulo,
  accion: AccionPermiso,
  alcanceResolver: AlcanceResolver = alcanceTodos,
) =>
  createMiddleware<Env>(async (c, next) => {
    const usuario = c.get('usuario');                  // lo pone el middleware de sesión
    if (!usuario) throw new NoAutenticado();           // 401

    const permisos = await cachePermisos.obtener(c.get('sesionId'), usuario.id);
    const alcance = await alcanceResolver(c);          // puede lanzar NoEncontrado (404)

    if (!permisos.permite(modulo, accion, alcance)) {
      throw new SinPermiso(modulo, accion);            // 403
    }
    c.set('permisos', permisos);                       // lo usan el filtrado y los casos de uso
    await next();
  });
```

La comprobación es una función pura del dominio, que se prueba sin base de datos. Los permisos efectivos solo contienen filas con `permiso.activo`, `rol.activo` y `usuario_rol.activo` verdaderos:

```ts
// apps/api/src/dominio/seguridad/permisos-efectivos.ts
permite(modulo: Modulo, accion: AccionPermiso, alcance: Alcance): boolean {
  return this.permisos.some((p) => {
    if (p.modulo !== modulo || p.accion !== accion) return false;
    const esTodos = p.categoria === null && p.tipoDocumentoId === null;
    switch (alcance.clase) {
      case 'cualquiera': return true;
      case 'todos':      return esTodos;
      case 'documento': {
        const cubreTipo = esTodos
          || (p.tipoDocumentoId !== null && p.tipoDocumentoId === alcance.tipoDocumentoId) // tipo
          || (p.tipoDocumentoId === null && p.categoria === alcance.categoria);            // categoría
        const cubreOficina = p.alcanceOficina === 'TODAS' || alcance.esDeLaOficina;       // BR-65
        return cubreTipo && cubreOficina;
      }
    }
  });
}
```

**Resolvers de alcance** disponibles:

| Resolver | Uso | De dónde sale el alcance |
| --- | --- | --- |
| `sinAlcance` | Listados, bandejas, búsquedas y SIG | Ninguno: se filtra la consulta por alcance y oficina (§6.2) |
| `alcanceTodos` (por defecto) | Expedientes, catálogos generales, parámetros, seguridad, auditoría | Exige un permiso con alcance *todos*. En los expedientes, el alcance de oficina se aplica después al filtrar (§6.2) |
| `alcanceDeCategoria('categoria')` | Rutas separadas por menú (`/administrativos`, `/valor`) | Parámetro de ruta |
| `alcanceFijo('VALOR')` | Crear terceros (BR-17) | Fijo en la ruta |
| `alcanceDeTipoEnCuerpo()` | Registrar un documento y extraer los datos de un PDF | `tipo_documento_id` del cuerpo (o de la parte `tipoDocumentoId` del `multipart`), que se valida y se busca para obtener su categoría. Un documento nuevo nace en la oficina del registrador, así que `esDeLaOficina` es verdadero |
| `alcanceDeTipoEnRuta('id')` | Tipos, campos, reglas de extracción y flujos de un tipo | Tipo del parámetro de ruta |
| `alcanceDeDocumento('id')` | Ver, editar, tramitar o anular un documento | Tipo, categoría y `esDeLaOficina` del documento (§3.5). Si no existe **o no es visible** para el usuario (§4.2), responde `404` antes de comprobar el permiso de la acción |

Ejemplo de uso:

```ts
documentos.post(
  '/:id/acciones/reasignar',
  requierePermiso('TRAMITACION', 'REASIGNAR', alcanceDeDocumento('id')),
  zValidator('json', reasignarSchema),
  async (c) => c.json(await reasignarDocumento.ejecutar({ ...c.req.valid('json'), documentoId: c.req.param('id'), actor: c.get('usuario') })),
);
```

Las rutas que solo exigen sesión lo declaran con `soloSesion()`: `/sesion`, `/notificaciones/*`, `/bandejas/resumen`, `GET /areas` y `GET /motivos` ([05-api.md §7](05-api.md)). Una prueba automática recorre las rutas registradas en Hono y **falla si alguna ruta de `/api/v1` no declara `requierePermiso` ni `soloSesion`**.

### 6.2 Filtrado de consultas por alcance y oficina

Las rutas de listado usan `sinAlcance`, de modo que el middleware solo comprueba que exista el permiso con algún alcance. Después, el repositorio recibe los permisos efectivos y construye un predicado SQL con Drizzle. Cada permiso aporta su alcance de tipo o categoría **y** su alcance de oficina, y los permisos se combinan con «o»:

```ts
// apps/api/src/infraestructura/db/filtros/alcance.ts
function porTipo(p: PermisoEfectivo): SQL | undefined {
  if (p.tipoDocumentoId) return eq(documento.tipoDocumentoId, p.tipoDocumentoId);
  if (p.categoria) return eq(documento.categoria, p.categoria);
  return undefined;                                          // alcance *todos*
}

/** BR-65: originado, actual o con movimientos en la oficina; asignado o con actuación del usuario (§3.5). */
function deLaOficina(ctx: ContextoUsuario): SQL {
  return or(
    eq(documento.areaOrigenId, ctx.areaId),
    eq(documento.areaActualId, ctx.areaId),
    exists(movimientosDelDocumento(eq(movimiento.areaId, ctx.areaId))),
    eq(documento.responsableUsuarioId, ctx.usuarioId),
    exists(movimientosDelDocumento(eq(movimiento.usuarioId, ctx.usuarioId))),
  )!;
}

function cubre(permisos: PermisoEfectivo[], ctx: ContextoUsuario): SQL {
  const partes = permisos.map((p) =>
    and(porTipo(p), p.alcanceOficina === 'PROPIA' ? deLaOficina(ctx) : undefined) ?? sql`true`);
  return partes.length ? or(...partes)! : sql`false`;
}

export function filtroAlcance(p: PermisosEfectivos, modulo: Modulo, ctx: ContextoUsuario): SQL {
  const visible = cubre(p.de(modulo, 'VER'), ctx);
  const porConfidencialidad = or(
    eq(documento.confidencial, false),
    cubre(p.de('EXPEDIENTES', 'VER_CONFIDENCIAL'), ctx),     // permiso, no nombre de rol
    puedeVerConfidencial(ctx),                                // §4.2
  )!;
  return and(visible, porConfidencialidad)!;
}
```

- `puedeVerConfidencial` combina `documento.creado_por = usuarioId`, un `EXISTS` sobre `movimiento` con `usuario_id = usuarioId` (quienes **actuaron**, BR-62), `documento.responsable_usuario_id = usuarioId` y, si no hay asignado, que `etapa_actual_id` tenga un `rol_id` entre los roles activos del usuario y un `area_id` igual a su oficina.
- El mismo filtro se aplica a la búsqueda de documentos, a las bandejas, al seguimiento, a los expedientes, a las notificaciones y a las exportaciones a CSV. Los indicadores del SIG se filtran con los permisos de `SIG · VER`: con `PROPIA` solo se agregan los datos de la oficina del usuario; cuentan los confidenciales en los agregados y aplican `filtroAlcance` al detalle.
- El filtro se aplica en SQL, **antes** de paginar, para que los totales y las páginas sean correctos. Los índices `(area_actual_id, semaforo)`, `(area_origen_id)` y `(area_id, accion, ocurrido_en)` de `movimiento` lo soportan ([04-modelo-de-datos.md §3](04-modelo-de-datos.md)).

### 6.3 Permisos en cada petición (sin caché)

Los permisos efectivos se calculan **en cada petición**: `requierePermiso` y `soloSesion` consultan `usuario_rol`, `rol` y `permiso` (roles, asignaciones y permisos activos) y dejan el resultado en el contexto de la petición. Un cambio de roles o de permisos vale en la petición siguiente, sin invalidación ni riesgo de permisos obsoletos. Con un solo contenedor `api` la consulta adicional es despreciable.

- Cualquier mutación de seguridad (roles, permisos, asignaciones) toma un `pg_advisory_xact_lock` propio antes de leer y comprobar, de modo que dos cambios simultáneos no burlan la salvaguarda del último administrador (§8.8). Es una sola clave para todas las mutaciones de seguridad.
- Desactivar o bloquear a un usuario revoca sus sesiones en `session` (§2.6); cerrar sesión borra la fila de la sesión.
- Si más adelante la consulta pesa, se puede añadir una caché con versión por usuario detrás del mismo puerto (`RepositorioPermisos`) sin cambiar el middleware. Queda como optimización futura, no como requisito.
- La SPA se entera del cambio porque la siguiente respuesta `403` invalida la consulta `['sesion']` (§7).

## 7. Reflejo en la SPA

La SPA consulta `GET /api/v1/sesion` al iniciar sesión y lo guarda con TanStack Query (`queryKey: ['sesion']`). La respuesta incluye los roles, la oficina, las oficinas de las que es jefe, los permisos efectivos con su alcance y su alcance de oficina, y los parámetros que usa la interfaz ([05-api.md §5.1](05-api.md)).

| Elemento de la UI | Se muestra si el usuario tiene… |
| --- | --- |
| Menú **Administrativos** | Algún permiso de `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` cuyo alcance sea *todos*, `ADMINISTRATIVO` o un tipo de esa categoría |
| Menú **De valor** | Lo mismo con `VALOR` o un tipo de esa categoría |
| Botón **Registrar** | `REGISTRO · CREAR` sobre la categoría del menú. El selector de tipo ofrece solo los tipos cubiertos |
| Botón **Cargar PDF** en el registro | `REGISTRO · CREAR` sobre el tipo elegido y que el tipo tenga reglas de extracción activas (`tieneReglasExtraccion`) |
| Botón **Nuevo tercero** en el registro de valor | `ADMINISTRACION · CREAR` con alcance `VALOR` o *todos* |
| Botones **Editar / Aprobar / Rechazar / Devolver / Reenviar / Reasignar / Archivar / Anular** | La lista `accionesDisponibles` que la API calcula para cada documento (§4: permiso con su alcance de oficina, responsable y asignación, jefatura y estado) |
| Vista **Bandeja de la oficina** | Ser jefe de alguna oficina y tener `TRAMITACION · REASIGNAR` |
| Filtro de oficina en listados y SIG | Fijo en la oficina del usuario si todos sus permisos del módulo son `PROPIA`; libre si alguno es `TODAS` |
| Menús Tipos y campos, Administración, Seguridad, Auditoría, SIG | `VER` en el módulo correspondiente |
| Botones **Verificar integridad** y **Descargar sello** | `AUDITORIA · VERIFICAR` |
| Botones **Exportar** | `EXPORTAR` en el módulo |

- Un componente `<Puede modulo="REGISTRO" accion="CREAR" categoria="VALOR">` y un hook `usePermiso()` envuelven esta lógica. Las rutas protegidas redirigen a una página «Sin acceso» si el usuario no tiene permiso.
- Los botones de tramitación no se calculan en el cliente: la API devuelve `accionesDisponibles` porque solo el servidor conoce la asignación vigente y si el documento es de la oficina del usuario.
- Ante un `401`, la SPA lleva al login. Ante un `403`, muestra el mensaje e invalida `['sesion']`. Ante un `404` de un documento, muestra «Documento no encontrado», sin distinguir si existe.

> **La UI no sustituye la verificación del servidor.** Ocultar un menú o un botón es una ayuda de usabilidad, no un control de seguridad. Cualquier petición se puede enviar sin pasar por la SPA, así que la API vuelve a verificar la sesión, el permiso, el alcance, el alcance de oficina y las reglas de negocio en **cada** petición.

## 8. Controles de seguridad

### 8.1 CSRF

- La cookie de sesión es `SameSite=Lax`, lo que ya impide que otro sitio la envíe en un `POST`.
- Un middleware propio, en `/api/v1` y `/api/auth`, rechaza con `403 CSRF_INVALIDO` las peticiones que no son `GET`, `HEAD` ni `OPTIONS` cuyo `Origin` (o `Referer`) no está en `TRUSTED_ORIGINS`, sin importar el tipo de contenido: el `csrf()` de Hono solo revisa formularios. Better Auth conserva además su comprobación (`trustedOrigins`).
- Las peticiones `GET` no cambian datos de negocio; las exportaciones solo insertan su evento en la bitácora (BR-74).
- La API sirve la SPA desde el mismo origen, así que no se habilita CORS.

### 8.2 Validación con Zod

- Todo cuerpo, parámetro de ruta y *query string* se valida con un esquema Zod de `packages/shared` antes de llegar al caso de uso. Los esquemas usan `.strict()` para rechazar campos desconocidos y evitar la asignación masiva (por ejemplo, enviar `estado`, `creado_por`, `area_actual_id` o `responsable_usuario_id` en el cuerpo).
- Los campos adicionales (`datos_extra`) se validan con un esquema Zod generado a partir de `campo_definicion` ([04-modelo-de-datos.md §4](04-modelo-de-datos.md)).
- Los valores de `parametro` se validan con un esquema por clave, con los rangos de BR-90, antes de guardarse ([05-api.md §5.12](05-api.md)).
- Las variables de entorno también se validan con Zod al arrancar. Si falta alguna, la API no inicia.
- Drizzle usa consultas parametrizadas. Las búsquedas de texto usan `plainto_tsquery` y nunca concatenan texto del usuario en SQL.

### 8.3 PDF: extracción en memoria, tamaño y tipo

El PDF solo sirve para extraer datos (BR-06): llega únicamente a `POST /documentos/{cat}/extraer`, se procesa en memoria y se descarta al terminar la petición. El SGD **no guarda archivos**, no tiene volumen de PDF y no ofrece descargas de PDF.

| Control | Detalle |
| --- | --- |
| Tamaño | `bodyLimit` de Hono en la ruta de extracción, con el máximo del parámetro `pdf_max_mb` (20 MB por defecto, entero de 1 a 50; BR-06, BR-90). Se corta la lectura al superarlo y se responde `413` |
| Tipo declarado | El `Content-Type` de la parte debe ser `application/pdf` (BR-06) |
| Tipo real | Los primeros bytes deben ser la firma `%PDF-`. No se confía en la extensión ni en el tipo que envía el navegador |
| Sin texto | Un PDF sin texto seleccionable (escaneado) no se procesa: `422` con `regla: "BR-06"` |
| Procesamiento | El texto se extrae en memoria con límite de tiempo y de páginas. Las reglas de extracción de tipo `PATRON` las define el administrador (BR-25): se validan al guardarlas (un solo grupo de captura, longitud máxima) y se ejecutan con un motor sin retroceso exponencial o con tiempo máximo por regla, para evitar un ReDoS |
| Nombre | El nombre original se guarda solo como dato (`pdf_origen_nombre`); nunca se usa para escribir en disco |
| Integridad | Se calcula el SHA-256 de los bytes recibidos y se devuelve firmado al cliente; el registro verifica la firma antes de guardar `pdf_origen_sha256` (BR-06, BR-07; ver API-10 en [05-api.md §8](05-api.md)) |

### 8.4 Limitación de peticiones (rate limiting)

| Ruta | Límite |
| --- | --- |
| `POST /api/auth/sign-in/email` | 5 peticiones por minuto por IP, con el *rate limiter* de Better Auth guardado en la base de datos. Se suma al bloqueo por cuenta (§2.6) |
| Cambio de contraseña | 3 por minuto por usuario |
| `POST /documentos/{cat}/extraer` | 20 por minuto por usuario |
| Resto de `/api/v1` | 300 por minuto por usuario, como protección general |
| Exportaciones CSV | 10 por hora por usuario |

Al superar el límite se responde `429` con la cabecera `Retry-After`.

**Estado:** están todos. El del inicio de sesión lo lleva Better Auth en la base de datos (y aplica además su límite general de 100 peticiones cada 10 s a sus otras rutas abiertas). Los demás son por usuario y se llevan en la memoria de la API, con una ventana deslizante: valen para una sola instancia; con varias, cada una llevaría su cuenta y el límite efectivo se multiplicaría. Cuentan toda petición, también las que fallan. El general suma todas las rutas de `/api/v1` con sesión, incluidas las que tienen un límite propio; `salud` no cuenta. Las exportaciones suman juntas las de documentos, expedientes, bitácora y SIG. El límite de cambio de contraseña se comprueba antes de verificar la actual, así que un intento rechazado por el límite no suma intentos fallidos; el bloqueo de la cuenta (§2.6) sigue llegando tras 5 fallos. La IP es la de la conexión; con un proxy inverso de confianza delante se pone `TRUST_PROXY=true` y se usa la última de `X-Forwarded-For`. Tras Docker Desktop (y con `localhost` en Linux) los clientes llegan con la IP de la puerta de enlace de Docker, así que todos comparten el límite de 5 inicios de sesión por minuto.

### 8.5 Cabeceras de seguridad

Se aplican con el middleware `secureHeaders()` de Hono:

| Cabecera | Valor |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (solo con HTTPS) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Cache-Control` | `no-store` en las respuestas de `/api` |

La API no revela detalles internos en los errores: responde un código y un mensaje, y la traza queda solo en el log.

### 8.6 Secretos por variables de entorno

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TRUSTED_ORIGINS`, `TRUST_PROXY`, `DATABASE_URL` (usuario de aplicación), `DATABASE_URL_MIGRACIONES` (usuario dueño), `PDF_FIRMA_SECRET` (firma del resultado de la extracción, API-10) y los datos del administrador inicial (`ADMIN_EMAIL`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD`) se leen de variables de entorno. El proceso de la API no recibe `DATABASE_URL_MIGRACIONES` ni `ADMIN_*`, pero siguen en la configuración del contenedor: después de instalar conviene vaciar `ADMIN_*` y recrearlo.
- En Docker Compose vienen de un archivo `.env` que **no se versiona**. El repositorio incluye solo un `.env.example` sin valores reales. En producción se recomiendan los *secrets* de Docker.
- `BETTER_AUTH_SECRET` y `PDF_FIRMA_SECRET` tienen al menos 32 bytes aleatorios cada uno. `PDF_FIRMA_SECRET` es opcional: si falta, la clave de firma se deriva (HMAC con un propósito distinto) de `BETTER_AUTH_SECRET`; conviene definirla para que rotar una no afecte a la otra. Si se cambia `BETTER_AUTH_SECRET`, se invalidan todas las sesiones; si se cambia `PDF_FIRMA_SECRET`, solo se invalidan las extracciones aún no registradas.
- Los logs y la bitácora nunca guardan contraseñas, tokens de sesión ni cookies.

### 8.7 Menor privilegio en la base de datos

Se usan dos usuarios de PostgreSQL:

| Usuario | Uso | Privilegios |
| --- | --- | --- |
| `sgd_owner` | Migraciones (`drizzle-kit`) y *seed* | Dueño del esquema. No lo usa la API en ejecución |
| `sgd_app` | API en ejecución | Solo los privilegios de la tabla siguiente |

| Tablas | `SELECT` | `INSERT` | `UPDATE` | `DELETE` |
| --- | :-: | :-: | :-: | :-: |
| `bitacora`, `movimiento`, `sello_bitacora` | ✔ | ✔ | — | — |
| `documento`, `secuencia_documento`, `secuencia_expediente`, `documento_expediente`, `expediente`, `area`, `usuario`, `usuario_rol`, catálogos (incluidos `regla_extraccion`, `motivo`, `feriado` y `parametro`), flujos, `rol`, `permiso`, `notificacion` | ✔ | ✔ | ✔ | — |
| `session`, `verification` (Better Auth) | ✔ | ✔ | ✔ | ✔ |
| `user`, `account` (Better Auth) | ✔ | ✔ | ✔ | — |
| `rate_limit` (límite de peticiones; Better Auth borra las filas vencidas) | ✔ | ✔ | ✔ | ✔ |

- Sin `UPDATE` ni `DELETE` en `bitacora`, `movimiento` y `sello_bitacora` (BR-39, BR-71, BR-75), y sin `DELETE` en documentos, catálogos, permisos, asignaciones de roles ni vínculos con expedientes (BR-50): se desactivan con `activo = false`. Tampoco se otorga `TRUNCATE`.
- `usuario_rol` tiene columna `activo`, así que quitar un rol es un `UPDATE` y la bitácora guarda el antes y el después (`usuario_rol.quitar`).
- En `bitacora`, el `INSERT` de `sgd_app` es por columnas y no incluye `id`: lo asigna siempre la secuencia, en la que tiene además `USAGE` (un `id` elegido a mano chocaría después con ella e impediría seguir registrando). Como defensa adicional, un *trigger* rechaza cualquier `UPDATE`, `DELETE` o `TRUNCATE`, aunque lo intente el dueño ([04-modelo-de-datos.md §5](04-modelo-de-datos.md)). El sello diario que los auditores guardan fuera del sistema (BR-75) detecta además un truncado o un recálculo completo de la cadena hecho por el dueño.
- El puerto de PostgreSQL no se publica fuera de la red interna de Docker Compose.

### 8.8 Auditoría de los cambios de seguridad (BR-63)

Cada cambio de seguridad se registra en la bitácora, en la misma transacción que el cambio (BR-70), con los valores antes y después. La excepción son las sesiones (ver debajo de la tabla).

| Acción en bitácora | Entidad | Cuándo |
| --- | --- | --- |
| `usuario.crear`, `usuario.editar`, `usuario.desactivar`, `usuario.activar` | `usuario` | Alta, cambio de oficina o cargo, baja y reactivación |
| `usuario.bloquear`, `usuario.desbloquear` | `usuario` | §2.6 |
| `usuario.restablecer_contrasena` | `usuario` | El administrador genera una contraseña temporal (sin guardar la contraseña) |
| `usuario_rol.asignar`, `usuario_rol.quitar` | `usuario_rol` | Cambio de roles de un usuario (quitar = `activo = false`) |
| `rol.crear`, `rol.editar`, `rol.desactivar`, `rol.activar` | `rol` | Roles personalizados |
| `permiso.otorgar`, `permiso.editar`, `permiso.revocar` | `permiso` | Cambio en la matriz: otorgar, cambiar el alcance de oficina, revocar (`activo = false`) |
| `area.editar` | `area` | Cambio del jefe de una oficina (BR-42), que cambia quién reasigna |
| `parametro.editar` | `parametro` (`entidad_id` = clave) | Cambio de un parámetro (BR-90) |
| `sesion.revocar` | `session` | Revocación manual por el administrador |
| `sesion.iniciar`, `sesion.cerrar` | `session` (`entidad_id` = id de la fila, nunca el token) | Inicio y cierre de sesión; el actor es el usuario |

**Qué existe hoy (#34):** `usuario.bloquear` y `usuario.desbloquear` (del sistema, `usuario_id` nulo, con `intentos_fallidos` y `bloqueado_hasta` antes y después), `usuario.crear` del *seed* del administrador (del sistema, sin IP, con `nombre_completo`, `cargo`, `area_id` y `activo` y sin datos de la credencial), `sesion.iniciar` y `sesion.cerrar`. Las demás acciones llegan con sus issues.

**Sesiones.** Las escribe Better Auth, fuera de la transacción de la aplicación, y sus eventos no llevan `antes` ni `despues`:

- `sesion.iniciar` se registra después de crear la sesión, en la misma transacción que el reinicio del contador. Si falla, la sesión se borra, no se entrega la cookie y la respuesta es `500`.
- `sesion.cerrar` se registra solo si la fila de la sesión desapareció. Si falla el registro, la sesión queda cerrada igual y el fallo va al log. El cierre por inactividad usa el cierre normal; dos cierres simultáneos de la misma sesión pueden dejar dos eventos.
- No dejan evento una sesión que vence sola ni las revocadas al bloquear la cuenta (las cubre `usuario.bloquear`).

- El administrador **no puede quitarse a sí mismo** el último permiso `SEGURIDAD · CONFIGURAR`, y el sistema impide desactivar o quitar los roles al **último** usuario activo que tenga `SEGURIDAD · CONFIGURAR` con alcance *todos* (se comprueba por permiso, no por el nombre `ADMIN`).
- No se puede desactivar al jefe de una oficina activa ni dejar una oficina activa sin jefe (BR-42).
- El auditor revisa estos eventos con el filtro `entidad IN (usuario, usuario_rol, rol, permiso, area, parametro)` y puede exportarlos (BR-74).

## 9. Amenazas principales y mitigación

| # | Amenaza | Ejemplo | Mitigación |
| --- | --- | --- | --- |
| 1 | Fuerza bruta o *credential stuffing* | Probar miles de contraseñas contra el login | Rate limiting por IP (§8.4), bloqueo por cuenta (§2.6, BR-64), contraseñas de 12+ caracteres y lista de contraseñas comunes (§2.4) |
| 2 | Enumeración de cuentas | Distinguir «usuario no existe» de «contraseña incorrecta» | Mismo mensaje y tiempo de respuesta similar para todos los fallos (§2.6) |
| 3 | Robo de sesión | XSS que lee la cookie | Cookie `HttpOnly` + `Secure`, CSP estricta (§8.5), React escapa el contenido por defecto |
| 4 | CSRF | Otro sitio envía `POST /acciones/aprobar` con la cookie del usuario | `SameSite=Lax`, verificación de `Origin` (§8.1), `GET` sin efectos de negocio |
| 5 | Escalada horizontal (IDOR) | Cambiar el `id` en la URL para ver un documento de otro tipo, de otra oficina o confidencial | `alcanceDeDocumento` con alcance de oficina + regla de confidencialidad en cada ruta, filtro en SQL de los listados, `404` para documentos no visibles (§3.5, §4.2, §6.1, §6.2) |
| 6 | Escalada vertical | Llamar a la API de permisos sin ser administrador | `requierePermiso('SEGURIDAD', …)`, prueba que exige `requierePermiso` o `soloSesion` en todas las rutas (§6.1), denegado por defecto (BR-61) |
| 7 | Saltarse la UI | Enviar la acción de aprobar aunque el botón esté oculto | El servidor verifica permiso, oficina, responsable y asignación en cada petición (§4.1, §7) |
| 8 | Fraude por una sola persona | Registrar una orden de compra y aprobarla uno mismo | **Riesgo aceptado:** desde el 14 de diciembre de 2026 no hay segregación de funciones (BR-37), así que una persona puede registrar y aprobar el mismo documento. Lo acotan el rol, la oficina y el permiso de la etapa (BR-36), la etapa adicional por umbral (BR-38), el comentario obligatorio de 20 caracteres (BR-33) y la bitácora con hash (BR-70), que deja constancia de quién hizo cada acción |
| 9 | Reasignación abusiva | Un jefe asigna un documento a un cómplice para que lo apruebe | Solo el jefe de la oficina actual reasigna; el destino debe tener el rol de la etapa; la reasignación exige un comentario de al menos 20 caracteres (BR-33) y el movimiento `REASIGNAR` queda en el trámite y en la bitácora (BR-41) |
| 10 | Abuso del administrador | Otorgarse permisos de tramitación para aprobar un pago, o ampliar a `TODAS` el alcance de un jefe | Cada cambio de permisos queda en la bitácora (BR-63) y lo revisa el `AUDITOR`, que no depende del administrador (§5.3, §8.8) |
| 11 | Alteración de la bitácora | Borrar el rastro de una aprobación directamente en la base de datos | Sin `UPDATE`/`DELETE` para `sgd_app`, *trigger* (§8.7), hash encadenado, verificación de integridad y sello diario guardado fuera del sistema (BR-71 a BR-75) |
| 12 | Archivo malicioso | Subir un ejecutable como `.pdf` o un PDF diseñado para colgar el extractor | Firma `%PDF-`, límite de tamaño, procesamiento en memoria con límites de tiempo y páginas, el archivo nunca se guarda ni se sirve (§8.3) |
| 13 | Evidencia de origen falsificada | Registrar un documento con un hash de PDF inventado | El hash lo calcula el servidor en `/extraer` y el registro verifica su firma (§8.3, API-10) |
| 14 | Inyección o ReDoS | SQL en el buscador, campos inesperados en el cuerpo o un patrón de extracción catastrófico | Consultas parametrizadas de Drizzle, Zod `.strict()` (§8.2), validación y tiempo máximo de los patrones (§8.3) |
| 15 | Permisos obsoletos | Un usuario sigue aprobando después de que le quitaron el rol o lo cambiaron de oficina | Los permisos se calculan en cada petición, sin caché: un cambio vale en la siguiente; revocación de sesiones al desactivar (§6.3) |
| 16 | Filtración de secretos | `BETTER_AUTH_SECRET` en el repositorio o en los logs | Variables de entorno, `.env` fuera de git, validación al arrancar, logs sin secretos (§8.6) |
| 17 | Denegación de servicio | Subir muchos PDF grandes o pedir exportaciones masivas | `bodyLimit`, rate limiting de extracción y exportaciones, paginación obligatoria en los listados (§8.3, §8.4) |

## 10. Decisiones confirmadas

Estos puntos estaban abiertos. El product owner confirmó el 2026-12-08 el supuesto de cada uno, y ya forman parte de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.4 (BR-06, BR-41, BR-45, BR-46 y BR-65).

| ID | Punto | Decisión |
| --- | --- | --- |
| SEG-07 | BR-65 solo restringe a los **jefes** de oficina; no dice qué alcance de oficina tienen por defecto `REGISTRADOR`, `REVISOR` y `CONSULTA` | Tienen `TODAS` (§5.1), igual que en v0.2; solo `APROBADOR` tiene `PROPIA`. El administrador puede cambiarlo por permiso |
| SEG-08 | BR-36 permite asignar un documento a un usuario de **otra oficina**, pero si sus permisos son `PROPIA` el documento no es de su oficina según BR-65 | Un documento asignado al usuario es visible para él (§3.5, §6.2) |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acciones `VER_CONFIDENCIAL`, `ENVIAR`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR` y `VERIFICAR` en lugar de la correspondencia provisional; anulación en `TRAMITACION`; confidencialidad y anulación sin depender del nombre de los roles; definición de «a cargo» y de participación en el flujo; combinaciones válidas de módulo, acción y alcance; bloqueo de cuenta con `intentos_fallidos` y `bloqueado_hasta`; permisos revocados con `activo`; matriz de roles ampliada; `/sesion` en lugar de `/me` |
| 0.3 | 2026-12-08 | Alineado con 01, 02, 03 y 04 v0.3: alcance de oficina `TODAS` / `PROPIA` en el permiso (BR-65), en la resolución, en el filtrado SQL, en la caché y en la SPA; matriz con `APROBADOR` (jefe) en `PROPIA`, `GERENCIA` en `TODAS` y SIG de oficina para el jefe; se elimina la acción `ENVIAR` y el estado `REGISTRADO` (BR-32); edición solo en `DEVUELTO` con `REGISTRO · EDITAR`; anulación en `EN_TRAMITE` o `DEVUELTO`; pasada definida por BR-37; confidenciales visibles para quienes actuaron (BR-62); reasignación por el jefe de la oficina actual y jefe obligatorio (BR-41, BR-42); `usuario_rol.activo` sin `DELETE`; reinicio del contador de BR-64; PDF procesado en memoria y sin almacenamiento, con hash firmado y protección contra ReDoS; módulos sin monedas ni tipos de cambio y con reglas de extracción y feriados; se cierran SEG-01 a SEG-06 de v0.2 y quedan los nuevos SEG-07 y SEG-08 |
| 0.4 | 2026-12-09 | Autenticación (issue #15): rutas de Better Auth cerradas (§2.1) y esquema generado ajustado a 04 (§2.1); *seed* del administrador (§2.3, §8.6); sesiones sin caché de cookie, `rememberMe` ignorado, inactividad también al recargar y revocación al bloquear (§2.5); intento reservado antes de verificar (§2.6); CSRF con middleware propio (§8.1); tabla `rate_limit` en la matriz de privilegios (§8.7); se indica lo que aún no está implementado (§2.4, §2.5, §2.6, §8.4) |
| 0.5 | 2026-12-10 | Bitácora (issue #34): §2.6 eventos de bloqueo y log de intentos fallidos implementados; §8.7 el *trigger* cubre `TRUNCATE`; §8.8 `sesion.iniciar` y `sesion.cerrar`, eventos del sistema y qué acciones existen hoy |
| 0.6 | 2026-12-12 | RBAC (issue #16): §6.3 pasa a calcular los permisos en cada petición, sin caché ni invalidación; el *seed* asigna `ADMIN` al administrador y lo restablece si no queda ninguno (§2.3); `requierePermiso`, `soloSesion` y `publica` con prueba de cobertura de rutas; el alcance por tipo de documento se rechaza hasta #18 |
| 0.7 | 2026-12-13 | Oficinas, usuarios y terceros (issue #17): §2.4 política de contraseñas completa, cambio por `POST /sesion/contrasena` con el contador de intentos del inicio de sesión, restablecimiento acotado a quien tiene menos poder que quien lo hace; dar roles al crear un usuario exige `CONFIGURAR`; nadie se cambia su propia oficina sin `CONFIGURAR`; desactivar o mover de oficina a otro usuario sigue la misma regla de «no actuar sobre quien tiene más permisos» |
| 0.8 | 2026-12-13 | Tipos y campos (issue #18): el alcance por tipo de documento (`tipo_documento_id`) ya se puede otorgar a un rol; `TIPOS_CAMPOS · VER` filtra el listado a lo que el permiso alcanza |
| 0.9 | 2026-12-13 | `PDF_FIRMA_SECRET` es opcional: sin ella la clave de firma se deriva de `BETTER_AUTH_SECRET` (issue #32) |
| 0.10 | 2026-12-14 | Se retira la segregación de funciones (BR-37): fila 8 de amenazas como riesgo aceptado, verificación 3 de §4.1 y pasadas eliminadas, comentario obligatorio de 20 caracteres (BR-33) |
| 0.11 | 2026-12-14 | Documentación al día ([13](13-plan-de-mejora.md) fase 2): §2.5 y §2.6 describen la revocación y el desbloqueo manual implementados; fuera las notas de issues cerrados (#15, #17, #29) |
| 0.12 | 2026-12-14 | §8.4: el límite de 20 extracciones por minuto por usuario ya está |
| 0.13 | 2026-12-14 | §8.4: están todos los límites; se detalla cómo cuentan |
