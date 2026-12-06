---
title: "SGD — Seguridad y RBAC"
version: "0.2"
date: 2026-12-06
---

# Seguridad y RBAC

Este documento explica cómo el SGD autentica a los usuarios, cómo decide qué puede ver y hacer cada uno, y qué controles lo protegen de las amenazas más comunes. Desarrolla las reglas BR-60 a BR-64 de [03-reglas-de-negocio.md](03-reglas-de-negocio.md), junto con las que dependen de ellas (BR-08, BR-17, BR-36, BR-37, BR-41, BR-51, BR-52, BR-73, BR-74, BR-90), y usa las tablas `user`, `usuario`, `rol`, `usuario_rol`, `permiso`, `parametro` y `bitacora` de [04-modelo-de-datos.md](04-modelo-de-datos.md). Corresponde al elemento 6 (*RBAC y auditoría*) y al 10 (*Better Auth*) de [02-arquitectura.md](02-arquitectura.md). Las rutas y los códigos de error están en [05-api.md](05-api.md), el recorrido de los documentos en [07-flujos-tramitacion.md](07-flujos-tramitacion.md), la seguridad del SIG en [08-indicadores-sig.md §9](08-indicadores-sig.md), los escenarios de aceptación en [09-criterios-de-aceptacion.md §4 y §5](09-criterios-de-aceptacion.md) y las pruebas en [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md).

## 1. Principios

| Principio | Cómo se aplica |
| --- | --- |
| Denegado por defecto | Si un permiso no está otorgado, no existe (BR-61). Una ruta sin `requierePermiso` ni `soloSesion` no pasa la revisión de código (§6.1) |
| Defensa en el servidor | La API decide siempre. La SPA solo oculta lo que el usuario no puede usar (§7) |
| Menor privilegio | Cada rol recibe lo mínimo para su trabajo (§5). El usuario de la base de datos tampoco puede modificar la bitácora (§8.7) |
| Solo permisos, nunca nombres de rol | Ninguna regla pregunta «¿es `ADMIN`?» o «¿es `AUDITOR`?»: todo se decide con módulo + acción + alcance (BR-60). Los roles son solo agrupaciones de permisos |
| Segregación de funciones | En una misma pasada del flujo, nadie aprueba dos etapas consecutivas del mismo documento, y quien registra un documento de valor no lo aprueba en ninguna etapa (BR-37) |
| Todo deja rastro | Los cambios de usuarios, roles, permisos, parámetros y configuración, los bloqueos y desbloqueos, las verificaciones y las exportaciones quedan en la bitácora (BR-63, BR-70, BR-73, BR-74) |
| Nada se borra | Usuarios, roles y permisos se desactivan; no se borran (BR-50) |
| Configuración como datos | Los permisos se guardan en la tabla `permiso` y los parámetros en `parametro`; se editan desde una pantalla, sin cambiar código |

## 2. Autenticación con Better Auth

### 2.1 Método

- **Email y contraseña** (`emailAndPassword` de Better Auth). No hay inicio de sesión con proveedores externos en el MVP.
- **Sin registro público** (BR-64): se configura `disableSignUp: true`. La pantalla de login no ofrece «Crear cuenta» y el endpoint de registro de Better Auth responde error.
- Better Auth usa su adaptador Drizzle y guarda usuarios, credenciales y sesiones en PostgreSQL (tablas `user`, `account`, `session`, `verification`). Esas tablas las genera su CLI y no se modifican a mano.

### 2.2 Relación entre `user` y `usuario`

| Tabla | Dueño | Contenido |
| --- | --- | --- |
| `user` | Better Auth | Identidad: email, nombre y estado de verificación |
| `account` | Better Auth | Credencial (hash de la contraseña) |
| `session` | Better Auth | Sesiones activas |
| `usuario` | SGD | Perfil de negocio: `id` (= `user.id`), `area_id`, `nombre_completo`, `cargo`, `activo`, `intentos_fallidos`, `bloqueado_hasta` y auditoría |

- La relación es **1 a 1** y comparte el mismo `id`. Un `user` sin fila en `usuario`, o con `usuario.activo = false`, no puede usar la API: el middleware de sesión responde `401 NO_AUTENTICADO` ([05-api.md §1.2](05-api.md)).
- Los roles se asignan en `usuario_rol` y los permisos se leen de `permiso`. El SGD **no** usa campos de rol de Better Auth para autorizar.
- El dominio no conoce Better Auth (ver [02-arquitectura.md §3](02-arquitectura.md)). La capa de presentación traduce la sesión de Better Auth a un `ContextoUsuario` con `usuarioId`, `areaId`, las áreas de las que es jefe y los permisos efectivos. Los códigos de rol se cargan solo para mostrarlos; no se usan para decidir.

### 2.3 Alta, baja y desbloqueo de usuarios

Solo un usuario con `SEGURIDAD · CREAR` da de alta usuarios (`POST /usuarios`). El caso de uso `CrearUsuario`:

1. Valida los datos con Zod (email, nombre completo, cargo, área y roles).
2. Dentro de una transacción crea el `user` y su `account` mediante la API de servidor de Better Auth, crea la fila de `usuario` y asigna los roles en `usuario_rol`.
3. Fija una **contraseña temporal** que el usuario debe cambiar en su primer inicio de sesión.
4. Registra los eventos `usuario.crear` y `usuario_rol.asignar` en la bitácora (BR-63).

Un usuario **no se borra** (BR-50): se desactiva (`usuario.activo = false`). Al desactivarlo:

- se **revocan todas sus sesiones** y se invalida su caché de permisos (§6.3);
- sus documentos **asignados** en una etapa (`documento.responsable_usuario_id`) vuelven a la bandeja del área de la etapa: la columna queda en `null` (BR-41). Los documentos devueltos a él como registrador no tienen área de etapa a la que volver (ver API-05 en [05-api.md §8](05-api.md)).

El desbloqueo manual (`POST /usuarios/:id/desbloquear`) y el restablecimiento de contraseña (`POST /usuarios/:id/restablecer-contrasena`) exigen `SEGURIDAD · EDITAR`. El primer administrador se crea con un script de *seed* que se ejecuta una sola vez al instalar el sistema y lee sus datos de variables de entorno.

### 2.4 Política de contraseñas

