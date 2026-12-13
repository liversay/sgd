# Núcleo de la bitácora — Plan de implementación (issue #34)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Bitácora de solo inserción con cadena de hash, escrita en la misma transacción que el cambio, con los primeros eventos de seguridad.

**Architecture:** El contenido canónico y el hash son funciones puras de dominio. La aplicación define los puertos `UnidadDeTrabajo` y `Bitacora`; la infraestructura los implementa sobre una conexión propia de `pg`. La autenticación (hooks de Better Auth, rutas, *seed*) usa esos puertos.

**Tech Stack:** Drizzle 0.45 + `pg` 8, PostgreSQL 16, Better Auth 1.7.30, Hono 5, Vitest 5 + Testcontainers.

**Spec:** `docs/superpowers/specs/2026-12-10-nucleo-bitacora-design.md` (autoridad; léelo completo). También docs/04 §3.5 y §5; docs/06 §2.6, §8.7, §8.8; docs/09 CA-BIT-01 a 03, CA-AUT-07, CA-INF-02.

## Global Constraints

- TDD con la prueba vista fallar; títulos con `BR-xx`, `CA-xx` o `TEC:`; TypeScript estricto y ESM; dominio y aplicación no importan Hono, Drizzle, `pg` ni Better Auth; commits Conventional Commits en español con `Refs #34`, **sin líneas de atribución**; sin push ni merge; no salir del worktree.
- Columnas de `bitacora` exactamente las de docs/04 §3.5. Sin clave foránea en `usuario_id` ni `documento_id`.
- `sgd_app`: `SELECT`, `INSERT` en `bitacora` y `USAGE` en su secuencia; nada más. *Triggers* rechazan `UPDATE`, `DELETE` y `TRUNCATE` (este `FOR EACH STATEMENT`) también al dueño.
- `hash = SHA-256(hash_anterior ‖ JSON canónico)` en hexadecimal; primer `hash_anterior` = 64 ceros; claves ordenadas en todos los niveles; campos `ocurrido_en` (ISO 8601 UTC con milisegundos), `usuario_id`, `accion`, `entidad`, `entidad_id`, `documento_id`, `antes`, `despues`, `ip`, `user_agent`; sin `id`.
- `pg_advisory_xact_lock` antes de leer el último hash; aislamiento READ COMMITTED; `registrar` al final de la transacción.
- `statement_timeout` 2000 ms, `lock_timeout` 2000 ms, `idle_in_transaction_session_timeout` 3000 ms en las conexiones de la API y del *seed*, no en las migraciones.
- Nunca contraseñas, tokens, cookies ni hashes de contraseña en `antes`, `despues` o en logs; el log de intentos fallidos no lleva correo.
- Acciones: `usuario.bloquear`, `usuario.desbloquear`, `usuario.crear`, `sesion.iniciar`, `sesion.cerrar`. `entidad` `usuario` o `session`; `entidad_id` nunca es el token.

## Review Focus

- Valores que PostgreSQL transforma al guardar (IPv6, `jsonb`, fechas): la cadena recalculada desde las filas debe coincidir (Tarea 2).
- `X-Forwarded-For` o `User-Agent` basura o enormes no pueden impedir iniciar sesión (Tareas 1 y 3).
- Base colgada o candado ocupado: la petición falla a tiempo y la conexión no vuelve rota al *pool* (Tarea 2).
- Intentos en paralelo que bloquean y desbloquean: un solo `usuario.bloquear` por bloqueo (Tarea 3).
- Registro que falla en inicio, cierre y *seed*: sin sesión huérfana, sin usuario a medias, cierre efectivo (Tareas 3 y 4).

---

### Task 1: Evento, contenido canónico y hash (dominio y puertos)

**Files:** Create `apps/api/src/dominio/bitacora/{evento.ts,cadena.ts}`, `apps/api/src/aplicacion/bitacora/puertos.ts`, `apps/api/test/falsos/bitacora-en-memoria.ts`; Test junto a cada archivo.

**Interfaces — Produces:**

