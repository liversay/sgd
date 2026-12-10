# Autenticación con Better Auth — Plan de implementación (issue #15)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Inicio y cierre de sesión con correo y contraseña, bloqueo por intentos fallidos, API que exige sesión, primer administrador por _seed_ y pantalla de inicio de sesión.

**Architecture:** Better Auth montado en `/api/auth/*` con el adaptador Drizzle. El bloqueo vive en la capa de aplicación (política pura con los puertos `Parametros` y `Reloj`) y Better Auth lo invoca desde sus _hooks_. La capa de presentación (Hono) traduce la sesión a un `ContextoUsuario` y aplica CSRF propio, límite de peticiones y `401`.

**Tech Stack:** better-auth 1.7 (+ CLI `auth`), Drizzle 0.45 + `pg`, Hono 5, Zod 4, React 19 + TanStack Query + shadcn/ui, Vitest 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-autenticacion-design.md` (autoridad; léelo completo). También: docs/06 §2, §8.1, §8.4, §8.6, §8.7; docs/05 §1.2, §1.3, §2, §5.1; docs/04 §3.4; docs/09 CA-AUT-01 a 08.

## Global Constraints

- Restricciones del #14 siguen vigentes: TDD con la prueba vista fallar; títulos de prueba empiezan por su `BR-xx`, `CA-xx` o `TEC:`; TypeScript estricto y ESM; dominio y aplicación no importan Hono, Drizzle, `pg` ni Better Auth; sin secretos en el repo (`.env.example` sin valores reales, `.env.test` ficticios); commits Conventional Commits en español con `Refs #15` y **sin líneas de atribución**; no push ni merge; no salir del worktree.
- Valores de BR-64/BR-90: `login_max_intentos` 5 (rango 1 a 20), `login_bloqueo_minutos` 15 (rango 1 a 1440), leídos del puerto `Parametros`, nunca de variables de entorno ni de constantes del caso de uso.
- Sesión: 8 horas (`expiresIn` 28800 s), renovación como máximo cada hora (`updateAge` 3600 s), sin caché de cookie. Cookie `HttpOnly`, `SameSite=Lax`, `Secure` solo en producción. Contraseña de 12 a 128 caracteres.
- Mensaje de fallo de inicio de sesión (único para correo inexistente, contraseña incorrecta, cuenta bloqueada, usuario inactivo o sin perfil): `Credenciales inválidas o cuenta bloqueada`.
- Errores de la API: formato de docs/05 §2 (`codigo`, `mensaje`, `traceId`); códigos `NO_AUTENTICADO` (401), `CSRF_INVALIDO` (403), `DEMASIADAS_SOLICITUDES` (429 con `Retry-After`).
- Ids `uuid` v7 con función propia; fechas `timestamptz`; nombres de columna en `snake_case`.
- Privilegios de `sgd_app` (docs/06 §8.7): `session`, `verification`, `rate_limit` con SELECT/INSERT/UPDATE/DELETE; `user`, `account`, `usuario` con SELECT/INSERT/UPDATE.
- Nunca guardar ni registrar contraseñas, tokens ni cookies.

## Review Focus

- Cuenta que alcanza el 5.º fallo a la vez que llegan peticiones en paralelo: el contador no puede pasarse ni perderse (Tarea 3).
- Cabecera `X-Forwarded-For`/IP falsificada por el cliente sin proxy: no debe cambiar el contador del límite (Tarea 4).
- Correo con mayúsculas o espacios, y contraseña vacía o de más de 128 caracteres: respuesta de fallo genérica, sin `500` (Tarea 3).
- Cookie reenviada después de cerrar sesión, y cookie de un usuario que luego se desactiva: `401` (Tarea 4).
- `Origin` ausente, ajeno o `null` en `POST` con JSON y con formulario: `403 CSRF_INVALIDO` (Tarea 4).

---

### Task 0: Endurecer la trazabilidad (R10 del #14)

**Files:** Modify: `scripts/titulos.ts`, `scripts/trazabilidad.ts`, `scripts/trazabilidad-cli.ts`, sus pruebas, y los títulos de pruebas técnicas existentes en `apps/` y `e2e/` (prefijo `TEC:`).

