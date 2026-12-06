---
title: "SGD — Seguridad y RBAC"
version: "0.1"
date: 2026-12-06
---

# Seguridad y RBAC

Este documento explica cómo el SGD autentica a los usuarios, cómo decide qué puede ver y hacer cada uno, y qué controles lo protegen de las amenazas más comunes. Desarrolla las reglas BR-60 a BR-63 de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) y usa las tablas `user`, `usuario`, `rol`, `usuario_rol`, `permiso` y `bitacora` de [04-modelo-de-datos.md](04-modelo-de-datos.md). Corresponde al elemento 6 (*RBAC y auditoría*) y al 10 (*Better Auth*) de [02-arquitectura.md](02-arquitectura.md).

## 1. Principios

| Principio | Cómo se aplica |
| --- | --- |
| Denegado por defecto | Si un permiso no está otorgado, no existe (BR-61). Una ruta sin `requierePermiso` no pasa la revisión de código |
| Defensa en el servidor | La API decide siempre. La SPA solo oculta lo que el usuario no puede usar (§7) |
| Menor privilegio | Cada rol recibe lo mínimo para su trabajo (§5). El usuario de la base de datos tampoco puede modificar la bitácora (§8.7) |
| Segregación de funciones | Nadie aprueba dos etapas consecutivas del mismo documento, y quien registra un documento de valor no lo aprueba (BR-37) |
| Todo deja rastro | Los cambios de roles, permisos, usuarios y configuración quedan en la bitácora (BR-63, BR-70) |
| Configuración como datos | Los permisos se guardan en la tabla `permiso` y se editan desde una pantalla, sin cambiar código |

## 2. Autenticación con Better Auth

### 2.1 Método

- **Email y contraseña** (`emailAndPassword` de Better Auth). No hay inicio de sesión con proveedores externos en el MVP.
- **Sin registro público:** se configura `disableSignUp: true`. La pantalla de login no ofrece «Crear cuenta» y el endpoint de registro de Better Auth responde error.
- Better Auth usa su adaptador Drizzle y guarda usuarios, credenciales y sesiones en PostgreSQL (tablas `user`, `account`, `session`, `verification`). Esas tablas las genera su CLI y no se modifican a mano.

### 2.2 Relación entre `user` y `usuario`

| Tabla | Dueño | Contenido |
| --- | --- | --- |
| `user` | Better Auth | Identidad: email, nombre y estado de verificación |
| `account` | Better Auth | Credencial (hash de la contraseña) |
| `session` | Better Auth | Sesiones activas |
| `usuario` | SGD | Perfil de negocio: `id` (= `user.id`), `area_id`, `nombre_completo`, `cargo`, `activo` y auditoría |

- La relación es **1 a 1** y comparte el mismo `id`. Un `user` sin fila en `usuario` no puede usar la API: el middleware de sesión responde `403`.
- Los roles se asignan en `usuario_rol` y los permisos se leen de `permiso`. El SGD **no** usa campos de rol de Better Auth para autorizar.
- El dominio no conoce Better Auth (ver [02-arquitectura.md §3](02-arquitectura.md)). La capa de presentación traduce la sesión de Better Auth a un `ContextoUsuario` con `usuarioId`, `areaId`, códigos de rol y permisos.

### 2.3 Alta, baja y desbloqueo de usuarios

Solo un usuario con `SEGURIDAD · CREAR` (por defecto, `ADMIN`) da de alta usuarios. El caso de uso `CrearUsuario`:

1. Valida los datos con Zod (email, nombre completo, cargo, área y roles).
2. Dentro de una transacción crea el `user` y su `account` mediante la API de servidor de Better Auth, crea la fila de `usuario` y asigna los roles en `usuario_rol`.
3. Fija una **contraseña temporal** que el usuario debe cambiar en su primer inicio de sesión.
4. Registra los eventos `usuario.crear` y `usuario_rol.asignar` en la bitácora (BR-63).

Un usuario **no se borra** (BR-50): se desactiva (`usuario.activo = false`). Al desactivarlo se **revocan todas sus sesiones** y se invalida su caché de permisos (§6.3). El primer administrador se crea con un script de *seed* que se ejecuta una sola vez al instalar el sistema y lee sus datos de variables de entorno.

### 2.4 Política de contraseñas

| Regla | Valor por defecto |
| --- | --- |
| Longitud | Mínimo 12 y máximo 128 caracteres (`minPasswordLength`, `maxPasswordLength`) |
| Composición | Sin reglas de composición forzada. Se rechazan contraseñas de una lista de contraseñas comunes y las que contienen el email o el nombre del usuario |
| Almacenamiento | Hash con el algoritmo de Better Auth (scrypt). Nunca se guarda ni se registra en texto plano, tampoco en la bitácora |
| Primer acceso | La contraseña temporal del alta obliga a cambiarla antes de continuar |
| Cambio | Exige la contraseña actual. Al cambiarla se revocan las demás sesiones del usuario |
| Restablecimiento | Lo inicia el administrador, que genera una nueva contraseña temporal. El MVP no envía correos de recuperación |

