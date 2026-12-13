# Diseño: RBAC, roles y permisos (issue #16)

## Intención
Que el servidor decida siempre, con una sola regla (denegado por defecto), qué puede hacer cada usuario, y que el administrador pueda ver y ajustar esos permisos sin tocar código. Todo lo que venga después (catálogos, registro, tramitación, auditoría) se protege con el middleware de este issue.

## Objetivos
- Tablas `rol`, `permiso` y `usuario_rol` (docs/04 §3.4) con los 7 roles y su matriz por defecto (docs/06 §5) creados por migración.
- Función pura de dominio `permite()` y middleware `requierePermiso` / `soloSesion` (docs/06 §3, §6.1), con permisos calculados **en cada petición**, sin caché.
- API de seguridad: roles, permisos de un rol, catálogo de combinaciones válidas, asignación de roles a un usuario y un listado mínimo de usuarios (docs/05 §5.13).
- `GET /sesion` entrega `roles` y `permisos` efectivos (docs/05 §5.1).
- Cada cambio de seguridad queda en la bitácora, en la misma transacción (BR-63, BR-70).
- Pantalla de Seguridad en la SPA: roles, matriz de permisos por rol y asignación de roles; hook `usePermiso` y componente `<Puede>` (docs/06 §7).
- Prueba automática que falla si una ruta de `/api/v1` no declara `requierePermiso`, `soloSesion` ni `publica` (docs/06 §6.1).