- `type EventoNuevo = { usuarioId: string | null; accion: string; entidad: string; entidadId: string; documentoId?: string | null; antes?: Json | null; despues?: Json | null }`
- `type ContextoAuditoria = { ip: string | null; userAgent: string | null; requestId: string | null }`
- `type EventoSellable = { ocurridoEn: Date; usuarioId: string | null; accion: string; entidad: string; entidadId: string; documentoId: string | null; antes: Json | null; despues: Json | null; ip: string | null; userAgent: string | null }`
- `HASH_INICIAL` (64 ceros), `contenidoCanonico(e: EventoSellable): string`, `calcularHash(hashAnterior: string, e: EventoSellable): string`, `normalizarIp(ip: string | null): string | null` (forma canónica; inválida → `null`; sin puerto ni zona), `recortarUserAgent(ua: string | null): string | null` (255).
- `interface Transaccion` (opaca, con marca de tipo); `interface UnidadDeTrabajo { ejecutar<T>(trabajo: (tx: Transaccion) => Promise<T>): Promise<T> }`; `interface Bitacora { registrar(tx: Transaccion, evento: EventoNuevo, contexto: ContextoAuditoria): Promise<void> }`.

- [ ] Pruebas: `BR-72:` el JSON canónico ordena claves anidadas y es estable ante distinto orden de inserción; fecha con milisegundos; `calcularHash` coincide con un vector fijo calculado con `node:crypto` en la prueba; cambiar cualquier campo cambia el hash; IPv6 en mayúsculas/expandida → canónica; `1.2.3.4:80`, `fe80::1%eth0`, `abc` → sin puerto/zona o `null`; UA de 1000 → 255.
- [ ] Ver fallar, implementar, `pnpm test && pnpm typecheck && pnpm lint`.
- [ ] Commit `feat(api): agrega el contenido canónico y el hash de la bitácora`.

### Task 2: Tabla, repositorio y unidad de trabajo

**Files:** Create migración `0002_bitacora` en `apps/api/drizzle/`, `apps/api/src/infraestructura/db/{unidad-de-trabajo.ts,bitacora-pg.ts}`; Modify `esquema.ts`, `conexion.ts`; Test `apps/api/test/integracion/{bitacora.int.test.ts,unidad-de-trabajo.int.test.ts}`.

**Interfaces — Consumes:** Tarea 1. **Produces:** `crearUnidadDeTrabajo(pool: pg.Pool): UnidadDeTrabajo` (maneja `connect`/`BEGIN ISOLATION LEVEL READ COMMITTED`/`COMMIT`/`ROLLBACK`/`release(error)`; el error original se propaga); `ejecutorDe(tx: Transaccion)` que devuelve el cliente Drizzle de esa transacción (para los repositorios); `crearBitacoraPg(reloj: Reloj): Bitacora` (normaliza, candado, lee el último hash, inserta). `crearConexion` expone el pool y aplica los tres límites.

- [ ] Pruebas: `CA-BIT-02:` `UPDATE` y `DELETE` como `sgd_app` fallan; `BR-71:` también como dueño (trigger), y `TRUNCATE`; `sgd_app` inserta. `CA-BIT-03:` 3 eventos encadenados desde 64 ceros y cada hash recalculado **desde las filas leídas** (con IPv6, `antes`/`despues` anidados y UA largo); 50 registros en paralelo sin `hash_anterior` repetido y cadena íntegra. `BR-70:` un cambio más un evento se confirman juntos; si `registrar` falla (o el trabajo lanza), no queda ninguno. `TEC:` con la fila del candado tomada por otra conexión, `ejecutar` falla antes de 2,5 s y la siguiente operación del pool funciona; una conexión cortada a mitad no vuelve al pool.
- [ ] Ver fallar, implementar (GRANT y triggers escritos a mano en la migración), `pnpm test && pnpm test:int && pnpm typecheck && pnpm lint && pnpm build`.
- [ ] Commit `feat(api): agrega la bitácora de solo inserción y la unidad de trabajo`.

### Task 3: Bloqueo, desbloqueo e inicio de sesión en la bitácora

**Files:** Modify `aplicacion/autenticacion/{inicio-sesion.ts,puertos.ts}`, `infraestructura/auth/{hooks-bloqueo.ts,repositorio-usuarios.ts,crear-auth.ts}`, `presentacion/rutas/auth.ts`, `main.ts`; Test `inicio-sesion.test.ts`, `apps/api/test/integracion/bitacora-inicio.int.test.ts`.

