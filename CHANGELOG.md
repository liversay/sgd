# Changelog

Todos los cambios relevantes del proyecto se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido
- **Consulta de documentos en la web:** en los de valor se filtra por clase de valor y por rango de vencimiento, y en las dos categorías se elige el orden de los resultados (más recientes, más antiguos, número, plazo y, según la categoría, última modificación, monto o vencimiento). El orden se aplica en el acto si ya hay resultados y llega también a la exportación CSV. Al cambiar de categoría se quitan los filtros y el orden que la otra no admite.
- **Límites de peticiones** ([docs/06 §8.4](docs/06-seguridad-rbac.md)): por usuario, 3 cambios de contraseña por minuto, 10 exportaciones CSV por hora entre todos los módulos y 300 peticiones por minuto a `/api/v1`. Al superarlos la API responde `429 DEMASIADAS_SOLICITUDES` con `Retry-After`. `docs/05` v0.29, `docs/06` v0.13 y `docs/09` v0.26 (CA-AUT-09, CA-AUT-10 y CA-AUD-07).
- **Pendientes del contrato** ([docs/13](docs/13-plan-de-mejora.md)): la consulta de documentos filtra por `claseValor` y por fecha de vencimiento y ordena con `orden` (un campo no declarado responde `400`). `POST …/extraer` responde `429` con `Retry-After` después de 20 peticiones por minuto del mismo usuario. `esquema-formulario` admite `documentoId`, y la corrección de un devuelto muestra en solo lectura los campos que el tipo ya no usa (BR-21). `docs/05` v0.28, `docs/06` v0.12 y `docs/09` v0.25 (CA-SEG-10, CA-SEG-11, CA-EXT-09 y CA-TIP-14).
- **Accesibilidad en la E2E** ([docs/13](docs/13-plan-de-mejora.md), fase 6): axe revisa el inicio de sesión y cada sección (WCAG 2.1 A y AA). `docs/10` v0.8.
- **Procesos automáticos** ([docs/13](docs/13-plan-de-mejora.md), fase 4): el job de plazos y el sello diario dejan una línea JSON en el log por cada ejecución que falla o que hace algo, con `proceso`, `ejecucionId` y duración. `GET /api/v1/auditoria/procesos` (`AUDITORIA · VER`) y la pantalla de Auditoría muestran si están al día, atrasados o con fallos. `docs/05` v0.26 y `docs/09` v0.24 (CA-AUD-05 y 06).

### Cambiado
- **Inicio en la web:** ya no muestra la sección «Estado del sistema» («Base de datos: conectada»). La salud de la API se sigue comprobando en `GET /api/v1/salud`.
- **Mantenibilidad** (fase 6): las reglas puras del trámite pasan a `dominio/tramitacion/` y `servicio-documentos` se parte por responsabilidad; `PantallaInicio` tiene pruebas. El logo y la campana de avisos tienen un nombre accesible que empieza por su texto visible («Gestión Documental, ir al inicio»; «Avisos», con el número sin leer como descripción; «Seguimiento de…», «Detalle del evento…» y «Leída: …»), y la animación de entrada respeta «reducir movimiento». `docs/02` v0.3.
- **Búsqueda de documentos** ([docs/13](docs/13-plan-de-mejora.md), fase 5): la búsqueda libre y los filtros de número, asunto, remitente y destinatario no distinguen tildes ni mayúsculas («gestion» encuentra «Gestión») y usan índices trigrama (migración `0013`, extensiones `pg_trgm` y `unaccent`). `docs/04` v0.14 y `docs/05` v0.27.
- **Rendimiento web** ([docs/13](docs/13-plan-de-mejora.md), fase 3): cada sección de la SPA se descarga al abrirla (`React.lazy`), y el script inicial baja de 166 a 132 KB con gzip. Las consultas valen 30 s (la sesión se comprueba siempre), no se reintentan ante un 4xx y toda edición guardada las marca como vencidas. El job `build` falla si la carga inicial pasa de 160 KB o una sección de 40 KB (`pnpm presupuesto`, `docs/10` v0.7).

## [1.0.0] - 2026-12-14