## No objetivos
- Caché de permisos y su invalidación (docs/06 §6.3 pasa a «optimización futura»).
- `filtroAlcance` (§6.2), `alcanceDeDocumento`, `alcanceDeTipoEnCuerpo`, `alcanceDeTipoEnRuta`, `accionesDisponibles` y la confidencialidad (BR-62): dependen de `documento`, `tipo_documento` y `movimiento` (#18, #19, #22).
- Alta, edición, baja y desbloqueo de usuarios, oficinas y jefaturas (#17). `esJefeDe[]` y `area` siguen vacíos en `GET /sesion`.
- Permisos por tipo de documento (alcance `tipo_documento_id`): la columna existe, pero la API la rechaza hasta #18.

## Anti-objetivos
- Cualquier decisión que mire el nombre o el código de un rol (BR-60).
- Un permiso que se borre físicamente, o una ruta `DELETE` (BR-50).
- Un cambio de seguridad sin su evento de bitácora, o un evento sin su cambio.
- Dejar el sistema sin ningún usuario activo que pueda configurar la seguridad.

## Restricciones
Stack de ADR-001; docs/03 BR-50, BR-60, BR-61, BR-63, BR-65, BR-70; docs/04 §3.4; docs/05 §1.2, §5.1, §5.13; docs/06 §3, §5, §6.1, §7, §8.7, §8.8; el repositorio sigue la arquitectura por capas del código existente (dominio, aplicación, infraestructura, presentación) y las unidades de trabajo no se anidan.

## Enfoques considerados
| Enfoque | A favor | En contra |
| --- | --- | --- |
| **A. Sin caché, una consulta por petición** (elegido por el product owner) | Correcto por construcción: un cambio vale en la petición siguiente; sin invalidación; menos código | Una consulta más por petición |
| B. Caché en memoria por sesión con TTL de 5 min y versión (docs/06 §6.3) | Evita la consulta | Invalidación tras commit en cada mutación; un olvido deja permisos viejos; difícil de probar |
| C. Caché solo con versión por usuario | Término medio | Complica más de lo que ahorra |

Decisión sobre la asignación de roles (elegida por el product owner): #16 incluye el endpoint y una pantalla mínima; #17 solo gestiona los datos del usuario.

## Diseño

### Datos
- Enums `modulo`, `accion_permiso`, `categoria_documento` (`ADMINISTRATIVO`, `VALOR`) y `alcance_oficina` (`TODAS`, `PROPIA`), con los valores de docs/06 §3.1.
- `rol` (`id`, `codigo` único, `nombre`, `activo`), `usuario_rol` (PK `(usuario_id, rol_id)`, `activo`) y `permiso` (columnas y `CHECK` de docs/04, `UNIQUE NULLS NOT DISTINCT`), todas con las columnas de auditoría de `usuario`. `permiso.tipo_documento_id` y `usuario.area_id` quedan sin clave foránea (se añaden en #18 y #17).
- `sgd_app` recibe `SELECT`, `INSERT` y `UPDATE` sobre las tres tablas y **nada de `DELETE`** (docs/06 §8.7).
- La migración inserta los 7 roles y la matriz de docs/06 §5.1 a §5.3 como filas literales. Una prueba compara esas filas con la matriz del documento y comprueba que cada fila cumple las combinaciones válidas.

### Dominio (`apps/api/src/dominio/seguridad`)
- `permite(modulo, accion, alcance)` sobre `PermisosEfectivos`, exactamente como en docs/06 §6.1 (alcance `cualquiera`, `todos` o `documento`; `PROPIA` cubre solo si `esDeLaOficina`). Los permisos efectivos son la unión de los permisos activos de roles activos con asignación activa (§3.4); si un mismo permiso llega con `PROPIA` y `TODAS`, gana `TODAS`.
- Las combinaciones válidas (módulo, acciones, alcances admitidos, alcance de oficina) viven en `packages/shared`; las usan la validación de `PUT /roles/:id/permisos`, `GET /permisos/catalogo` y la pantalla.

### Aplicación
- Puerto `RepositorioPermisos.efectivosDe(usuarioId)`: una consulta con `usuario_rol`, `rol` y `permiso`.
- Casos de uso `CrearRol`, `EditarRol`, `ReemplazarPermisosDeRol`, `ReemplazarRolesDeUsuario`, `ListarRoles`, `ListarPermisosDeRol`, `ListarUsuarios` (mínimo). Cada mutación corre en **una** `UnidadDeTrabajo` y llama a `Bitacora.registrar` al final, un evento por diferencia (`rol.crear|editar|desactivar|activar`, `permiso.otorgar|editar|revocar`, `usuario_rol.asignar|quitar`), con `antes` y `despues`.
- Salvaguarda del último administrador (docs/06 §8.8): se rechaza con `422 REGLA_NEGOCIO` (`BR-63`) cualquier cambio tras el cual no quede ningún usuario **activo** con `SEGURIDAD · CONFIGURAR` de alcance *todos* y `TODAS`. Aplica a `PUT /roles/:id/permisos`, `PATCH /roles/:id` (desactivar) y `PUT /usuarios/:id/roles`. Para que dos cambios simultáneos no la burlen, cada mutación de seguridad toma primero un `pg_advisory_xact_lock` propio de seguridad, antes de leer y comprobar.
- Reglas de `ReemplazarPermisosDeRol`: `categoria` y `tipoDocumentoId` a la vez o una combinación no válida → `422 REGLA_NEGOCIO` (`BR-60`); `tipoDocumentoId` presente → `422` hasta #18; un permiso que ya existe inactivo se reactiva; uno que cambia solo de `alcanceOficina` se actualiza; uno quitado se desactiva.

### Presentación
- `requierePermiso(modulo, accion, resolver = alcanceTodos)`: sin usuario → `401`; sin permiso → `403 SIN_PERMISO`. Pone los permisos efectivos en el contexto. `soloSesion()` y `publica()` marcan las demás rutas (`publica` para `salud` y `auth`, que no pasan por `sesion`).
- Resolvers de este issue: `sinAlcance`, `alcanceTodos`, `alcanceDeCategoria`, `alcanceFijo`. Los demás llegan con los issues que los necesitan.
- Rutas de docs/05 §5.13 más `GET /usuarios` mínimo (`id`, `nombreCompleto`, `cargo`, `activo`, `rolIds`; sin paginación ni filtros hasta #17). `GET /sesion` pasa a devolver `roles` y `permisos`.

### SPA
- Página **Seguridad** (visible con `SEGURIDAD · VER`): lista de roles (crear y activar o desactivar con `EDITAR`), editor de la matriz de permisos del rol (módulo × acción, alcance *todos* o categoría, alcance de oficina `TODAS` o `PROPIA`, solo las combinaciones del catálogo, con el aviso de permisos redundantes de §3.3) y asignación de roles a un usuario elegido de la lista. Edición solo con `SEGURIDAD · CONFIGURAR`. El alcance por tipo no se ofrece hasta #18.
- `usePermiso()` y `<Puede>` leen `['sesion']`; las rutas protegidas llevan a «Sin acceso»; un `403` invalida `['sesion']` (docs/06 §7).

### Documentación
Se actualizan docs/06 (§6.3 sin caché, versión, decisiones), docs/05 (`/sesion`, `GET /usuarios` mínimo, rechazo de `tipoDocumentoId` hasta #18) y docs/09 y docs/10 si cambian criterios o pruebas.

## Pruebas
- Unitarias de `permite()`: alcance de tipo, categoría y *todos*; `PROPIA` con y sin `esDeLaOficina`; unión de roles con `TODAS` sobre `PROPIA`; rol, asignación o permiso inactivos; sin roles.
- Integración con PostgreSQL: matriz sembrada igual a docs/06 §5; mutaciones auditadas en la misma transacción y revertidas juntas si falla el evento; sin `DELETE` para `sgd_app`; salvaguarda del último administrador, incluida una carrera de dos cambios; `403` sin permiso y `401` sin sesión.
- Prueba de cobertura de rutas (`requierePermiso`, `soloSesion` o `publica`).
- SPA: `<Puede>`, `usePermiso` y la pantalla con sus estados de solo lectura.
- E2E: el administrador del seed entra, crea un rol, le da un permiso, se lo asigna a otro usuario y ese usuario obtiene `403` antes y acceso después.

## Decisión del product owner: administrador del seed
El *seed* asigna `ADMIN` al crear al primer administrador (con su evento `usuario_rol.asignar`, en la misma transacción). Además, en cada arranque, si ningún usuario activo tiene `SEGURIDAD · CONFIGURAR` (*todos*, `TODAS`), asigna `ADMIN` al usuario de `ADMIN_EMAIL` si existe. Si queda otro administrador, no vuelve a darle el rol a quien se lo quitó. Se actualiza docs/06 §2.3.

## Decisiones del autor del diseño (a revisar)
- **Salvaguarda del último administrador:** regla de «no empeorar». Se rechaza un cambio solo si antes existía al menos un usuario activo con `SEGURIDAD · CONFIGURAR` (*todos*, `TODAS`) y después no. Si ya no había ninguno, los cambios que lo arreglan sí se permiten. Cuenta cualquier usuario `activo = true` con ese permiso por cualquier vía, incluido el actor, y un bloqueo temporal por intentos fallidos no lo descuenta.
- **Roles sembrados:** los 7 son editables y desactivables como los personalizados (docs/06 §5: «el administrador puede ajustarlos»). `codigo` es inmutable y cumple `^[A-Z][A-Z0-9_]{1,29}$`.
- **Validaciones de la API:** `rolIds` o `permisos` con elementos repetidos, o un rol inexistente o inactivo en `rolIds` → `422 VALIDACION`. Un rol o usuario inexistente en la ruta → `404`. Un `PUT` cuyo resultado es idéntico al estado actual responde `200` sin eventos. No se puede asignar un rol inactivo.
- **Bloqueo:** una sola clave de `pg_advisory_xact_lock` para todas las mutaciones de seguridad.
- **`PROPIA` en el cliente:** `GET /sesion` devuelve los permisos tal cual, con `alcanceOficina`. `<Puede>` es solo una ayuda de interfaz: muestra el elemento si existe un permiso de ese módulo y acción, sin evaluar la oficina (la API decide).
- **Formas de respuesta:** `GET /roles/:id/permisos` devuelve la lista de `{ modulo, accion, categoria, tipoDocumentoId, alcanceOficina, activo }`; `GET /permisos/catalogo` devuelve los enums y, por módulo, las acciones con sus alcances y alcances de oficina admitidos.

## Lo que queda al constructor
Estructura de archivos y nombres internos, forma exacta de la consulta de permisos efectivos, códigos de los eventos de error de la SPA, diseño visual de la pantalla dentro del sistema de componentes existente, y el orden de las tareas del plan.