**Interfaces — Consumes:** Tareas 1 y 2. **Produces:** `reservarIntento` y `registrarInicioCorrecto` reciben `ContextoAuditoria` y escriben dentro de `UnidadDeTrabajo`; `guardarEstado` acepta la `Transaccion`; `registrarInicioCorrecto(..., sesion: { id: string; usuarioId: string })` hace reinicio + `usuario.desbloquear` (si había bloqueo vigente) + `sesion.iniciar` en una transacción.

Reglas (Spec, «Eventos»): `usuario.bloquear` (actor sistema, `antes`/`despues` con `intentos_fallidos` y `bloqueado_hasta`) en la misma transacción que la reserva que bloquea; `usuario.desbloquear` (sistema) al primer intento tras vencer el bloqueo y cuando un acierto levanta un bloqueo vigente; si la transacción del acierto falla, se borra la sesión nueva, no se entrega cookie y la respuesta es `500 ERROR_INTERNO`.

- [ ] Pruebas: `CA-AUT-07:` los tres escenarios de docs/09 con reloj falso, comprobando `bloqueado_hasta` y el evento de bloqueo; `BR-63:` desbloqueo al vencer y por quinto intento correcto; un solo `usuario.bloquear` con 10 fallos en paralelo; `BR-70:` si insertar el evento falla (privilegio retirado o trigger de prueba), el contador no cambia en el bloqueo, y en el inicio no queda sesión ni cookie; `sesion.iniciar` lleva actor, id de sesión, IP y UA, y nunca el token; `X-Forwarded-For` basura con `TRUST_PROXY` no impide iniciar sesión.
- [ ] Ver fallar, implementar, verificación completa (`test`, `test:int`, `typecheck`, `lint`, `build`).
- [ ] Commit `feat(api): registra el bloqueo y el inicio de sesión en la bitácora`.

### Task 4: Cierre de sesión, *seed* e intentos fallidos

**Files:** Modify `presentacion/rutas/auth.ts`, `infraestructura/auth/seed-admin.ts`, `seed-admin.ts` (conexión con límites); Create `aplicacion/autenticacion/cierre-sesion.ts`; Test `apps/api/test/integracion/{bitacora-cierre.int.test.ts,seed-admin.int.test.ts}`.

**Interfaces — Consumes:** Tareas 1 a 3.

Reglas (Spec): leer la sesión antes de `sign-out` y registrar `sesion.cerrar` solo si la fila desapareció; sin sesión, sin evento; si falla el registro, `200` con la cookie borrada y error en el log sin datos. El *seed* registra `usuario.crear` (actor sistema, perfil sin credencial) en su misma transacción. Una línea de log por cada inicio de sesión rechazado por credenciales (incluidos los rechazos del *before*): IP, `X-Request-Id`, id de usuario si existe; sin correo ni contraseña; `429` y `403` de CSRF no cuentan.

- [ ] Pruebas: `BR-70:` cierre deja `sesion.cerrar`; cierre sin sesión o con la base fallando al borrar no lo deja; si el registro falla, la sesión queda cerrada igualmente; `BR-63:` el *seed* deja `usuario.crear` una sola vez y, si el evento falla, no crea nada; `TEC:` log de rechazo para contraseña mala, correo inexistente y cuenta bloqueada, sin correo ni contraseña, y ninguno para `429`.
- [ ] Ver fallar, implementar, verificación completa.
- [ ] Commit `feat(api): registra el cierre de sesión, el alta del administrador y los intentos fallidos`.

### Task 5: Trazabilidad y documentación

**Files:** Modify `trazabilidad.config.json` (agrega `CA-AUT-07`, `CA-BIT-02`, `CA-BIT-03`), `docs/05-api.md` §1.3 (el `X-Request-Id` no se guarda en la tabla), `docs/06-seguridad-rbac.md` (§2.6 sin «Pendiente» de eventos y log; §8.8 con las acciones `sesion.iniciar` y `sesion.cerrar`), `docs/04-modelo-de-datos.md` §3.5 solo si algo difiere, `docs/09` y `docs/10` si hace falta, `CHANGELOG.md`, `docs/11-ai-log.md`, `README.md` si cambia algo de operación.

- [ ] `pnpm trazabilidad` en 0 errores con los exigidos; verificación completa más `pnpm test:e2e` sobre Compose (proyecto propio, `down -v`).
- [ ] Documentos con versión e historial; cada afirmación comprobada contra el código.
- [ ] Commit `docs: documenta la bitácora`.