**Interfaces — Produces:** `extraerTitulos` conserva su nombre y devuelve `{ titulo: string; archivo: string }[]` (o equivalente) y `analizar(entrada)` recibe los títulos con su archivo. Para los CA de `exigidos`, solo cuentan los títulos de `*.int.test.ts` y `*.spec.ts`; los `BR-xx` de su línea **Verifica** también. Las demás comprobaciones de consistencia (identificadores inexistentes, regla sin escenario, análisis vacío) siguen contando todos los títulos.

- [ ] Pruebas de `analizar`: un CA exigido cubierto solo por una prueba unitaria **falla**; cubierto por una de integración o E2E **pasa**; una `BR` del Verifica de un CA exigido cubierta solo por una prueba unitaria falla; `startsWith` usa `id + ':'` (`CA-INF-01` no cubre `CA-INF-010`).
- [ ] Ver fallar, implementar, y renombrar a `TEC:` las pruebas que hoy se llaman `CA-INF-01:` o `CA-INF-03:` y no son de integración ni E2E. `pnpm trazabilidad` sigue en 0 errores (CA-INF-01 queda cubierto por el E2E).
- [ ] `docs/10` §4: precisar que la regla cuenta solo integración y E2E para los exigidos (ya lo pide; ajustar el texto si hace falta y subir versión).
- [ ] Commit `chore(pruebas): la trazabilidad exige pruebas de integración o E2E`.

### Task 1: Esquema de autenticación y migración

**Files:** Create: `apps/api/src/infraestructura/auth/config-cli.ts` (configuración mínima que lee la CLI, sin variables obligatorias), `apps/api/src/infraestructura/id/uuid-v7.ts`, migración nueva en `apps/api/drizzle/`; Modify: `apps/api/src/infraestructura/db/esquema.ts` (tablas `user`, `account`, `session`, `verification`, `rate_limit`, `usuario`); Test: `apps/api/src/infraestructura/id/uuid-v7.test.ts`, `apps/api/test/integracion/auth-esquema.int.test.ts`.

**Interfaces — Produces:**

- `uuidV7(): string` (UUID v7 válido, ordenable por tiempo).
- Esquema Drizzle: `usuario` (`id uuid PK` = `user.id`, `area_id uuid null` sin FK, `nombre_completo`, `cargo`, `activo boolean default true`, `intentos_fallidos smallint default 0`, `bloqueado_hasta timestamptz null`, `creado_en`, `creado_por`, `actualizado_en`, `actualizado_por`).
- Tablas de Better Auth generadas con `pnpm dlx auth generate` (paquete `auth`, `provider: 'pg'`) y **ajustadas** a ids `uuid`, `timestamptz` y `snake_case`; `rate_limit` incluida.

- [ ] Pruebas: `uuidV7` (versión 7, variante RFC 4122, dos ids consecutivos ordenados, formato válido). Integración: `sgd_app` puede SELECT/INSERT/UPDATE en `user`, `account`, `usuario`; no puede DELETE en ellas; puede SELECT/INSERT/UPDATE/DELETE en `session`, `verification`, `rate_limit`; las columnas `id` son `uuid` y las fechas `timestamptz`.
- [ ] Ver fallar; generar el esquema con la CLI, ajustarlo y escribir la migración (con los `GRANT` explícitos; recuerda que no hay privilegios por defecto); `pnpm test:int` en verde.
- [ ] Commit `feat(api): agrega el esquema de autenticación y el perfil de usuario`.

### Task 2: Política de bloqueo (aplicación)

**Files:** Create: `apps/api/src/aplicacion/autenticacion/politica-bloqueo.ts`, `apps/api/src/aplicacion/autenticacion/puertos.ts`, `apps/api/src/infraestructura/parametros-por-defecto.ts`, `apps/api/test/falsos/{parametros-en-memoria.ts,reloj-falso.ts}`; Test: `apps/api/src/aplicacion/autenticacion/politica-bloqueo.test.ts`.

**Interfaces — Produces** (en `puertos.ts`): `interface Parametros { loginMaxIntentos(): Promise<number>; loginBloqueoMinutos(): Promise<number> }`, `interface Reloj { ahora(): Date }`, y el tipo `EstadoCuenta = { intentosFallidos: number; bloqueadoHasta: Date | null }`. En `politica-bloqueo.ts`: `estaBloqueada(estado: EstadoCuenta, ahora: Date): boolean`; `trasFalloDeInicio(estado, ahora, params: { maxIntentos: number; bloqueoMinutos: number }): { estado: EstadoCuenta; seBloqueo: boolean }`; `trasInicioCorrecto(): EstadoCuenta` (todo en 0 y `null`). `ParametrosPorDefecto` implementa `Parametros` con 5 y 15.