Primera versión completa: el backlog M0–M4 (issues #1 a #34) implementado, más la fase 1 del plan de mejora ([docs/13](docs/13-plan-de-mejora.md)).

### Añadido
- Monorepo pnpm (`apps/api`, `apps/web`, `packages/shared`, `e2e`) con TypeScript estricto, ESLint y Prettier (#14).
- `GET /api/v1/salud`, público, con comprobación de PostgreSQL (`200`/`503`), `X-Request-Id` y cabeceras de seguridad; documentado en `docs/05-api.md` v0.4.
- API Hono por capas, que aplica las migraciones de Drizzle al arrancar con los roles `sgd_owner` y `sgd_app`, y sirve la SPA compilada.
- SPA React (Vite, Tailwind, TanStack Query) con el estado de la conexión a la base de datos.
- Docker Compose (`api` y `db`, volumen `pgdata`, sin volumen de PDF) y `docker-compose.dev.yml` para desarrollar con la base en `127.0.0.1`.
- Pruebas unitarias, de integración (PostgreSQL real con Testcontainers), de componentes (MSW) y E2E (Playwright sobre Compose).
- `pnpm trazabilidad`: informe BR/CA → pruebas, incremental con `trazabilidad.config.json`; umbrales de cobertura por capa.
- Pipeline de GitHub Actions (`lint`, `typecheck`, `unit`, `integration`, `security`, `build`, `e2e`).
- Inicio y cierre de sesión con correo y contraseña (Better Auth), sin registro público, con cookie `HttpOnly` y sesión de 8 horas (#15).
- Todo `/api/v1` exige sesión salvo `salud`; `GET /api/v1/sesion` devuelve el perfil (#15).
- Bloqueo de la cuenta tras 5 intentos fallidos durante 15 minutos, con revocación de sus sesiones, y límite de 5 inicios de sesión por minuto e IP (#15).
- Protección CSRF por `Origin` en `/api/v1` y `/api/auth` (#15).
- *Seed* idempotente del primer administrador (`ADMIN_*`, `pnpm seed:admin`) (#15).
- Pantalla de inicio de sesión, cierre de sesión y cierre automático tras 30 minutos de inactividad (#15).
- E2E de `CA-AUT-02`, `CA-AUT-03`, `CA-AUT-04` y `CA-AUT-06`, que pasan a exigidos en la trazabilidad (#15).
- Bitácora de solo inserción con cadena de hash SHA-256 (tabla `bitacora`, migración `0002`): `sgd_app` solo lee e inserta y un *trigger* rechaza `UPDATE`, `DELETE` y `TRUNCATE` (#34).
- Unidad de trabajo y servicio que registra el evento en la misma transacción que el cambio (#34).
- Eventos `usuario.bloquear`, `usuario.desbloquear`, `usuario.crear` (*seed*), `sesion.iniciar` y `sesion.cerrar`, y una línea de log con la IP por cada inicio de sesión rechazado (#34).
- `CA-AUT-07`, `CA-BIT-02` y `CA-BIT-03` pasan a exigidos en la trazabilidad (#34).

- Catálogos de oficinas, usuarios, terceros, feriados, motivos y parámetros; tipos de documento con subtipos, campos y reglas de extracción; flujos por tipo con etapas, etapas adicionales y umbrales de monto (#16 a #18, #21, #29).
- Registro de documentos administrativos y de valor, con numeración `SGD-AAAA-NNNNNN`, plazo en días hábiles, aviso de duplicados y extracción de datos desde un PDF que no se guarda (#19, #20, #32).
- Motor de tramitación con bandejas, seguimiento, semáforo de plazos recalculado por un job, notificaciones y anulación con motivo (#22, #23, #27).
- Consulta de documentos, movimientos, línea de tiempo y exportación CSV (#24).
- Consulta y exportación de la bitácora, verificación de integridad y sello diario (#25, #26).
- Tablero SIG con diez indicadores y exportación CSV (#28).
- Expedientes con vínculos a documentos, visibles según los permisos del usuario (#30).
- Pantallas web de consulta y seguimiento, avisos, auditoría, indicadores, expedientes y la acción «Anular».

### Cambiado
- `docs/04` v0.13, `docs/05` v0.25 y `docs/06` v0.11 sin notas de issues ya cerrados; las diferencias que siguen entre contrato e implementación quedan marcadas como **pendientes** (fase 2 del plan de mejora).
- **Ediciones concurrentes** ([docs/13](docs/13-plan-de-mejora.md), fase 1): todo `PATCH` y `PUT` exige `If-Match` con la versión leída. Sin la cabecera responde `428 PRECONDICION_REQUERIDA`, y si otra persona cambió el registro, `412 EDICION_CONCURRENTE`, sin aplicar nada. La comprobación se hace con la fila bloqueada en la misma transacción. Los listados traen `actualizadoEn` y la SPA lo envía; ante un `412` avisa y recarga los datos. `docs/05` v0.24 y `docs/09` v0.23 (CA-CON-01 a 07).
- **Reglas de trámite:** toda acción (aprobar, rechazar, devolver, reenviar, reasignar, archivar y anular) exige un comentario de al menos 20 caracteres, en la API (`422 muy_corto`) y en la interfaz (BR-33). Se elimina la segregación de funciones (BR-37): un mismo usuario puede registrar, revisar y aprobar un documento. `docs/03`, `05`, `06`, `07`, `09` y `10` al día.
- **Interfaz:** los montos se escriben y se muestran como `100,000.00`; la consulta de documentos no lista nada hasta que se busca con un criterio; la bandeja busca por número; Seguridad se organiza en apartados (roles, nuevo rol, permisos por rol, roles de los usuarios) con buscador de usuarios por nombre; la flecha de los selectores tiene aire al borde.
- Si `sesion.iniciar` no se puede registrar, el inicio de sesión responde `500` y no deja sesión (#34).
- La API y el *seed* piden a PostgreSQL `statement_timeout` y `lock_timeout` de 2 s e `idle_in_transaction_session_timeout` de 3 s (#34).
- `docs/04` v0.4, `docs/05` v0.6 y `docs/06` v0.5 con la bitácora implementada (#34).
- El núcleo de la bitácora (BR-70 a BR-72) se adelanta a M1 como #34, antes del RBAC (#16); #25 queda con la verificación y el sello diario. `docs/09` v0.5, `docs/12` v0.2 (orden de M1 y convención de merge) y `docs/10` v0.5. Sin protección de rama: CA-INF-03 y §8.2 pasan a ser una convención de quien revisa.
- `docs/09` v0.4: CA-INF-02 indica el issue que hace pasar cada ejemplo (#16, #17, #19, #25) y se completa con #25.
- `docs/10` v0.4: trazabilidad incremental, `test.projects` de Vitest 5, sin `dependency-review-action` y umbrales de cobertura por job.
- README con requisitos, arranque con Compose, desarrollo local y comandos de prueba.
- La API necesita `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `TRUSTED_ORIGINS` para arrancar: un `.env` anterior debe agregarlas (#15).
- `docs/05` v0.5, `docs/06` v0.4 y `docs/09` v0.5 (mensaje de `CA-AUT-02`) con la autenticación implementada (#15).
- La trazabilidad de los criterios exigidos solo cuenta pruebas de integración y E2E; las técnicas usan `TEC:` (`docs/10` v0.5) (#15).

## [0.1.0] - 2026-12-06

### Añadido
- Definición del problema y outcome v0.2 (`docs/01-problema-outcome.md`): catálogo de tipos abierto; categorías administrativo y de valor con menús y campos propios; mantenimiento de campos por tipo; rol Gerencia y módulo SIG; anulación y bitácora verificable.
- Arquitectura del MVP (`docs/02-arquitectura.md`) basada en el diagrama existente.
- Reglas de negocio BR-01 a BR-95 (64 reglas vigentes) (`docs/03-reglas-de-negocio.md`).
- Modelo de datos para Drizzle/PostgreSQL (`docs/04-modelo-de-datos.md`).
- Contrato de API, seguridad/RBAC, flujos de tramitación, indicadores SIG, criterios de aceptación y estrategia de pruebas (`docs/05` a `docs/10`).
- AI log, metodología multiagente con Superpowers y ADR-001 del stack.
- README, plantillas de issues y PR, y backlog de 32 issues en los milestones M0–M4.