### 2.5 Sesiones

| Aspecto | Configuración |
| --- | --- |
| Cookie | `HttpOnly`, `Secure` (en producción), `SameSite=Lax`, `Path=/`, con el prefijo de Better Auth. El token nunca se expone a JavaScript |
| Almacenamiento | Tabla `session` de PostgreSQL. Se puede revocar del lado del servidor |
| Expiración | **8 horas** (`expiresIn`), una jornada laboral. La sesión se renueva al usarla, como máximo una vez por hora (`updateAge`) |
| Inactividad | La SPA cierra la sesión después de 30 minutos sin actividad. El servidor la rechaza cuando expira |
| Cierre de sesión | `POST /api/auth/sign-out` borra la sesión en la base de datos y la cookie. La SPA limpia la caché de TanStack Query |
| Revocación | Al desactivar un usuario, al cambiar su contraseña o al bloquearlo se revocan sus sesiones |
| Caché de cookie | Si se activa el *cookie cache* de Better Auth, su duración no supera 5 minutos, para que una revocación se aplique rápido |

### 2.6 Bloqueo por intentos fallidos

- **Por cuenta:** tras **5 intentos fallidos consecutivos**, la cuenta se bloquea **15 minutos**. Tras 3 bloqueos en 24 horas, queda bloqueada hasta que un administrador la desbloquee.
- Un inicio de sesión correcto reinicia el contador.
- La respuesta de error es **la misma** para email inexistente, contraseña incorrecta y cuenta bloqueada («Credenciales inválidas o cuenta bloqueada»), para no revelar qué cuentas existen.
- El bloqueo y el desbloqueo cambian el estado del usuario, así que se registran en la bitácora (`usuario.bloquear`, `usuario.desbloquear`). Los intentos fallidos individuales se registran en el log de la aplicación con la IP, sin la contraseña.
- Se implementa con los *hooks* de Better Auth sobre el endpoint de inicio de sesión. Complementa la limitación por IP de §8.4.

## 3. Modelo RBAC

### 3.1 Permiso = módulo + acción + alcance

Un permiso es una fila de `permiso` que otorga a un `rol` la combinación **módulo + acción + alcance** (BR-60).

**Módulos** (enum `modulo`):

| Módulo | Qué cubre |
| --- | --- |
| `REGISTRO` | Registro de documentos administrativos y de valor, edición y anulación |
| `TRAMITACION` | Bandejas y acciones sobre las etapas del flujo |
| `SEGUIMIENTO` | Estado, etapa, responsable y semáforo |
| `EXPEDIENTES` | Búsqueda y consulta de expedientes y su línea de tiempo |
| `TIPOS_CAMPOS` | Mantenimiento de tipos, subtipos y campos adicionales |
| `ADMINISTRACION` | Catálogos (áreas, terceros, monedas, feriados…) y flujos |
| `SEGURIDAD` | Usuarios, roles y permisos |
| `AUDITORIA` | Bitácora, verificación de integridad y exportación |
| `SIG` | Indicadores gerenciales |