Reglas (BR-64): al llegar a `maxIntentos` fallos se fija `bloqueadoHasta = ahora + bloqueoMinutos`; si el bloqueo ya venció, el primer fallo posterior empieza el conteo desde 1 (CA-AUT-07, tercer escenario); un inicio correcto reinicia; un bloqueo vigente se rechaza aunque la contraseña sea correcta; con el bloqueo vigente un fallo no mueve `bloqueadoHasta`.

- [ ] Pruebas con prefijo `BR-64:` y `TEC:` donde corresponda: cinco fallos bloquean 15 min (10:00 → 10:15); a las 10:10 sigue bloqueada, a las 10:16 no; un acceso correcto tras 4 fallos reinicia y otros 4 no bloquean; bloqueo vencido y un fallo → `intentosFallidos` 1 y sin bloqueo; `maxIntentos` 3 y `bloqueoMinutos` 30 (CA-CFG sobre parámetros); el fallo con bloqueo vigente no lo extiende.
- [ ] Ver fallar, implementar, `pnpm test && pnpm typecheck && pnpm lint` en verde.
- [ ] Commit `feat(api): agrega la política de bloqueo por intentos fallidos`.

### Task 3: Better Auth en la API (inicio y cierre de sesión, bloqueo, límite)

**Files:** Create: `apps/api/src/infraestructura/auth/{crear-auth.ts,repositorio-usuarios.ts,hooks-bloqueo.ts}`, `apps/api/src/presentacion/middleware/{ip-cliente.ts,limite-auth.ts}`; Modify: `apps/api/src/presentacion/app.ts`, `apps/api/src/infraestructura/config.ts` (`BETTER_AUTH_SECRET` de 32+ caracteres, `BETTER_AUTH_URL`, `TRUSTED_ORIGINS`, `TRUST_PROXY`), `apps/api/src/main.ts`; Test: `apps/api/test/integracion/{autenticacion.int.test.ts,bloqueo.int.test.ts,limite-auth.int.test.ts}`.

**Interfaces — Consumes:** `Parametros`, `Reloj`, política (Tarea 2), esquema (Tarea 1). **Produces:** `crearAuth(deps: { db; parametros: Parametros; reloj: Reloj; config }): Auth`; `crearApp` acepta `auth` y monta `/api/auth/*`; `RepositorioUsuarios` con `buscarPorEmail`, `leerEstado`, `guardarEstado` (la actualización del contador es atómica en SQL).

Configuración exacta en la **Spec** (sección «Mecanismo»): `emailAndPassword` (12 a 128), `disabledPaths: ['/sign-up/email']`, `disableSignUp: true`, `rateLimit` (`enabled`, `storage: 'database'`, regla de `/sign-in/email` 5 por 60 s, activable por configuración para poder apagarlo en pruebas), `advanced.disableOriginCheck: false`, `generateId` con `uuidV7`, sin caché de cookie, sesión 28800/3600. Hooks: antes, rechaza con el error genérico si hay bloqueo vigente, si no existe `usuario` o si `activo = false`; después, aplica `trasFalloDeInicio` o `trasInicioCorrecto`. Un middleware traduce el `429` al formato de docs/05 (`DEMASIADAS_SOLICITUDES`, `Retry-After`). `ip-cliente` fija la IP del socket en la cabecera que lee Better Auth y descarta la del cliente salvo `TRUST_PROXY=true`.

- [ ] Pruebas de integración contra PostgreSQL real (títulos con el id): `CA-AUT-02` contraseña incorrecta → error genérico, ninguna fila nueva en `session`; `CA-AUT-04` tras cerrar sesión la cookie anterior (token y datos) ya no vale (usar `GET /api/auth/get-session`); `CA-AUT-06` `POST /api/auth/sign-up/email` → `404` y sin filas nuevas en `user` ni `usuario`; `BR-61:` usuario inactivo o sin perfil no obtiene sesión y la respuesta es idéntica a la de contraseña incorrecta; `BR-64:` 5 fallos bloquean, un acceso correcto con bloqueo vigente se rechaza, reinicio y vencimiento (reloj falso); correo inexistente, mayúsculas/espacios en el correo, contraseña vacía y de 129 caracteres → fallo genérico sin `500`; fallos concurrentes (10 en paralelo) dejan `intentos_fallidos` ≥ 5 y bloqueada, sin errores; `TEC:` límite: el 6.º intento en un minuto → `429` con `Retry-After` y cuerpo `DEMASIADAS_SOLICITUDES` (limitador activo solo en esta prueba), una `X-Forwarded-For` falsa no cambia el contador.
- [ ] Ver fallar, implementar, `pnpm test && pnpm test:int && pnpm typecheck && pnpm lint && pnpm build`.
- [ ] Commit `feat(api): agrega el inicio de sesión con Better Auth y el bloqueo`.