| Regla | Valor por defecto |
| --- | --- |
| Longitud | Mínimo 12 y máximo 128 caracteres (`minPasswordLength`, `maxPasswordLength`) |
| Composición | Sin reglas de composición forzada. Se rechazan contraseñas de una lista de contraseñas comunes y las que contienen el email o el nombre del usuario |
| Almacenamiento | Hash con el algoritmo de Better Auth (scrypt). Nunca se guarda ni se registra en texto plano, tampoco en la bitácora |
| Primer acceso | La contraseña temporal del alta obliga a cambiarla antes de continuar |
| Cambio | `POST /api/auth/change-password`. Exige la contraseña actual. Al cambiarla se revocan las demás sesiones del usuario |
| Restablecimiento | Lo inicia el administrador, que genera una nueva contraseña temporal (`POST /usuarios/:id/restablecer-contrasena`). El MVP no envía correos de recuperación |

### 2.5 Sesiones

| Aspecto | Configuración |
| --- | --- |
| Cookie | `HttpOnly`, `Secure` (en producción), `SameSite=Lax`, `Path=/`, con el prefijo de Better Auth. El token nunca se expone a JavaScript |
| Almacenamiento | Tabla `session` de PostgreSQL. Se puede revocar del lado del servidor |
| Expiración | **8 horas** (`expiresIn`), una jornada laboral. La sesión se renueva al usarla, como máximo una vez por hora (`updateAge`) |
| Inactividad | La SPA cierra la sesión después de 30 minutos sin actividad. El servidor la rechaza cuando expira |
| Cierre de sesión | `POST /api/auth/sign-out` borra la sesión en la base de datos y la cookie. La SPA limpia la caché de TanStack Query |
| Revocación | Al desactivar un usuario, al cambiar o restablecer su contraseña o al bloquearlo se revocan sus sesiones |
| Caché de cookie | Si se activa el *cookie cache* de Better Auth, su duración no supera 5 minutos, para que una revocación se aplique rápido |

### 2.6 Bloqueo por intentos fallidos (BR-64)

- **Por cuenta:** cada inicio de sesión fallido incrementa `usuario.intentos_fallidos`. Al llegar a `login_max_intentos` (5 por defecto), la cuenta se bloquea durante `login_bloqueo_minutos` (15 por defecto): se fija `usuario.bloqueado_hasta = ahora + N minutos` y el contador vuelve a 0. Ambos valores son parámetros de la tabla `parametro` (BR-90).
- Mientras `bloqueado_hasta` sea posterior a la hora actual, el inicio de sesión se rechaza aunque la contraseña sea correcta. Al vencer el plazo, la cuenta se desbloquea sola.
- Un inicio de sesión correcto reinicia el contador. El administrador puede desbloquear antes de tiempo con `POST /usuarios/:id/desbloquear` (§2.3).
- La respuesta de error es **la misma** para email inexistente, contraseña incorrecta y cuenta bloqueada («Credenciales inválidas o cuenta bloqueada»), para no revelar qué cuentas existen. Un email inexistente no tiene contador que incrementar.
- El bloqueo y el desbloqueo se registran en la bitácora (BR-63): `usuario.bloquear` como evento del sistema (`usuario_id` nulo) y `usuario.desbloquear` con el actor, o como evento del sistema si vence el plazo y la cuenta vuelve a usarse. Los intentos fallidos individuales se registran en el log de la aplicación con la IP, sin la contraseña.
- Se implementa con los *hooks* de Better Auth sobre el endpoint de inicio de sesión: el hook *before* rechaza si la cuenta está bloqueada y el hook *after* actualiza el contador. Complementa la limitación por IP de §8.4.

## 3. Modelo RBAC

### 3.1 Permiso = módulo + acción + alcance

Un permiso es una fila **activa** de `permiso` que otorga a un `rol` la combinación **módulo + acción + alcance** (BR-60).

**Módulos** (enum `modulo`):

| Módulo | Qué cubre |
| --- | --- |
| `REGISTRO` | Registro de documentos administrativos y de valor, edición y adjuntos |
| `TRAMITACION` | Bandejas, envío a trámite y acciones del flujo: aprobar, rechazar, devolver, reenviar, reasignar, archivar y anular |
| `SEGUIMIENTO` | Estado, etapa, responsable, semáforo, línea de tiempo y exportación de listados |
| `EXPEDIENTES` | Búsqueda y consulta de expedientes y su línea de tiempo, y acceso a documentos confidenciales |
| `TIPOS_CAMPOS` | Mantenimiento de tipos, subtipos y campos adicionales |
| `ADMINISTRACION` | Catálogos (áreas, terceros, monedas, tipos de cambio, feriados, motivos), parámetros y flujos |
| `SEGURIDAD` | Usuarios, roles y permisos |
| `AUDITORIA` | Bitácora, sellos, verificación de integridad y exportación |
| `SIG` | Indicadores gerenciales |

**Acciones** (enum `accion_permiso`): `VER`, `VER_CONFIDENCIAL`, `CREAR`, `EDITAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `EXPORTAR`, `VERIFICAR`, `CONFIGURAR`.

**Alcance:** se expresa con las columnas `categoria` y `tipo_documento_id`, **nunca las dos a la vez** (BR-60; `CHECK (categoria IS NULL OR tipo_documento_id IS NULL)`).

| `categoria` | `tipo_documento_id` | Alcance | Ejemplo |
| --- | --- | --- | --- |
| null | null | *Todos* | `SEGUIMIENTO · VER · todos` |
| `ADMINISTRATIVO` o `VALOR` | null | Una categoría, con todos sus tipos, incluidos los que se creen después | `REGISTRO · CREAR · VALOR` |
| null | id de un tipo | Un tipo concreto | `TRAMITACION · APROBAR · Memorando` |

**Combinaciones válidas.** La lista vive en `packages/shared`, la usa la pantalla de permisos y la valida el caso de uso `OtorgarPermiso` (`422` si no se cumple):

| Módulo | Acciones | Alcances admitidos |
| --- | --- | --- |
| `REGISTRO` | `VER`, `CREAR`, `EDITAR` | todos, categoría, tipo |
| `TRAMITACION` | `VER`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR` | todos, categoría, tipo |
| `SEGUIMIENTO` | `VER`, `EXPORTAR` | todos, categoría, tipo |
| `EXPEDIENTES` | `VER`, `CREAR`, `EDITAR`, `EXPORTAR` | todos |
| `EXPEDIENTES` | `VER_CONFIDENCIAL` | todos, categoría, tipo |
| `TIPOS_CAMPOS` | `VER`, `CREAR`, `EDITAR` | todos, categoría, tipo |
| `ADMINISTRACION` | `VER`, `CONFIGURAR` | todos, categoría, tipo (la categoría o el tipo solo sirven para los flujos de ese tipo; los demás catálogos y los parámetros exigen *todos*) |
| `ADMINISTRACION` | `CREAR` | todos, `VALOR` (la categoría `VALOR` solo permite crear terceros, BR-17) |
| `ADMINISTRACION` | `EDITAR` | todos |
| `SEGURIDAD` | `VER`, `CREAR`, `EDITAR`, `CONFIGURAR` | todos |
| `AUDITORIA` | `VER`, `VERIFICAR`, `EXPORTAR` | todos |
| `SIG` | `VER`, `EXPORTAR` | todos, categoría, tipo (filtra los indicadores) |

