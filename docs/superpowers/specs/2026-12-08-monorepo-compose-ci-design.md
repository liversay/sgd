# Diseño: Monorepo, Docker Compose y CI (issue #14)

## Intención
Dejar un **esqueleto que funciona de punta a punta** (navegador → API → PostgreSQL), con las pruebas y la CI listas, para que cada issue siguiente solo agregue negocio. Sin lógica de negocio.

## Objetivos
- `docker compose up` levanta la aplicación completa (CA-INF-01).
- Los cuatro niveles de prueba (unitarias, integración, componentes, E2E) corren en local y en CI, cada uno con una prueba real.
- Un PR con una prueba en rojo queda marcado en rojo (CA-INF-03).
- El README explica cómo levantar y probar el proyecto desde cero.

## No objetivos
- Tablas de negocio, Better Auth (#15), RBAC (#16), bitácora, menús o pantallas de negocio.
- Jobs nocturnos `perf` y `e2e-navegadores`: se agregan cuando haya algo que medir.
- Despliegue a producción y proxy TLS.

## Anti-objetivos
- Estructura vacía «por si acaso»: solo se crean las carpetas y abstracciones que usa `salud`.
- Una CI que pase en verde sin ejecutar pruebas.

## Restricciones
- Stack de [ADR-001](../../decisiones/ADR-001-stack.md); capas y regla de dependencias de [02-arquitectura.md](../../02-arquitectura.md).
- Convenciones de pruebas, CI y cobertura de [10-estrategia-de-pruebas.md](../../10-estrategia-de-pruebas.md).
- Sin volumen ni almacenamiento de PDF (BR-06). Sin secretos en el repositorio: `.env.example` y `.env.test` con valores ficticios.

## Enfoques considerados (esquema de base de datos)
| Enfoque | A favor | En contra |
| --- | --- | --- |
| **A. Migración mínima** (elegido por el product owner) | Cada tabla nace con su prueba y su lógica | CA-INF-02 se reparte entre varios issues |
| B. Todo el esquema en #14 | Base lista de una vez | Issue muy grande; tablas sin uso durante semanas |

Consecuencia de A: en `docs/09`, CA-INF-02 conserva su ID y cada fila de ejemplos indica su issue: filas de `permiso` → #16, de `area` → #17, de `documento` → #19, de `bitacora` → #25.

## Diseño

### Estructura
```
apps/api/src/{dominio,aplicacion,infraestructura,presentacion}   apps/api/test/{integracion,contratos,falsos}
apps/web/src/                    # SPA
packages/shared/src/             # esquemas Zod compartidos
e2e/                             # Playwright
docker/  Dockerfile  docker-compose.yml  docker-compose.test.yml
```

### Versiones
Node 22, pnpm 12, **TypeScript 6.0** (no 7: `typescript-eslint` aún no lo admite), Hono 5, Drizzle 0.45, Zod 4, Vite 8, React 19, Tailwind 4, shadcn/ui, TanStack Query 5, Vitest 5, Playwright 1.65, ESLint 10 + Prettier, PostgreSQL 16, driver `pg`. Las versiones exactas quedan fijadas en `pnpm-lock.yaml`.

### Endpoint `GET /api/v1/salud`
Público (sin sesión). Sigue las convenciones de [05-api.md](../../05-api.md) y se agrega a ese contrato.
- `200` → `{ "datos": { "estado": "ok", "baseDatos": "ok" } }`
- `503` → `{ "error": { "codigo": "SERVICIO_NO_DISPONIBLE", "mensaje": "La base de datos no responde.", "traceId": "…" } }`, sin detalles internos.
- La comprobación tiene un tiempo máximo de 2 s.

Recorrido por capas: ruta Hono → caso de uso `ComprobarSalud` → puerto `VerificadorBaseDatos` → adaptador Drizzle (`select 1`). El esquema Zod de la respuesta vive en `packages/shared`.

Toda respuesta lleva `X-Request-Id` y las cabeceras de seguridad de [06-seguridad-rbac.md §8.5](../../06-seguridad-rbac.md).

### Base de datos
- Dos usuarios desde el inicio ([06 §8.6](../../06-seguridad-rbac.md)): `sgd_owner` (migraciones) y `sgd_app` (API en ejecución), creados por un script de inicialización del contenedor.
- Primera migración: sin tablas de negocio; solo `CONNECT` y `USAGE` del esquema para `sgd_app`. **No hay privilegios por defecto:** cada migración futura concede explícitamente lo que su tabla necesita según [06 §8](../../06-seguridad-rbac.md). Así ninguna tabla nace con permisos de más.
- Las migraciones se aplican al arrancar, antes de que la API acepte peticiones; si fallan, el contenedor termina con error.

### Web
Una página con el nombre del sistema y el estado de la conexión, obtenido con TanStack Query y mostrado con componentes shadcn/ui. La API sirve la SPA compilada; en desarrollo, Vite redirige `/api` a la API.

### Compose
Servicios `api` y `db`, con *healthcheck*, y el volumen `pgdata`. La API publica el puerto 3000. PostgreSQL no se publica. Las contraseñas vienen de `.env`; el compose falla si faltan. Para desarrollar con la API en el equipo, `docker-compose.dev.yml` publica la base solo en `127.0.0.1`.

### Pruebas mínimas
| Nivel | Prueba |
| --- | --- |
| Unitaria | `ComprobarSalud` con un verificador falso (responde y no responde) |
| Integración | `GET /api/v1/salud` contra PostgreSQL real (200), con la base caída (503), cabeceras de seguridad y que `sgd_app` no puede crear tablas |
| Componentes | La página muestra «conectada» o «sin conexión» (MSW) |
| E2E | **CA-INF-01**: sobre Compose, la SPA servida por `api` muestra la base conectada y no existe volumen de PDF |

La integración usa Testcontainers en local y el servicio `postgres` en CI, con una base por *worker* creada desde una plantilla ([10 §5.4](../../10-estrategia-de-pruebas.md)).

### CI
`.github/workflows/ci.yml` con `lint`, `typecheck`, `unit`, `integration`, `security`, `build` y `e2e`, con las dependencias y artefactos de [10 §8](../../10-estrategia-de-pruebas.md) y la cobertura de §9: `unit` exige los umbrales de dominio (90 %) y aplicación (80 %); `integration` corre todos los proyectos de Vitest con PostgreSQL y exige el umbral global (70 %). No hace falta un job para unir coberturas.

Ajustes menores a `docs/10`: Vitest 5 usa `test.projects` en lugar de `vitest.workspace.ts` (§5.1), y se describe dónde se exige cada umbral (§8.1). Node 22 es el que está instalado; tiene soporte hasta abril de 2027.

## Dos cambios a `docs/10` (necesitan tu aprobación)
1. **Trazabilidad incremental.** §4 dice que `pnpm trazabilidad` falla si *algún* CA o BR no tiene prueba: la CI estaría en rojo hasta terminar el proyecto. Propuesta: la consistencia (identificadores que existen, toda regla con escenario) falla siempre. `trazabilidad.config.json` lista los **CA exigidos**; cada PR agrega los suyos. «Sin prueba» falla solo para esos CA y para las BR de su línea **Verifica**. En #14 se exige CA-INF-01. CA-INF-02 se agrega al completarse #25, el último que aporta filas. CA-INF-03 queda exento, porque se comprueba en la configuración de GitHub.
2. **Sin `dependency-review-action`.** En un repositorio privado requiere GitHub Advanced Security. El job `security` queda con `pnpm audit --audit-level=high` y `gitleaks`.

## Después del PR (a cargo del product owner)
Activar en GitHub la protección de `main` con los siete checks requeridos. CA-INF-03 no se cumple por completo sin ella.

## Queda a criterio de quien implementa
Nombres internos de archivos, configuración de ESLint/Prettier/tsconfig, etapas del Dockerfile y orden de las tareas.