### Task 4: Sesión, CSRF y 401 en `/api/v1`

**Files:** Create: `apps/api/src/presentacion/middleware/{sesion.ts,csrf.ts}`, `apps/api/src/presentacion/rutas/sesion.ts`, `apps/api/src/presentacion/contexto-usuario.ts`, `packages/shared/src/sesion.ts`; Modify: `apps/api/src/presentacion/app.ts`, `apps/api/src/presentacion/app.test.ts`, `packages/shared/src/index.ts`; Test: `apps/api/test/integracion/{sesion.int.test.ts,csrf.int.test.ts}`.

**Interfaces — Produces:** `ContextoUsuario = { usuarioId: string }`, accesible en las rutas (`c.get('usuario')`); `respuestaSesionSchema` en `@sgd/shared` (`{ datos: { id, nombreCompleto, cargo, area: null | …, roles: [], permisos: [] } }`).

Cadena de `/api/v1`: `secureHeaders` → `requestId` → `csrf` propio → `sesion`; `GET /api/v1/salud` queda público; todo lo demás sin sesión (incluida una ruta inexistente) responde `401 NO_AUTENTICADO`. La sesión se consulta en cada petición (sin caché) y exige fila en `usuario` con `activo = true`. `csrf` compara `Origin` (o `Referer`) con `TRUSTED_ORIGINS` en todo método que no sea GET/HEAD/OPTIONS, sin importar el tipo de contenido, y responde `403 CSRF_INVALIDO`; se aplica también a `/api/auth/*`.

- [ ] Pruebas: `CA-AUT-03` sin sesión, `GET /api/v1/documentos` → `401` y sin datos (la ruta no existe aún: el `401` llega antes del `404`); `GET /api/v1/salud` sigue público; con sesión una ruta inexistente → `404` (actualizar `app.test.ts`); `GET /api/v1/sesion` con sesión devuelve el perfil con `roles` y `permisos` vacíos; `BR-61:` desactivar al usuario en la base hace que su cookie vigente dé `401`; `TEC:` CSRF: `Origin` ajeno, ausente y `null`, con `application/json` y con formulario → `403 CSRF_INVALIDO` con el formato de error; `Origin` de confianza pasa; `GET` no se comprueba.
- [ ] Ver fallar, implementar, `pnpm test && pnpm test:int && pnpm typecheck && pnpm lint`.
- [ ] Commit `feat(api): exige sesión en /api/v1 y protege contra CSRF`.

### Task 5: _Seed_ del primer administrador y entorno

**Files:** Create: `apps/api/src/infraestructura/auth/seed-admin.ts`, `apps/api/src/seed-admin.ts`; Modify: `apps/api/package.json` (`seed:admin`), `Dockerfile`, `docker-compose.yml`, `docker-compose.test.yml`, `.env.example`, `.env.test`, `.github/workflows/ci.yml` (variables nuevas), `apps/api/tsconfig.build.json`; Test: `apps/api/test/integracion/seed-admin.int.test.ts`.

**Interfaces — Produces:** `sembrarAdministrador(deps, datos: { email: string; nombre: string; password: string }): Promise<'creado' | 'ya-existe'>`. Variables nuevas: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TRUSTED_ORIGINS`, `TRUST_PROXY`, `ADMIN_EMAIL`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD` (en `.env.example` sin valores reales; en `.env.test` ficticios con la política de contraseña, 12 o más caracteres).

El _seed_ corre con la credencial del dueño en el arranque del contenedor, después de `migrar.js` y solo si las tres variables `ADMIN_*` están definidas, y antes de arrancar la API sin `DATABASE_URL_MIGRACIONES`; no imprime la contraseña; si ya existe un usuario con ese correo no hace nada.

