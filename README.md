# Sistema de Gestión Documental (SGD)

Las organizaciones reciben y generan documentos **administrativos** (notas, memorandos, solicitudes…) y **de valor** (gestiones de cobro, órdenes de compra, contratos…), pero no tienen un lugar único y controlado para registrarlos y tramitarlos. Por eso los documentos se pierden o se atrasan, nadie sabe dónde están, no queda un rastro confiable de quién hizo qué y cuándo, y no hay datos para un Sistema de Información Gerencial.

El SGD centraliza el ciclo **registro → tramitación → seguimiento → consulta → auditoría → información gerencial**. Los flujos se configuran por tipo de documento, los campos se definen por tipo, el acceso se controla por roles y la bitácora es verificable.

> **Estado:** el backlog completo está implementado (milestones **M0** a **M4**, issues #1 a #34). La API cubre autenticación y RBAC, catálogos, tipos y campos, flujos por tipo, registro de documentos administrativos y de valor con extracción desde PDF, trámite (aprobar, rechazar, devolver, reenviar, asignar, archivar y anular), seguimiento con semáforo de plazos y notificaciones, consulta y línea de tiempo, bitácora verificable con sello diario, expedientes e indicadores del SIG. La SPA tiene pantallas para todo lo anterior: bandeja, registro, consulta con seguimiento, avisos, auditoría, indicadores, expedientes, administración, tipos y seguridad. Hay pruebas E2E del recorrido de un documento, indicadores, expedientes y auditoría. Todo `PATCH` y `PUT` exige `If-Match` para no pisar ediciones simultáneas. La versión actual es la **1.0.0** ([CHANGELOG](CHANGELOG.md)); las mejoras siguientes están en el [plan de mejora](docs/13-plan-de-mejora.md). Para probar la aplicación con contenido, `node --env-file=.env scripts/datos-demo.mjs` carga datos de ejemplo en una instalación local recién creada.

## Documentación

| # | Documento | Contenido |
| --- | --- | --- |
| 01 | [Problema / Outcome](docs/01-problema-outcome.md) | Problema, usuarios, resultado esperado por módulo |
| 02 | [Arquitectura](docs/02-arquitectura.md) | Diagrama del MVP, capas de Clean Architecture, flujo de una petición |
| 03 | [Reglas de negocio](docs/03-reglas-de-negocio.md) | Reglas BR-01 … BR-95 |
| 04 | [Modelo de datos](docs/04-modelo-de-datos.md) | Entidades, diagrama ER, notas sobre Drizzle |
| 05 | [API](docs/05-api.md) | Contrato REST `/api/v1` |
| 06 | [Seguridad y RBAC](docs/06-seguridad-rbac.md) | Better Auth, permisos módulo + acción + alcance |
| 07 | [Flujos de tramitación](docs/07-flujos-tramitacion.md) | Estados, transiciones, plazos, semáforo |
| 08 | [Indicadores SIG](docs/08-indicadores-sig.md) | Indicadores, fórmulas, tablero |
| 09 | [Criterios de aceptación](docs/09-criterios-de-aceptacion.md) | Escenarios Gherkin y trazabilidad BR → CA |
| 10 | [Estrategia de pruebas](docs/10-estrategia-de-pruebas.md) | Pirámide de pruebas, TDD, CI |
| 11 | [AI log](docs/11-ai-log.md) | Detalle de las sesiones con IA |
| 12 | [Metodología](docs/12-metodologia-desarrollo.md) | Desarrollo multiagente con Superpowers |
| 13 | [Plan de mejora](docs/13-plan-de-mejora.md) | Hallazgos de la revisión y fases de mejora |
| ADR | [ADR-001 Stack](docs/decisiones/ADR-001-stack.md) | Decisión tecnológica |

También: [CHANGELOG](CHANGELOG.md) · [AI Development Log](AI_DEVELOPMENT_LOG.md)

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | React SPA · shadcn/ui · Tailwind CSS · TanStack Query |
| Backend | Node.js · Hono (monolito con Clean Architecture) |
| Datos | PostgreSQL · Drizzle ORM (los PDF no se almacenan: solo se extraen sus datos) |
| Autenticación | Better Auth + RBAC propio |
| Ejecución | Docker Compose |
| Pruebas | Vitest · Testing Library · Playwright · GitHub Actions |

## Estructura del repositorio

```
.
├── apps/
│   ├── api/              # API Hono por capas (dominio, aplicación, infraestructura, presentación)
│   └── web/              # SPA React
├── packages/shared/      # Esquemas Zod que comparten la API y la SPA
├── e2e/                  # Pruebas E2E (Playwright)
├── docker/               # Inicialización de PostgreSQL (roles)
├── scripts/              # Trazabilidad BR/CA → pruebas
├── docs/                 # Especificación (fuente de verdad)
│   ├── decisiones/       # ADRs
│   └── superpowers/      # Diseños (specs/) y planes (plans/) por issue
├── .github/              # CI (workflows/) y plantillas de issues y PR
├── Dockerfile · docker-compose.yml · docker-compose.dev.yml · docker-compose.test.yml
├── AI_DEVELOPMENT_LOG.md
├── CHANGELOG.md
└── README.md
```

La arquitectura prevista está en [docs/02-arquitectura.md §6](docs/02-arquitectura.md).

## Requisitos

- **Docker** con Compose v2: para levantar la aplicación, y también para las pruebas de integración (Testcontainers) y las E2E.
- **Node.js 22** (`>=22.13 <23`; `.nvmrc` fija 22) y **pnpm 12** (`packageManager` en `package.json`; con Corepack basta `corepack enable`). Solo hacen falta para desarrollar y probar; para levantar la aplicación basta Docker.

## Levantar la aplicación con Docker Compose

1. Crear el archivo de entorno `.env` (no se versiona) a partir de la plantilla, con contraseñas y un secreto propios. Compose las inserta en las URL de conexión, así que deben ser **seguras para una URL** (solo letras y números; `openssl rand -hex 24` sirve):

   ```sh
   ADMIN=$(openssl rand -hex 24); OWNER=$(openssl rand -hex 24); APP=$(openssl rand -hex 24); SECRETO=$(openssl rand -hex 32)
   sed -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$ADMIN/" \
       -e "s/^SGD_OWNER_PASSWORD=.*/SGD_OWNER_PASSWORD=$OWNER/" \
       -e "s/^SGD_APP_PASSWORD=.*/SGD_APP_PASSWORD=$APP/" \
       -e "s#sgd_owner:CAMBIAR@#sgd_owner:$OWNER@#" \
       -e "s#sgd_app:CAMBIAR@#sgd_app:$APP@#" \
       -e "s/^BETTER_AUTH_SECRET=.*/BETTER_AUTH_SECRET=$SECRETO/" \
       .env.example > .env
   ```

   También se puede copiar `.env.example` a `.env` y reemplazar cada `CAMBIAR` a mano, con la misma contraseña de cada rol en su variable `*_PASSWORD` y en su URL. Sin `.env`, Compose se detiene y avisa qué variable falta. Un `.env` creado antes de la autenticación necesita las variables nuevas:

   | Variable | Para qué |
   | --- | --- |
   | `BETTER_AUTH_SECRET` | Firma las cookies de sesión (32 caracteres o más). Si cambia, se cierran todas las sesiones |
   | `BETTER_AUTH_URL` | URL pública de la aplicación (`http://localhost:3000`). Con `https`, la cookie lleva `Secure` |
   | `TRUSTED_ORIGINS` | Orígenes desde los que se aceptan peticiones que cambian datos, separados por comas y sin ruta. Debe incluir el que muestra el navegador; si no, iniciar sesión da `403`. La plantilla trae además `http://localhost:5173` (Vite): **es solo para desarrollo** y en producción se quita |
   | `TRUST_PROXY` | `true` solo con un proxy inverso de confianza delante (opcional) |
   | `ADMIN_EMAIL`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD` | Primer administrador (contraseña de 12 a 128 caracteres) |

2. Definir el primer administrador en `.env`. La contraseña va **entre comillas simples**: sin ellas, `$` y `#` se pueden interpretar y se guardaría otra contraseña (por eso tampoco puede contener una comilla simple):

   ```sh
   ADMIN_EMAIL=admin@ejemplo.com
   ADMIN_NOMBRE='Nombre Apellido'
   ADMIN_PASSWORD='una-contraseña-larga-y-propia'
   ```

3. Levantar los servicios `api` y `db`:

   ```sh
   docker compose up --build
   ```

4. Abrir <http://localhost:3000> e iniciar sesión con el administrador. La URL del navegador debe coincidir exactamente con una de `TRUSTED_ORIGINS`: con `127.0.0.1` o un nombre de la red local se responde `403`. Con Docker Desktop (y con `localhost` en Linux) todos los clientes llegan a la API con la IP de la puerta de enlace de Docker y comparten el límite de 5 inicios de sesión por minuto. Al entrar, la SPA muestra «Base de datos: conectada». La verificación de salud, pública, es `GET http://localhost:3000/api/v1/salud`. Antes de aceptar peticiones, el contenedor aplica las migraciones y crea el administrador (si ya existe, no cambia nada).

5. Después de instalar, **vaciar `ADMIN_EMAIL`, `ADMIN_NOMBRE` y `ADMIN_PASSWORD`** en `.env` y recrear el contenedor (`docker compose up -d`): así la contraseña no queda en el archivo ni en la configuración del contenedor. Además, un valor no válido que quede ahí impide arrancar.

PostgreSQL no se publica en el equipo (solo lo ve `api`) y los datos viven en el volumen `pgdata`. No hay ningún volumen para PDF: el sistema no los almacena. Para detener los servicios: `docker compose down`; para borrar también los datos: `docker compose down -v`. Con `PORT` en `.env` se cambia el puerto publicado; hay que cambiarlo también en `BETTER_AUTH_URL` y `TRUSTED_ORIGINS`.

## Desarrollo local

Con la API y la SPA fuera de Docker, y solo la base de datos en un contenedor. Hace falta el `.env` del apartado anterior, cuyas URL apuntan a `localhost`.

```sh
pnpm install
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db   # PostgreSQL en 127.0.0.1:5432
pnpm build                                              # compila shared, la API y la SPA
node --env-file=.env apps/api/dist/migrar.js            # aplica las migraciones con sgd_owner
pnpm seed:admin                                         # crea el administrador de ADMIN_* (opcional)
DIR_ESTATICOS=apps/web/dist node --env-file=<(grep -vE '^(DATABASE_URL_MIGRACIONES|ADMIN_)' .env) apps/api/dist/main.js   # API y SPA en :3000
pnpm --filter @sgd/web dev                              # alternativa: Vite con recarga en :5173
```

La API se inicia sin `DATABASE_URL_MIGRACIONES` (la credencial del dueño solo la usan las migraciones y el *seed*, ver [docs/06 §8.7](docs/06-seguridad-rbac.md)) ni los datos del administrador; por eso se filtran esas líneas del `.env`, ya que `env -u` no sirve: `--env-file` la volvería a cargar. La sustitución `<(...)` funciona en bash y zsh. `docker-compose.dev.yml` publica la base solo en `127.0.0.1`. Vite redirige `/api` a `http://localhost:3000`, así que la API debe estar en marcha; para iniciar sesión desde :5173, `TRUSTED_ORIGINS` debe incluir `http://localhost:5173` (como en `.env.example`; solo en desarrollo). Después de cambiar `packages/shared` hay que volver a ejecutar `pnpm build`. Para parar la base: `docker compose -f docker-compose.yml -f docker-compose.dev.yml down` (con `-v` borra sus datos).

## Pruebas y verificaciones

Todos los comandos se ejecutan en la raíz, después de `pnpm install`.

| Comando | Qué hace | Necesita |
| --- | --- | --- |
| `pnpm lint` | ESLint y Prettier (`--check`); `pnpm format` corrige el formato | — |
| `pnpm typecheck` | `tsc -b` en todo el monorepo | — |
| `pnpm test` | Unitarias y de componentes (proyectos `unit` y `web`) | — |
| `pnpm test:int` | Integración contra PostgreSQL real; levanta `postgres:16` con Testcontainers | Docker |
| `pnpm test:cov:unit` | `pnpm test` con cobertura; exige 90 % en dominio y 80 % en aplicación | — |
| `pnpm test:cov:total` | Todos los proyectos con cobertura; exige 70 % global | Docker |
| `pnpm trazabilidad` | Comprueba la trazabilidad BR/CA → pruebas y escribe `trazabilidad.md` | — |
| `pnpm build` | Compila `shared`, la API y la SPA | — |
| `pnpm test:e2e` | E2E con Playwright contra el Compose de pruebas (ver abajo) | Docker, Chromium |

Pruebas E2E: usan valores ficticios de `.env.test`, un proyecto de Compose propio (`sgd-test`) y su propio volumen, de modo que no tocan los datos de desarrollo. La API admite 5 inicios de sesión por minuto e IP y las pruebas usan 3: repetir `pnpm test:e2e` antes de un minuto puede dar `429`. La primera vez hay que instalar el navegador con `pnpm exec playwright install chromium`.

```sh
docker compose --env-file .env.test -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait
pnpm test:e2e
docker compose --env-file .env.test -f docker-compose.yml -f docker-compose.test.yml down -v
```

Cada título de prueba empieza por el identificador de su regla o criterio (`BR-33:`, `CA-INF-01:`, o `TEC:`); ver [docs/10](docs/10-estrategia-de-pruebas.md).

## Integración continua

`.github/workflows/ci.yml` se ejecuta en cada pull request hacia `main` y en cada push a `main`, con siete jobs: `lint`, `typecheck`, `unit`, `integration`, `security`, `build` y `e2e` ([docs/10 §8](docs/10-estrategia-de-pruebas.md)).

**Sin protección de rama.** El repositorio no usa protección de `main` (decisión del product owner): un check en rojo aparece en el PR, pero GitHub no impide fusionar. La regla es una convención: quien revisa no fusiona con un check en rojo ni sin la revisión humana ([docs/10 §8.2](docs/10-estrategia-de-pruebas.md)).

## Cómo trabajamos

- **Issues:** todo trabajo nace de un issue, con labels `type:*` y `mod:*` y un milestone (`M0 Definición` … `M4 SIG`).
- **Ramas:** `docs/`, `feat/`, `fix/` y `chore/` seguidas de `<issue>-<slug>`. `main` no tiene protección de rama; el merge lo hace siempre un humano.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/es/) en español.
- **PRs:** siguen la plantilla, cierran su issue (`Closes #n`) y requieren CI en verde (por convención) y revisión humana.
- **Desarrollo multiagente** con [Superpowers](docs/12-metodologia-desarrollo.md): brainstorming → plan → worktree → subagentes con TDD → revisión → verificación → PR.
- **Pruebas:** TDD obligatorio. Cada regla BR y cada criterio CA tienen su prueba automatizada ([estrategia](docs/10-estrategia-de-pruebas.md)).

## Autor

Simon Espino. Proyecto semestral de Tópicos.