**Acciones** (enum `accion_permiso`): `VER`, `CREAR`, `EDITAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `ANULAR`, `EXPORTAR`, `CONFIGURAR`.

**Alcance:** se expresa con las columnas `categoria` y `tipo_documento_id`.

| `categoria` | `tipo_documento_id` | Alcance | Ejemplo |
| --- | --- | --- | --- |
| null | null | *Todos* | `SEGUIMIENTO · VER · todos` |
| `ADMINISTRATIVO` o `VALOR` | null | Una categoría, con todos sus tipos, incluidos los que se creen después | `REGISTRO · CREAR · VALOR` |
| null | id de un tipo | Un tipo concreto | `TRAMITACION · APROBAR · Memorando` |

Reglas de consistencia que valida el caso de uso `OtorgarPermiso`:

- Un permiso tiene **a lo sumo uno** de los dos alcances. Si se indica un tipo, la categoría se deduce del tipo y no se guarda.
- Los módulos que no tratan documentos (`TIPOS_CAMPOS`, `ADMINISTRACION`, `SEGURIDAD`, `AUDITORIA`) solo admiten el alcance *todos*. `SIG` admite alcance por categoría o tipo, que filtra los indicadores.
- Solo se aceptan combinaciones de módulo y acción con sentido (por ejemplo, `APROBAR`, `RECHAZAR` y `DEVOLVER` solo en `TRAMITACION`). La lista de combinaciones válidas vive en `packages/shared` y la usa también la pantalla de permisos.

### 3.2 Denegado por defecto

- Sin fila en `permiso`, la respuesta es **no** (BR-61). No existen permisos de denegación: el modelo solo **suma** permisos.
- Un usuario sin roles, o solo con roles inactivos (`rol.activo = false`), no puede hacer nada salvo cerrar sesión y cambiar su contraseña.
- Un tipo desactivado (BR-23) no quita permisos sobre los documentos que ya existen de ese tipo.

### 3.3 Resolución del alcance

Para decidir si el usuario puede hacer `módulo · acción` sobre un documento de tipo `T` y categoría `C`, se busca entre sus permisos **alguno** que cumpla una de estas condiciones, de la más específica a la más general:

1. Alcance de **tipo** y `tipo_documento_id = T`.
2. Alcance de **categoría** y `categoria = C`.
3. Alcance *todos*.

Como no hay denegaciones, la especificidad no sirve para restringir, sino para **acotar lo que se otorga**:

- Un permiso por tipo cubre **solo ese tipo**. Por ejemplo, `TRAMITACION · APROBAR · Contrato` no permite aprobar órdenes de compra.
- Un permiso por categoría cubre todos los tipos de la categoría, también los que se creen más adelante.
- Si un usuario tiene un permiso por tipo y otro por categoría que lo contiene, el resultado es el mismo: está permitido. El permiso por tipo resulta **redundante** y la pantalla de permisos lo señala.

Cuando la operación todavía no trata un documento concreto (por ejemplo, abrir una bandeja o buscar), el middleware solo comprueba que el usuario tenga el permiso con **algún** alcance. Después, la consulta se filtra por alcance (§6.2).

### 3.4 Permisos combinados de varios roles

Un usuario puede tener varios roles (`usuario_rol`). Sus **permisos efectivos** son la **unión** de los permisos de todos sus roles activos (BR-60: «alguno de sus roles»).

> Ejemplo: Ana tiene `REGISTRADOR` y `REVISOR` con alcance `ADMINISTRATIVO`. Puede registrar documentos de ambas categorías (permiso de `REGISTRADOR`) y aprobar etapas solo de documentos administrativos (permiso de `REVISOR`). La unión de permisos **no anula** la segregación de funciones: si Ana aprueba la etapa 1 de un memorando, no puede aprobar la etapa 2 del mismo memorando (BR-37).

## 4. RBAC, tramitación y confidencialidad

### 4.1 Las tres verificaciones de una acción de tramitación

Tener el permiso no basta para actuar sobre una etapa. Para aprobar, rechazar o devolver, se deben cumplir **las tres** condiciones:

| # | Verificación | Dónde se hace | Regla |
| --- | --- | --- | --- |
| 1 | El usuario tiene `TRAMITACION · APROBAR` (o `RECHAZAR`, `DEVOLVER`) con un alcance que cubre el tipo del documento | Middleware `requierePermiso` | BR-60, BR-61 |
| 2 | El usuario tiene el **rol responsable** de la etapa actual (`etapa.rol_id`) y pertenece a su **área** (`etapa.area_id` = `usuario.area_id`) | Entidad del dominio, dentro del caso de uso | BR-36 |
| 3 | La acción no viola la **segregación de funciones**: no aprobó la etapa inmediatamente anterior del mismo documento y, si el documento es de valor, no es quien lo registró (`documento.creado_por`) | Entidad del dominio, a partir de los `movimiento` | BR-37 |

Además, el dominio aplica las validaciones de la etapa (BR-33), el motivo obligatorio (BR-34), la observación y la etapa de destino (BR-35) y la etapa adicional por umbral (BR-38).

- La verificación 1 responde `403`. Las verificaciones 2 y 3 son reglas de negocio y responden `409` o `422` con un código de error que la SPA muestra (por ejemplo, `SEGREGACION_FUNCIONES`). El código definitivo de cada error se fija en [05-api.md](05-api.md).
- Las **bandejas** muestran solo los documentos cuya etapa actual corresponde a un rol y un área del usuario, y que caen dentro del alcance de sus permisos de `TRAMITACION · VER`.

**Correspondencia de las acciones de trámite.** El enum `accion_tramite` tiene acciones que no existen en `accion_permiso`. Mientras no se amplíe ese enum, se usa esta correspondencia:

| `accion_tramite` | Permiso exigido | Comprobaciones adicionales |
| --- | --- | --- |
| `REGISTRAR` | `REGISTRO · CREAR` | BR-05, BR-13 a BR-17 |
| `ENVIAR` | `REGISTRO · CREAR` | Documento en `REGISTRADO` (BR-32) |
| `APROBAR` | `TRAMITACION · APROBAR` | BR-33, BR-36, BR-37, BR-38 |
| `RECHAZAR` | `TRAMITACION · RECHAZAR` | BR-34, BR-36 |
| `DEVOLVER` | `TRAMITACION · DEVOLVER` | BR-35, BR-36 |
| `REENVIAR` | `TRAMITACION · EDITAR` | Documento en `DEVUELTO` y usuario responsable de la etapa de destino (BR-35, BR-36) |
| `ARCHIVAR` | `EXPEDIENTES · EDITAR` | Documento en `FINALIZADO` (BR-40) |
| `ANULAR` | `REGISTRO · ANULAR` | Motivo obligatorio. En `VALOR`, solo un aprobador o un administrador (BR-51) |

Editar los datos de un documento exige `REGISTRO · EDITAR`, que el documento esté en `REGISTRADO` o `DEVUELTO` y que el usuario lo tenga a su cargo (BR-52).

### 4.2 Confidencialidad (BR-62)

La visibilidad de un documento se decide en dos pasos:

1. **Por alcance:** el usuario ve un documento si tiene `VER` en `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` con un alcance que cubre su tipo.
2. **Por confidencialidad:** si `documento.confidencial = true`, además debe cumplir una de estas condiciones:
   - **participa en su flujo:** lo registró (`creado_por`), tiene un `movimiento` sobre él o es responsable de su etapa actual (rol y área);
   - tiene el rol `AUDITOR`;
   - tiene el rol `ADMIN`.

Reglas complementarias:

- Un documento no visible responde **`404`**, no `403`. Así no se revela que existe un número de registro.
- La confidencialidad se aplica en todos los caminos de lectura: detalle, bandejas, búsqueda, expedientes, descarga de PDF y exportaciones.
- En el SIG los documentos confidenciales cuentan en los indicadores agregados (BR-80), pero no se muestran en los listados de detalle a quien no puede verlos.
- `confidencial` toma su valor inicial de `tipo_documento.confidencial_por_defecto`. Cambiarlo exige `REGISTRO · EDITAR` y queda en la bitácora.

## 5. Matriz por defecto de los roles

La migración inicial crea los 7 roles con estos permisos. El administrador puede ajustarlos, y cada cambio queda en la bitácora (BR-63). Convenciones:

- **T** = alcance *todos*. **ADM** = categoría `ADMINISTRATIVO`. **VAL** = categoría `VALOR`. **—** = sin permiso.
- La matriz otorga permisos (verificación 1 de §4.1). Las reglas de rol, área y segregación se aplican aparte.

### 5.1 Documentos

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `REGISTRO · VER` | T | T | T | — | — | T | T |
| `REGISTRO · CREAR` | T | — | — | — | — | — | — |
| `REGISTRO · EDITAR` | T | T | T | — | — | — | — |
| `REGISTRO · ANULAR` | ADM | — | T | — | — | T | — |
| `TRAMITACION · VER` | — | T | T | — | — | — | — |
| `TRAMITACION · EDITAR` | — | T | T | — | — | — | — |
| `TRAMITACION · APROBAR` | — | T | T | — | — | — | — |
| `TRAMITACION · RECHAZAR` | — | T | T | — | — | — | — |
| `TRAMITACION · DEVOLVER` | — | T | T | — | — | — | — |
| `SEGUIMIENTO · VER` | T | T | T | T | T | T | T |
| `SEGUIMIENTO · EXPORTAR` | — | — | T | — | T | — | T |
| `EXPEDIENTES · VER` | T | T | T | T | T | T | T |
| `EXPEDIENTES · CREAR` | T | T | T | — | — | — | — |
| `EXPEDIENTES · EDITAR` | T | T | T | — | — | — | — |
| `EXPEDIENTES · EXPORTAR` | — | — | T | — | T | — | T |

Notas:

- `REGISTRADOR` anula solo documentos administrativos, porque los de valor solo los anula un aprobador o un administrador (BR-51).
- `REVISOR` y `APROBADOR` reciben alcance *todos*, pero en la práctica solo actúan donde una etapa los nombra responsables y pertenecen a su área (BR-36). El administrador puede acotarlos por categoría o tipo.
- `ADMIN` no tramita por defecto: configura el sistema, pero no aprueba documentos. Si una organización lo necesita, debe asignarle además `REVISOR` o `APROBADOR`.

### 5.2 Configuración y seguridad

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `TIPOS_CAMPOS · VER` | — | — | — | — | — | T | T |
| `TIPOS_CAMPOS · CREAR` | — | — | — | — | — | T | — |
| `TIPOS_CAMPOS · EDITAR` | — | — | — | — | — | T | — |
| `TIPOS_CAMPOS · CONFIGURAR` | — | — | — | — | — | T | — |
| `ADMINISTRACION · VER` | — | — | — | — | — | T | T |
| `ADMINISTRACION · CREAR` | — | — | — | — | — | T | — |
| `ADMINISTRACION · EDITAR` | — | — | — | — | — | T | — |
| `ADMINISTRACION · CONFIGURAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · VER` | — | — | — | — | — | T | T |
| `SEGURIDAD · CREAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · EDITAR` | — | — | — | — | — | T | — |
| `SEGURIDAD · CONFIGURAR` | — | — | — | — | — | T | — |

`ADMINISTRACION · CONFIGURAR` cubre la configuración de flujos, etapas y umbrales (BR-30, BR-31, BR-38). `SEGURIDAD · CONFIGURAR` cubre otorgar y revocar permisos de los roles. Los catálogos de solo lectura que necesitan los formularios (tipos activos, subtipos, monedas, terceros, áreas) se entregan a cualquier usuario con `REGISTRO · CREAR` o `REGISTRO · EDITAR`, sin exigir `ADMINISTRACION · VER`.

### 5.3 Control e información gerencial

| Módulo · Acción | REGISTRADOR | REVISOR | APROBADOR | CONSULTA | GERENCIA | ADMIN | AUDITOR |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `AUDITORIA · VER` | — | — | — | — | — | — | T |
| `AUDITORIA · EXPORTAR` | — | — | — | — | — | — | T |
| `SIG · VER` | — | — | — | — | T | — | T |
| `SIG · EXPORTAR` | — | — | — | — | T | — | — |

- `AUDITORIA · VER` cubre la consulta con filtros y la **verificación de integridad** (BR-73). `AUDITORIA · EXPORTAR` cubre la exportación a CSV, que también queda en la bitácora (BR-74).
- Quien configura no audita: `ADMIN` no tiene `AUDITORIA` por defecto, y `AUDITOR` solo tiene permisos de lectura y exportación. Así, los cambios del administrador los revisa otra persona.

### 5.4 Resumen por rol

| Rol | Puede | No puede (por defecto) |
| --- | --- | --- |
| `REGISTRADOR` | Registrar en ambas categorías, enviar a trámite, editar mientras lo tiene a su cargo, anular administrativos | Aprobar, anular documentos de valor |
| `REVISOR` | Ver su bandeja, aprobar, rechazar, devolver y reenviar en sus etapas | Registrar, anular, configurar |
| `APROBADOR` | Lo mismo que el revisor, más anular y exportar el seguimiento de su área | Configurar, ver la bitácora |
| `CONSULTA` | Ver el seguimiento y los expedientes de su alcance | Cualquier acción que cambie datos |
| `GERENCIA` | Ver y exportar los indicadores del SIG y el seguimiento | Tramitar, registrar |
| `ADMIN` | Tipos, campos, catálogos, flujos, usuarios, roles y permisos; anular | Tramitar, auditar la bitácora |
| `AUDITOR` | Consultar, verificar y exportar la bitácora; leer todo lo demás | Cualquier acción que cambie datos |

## 6. Implementación en la API

### 6.1 Middleware `requierePermiso`

La cadena de middleware de `/api/v1` es: `secureHeaders` → `csrf` → `sesion` (Better Auth) → `contextoAuditoria` → ruta con `requierePermiso` → validación Zod → caso de uso.

```ts
// apps/api/src/presentacion/middleware/rbac.ts
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import type { Modulo, AccionPermiso, CategoriaDocumento } from '@sgd/shared';