Otras reglas de `OtorgarPermiso`: si se indica un tipo, la categoría **no** se guarda (se deduce del tipo); un permiso que ya existe inactivo se **reactiva** en lugar de duplicarse (`UNIQUE NULLS NOT DISTINCT (rol_id, modulo, accion, categoria, tipo_documento_id)`).

### 3.2 Denegado por defecto

- Sin fila **activa** en `permiso`, la respuesta es **no** (BR-61). No existen permisos de denegación: el modelo solo **suma** permisos.
- Revocar un permiso es desactivarlo (`permiso.activo = false`); la fila se conserva (BR-50) y la bitácora registra `permiso.revocar`.
- Un usuario sin roles, o solo con roles inactivos (`rol.activo = false`), no puede hacer nada salvo cerrar sesión y cambiar su contraseña.
- Un tipo desactivado (BR-23) no quita permisos sobre los documentos que ya existen de ese tipo.

### 3.3 Resolución del alcance

Para decidir si el usuario puede hacer `módulo · acción` sobre un documento de tipo `T` y categoría `C`, se busca entre sus permisos activos **alguno** que cumpla una de estas condiciones, de la más específica a la más general:

1. Alcance de **tipo** y `tipo_documento_id = T`.
2. Alcance de **categoría** y `categoria = C`.
3. Alcance *todos*.

Como no hay denegaciones, la especificidad no sirve para restringir, sino para **acotar lo que se otorga**:

- Un permiso por tipo cubre **solo ese tipo**. Por ejemplo, `TRAMITACION · APROBAR · Contrato` no permite aprobar órdenes de compra.
- Un permiso por categoría cubre todos los tipos de la categoría, también los que se creen más adelante.
- Si un usuario tiene un permiso por tipo y otro por categoría que lo contiene, el resultado es el mismo: está permitido. El permiso por tipo resulta **redundante** y la pantalla de permisos lo señala.

Cuando la ruta exige alcance *todos* (catálogos generales, seguridad, auditoría), solo lo satisface un permiso con `categoria` y `tipo_documento_id` nulos. Cuando la operación todavía no trata un documento concreto (por ejemplo, abrir una bandeja o buscar), el middleware solo comprueba que el usuario tenga el permiso con **algún** alcance. Después, la consulta se filtra por alcance (§6.2).

### 3.4 Permisos combinados de varios roles

Un usuario puede tener varios roles (`usuario_rol`). Sus **permisos efectivos** son la **unión** de los permisos activos de todos sus roles activos (BR-60: «alguno de sus roles»).

> Ejemplo: Ana tiene `REGISTRADOR` y `REVISOR` con alcance `ADMINISTRATIVO`. Puede registrar documentos de ambas categorías (permiso de `REGISTRADOR`) y aprobar etapas solo de documentos administrativos (permiso de `REVISOR`). La unión de permisos **no anula** la segregación de funciones: si Ana aprueba la etapa 1 de un memorando, no puede aprobar la etapa 2 del mismo memorando en esa pasada (BR-37).

## 4. RBAC, tramitación y confidencialidad

### 4.1 Las verificaciones de una acción de tramitación

Tener el permiso no basta para actuar sobre una etapa. Para aprobar, rechazar o devolver, se deben cumplir **las tres** condiciones:

| # | Verificación | Dónde se hace | Regla | Error |
| --- | --- | --- | --- | --- |
| 1 | El usuario tiene `TRAMITACION · APROBAR` (o `RECHAZAR`, `DEVOLVER`) con un alcance que cubre el tipo del documento | Middleware `requierePermiso` | BR-60, BR-61 | `403 SIN_PERMISO` |
| 2 | El usuario es **responsable** de la etapa actual: si el documento tiene un asignado (`documento.responsable_usuario_id`), es ese usuario; si no, tiene el rol de la etapa (`etapa.rol_id`) y pertenece a su área (`etapa.area_id = usuario.area_id`) | Entidad del dominio, dentro del caso de uso | BR-36, BR-41 | `403 SIN_PERMISO`, `regla: "BR-36"` |
| 3 | La acción no viola la **segregación de funciones**: en la misma pasada no aprobó la etapa inmediatamente anterior y, si el documento es de valor, no es quien lo registró (`documento.creado_por`) | Entidad del dominio, a partir de los `movimiento` | BR-37 | `422 REGLA_NEGOCIO`, `regla: "BR-37"` |

Una **pasada** empieza con el movimiento `ENVIAR` o con cada `REENVIAR`. Reenviar no cuenta como aprobación (BR-37). Además, el dominio aplica las validaciones de la etapa (BR-33), el motivo obligatorio (BR-34, BR-35, BR-51), el destino de la devolución (BR-35) y la etapa adicional por umbral (BR-38). Los códigos de error están en [05-api.md §2.1](05-api.md).

**Correspondencia de las acciones de trámite.** Cada valor de `accion_tramite` tiene su acción de permiso:

| `accion_tramite` | Permiso exigido | Comprobaciones adicionales |
| --- | --- | --- |
| `REGISTRAR` | `REGISTRO · CREAR · <tipo>` | BR-05 a BR-08, BR-13 a BR-17. Crear el tercero en línea exige además `ADMINISTRACION · CREAR · VALOR` (BR-17) |
| `ENVIAR` | `TRAMITACION · ENVIAR · <tipo>` | Documento en `REGISTRADO`, tenerlo a cargo (§4.3), tipo de cambio disponible en valor (BR-32, BR-38, BR-81) |
| `APROBAR` | `TRAMITACION · APROBAR · <tipo>` | Verificaciones 2 y 3; BR-33, BR-38 |
| `RECHAZAR` | `TRAMITACION · RECHAZAR · <tipo>` | Verificación 2; motivo y comentario (BR-34) |
| `DEVOLVER` | `TRAMITACION · DEVOLVER · <tipo>` | Verificación 2; motivo, comentario y destino (BR-35) |
| `REENVIAR` | `TRAMITACION · REENVIAR · <tipo>` | Documento en `DEVUELTO` y tenerlo a cargo según BR-35 (§4.3); reevalúa el umbral (BR-38) |
| `REASIGNAR` | `TRAMITACION · REASIGNAR · <tipo>` | Ser la jefatura del área de la etapa actual (`area.jefe_usuario_id`); el destino tiene el rol y el área de la etapa y no está impedido por BR-37 (BR-41) |
| `ARCHIVAR` | `TRAMITACION · ARCHIVAR · <tipo>` | Documento en `FINALIZADO` (BR-40). No exige rol ni área de una etapa |
| `ANULAR` | `TRAMITACION · ANULAR · <tipo>` | Documento en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`; motivo de tipo `ANULACION` y comentario (BR-51). No depende del rol ni de la categoría por sí misma: quién anula documentos de valor lo decide el alcance del permiso |

Editar los datos de un documento exige `REGISTRO · EDITAR · <tipo>`, que el documento esté en `REGISTRADO` o `DEVUELTO` y que el usuario lo tenga a su cargo (§4.3). En `EN_TRAMITE`, el responsable de la etapa actual solo puede **agregar adjuntos** (BR-52).

Las **bandejas** muestran los documentos asignados al usuario y los no asignados cuya etapa actual corresponde a un rol y al área del usuario, siempre dentro del alcance de sus permisos de `TRAMITACION · VER` ([05-api.md §5.7](05-api.md)).

### 4.2 Confidencialidad y visibilidad (BR-62)

La visibilidad de un documento se decide en dos pasos:

1. **Por alcance:** el usuario ve un documento si tiene `VER` en `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` con un alcance que cubre su tipo.
2. **Por confidencialidad:** si `documento.confidencial = true`, además debe cumplir una de estas condiciones:
   - **participa o participó en su flujo:** es el registrador (`creado_por`); es responsable de una etapa recorrida o de la actual (tiene el rol y el área de una etapa con algún `movimiento` del documento, o de `etapa_actual_id`); o fue asignado al documento (`responsable_usuario_id` actual o `usuario_destino_id` de un `movimiento` `REASIGNAR`);
   - tiene `EXPEDIENTES · VER_CONFIDENCIAL` con un alcance que cubre el tipo del documento.

Reglas complementarias:

- Un documento no visible, por cualquiera de los dos pasos, responde **`404`**, no `403`. Así no se revela que existe un número de registro.
- La regla se aplica en todos los caminos de lectura: detalle, bandejas, búsqueda, expedientes (se informan como `documentosOcultos`), notificaciones, descarga de PDF y exportaciones.
- En el SIG los documentos confidenciales **cuentan** en los indicadores agregados (BR-80), pero su detalle no se muestra a quien no puede verlos ([08-indicadores-sig.md §9.2](08-indicadores-sig.md)).
- `confidencial` hereda su valor de `tipo_documento.confidencial_por_defecto` al registrar. El registrador puede activarla, pero no quitarla si el tipo la exige. Después del registro, solo quien puede editar el documento (§4.3) la cambia, y el cambio queda en la bitácora (BR-08).

### 4.3 Quién tiene el documento a su cargo (BR-35, BR-41, BR-52)

| Estado | A cargo | Qué puede hacer |
| --- | --- | --- |
| `REGISTRADO` | El registrador (`creado_por`) y los usuarios del área de origen (`area_origen_id`) con `REGISTRO · EDITAR` sobre el tipo | Editar datos y adjuntos, enviar (con `TRAMITACION · ENVIAR`) |
| `EN_TRAMITE` | El asignado (`responsable_usuario_id`) o, si no hay, los usuarios con el rol y el área de la etapa actual | Agregar adjuntos y ejecutar las acciones de la etapa; **no** editar datos |
| `DEVUELTO` a una etapa | Igual que en `EN_TRAMITE`, para la etapa de destino | Editar datos y adjuntos, reenviar |
| `DEVUELTO` al registrador | El registrador (`responsable_usuario_id = creado_por`) | Editar datos y adjuntos, reenviar |
| `FINALIZADO`, `ARCHIVADO`, `RECHAZADO`, `ANULADO` | Nadie | Solo archivar un `FINALIZADO`, con `TRAMITACION · ARCHIVAR` |

La jefatura del área puede cambiar el asignado de un documento en una etapa de su área con `REASIGNAR` (BR-41); la reasignación no reinicia el plazo.

## 5. Matriz por defecto de los roles

La migración inicial crea los 7 roles con estos permisos. El administrador puede ajustarlos, y cada cambio queda en la bitácora (BR-63). Como ninguna regla depende del nombre del rol (BR-60), un rol personalizado con los mismos permisos se comporta igual. Convenciones:

- **T** = alcance *todos*. **ADM** = categoría `ADMINISTRATIVO`. **VAL** = categoría `VALOR`. **—** = sin permiso.
- La matriz otorga permisos (verificación 1 de §4.1). Las reglas de rol de etapa, área, asignación y segregación se aplican aparte.

### 5.1 Documentos

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `REGISTRO · VER` | T | T | T | — | — | T | T |
| `REGISTRO · CREAR` | T | — | — | — | — | — | — |
| `REGISTRO · EDITAR` | T | T | T | — | — | — | — |
| `TRAMITACION · VER` | — | T | T | — | — | — | — |
| `TRAMITACION · ENVIAR` | T | — | — | — | — | — | — |
| `TRAMITACION · APROBAR` | — | T | T | — | — | — | — |
| `TRAMITACION · RECHAZAR` | — | T | T | — | — | — | — |
| `TRAMITACION · DEVOLVER` | — | T | T | — | — | — | — |
| `TRAMITACION · REENVIAR` | T | T | T | — | — | — | — |
| `TRAMITACION · REASIGNAR` | — | — | T | — | — | — | — |
| `TRAMITACION · ARCHIVAR` | — | — | T | — | — | — | — |
| `TRAMITACION · ANULAR` | ADM | — | T | — | — | T | — |
| `SEGUIMIENTO · VER` | T | T | T | T | T | T | T |
| `SEGUIMIENTO · EXPORTAR` | — | — | T | — | T | — | T |
| `EXPEDIENTES · VER` | T | T | T | T | T | T | T |
| `EXPEDIENTES · VER_CONFIDENCIAL` | — | — | — | — | — | T | T |
| `EXPEDIENTES · CREAR` | T | T | T | — | — | — | — |
| `EXPEDIENTES · EDITAR` | T | T | T | — | — | — | — |
| `EXPEDIENTES · EXPORTAR` | — | — | T | — | T | — | T |

Notas:

- `TRAMITACION · ANULAR` con alcance `ADMINISTRATIVO` hace que el `REGISTRADOR` anule solo documentos administrativos; los de valor los anulan quienes tienen el permiso con alcance `VALOR` o *todos* (por defecto `APROBADOR` y `ADMIN`). Es una decisión de la matriz, no una regla que dependa del rol (BR-51, BR-60).
- `REGISTRADOR` tiene `TRAMITACION · REENVIAR` porque un documento se le puede devolver a él (BR-35). `REVISOR` y `APROBADOR` lo necesitan para las devoluciones a sus etapas.
- `REASIGNAR` solo surte efecto si el usuario es además jefe del área de la etapa (`area.jefe_usuario_id`, BR-41). Por eso se otorga al rol de la jefatura (`APROBADOR`).
- `REVISOR` y `APROBADOR` reciben alcance *todos*, pero en la práctica solo actúan donde una etapa los nombra responsables y pertenecen a su área (BR-36). El administrador puede acotarlos por categoría o tipo.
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
- `ADMINISTRACION · CONFIGURAR` cubre la configuración de flujos, etapas y umbrales (BR-30, BR-31, BR-38) y los **parámetros** del sistema (BR-90). `SEGURIDAD · CONFIGURAR` cubre otorgar y revocar permisos y asignar roles.
- Desactivar un campo adicional es una edición (`TIPOS_CAMPOS · EDITAR`): los campos nunca se eliminan (BR-21), por lo que no hace falta un permiso especial.
- Los catálogos de solo lectura que necesitan los formularios se entregan sin exigir `ADMINISTRACION · VER`: el esquema del formulario (tipos activos, subtipos y campos) con `REGISTRO · CREAR` o `REGISTRO · EDITAR`; los terceros con `REGISTRO · CREAR · VALOR`; y las monedas, áreas y motivos activos a cualquier usuario con sesión.

### 5.3 Control e información gerencial

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `AUDITORIA · VER` | — | — | — | — | — | — | T |
| `AUDITORIA · VERIFICAR` | — | — | — | — | — | — | T |
| `AUDITORIA · EXPORTAR` | — | — | — | — | — | — | T |
| `SIG · VER` | — | — | — | — | T | — | T |
| `SIG · EXPORTAR` | — | — | — | — | T | — | — |

- `AUDITORIA · VER` cubre la consulta con filtros y los sellos diarios (BR-75). `AUDITORIA · VERIFICAR` cubre la **verificación de integridad**, cuyo resultado queda en la bitácora (BR-73). `AUDITORIA · EXPORTAR` cubre la exportación a CSV.
- Toda exportación, de cualquier módulo, queda en la bitácora (BR-74).
- Quien configura no audita: `ADMIN` no tiene `AUDITORIA` por defecto, y `AUDITOR` solo tiene permisos de lectura, verificación y exportación. Así, los cambios del administrador los revisa otra persona.

### 5.4 Resumen por rol

| Rol | Puede | No puede (por defecto) |
| --- | --- | --- |
| `REGISTRADOR` | Registrar en ambas categorías, crear terceros desde el registro, enviar a trámite, editar y reenviar mientras lo tiene a su cargo, anular administrativos | Aprobar, anular documentos de valor, ver confidenciales ajenos |
| `REVISOR` | Ver su bandeja, aprobar, rechazar, devolver y reenviar en sus etapas | Registrar, anular, reasignar, configurar |
| `APROBADOR` | Lo mismo que el revisor, más reasignar (si es jefe del área), archivar, anular y exportar el seguimiento | Configurar, ver la bitácora |
| `CONSULTA` | Ver el seguimiento y los expedientes de su alcance | Cualquier acción que cambie datos |
| `GERENCIA` | Ver y exportar los indicadores del SIG y el seguimiento | Tramitar, registrar |
| `ADMIN` | Tipos, campos, catálogos, parámetros, flujos, usuarios, roles y permisos; anular; ver confidenciales | Tramitar, auditar la bitácora |
| `AUDITOR` | Consultar, verificar y exportar la bitácora; ver los sellos y los confidenciales; leer todo lo demás | Cualquier acción que cambie datos |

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
  | { clase: 'documento'; categoria: CategoriaDocumento; tipoDocumentoId?: string };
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

La comprobación es una función pura del dominio, que se prueba sin base de datos. Los permisos efectivos solo contienen filas con `permiso.activo` y `rol.activo` verdaderos:

```ts
// apps/api/src/dominio/seguridad/permisos-efectivos.ts
permite(modulo: Modulo, accion: AccionPermiso, alcance: Alcance): boolean {
  return this.permisos.some((p) => {
    if (p.modulo !== modulo || p.accion !== accion) return false;
    const esTodos = p.categoria === null && p.tipoDocumentoId === null;
    switch (alcance.clase) {
      case 'cualquiera': return true;
      case 'todos':      return esTodos;
      case 'documento':  return esTodos
        || (p.tipoDocumentoId !== null && p.tipoDocumentoId === alcance.tipoDocumentoId) // tipo
        || (p.tipoDocumentoId === null && p.categoria === alcance.categoria);            // categoría
    }
  });
}
```

**Resolvers de alcance** disponibles:

| Resolver | Uso | De dónde sale el alcance |
| --- | --- | --- |
| `sinAlcance` | Listados, bandejas y búsquedas | Ninguno: se filtra la consulta |
| `alcanceTodos` (por defecto) | Expedientes, catálogos generales, parámetros, seguridad, auditoría | Exige un permiso con alcance *todos* |
| `alcanceDeCategoria('categoria')` | Rutas separadas por menú (`/administrativos`, `/valor`) | Parámetro de ruta |
| `alcanceFijo('VALOR')` | Crear terceros (BR-17) | Fijo en la ruta |
| `alcanceDeTipoEnCuerpo()` | Registrar un documento | `tipo_documento_id` del cuerpo, que se valida y se busca para obtener su categoría |
| `alcanceDeTipoEnRuta('id')` | Tipos, campos y flujos de un tipo | Tipo del parámetro de ruta |
| `alcanceDeDocumento('id')` | Ver, editar, tramitar o anular un documento | Tipo y categoría del documento. Si no existe **o no es visible** para el usuario (§4.2), responde `404` antes de comprobar el permiso de la acción |

Ejemplo de uso:

```ts
documentos.post(
  '/:id/acciones/reasignar',
  requierePermiso('TRAMITACION', 'REASIGNAR', alcanceDeDocumento('id')),
  zValidator('json', reasignarSchema),
  async (c) => c.json(await reasignarDocumento.ejecutar({ ...c.req.valid('json'), documentoId: c.req.param('id'), actor: c.get('usuario') })),
);
```

Las rutas que solo exigen sesión lo declaran con `soloSesion()`: `/sesion`, `/notificaciones/*`, `/bandejas/resumen`, `GET /monedas`, `GET /areas` y `GET /motivos` ([05-api.md §7](05-api.md)). Una prueba automática recorre las rutas registradas en Hono y **falla si alguna ruta de `/api/v1` no declara `requierePermiso` ni `soloSesion`**.

### 6.2 Filtrado de consultas por alcance

Las rutas de listado usan `sinAlcance`, de modo que el middleware solo comprueba que exista el permiso con algún alcance. Después, el repositorio recibe los permisos efectivos y construye un predicado SQL con Drizzle:

```ts
// apps/api/src/infraestructura/db/filtros/alcance.ts
function cubre(a: Alcances): SQL {                    // { todos, categorias[], tipos[] }
  if (a.todos) return sql`true`;
  return or(
    a.categorias.length ? inArray(documento.categoria, a.categorias) : undefined,
    a.tipos.length ? inArray(documento.tipoDocumentoId, a.tipos) : undefined,
  ) ?? sql`false`;
}

export function filtroAlcance(p: PermisosEfectivos, modulo: Modulo, ctx: ContextoUsuario): SQL {
  const porAlcance = cubre(p.alcances(modulo, 'VER'));
  const porConfidencialidad = or(
    eq(documento.confidencial, false),
    cubre(p.alcances('EXPEDIENTES', 'VER_CONFIDENCIAL')),  // permiso, no nombre de rol
    participaEnFlujo(ctx),                                   // §4.2
  )!;
  return and(porAlcance, porConfidencialidad)!;
}
```

- `participaEnFlujo` combina `documento.creado_por = usuarioId`, `documento.responsable_usuario_id = usuarioId`, un `EXISTS` sobre `movimiento` con `usuario_destino_id = usuarioId` (reasignaciones) y un `EXISTS` sobre las etapas recorridas o la actual cuyo `rol_id` está entre los roles del usuario y cuyo `area_id` es la del usuario.
- El mismo filtro se aplica a la búsqueda de expedientes, al seguimiento, a las notificaciones, a la descarga de PDF y a las exportaciones a CSV. Los indicadores del SIG se filtran con los alcances de `SIG · VER`, cuentan los confidenciales en los agregados y aplican `filtroAlcance` al detalle.
- El filtro se aplica en SQL, **antes** de paginar, para que los totales y las páginas sean correctos.

### 6.3 Caché de permisos por sesión e invalidación

Calcular los permisos efectivos requiere unir `usuario_rol`, `rol` y `permiso`. Para no repetirlo en cada petición:

- Se guarda en memoria del proceso `api` un `Map<sesionId, { usuarioId, version, permisos, expiraEn }>`. Incluye los roles, el `area_id` y las áreas de las que el usuario es jefe, que también usan las verificaciones de §4.
- La entrada se crea en la primera petición de la sesión y dura **como máximo 5 minutos** (TTL de seguridad).
- Hay un **número de versión de permisos** por usuario. Si la versión de la entrada es menor que la actual, se recalcula.

| Evento | Qué se invalida |
| --- | --- |
| Otorgar, revocar (desactivar) o reactivar un permiso de un rol | Todos los usuarios con ese rol |
| Activar o desactivar un rol | Todos los usuarios con ese rol |
| Asignar o quitar un rol a un usuario | Ese usuario |
| Cambiar el área de un usuario | Ese usuario |
| Cambiar el jefe de un área | El jefe anterior y el nuevo |
| Desactivar o bloquear un usuario | Ese usuario. Además se revocan sus sesiones en `session` |
| Cerrar sesión | La entrada de esa sesión |

- La invalidación se hace **después del commit** de la transacción que cambió los permisos, para no dejar la caché con datos que luego se deshacen.
- El MVP corre un solo contenedor `api`, así que la caché local basta. Si se escala a varias réplicas, la invalidación se propaga con `LISTEN/NOTIFY` de PostgreSQL. El TTL de 5 minutos acota el riesgo si una notificación se pierde.
- La SPA se entera del cambio porque la siguiente respuesta `403` invalida la consulta `['sesion']` (§7).

## 7. Reflejo en la SPA

La SPA consulta `GET /api/v1/sesion` al iniciar sesión y lo guarda con TanStack Query (`queryKey: ['sesion']`). La respuesta incluye los roles, el área, las áreas de las que es jefe, los permisos efectivos con su alcance y los parámetros que usa la interfaz ([05-api.md §5.1](05-api.md)).

| Elemento de la UI | Se muestra si el usuario tiene… |
| --- | --- |
| Menú **Administrativos** | Algún permiso de `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` cuyo alcance sea *todos*, `ADMINISTRATIVO` o un tipo de esa categoría |
| Menú **De valor** | Lo mismo con `VALOR` o un tipo de esa categoría |
| Botón **Registrar** | `REGISTRO · CREAR` sobre la categoría del menú. El selector de tipo ofrece solo los tipos cubiertos |
| Botón **Nuevo tercero** en el registro de valor | `ADMINISTRACION · CREAR` con alcance `VALOR` o *todos* |
| Botones **Editar / Enviar / Aprobar / Rechazar / Devolver / Reenviar / Reasignar / Archivar / Anular** | La lista `accionesDisponibles` que la API calcula para cada documento (§4: permiso, responsable y asignación, jefatura, segregación y estado) |
| Vista **Bandeja del área** | Ser jefe de algún área y tener `TRAMITACION · REASIGNAR` |
| Menús Tipos y campos, Administración, Seguridad, Auditoría, SIG | `VER` en el módulo correspondiente |
| Botón **Verificar integridad** | `AUDITORIA · VERIFICAR` |
| Botones **Exportar** | `EXPORTAR` en el módulo |

- Un componente `<Puede modulo="REGISTRO" accion="CREAR" categoria="VALOR">` y un hook `usePermiso()` envuelven esta lógica. Las rutas protegidas redirigen a una página «Sin acceso» si el usuario no tiene permiso.
- Los botones de tramitación no se calculan en el cliente: la API devuelve `accionesDisponibles` porque solo el servidor conoce los `movimiento` necesarios para aplicar BR-37 y la asignación vigente.
- Ante un `401`, la SPA lleva al login. Ante un `403`, muestra el mensaje e invalida `['sesion']`. Ante un `404` de un documento, muestra «Documento no encontrado», sin distinguir si existe.

> **La UI no sustituye la verificación del servidor.** Ocultar un menú o un botón es una ayuda de usabilidad, no un control de seguridad. Cualquier petición se puede enviar sin pasar por la SPA, así que la API vuelve a verificar la sesión, el permiso, el alcance y las reglas de negocio en **cada** petición.

## 8. Controles de seguridad

### 8.1 CSRF

- La cookie de sesión es `SameSite=Lax`, lo que ya impide que otro sitio la envíe en un `POST`.
- El middleware `csrf()` de Hono rechaza las peticiones que cambian estado (`POST`, `PUT`, `PATCH`) cuyo `Origin` no coincide con el de la aplicación. Better Auth hace la misma comprobación en sus rutas (`trustedOrigins`).
- Las peticiones `GET` no cambian datos de negocio; las exportaciones solo insertan su evento en la bitácora (BR-74).
- La API sirve la SPA desde el mismo origen, así que no se habilita CORS.

### 8.2 Validación con Zod

- Todo cuerpo, parámetro de ruta y *query string* se valida con un esquema Zod de `packages/shared` antes de llegar al caso de uso. Los esquemas usan `.strict()` para rechazar campos desconocidos y evitar la asignación masiva (por ejemplo, enviar `estado`, `creado_por` o `responsable_usuario_id` en el cuerpo).
- Los campos adicionales (`datos_extra`) se validan con un esquema Zod generado a partir de `campo_definicion` ([04-modelo-de-datos.md §4](04-modelo-de-datos.md)).
- Los valores de `parametro` se validan con un esquema por clave antes de guardarse ([05-api.md §5.12](05-api.md)).
- Las variables de entorno también se validan con Zod al arrancar. Si falta alguna, la API no inicia.
- Drizzle usa consultas parametrizadas. Las búsquedas de texto usan `plainto_tsquery` y nunca concatenan texto del usuario en SQL.

### 8.3 PDF: tamaño y tipo

| Control | Detalle |
| --- | --- |
| Tamaño | `bodyLimit` de Hono en las rutas de carga, con el máximo del parámetro `pdf_max_mb` (20 MB por defecto, BR-06, BR-90). Se corta la lectura al superarlo y se responde `413` |
| Tipo declarado | El `Content-Type` de la parte debe ser `application/pdf` (BR-06) |
| Tipo real | Los primeros bytes deben ser la firma `%PDF-`. No se confía en la extensión ni en el tipo que envía el navegador |
| Nombre y ruta | El nombre original se guarda solo como dato. El archivo se escribe en `AAAA/MM/<documento_id>/v<n>.pdf`, una ruta que genera el servidor, lo que impide el *path traversal* |
| Integridad | Se calcula el SHA-256 al guardar (BR-06) y se revisa en la verificación de integridad (BR-73) |
| Descarga | Pasa por la API con `requierePermiso('SEGUIMIENTO', 'VER', alcanceDeDocumento('id'))`, que aplica también la regla de confidencialidad. Se responde con `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`. El volumen de PDF nunca se publica como estático |

### 8.4 Limitación de peticiones (rate limiting)

| Ruta | Límite |
| --- | --- |
| `POST /api/auth/sign-in/email` | 5 peticiones por minuto por IP, con el *rate limiter* de Better Auth guardado en la base de datos. Se suma al bloqueo por cuenta (§2.6) |
| Cambio de contraseña | 3 por minuto por usuario |
| Resto de `/api/v1` | 300 por minuto por usuario, como protección general |
| Exportaciones CSV | 10 por hora por usuario |

Al superar el límite se responde `429` con la cabecera `Retry-After`.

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

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_URL` (usuario de aplicación), `DATABASE_URL_MIGRACIONES` (usuario dueño) y los datos del administrador inicial se leen de variables de entorno.
- En Docker Compose vienen de un archivo `.env` que **no se versiona**. El repositorio incluye solo un `.env.example` sin valores reales. En producción se recomiendan los *secrets* de Docker.
- `BETTER_AUTH_SECRET` tiene al menos 32 bytes aleatorios. Si se cambia, se invalidan todas las sesiones.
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
| `documento`, `adjunto`, `documento_expediente`, `expediente`, `usuario`, catálogos (incluidos `motivo`, `feriado` y `parametro`), flujos, `rol`, `permiso`, `notificacion` | ✔ | ✔ | ✔ | — |
| `usuario_rol` | ✔ | ✔ | ✔ | ✔ |
| `session`, `verification` (Better Auth) | ✔ | ✔ | ✔ | ✔ |
| `user`, `account` (Better Auth) | ✔ | ✔ | ✔ | — |

- Sin `UPDATE` ni `DELETE` en `bitacora`, `movimiento` y `sello_bitacora` (BR-39, BR-71, BR-75), y sin `DELETE` en documentos, adjuntos, catálogos, permisos ni vínculos con expedientes (BR-50): se desactivan con `activo = false`. Tampoco se otorga `TRUNCATE`.
- `usuario_rol` conserva `DELETE` porque el modelo no tiene columna `activo` en esa tabla; la bitácora guarda el antes (`usuario_rol.quitar`). Ver el punto abierto SEG-01.
- Como defensa adicional, un *trigger* en `bitacora` rechaza cualquier `UPDATE` o `DELETE`, aunque lo intente el dueño ([04-modelo-de-datos.md §5](04-modelo-de-datos.md)). El sello diario externo (BR-75) detecta además un truncado o un recálculo completo de la cadena hecho por el dueño.
- El puerto de PostgreSQL no se publica fuera de la red interna de Docker Compose.

### 8.8 Auditoría de los cambios de seguridad (BR-63)

Cada cambio de seguridad se registra en la bitácora, en la misma transacción que el cambio (BR-70), con los valores antes y después:

| Acción en bitácora | Entidad | Cuándo |
| --- | --- | --- |
| `usuario.crear`, `usuario.editar`, `usuario.desactivar`, `usuario.activar` | `usuario` | Alta, cambio de área o cargo, baja y reactivación |
| `usuario.bloquear`, `usuario.desbloquear` | `usuario` | §2.6 |
| `usuario.restablecer_contrasena` | `usuario` | El administrador genera una contraseña temporal (sin guardar la contraseña) |
| `usuario_rol.asignar`, `usuario_rol.quitar` | `usuario_rol` | Cambio de roles de un usuario |
| `rol.crear`, `rol.editar`, `rol.desactivar`, `rol.activar` | `rol` | Roles personalizados |
| `permiso.otorgar`, `permiso.revocar` | `permiso` | Cambio en la matriz (revocar = `activo = false`) |
| `parametro.editar` | `parametro` (`entidad_id` = clave) | Cambio de un parámetro (BR-90) |
| `sesion.revocar` | `session` | Revocación manual por el administrador |

- El administrador **no puede quitarse a sí mismo** el último permiso `SEGURIDAD · CONFIGURAR`, y el sistema impide desactivar o quitar los roles al **último** usuario activo que tenga `SEGURIDAD · CONFIGURAR` con alcance *todos* (se comprueba por permiso, no por el nombre `ADMIN`).
- El auditor revisa estos eventos con el filtro `entidad IN (usuario, usuario_rol, rol, permiso, parametro)` y puede exportarlos (BR-74).

## 9. Amenazas principales y mitigación

| # | Amenaza | Ejemplo | Mitigación |
| --- | --- | --- | --- |
| 1 | Fuerza bruta o *credential stuffing* | Probar miles de contraseñas contra el login | Rate limiting por IP (§8.4), bloqueo por cuenta (§2.6, BR-64), contraseñas de 12+ caracteres y lista de contraseñas comunes (§2.4) |
| 2 | Enumeración de cuentas | Distinguir «usuario no existe» de «contraseña incorrecta» | Mismo mensaje y tiempo de respuesta similar para todos los fallos (§2.6) |
| 3 | Robo de sesión | XSS que lee la cookie | Cookie `HttpOnly` + `Secure`, CSP estricta (§8.5), React escapa el contenido por defecto |
| 4 | CSRF | Otro sitio envía `POST /acciones/aprobar` con la cookie del usuario | `SameSite=Lax`, verificación de `Origin` (§8.1), `GET` sin efectos de negocio |
| 5 | Escalada horizontal (IDOR) | Cambiar el `id` en la URL para ver un documento de otro tipo o confidencial | `alcanceDeDocumento` + regla de confidencialidad en cada ruta, `404` para documentos no visibles (§4.2, §6.1) |
| 6 | Escalada vertical | Llamar a la API de permisos sin ser administrador | `requierePermiso('SEGURIDAD', …)`, prueba que exige `requierePermiso` o `soloSesion` en todas las rutas (§6.1), denegado por defecto (BR-61) |
| 7 | Saltarse la UI | Enviar la acción de aprobar aunque el botón esté oculto | El servidor verifica permiso, responsable, asignación y segregación en cada petición (§4.1, §7) |
| 8 | Fraude por una sola persona | Registrar una orden de compra y aprobarla uno mismo | Segregación de funciones (BR-37), etapa adicional por umbral (BR-38), bitácora (BR-70) |
| 9 | Reasignación abusiva | Una jefatura asigna un documento a un cómplice para saltarse la segregación | El destino debe tener el rol y el área de la etapa y no estar impedido por BR-37; el movimiento `REASIGNAR` queda en el trámite y en la bitácora (BR-41) |
| 10 | Abuso del administrador | Otorgarse permisos de tramitación para aprobar un pago | Cada cambio de permisos queda en la bitácora (BR-63) y lo revisa el `AUDITOR`, que no depende del administrador (§5.3, §8.8) |
| 11 | Alteración de la bitácora | Borrar el rastro de una aprobación directamente en la base de datos | Sin `UPDATE`/`DELETE` para `sgd_app`, *trigger* (§8.7), hash encadenado, verificación de integridad y sello diario externo (BR-71 a BR-75) |
| 12 | Archivo malicioso o reemplazado | Subir un ejecutable como `.pdf` o cambiar un PDF en el volumen | Firma `%PDF-`, límite de tamaño, ruta generada por el servidor, descarga como `attachment` con `nosniff`, SHA-256 verificado (§8.3) |
| 13 | Inyección | SQL en el buscador o campos inesperados en el cuerpo | Consultas parametrizadas de Drizzle, Zod `.strict()` (§8.2) |
| 14 | Permisos obsoletos | Un usuario sigue aprobando después de que le quitaron el rol | Invalidación de la caché después del commit, TTL de 5 minutos, revocación de sesiones al desactivar (§6.3) |
| 15 | Filtración de secretos | `BETTER_AUTH_SECRET` en el repositorio o en los logs | Variables de entorno, `.env` fuera de git, validación al arrancar, logs sin secretos (§8.6) |
| 16 | Denegación de servicio | Subir muchos PDF grandes o pedir exportaciones masivas | `bodyLimit`, rate limiting de exportaciones, paginación obligatoria en los listados (§8.3, §8.4) |

## 10. Puntos abiertos

Estos puntos no los cierran [03-reglas-de-negocio.md](03-reglas-de-negocio.md) ni [04-modelo-de-datos.md](04-modelo-de-datos.md). Este documento usa el supuesto indicado hasta que se resuelvan con un PR sobre esos documentos. Los puntos propios del contrato HTTP están en [05-api.md §8](05-api.md).

| ID | Punto | Supuesto usado aquí |
| --- | --- | --- |
| SEG-01 | BR-50 prohíbe borrar catálogos y permisos, pero `usuario_rol` no tiene columna `activo`, así que quitar un rol a un usuario exige `DELETE` | Se borra la fila y la bitácora conserva el antes (`usuario_rol.quitar`). Alternativa: agregar `activo` a `usuario_rol` |
| SEG-02 | BR-37 habla de «la misma pasada del flujo» sin definir dónde empieza una pasada | Cada `ENVIAR` y cada `REENVIAR` inician una pasada nueva (§4.1) |
| SEG-03 | BR-62 incluye a «los responsables de las etapas recorridas», pero no dice si se evalúa con los roles y el área que el usuario tenía entonces o con los actuales | Con los roles y el área actuales (§6.2) |
| SEG-04 | El permiso no tiene alcance por **área**: la jefatura que ve solo su área en el SIG o en la bandeja del área se resuelve con `area.jefe_usuario_id`, fuera del RBAC (ver V-07 en [08-indicadores-sig.md §10](08-indicadores-sig.md)) | Se filtra por `jefe_usuario_id` y las áreas hijas |
| SEG-05 | BR-52 dice que en `REGISTRADO` editan «el registrador o un usuario del área del registro con `REGISTRO · EDITAR`»; no queda claro si el registrador también necesita ese permiso | Toda edición exige `REGISTRO · EDITAR`, que el `REGISTRADOR` tiene por defecto |
| SEG-06 | BR-64 solo define el bloqueo temporal. La versión anterior proponía un bloqueo indefinido tras 3 bloqueos en 24 horas, que el modelo no soporta | No se aplica; si se quiere, hace falta una regla y un contador de bloqueos |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acciones `VER_CONFIDENCIAL`, `ENVIAR`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR` y `VERIFICAR` en lugar de la correspondencia provisional; anulación en `TRAMITACION`; confidencialidad y anulación sin depender del nombre de los roles; definición de «a cargo» y de participación en el flujo; combinaciones válidas de módulo, acción y alcance; bloqueo de cuenta con `intentos_fallidos` y `bloqueado_hasta`; permisos revocados con `activo`; matriz de roles ampliada; `/sesion` en lugar de `/me` |