- [ ] Pruebas: crea `user`, `account` (hash, nunca el texto plano) y `usuario` activo sin oficina; el administrador puede iniciar sesión; segunda ejecución → `ya-existe` sin filas nuevas; contraseña de menos de 12 caracteres o correo inválido → error sin imprimir la contraseña.
- [ ] Verificar a mano con Compose: arranque con `.env.test`, el administrador inicia sesión por `curl` con el `Origin` de confianza, y `ADMIN_*` no aparece en los logs del contenedor ni `DATABASE_URL_MIGRACIONES` en el entorno del proceso de la API (`/proc/1/environ`).
- [ ] Commit `feat(api): agrega el seed del primer administrador`.

### Task 6: Pantalla de inicio de sesión en la SPA

**Files:** Create: `apps/web/src/features/autenticacion/{PantallaLogin.tsx,useSesion.ts,GuardiaSesion.tsx,useInactividad.ts,BotonCerrarSesion.tsx}`, `apps/web/src/lib/auth-api.ts`, componentes shadcn necesarios (`input`, `label`, `button`); Modify: `apps/web/src/App.tsx`, `apps/web/src/main.tsx`; Test: junto a cada componente (`*.test.tsx`).

**Interfaces — Consumes:** `respuestaSesionSchema`, rutas `/api/auth/sign-in/email`, `/api/auth/sign-out`, `GET /api/v1/sesion`. **Produces:** `useSesion()` (TanStack Query, sin reintentos), `PantallaLogin`, `GuardiaSesion`, `useInactividad(minutos: number, alCerrar: () => void)`.

Comportamiento: sin sesión se muestra la pantalla de inicio de sesión (correo, contraseña, botón; **sin** «Crear cuenta»); un fallo muestra `Credenciales inválidas o cuenta bloqueada`; con sesión se muestra el estado del sistema y un botón de cierre que llama a `sign-out` y limpia la caché de TanStack Query; 30 minutos sin actividad cierran la sesión. Las peticiones de la SPA envían credenciales por cookie (mismo origen).

- [ ] Pruebas de componentes (MSW y reloj simulado): formulario envía credenciales; fallo → mensaje exacto; no hay «Crear cuenta»; con sesión se ve el estado y el botón; cerrar sesión limpia la caché y vuelve al formulario; 30 min de inactividad cierran (29 no); actividad reinicia el conteo; la API responde `401` a `sesion` → formulario, no pantalla en blanco ni bucle.
- [ ] Ver fallar, implementar, `pnpm test && pnpm typecheck && pnpm lint && pnpm build`.
- [ ] Commit `feat(web): agrega la pantalla de inicio de sesión`.

### Task 7: E2E, criterios exigidos y documentación

**Files:** Create: `e2e/autenticacion/inicio-sesion.spec.ts`; Modify: `e2e/infra/arranque.spec.ts` (inicia sesión antes de comprobar el estado), `trazabilidad.config.json` (agrega `CA-AUT-02`, `CA-AUT-03`, `CA-AUT-04`, `CA-AUT-06`), `docs/09-criterios-de-aceptacion.md` (texto de CA-AUT-02 y versión), `docs/06-seguridad-rbac.md` (§2.1 ajuste del esquema generado; §8.7 tabla `rate_limit`; versión), `docs/05-api.md` si el `429` o `/sesion` cambian algo, `README.md` (variables `ADMIN_*`, `TRUSTED_ORIGINS`, primer acceso), `CHANGELOG.md`, `docs/11-ai-log.md`.

- [ ] E2E sobre Compose con el administrador ficticio de `.env.test`: `CA-AUT-02` (contraseña incorrecta → mensaje, sin sesión), `CA-AUT-03` (sin sesión, `GET /api/v1/documentos` → 401 sin datos), `CA-AUT-04` (cerrar sesión y reutilizar la cookie → 401), `CA-AUT-06` (alta de cuentas → 404 y la pantalla no ofrece «Crear cuenta»); el E2E de `CA-INF-01` sigue verde iniciando sesión y verifica que no hay violaciones de CSP.
- [ ] `pnpm trazabilidad` en 0 errores con los cinco CA exigidos. Verificación completa: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm build && pnpm trazabilidad` y el E2E sobre Compose, con la salida real; sin contenedores sobrantes.
- [ ] Documentación: según los archivos listados y la **Spec**; subir versión e historial de cada doc editado.
- [ ] Commits `test(e2e): cubre CA-AUT-02, 03, 04 y 06` y `docs: documenta la autenticación`.