/** Alcance de la operación. `null` significa «cualquier alcance»: se filtra después (§6.2). */
export type Alcance = { categoria: CategoriaDocumento; tipoDocumentoId?: string } | null;
export type AlcanceResolver = (c: Context<Env>) => Promise<Alcance>;

export const sinAlcance: AlcanceResolver = async () => null;

export const requierePermiso = (
  modulo: Modulo,
  accion: AccionPermiso,
  alcanceResolver: AlcanceResolver = sinAlcance,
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

La comprobación es una función pura del dominio, que se prueba sin base de datos:

```ts
// apps/api/src/dominio/seguridad/permisos-efectivos.ts
permite(modulo: Modulo, accion: AccionPermiso, alcance: Alcance): boolean {
  return this.permisos.some((p) =>
    p.modulo === modulo && p.accion === accion && (
      alcance === null ||                                                   // cualquier alcance
      (p.categoria === null && p.tipoDocumentoId === null) ||               // todos
      (p.tipoDocumentoId !== null && p.tipoDocumentoId === alcance.tipoDocumentoId) || // tipo
      (p.tipoDocumentoId === null && p.categoria === alcance.categoria)     // categoría
    ));
}
```

**Resolvers de alcance** disponibles:

| Resolver | Uso | De dónde sale el alcance |
| --- | --- | --- |
| `sinAlcance` | Listados, bandejas, búsquedas y módulos sin documentos | Ninguno: se filtra la consulta |
| `alcanceDeCategoria('categoria')` | Rutas separadas por menú (`/administrativos`, `/valor`) | Parámetro de ruta |
| `alcanceDeTipoEnCuerpo()` | Registrar un documento | `tipo_documento_id` del cuerpo, que se valida y se busca para obtener su categoría |
| `alcanceDeDocumento('id')` | Ver, editar, tramitar o anular un documento | Tipo y categoría del documento. Si no existe **o no es visible** (§4.2), responde `404` |

Ejemplo de uso:

```ts
documentos.post(
  '/:id/acciones/aprobar',
  requierePermiso('TRAMITACION', 'APROBAR', alcanceDeDocumento('id')),
  zValidator('json', aprobarEtapaSchema),
  async (c) => c.json(await aprobarEtapa.ejecutar({ ...c.req.valid('json'), documentoId: c.req.param('id'), actor: c.get('usuario') })),
);
```

Una prueba automática recorre las rutas registradas en Hono y **falla si alguna ruta de `/api/v1` no declara `requierePermiso`**, salvo una lista explícita de excepciones (`/me`, `/me/permisos`, cambio de contraseña).

### 6.2 Filtrado de consultas por alcance

Las rutas de listado usan `sinAlcance`, de modo que el middleware solo comprueba que exista el permiso con algún alcance. Después, el repositorio recibe los permisos efectivos y construye un predicado SQL con Drizzle:

```ts
// apps/api/src/infraestructura/db/filtros/alcance.ts
export function filtroAlcance(p: PermisosEfectivos, modulo: Modulo, usuarioId: string): SQL {
  const a = p.alcances(modulo, 'VER');                // { todos, categorias[], tipos[] }
  const porAlcance = a.todos
    ? sql`true`
    : or(
        a.categorias.length ? inArray(documento.categoria, a.categorias) : undefined,
        a.tipos.length ? inArray(documento.tipoDocumentoId, a.tipos) : undefined,
      ) ?? sql`false`;

  const porConfidencialidad = p.veConfidenciales()    // roles AUDITOR o ADMIN
    ? sql`true`
    : or(eq(documento.confidencial, false), participaEnFlujo(usuarioId)); // §4.2

  return and(porAlcance, porConfidencialidad)!;
}
```

- `participaEnFlujo` es un `EXISTS` sobre `movimiento`, más las condiciones `documento.creado_por = usuarioId` y «responsable de la etapa actual».
- El mismo filtro se aplica a la búsqueda de expedientes, al seguimiento, a la descarga de PDF y a las exportaciones a CSV. Los indicadores del SIG se filtran con los alcances de `SIG · VER`.
- El filtro se aplica en SQL, **antes** de paginar, para que los totales y las páginas sean correctos.

### 6.3 Caché de permisos por sesión e invalidación

Calcular los permisos efectivos requiere unir `usuario_rol`, `rol` y `permiso`. Para no repetirlo en cada petición:

- Se guarda en memoria del proceso `api` un `Map<sesionId, { usuarioId, version, permisos, expiraEn }>`. Incluye los códigos de rol y el `area_id`, que también usan las verificaciones de §4.1.
- La entrada se crea en la primera petición de la sesión y dura **como máximo 5 minutos** (TTL de seguridad).
- Hay un **número de versión de permisos** por usuario. Si la versión de la entrada es menor que la actual, se recalcula.

| Evento | Qué se invalida |
| --- | --- |
| Otorgar o revocar un permiso de un rol | Todos los usuarios con ese rol |
| Activar o desactivar un rol | Todos los usuarios con ese rol |
| Asignar o quitar un rol a un usuario | Ese usuario |
| Cambiar el área de un usuario | Ese usuario |
| Desactivar o bloquear un usuario | Ese usuario. Además se revocan sus sesiones en `session` |
| Cerrar sesión | La entrada de esa sesión |

- La invalidación se hace **después del commit** de la transacción que cambió los permisos, para no dejar la caché con datos que luego se deshacen.
- El MVP corre un solo contenedor `api`, así que la caché local basta. Si se escala a varias réplicas, la invalidación se propaga con `LISTEN/NOTIFY` de PostgreSQL. El TTL de 5 minutos acota el riesgo si una notificación se pierde.
- La SPA se entera del cambio porque la siguiente respuesta `403` invalida la consulta `['me', 'permisos']` (§7).

## 7. Reflejo en la SPA

La SPA consulta `GET /api/v1/me/permisos` al iniciar sesión y lo guarda con TanStack Query (`queryKey: ['me', 'permisos']`). La respuesta incluye los roles, el área y los permisos efectivos con su alcance.

| Elemento de la UI | Se muestra si el usuario tiene… |
| --- | --- |
| Menú **Administrativos** | Algún permiso de `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO` o `EXPEDIENTES` cuyo alcance sea *todos*, `ADMINISTRATIVO` o un tipo de esa categoría |
| Menú **De valor** | Lo mismo con `VALOR` o un tipo de esa categoría |
| Botón **Registrar** | `REGISTRO · CREAR` sobre la categoría del menú. El selector de tipo ofrece solo los tipos cubiertos |
| Botones **Aprobar / Rechazar / Devolver / Reenviar** | La lista `accionesDisponibles` que la API calcula para cada documento (§4.1: permiso, rol y área, segregación y estado) |
| Botón **Anular** | Está en `accionesDisponibles` (BR-51) |
| Menús Tipos y campos, Administración, Seguridad, Auditoría, SIG | `VER` en el módulo correspondiente |
| Botones **Exportar** | `EXPORTAR` en el módulo |

- Un componente `<Puede modulo="REGISTRO" accion="CREAR" categoria="VALOR">` y un hook `usePermiso()` envuelven esta lógica. Las rutas protegidas redirigen a una página «Sin acceso» si el usuario no tiene permiso.
- Los botones de tramitación no se calculan en el cliente: la API devuelve `accionesDisponibles` porque solo el servidor conoce los `movimiento` necesarios para aplicar BR-37.
- Ante un `401`, la SPA lleva al login. Ante un `403`, muestra el mensaje e invalida `['me', 'permisos']`.

> **La UI no sustituye la verificación del servidor.** Ocultar un menú o un botón es una ayuda de usabilidad, no un control de seguridad. Cualquier petición se puede enviar sin pasar por la SPA, así que la API vuelve a verificar la sesión, el permiso, el alcance y las reglas de negocio en **cada** petición.

## 8. Controles de seguridad

### 8.1 CSRF

- La cookie de sesión es `SameSite=Lax`, lo que ya impide que otro sitio la envíe en un `POST`.
- El middleware `csrf()` de Hono rechaza las peticiones que cambian estado (`POST`, `PUT`, `PATCH`, `DELETE`) cuyo `Origin` no coincide con el de la aplicación. Better Auth hace la misma comprobación en sus rutas (`trustedOrigins`).
- Las peticiones `GET` nunca cambian estado.
- La API sirve la SPA desde el mismo origen, así que no se habilita CORS.

### 8.2 Validación con Zod

- Todo cuerpo, parámetro de ruta y *query string* se valida con un esquema Zod de `packages/shared` antes de llegar al caso de uso. Los esquemas usan `.strict()` para rechazar campos desconocidos y evitar la asignación masiva (por ejemplo, enviar `estado` o `creado_por` en el cuerpo).
- Los campos adicionales (`datos_extra`) se validan con un esquema Zod generado a partir de `campo_definicion` ([04-modelo-de-datos.md §4](04-modelo-de-datos.md)).
- Las variables de entorno también se validan con Zod al arrancar. Si falta alguna, la API no inicia.
- Drizzle usa consultas parametrizadas. Las búsquedas de texto usan `plainto_tsquery` y nunca concatenan texto del usuario en SQL.

### 8.3 PDF: tamaño y tipo

| Control | Detalle |
| --- | --- |
| Tamaño | `bodyLimit` de Hono en las rutas de carga, con el máximo configurable (20 MB por defecto, BR-06). Se corta la lectura al superarlo y se responde `413` |
| Tipo declarado | El `Content-Type` de la parte debe ser `application/pdf` (BR-06) |
| Tipo real | Los primeros bytes deben ser la firma `%PDF-`. No se confía en la extensión ni en el tipo que envía el navegador |
| Nombre y ruta | El nombre original se guarda solo como dato. El archivo se escribe en `AAAA/MM/<documento_id>/v<n>.pdf`, una ruta que genera el servidor, lo que impide el *path traversal* |
| Integridad | Se calcula el SHA-256 al guardar (BR-06) y se revisa en la verificación de integridad (BR-73) |
| Descarga | Pasa por la API con `requierePermiso('REGISTRO', 'VER', alcanceDeDocumento('id'))` y la regla de confidencialidad. Se responde con `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`. El volumen de PDF nunca se publica como estático |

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
| `bitacora`, `movimiento` | ✔ | ✔ | — | — |
| `documento`, `adjunto`, `usuario`, catálogos, flujos, `rol`, `permiso` | ✔ | ✔ | ✔ | — |
| `usuario_rol`, `documento_expediente` | ✔ | ✔ | ✔ | ✔ |
| `session`, `verification` (Better Auth) | ✔ | ✔ | ✔ | ✔ |
| `user`, `account` (Better Auth) | ✔ | ✔ | ✔ | — |

- Sin `UPDATE` ni `DELETE` en `bitacora` y `movimiento` (BR-39, BR-71), y sin `DELETE` en documentos y adjuntos (BR-50). Tampoco se otorga `TRUNCATE`.
- Como defensa adicional, un *trigger* en `bitacora` rechaza cualquier `UPDATE` o `DELETE`, aunque lo intente el dueño ([04-modelo-de-datos.md §5](04-modelo-de-datos.md)).
- Revocar `permiso` se hace borrando la fila: es una configuración, no un dato de negocio, y la bitácora conserva el antes (BR-63). Si se prefiere no borrar, `permiso` necesita una columna `activo` (ver la nota del final).
- El puerto de PostgreSQL no se publica fuera de la red interna de Docker Compose.

### 8.8 Auditoría de los cambios de permisos (BR-63)

Cada cambio de seguridad se registra en la bitácora, en la misma transacción que el cambio (BR-70), con los valores antes y después:

| Acción en bitácora | Entidad | Cuándo |
| --- | --- | --- |
| `usuario.crear`, `usuario.editar`, `usuario.desactivar` | `usuario` | Alta, cambio de área o cargo, baja |
| `usuario.bloquear`, `usuario.desbloquear` | `usuario` | §2.6 |
| `usuario.restablecer_contrasena` | `usuario` | El administrador genera una contraseña temporal (sin guardar la contraseña) |
| `usuario_rol.asignar`, `usuario_rol.quitar` | `usuario_rol` | Cambio de roles de un usuario |
| `rol.crear`, `rol.editar`, `rol.desactivar` | `rol` | Roles personalizados |
| `permiso.otorgar`, `permiso.revocar` | `permiso` | Cambio en la matriz |
| `sesion.revocar` | `session` | Revocación manual por el administrador |

- El administrador **no puede quitarse a sí mismo** el último permiso `SEGURIDAD · CONFIGURAR`, y el sistema impide desactivar al **último** usuario activo con el rol `ADMIN`.
- El auditor revisa estos eventos con el filtro `entidad IN (usuario, usuario_rol, rol, permiso)` y puede exportarlos (BR-74).

## 9. Amenazas principales y mitigación

| # | Amenaza | Ejemplo | Mitigación |
| --- | --- | --- | --- |
| 1 | Fuerza bruta o *credential stuffing* | Probar miles de contraseñas contra el login | Rate limiting por IP (§8.4), bloqueo por cuenta (§2.6), contraseñas de 12+ caracteres y lista de contraseñas comunes (§2.4) |
| 2 | Enumeración de cuentas | Distinguir «usuario no existe» de «contraseña incorrecta» | Mismo mensaje y tiempo de respuesta similar para todos los fallos (§2.6) |
| 3 | Robo de sesión | XSS que lee la cookie | Cookie `HttpOnly` + `Secure`, CSP estricta (§8.5), React escapa el contenido por defecto |
| 4 | CSRF | Otro sitio envía `POST /acciones/aprobar` con la cookie del usuario | `SameSite=Lax`, verificación de `Origin` (§8.1), `GET` sin efectos |
| 5 | Escalada horizontal (IDOR) | Cambiar el `id` en la URL para ver un documento de otro tipo o confidencial | `alcanceDeDocumento` + regla de confidencialidad en cada ruta, `404` para documentos no visibles (§4.2, §6.1) |
| 6 | Escalada vertical | Llamar a la API de permisos sin ser administrador | `requierePermiso('SEGURIDAD', …)`, prueba que exige `requierePermiso` en todas las rutas (§6.1), denegado por defecto (BR-61) |
| 7 | Saltarse la UI | Enviar la acción de aprobar aunque el botón esté oculto | El servidor verifica permiso, rol, área y segregación en cada petición (§4.1, §7) |
| 8 | Fraude por una sola persona | Registrar una orden de compra y aprobarla uno mismo | Segregación de funciones (BR-37), etapa adicional por umbral (BR-38), bitácora (BR-70) |
| 9 | Abuso del administrador | Otorgarse permisos de tramitación para aprobar un pago | Cada cambio de permisos queda en la bitácora (BR-63) y lo revisa el `AUDITOR`, que no depende del administrador (§5.3, §8.8) |
| 10 | Alteración de la bitácora | Borrar el rastro de una aprobación directamente en la base de datos | Sin `UPDATE`/`DELETE` para `sgd_app`, *trigger* (§8.7), hash encadenado y verificación de integridad (BR-71 a BR-73) |
| 11 | Archivo malicioso o reemplazado | Subir un ejecutable como `.pdf` o cambiar un PDF en el volumen | Firma `%PDF-`, límite de tamaño, ruta generada por el servidor, descarga como `attachment` con `nosniff`, SHA-256 verificado (§8.3) |
| 12 | Inyección | SQL en el buscador o campos inesperados en el cuerpo | Consultas parametrizadas de Drizzle, Zod `.strict()` (§8.2) |
| 13 | Permisos obsoletos | Un usuario sigue aprobando después de que le quitaron el rol | Invalidación de la caché después del commit, TTL de 5 minutos, revocación de sesiones al desactivar (§6.3) |
| 14 | Filtración de secretos | `BETTER_AUTH_SECRET` en el repositorio o en los logs | Variables de entorno, `.env` fuera de git, validación al arrancar, logs sin secretos (§8.6) |
| 15 | Denegación de servicio | Subir muchos PDF grandes o pedir exportaciones masivas | `bodyLimit`, rate limiting de exportaciones, paginación obligatoria en los listados (§8.3, §8.4) |

## 10. Notas abiertas

Estos puntos dependen de decisiones que todavía no están en las reglas de negocio ni en el modelo de datos. Este documento usa la solución provisional indicada en cada sección hasta que se resuelvan:

- `accion_permiso` no tiene acciones para `ENVIAR`, `REENVIAR`, `ARCHIVAR` ni para verificar la bitácora. Se usa la correspondencia de §4.1 y §5.3.
- El modelo de datos no tiene dónde guardar el contador de intentos fallidos ni el estado de bloqueo (§2.6).
- No está definido qué significa exactamente «participar en el flujo» (BR-62) ni «tener el documento a su cargo» (BR-52). Se usa la definición de §4.2.
- No está definido con qué permiso un registrador crea un tercero desde el registro (BR-17). Por defecto, solo el administrador lo hace con `ADMINISTRACION · CREAR`.
