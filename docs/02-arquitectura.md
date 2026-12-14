---
title: "SGD — Arquitectura del MVP"
version: "0.3"
date: 2026-12-14
---

# Arquitectura del MVP

![Arquitectura del MVP](02-arquitectura-diagrama.png)

> El diagrama fuente es [02-arquitectura-alto-nivel.excalidraw](02-arquitectura-alto-nivel.excalidraw). La decisión de stack está en [ADR-001](decisiones/ADR-001-stack.md).

## 1. Vista general

El SGD es un **monolito modular** en Node.js + Hono, organizado según **Clean Architecture**. Lo consume una **SPA en React**. Los datos viven en **PostgreSQL**. Los PDF **no se almacenan**: se leen en memoria para extraer sus datos y después se descartan (BR-06). Todo el backend corre en **Docker Compose**.

## 2. Elementos del diagrama

| # | Elemento | Responsabilidad |
| --- | --- | --- |
| 1 | **Usuarios** | Los roles de [01-problema-outcome.md §3](01-problema-outcome.md) usan la aplicación desde el navegador |
| 2 | **React SPA** | Rutas y pantallas, con menús separados para *Administrativos* y *De valor* (BR-10). Formularios dinámicos según los campos del tipo |
| 3 | **shadcn/ui + Tailwind** | Componentes de interfaz accesibles (tablas, formularios, diálogos, semáforo) |
| 4 | **TanStack Query** | Llamadas a la API, caché e invalidación de las bandejas y del seguimiento después de cada acción |
| 5 | **Hono API** | Capa de **presentación**: rutas REST `/api/v1`, validación de entrada con Zod y traducción de errores ([05-api.md](05-api.md)) |
| 6 | **RBAC y auditoría** | Middleware que verifica la sesión y el permiso módulo + acción + alcance ([06-seguridad-rbac.md](06-seguridad-rbac.md)) y aporta el contexto de auditoría (usuario, IP) |
| 7 | **Casos de uso** | Capa de **aplicación**: orquesta cada operación (registrar documento, aprobar etapa, desactivar campo…) dentro de una transacción |
| 8 | **Entidades y reglas** | Capa de **dominio**: documento, flujo, etapa, campo, permiso, y las reglas BR-xx. No depende de ninguna librería externa |
| 9 | **Drizzle ORM** | Capa de **infraestructura**: repositorios que implementan los puertos del dominio sobre PostgreSQL |
| 10 | **Better Auth** | Infraestructura de autenticación: usuarios, sesiones y cookies |
| 11 | **Archivos PDF** → *Extractor PDF* | Adaptador que lee en memoria el texto del PDF subido, aplica las reglas de extracción del tipo (BR-25), calcula el SHA-256 y devuelve los valores propuestos. **No guarda el archivo** (BR-06) |
| 12 | **PostgreSQL** | Datos de negocio, bitácora y sesiones ([04-modelo-de-datos.md](04-modelo-de-datos.md)) |
| 13 | ~~Volumen PDF~~ | **Se elimina** en v0.2: el SGD no es un repositorio de archivos. Hay que actualizar el diagrama |
| 14 | **Docker Compose** | Orquesta los servicios `api` (que sirve también la SPA compilada), `db` (PostgreSQL) y el volumen `pgdata` |

## 3. Regla de dependencias

```
Presentación (Hono) → Aplicación (casos de uso) → Dominio (entidades y reglas)
Infraestructura (Drizzle, Better Auth, PDF) → implementa los puertos definidos en Dominio/Aplicación
```

- El **dominio** no importa Hono, Drizzle ni Better Auth.
- Los **casos de uso** dependen de **puertos** (interfaces), por ejemplo `DocumentoRepositorio`, `ExtractorPdf`, `Bitacora`, `Reloj` y `CalendarioHabil`. Las implementaciones se inyectan al arrancar la aplicación (*composition root*).
- Gracias a esto el dominio y los casos de uso se prueban **sin base de datos** (ver [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md)).

## 4. Flujo de una petición: «Aprobar etapa»

1. El usuario pulsa **Aprobar** en su bandeja (2). TanStack Query (4) envía `POST /api/v1/documentos/{administrativos|valor}/:id/acciones/aprobar`.
2. Hono (5) valida el cuerpo con Zod. El middleware (6) comprueba la sesión con Better Auth (10) y el permiso `TRAMITACION · APROBAR · <tipo>`.
3. El caso de uso `AprobarEtapa` (7) abre una **transacción**: carga el documento y su etapa, y las entidades (8) aplican BR-33, BR-36, BR-37, BR-38 y BR-65 (oficina propia).
4. Los repositorios Drizzle (9) guardan el nuevo estado y el `movimiento`. La bitácora inserta el evento con su hash encadenado (BR-70, BR-72), **en la misma transacción**.
5. Se hace commit, y se generan las notificaciones para el siguiente responsable (BR-48).
6. La API responde `200` con el documento actualizado. TanStack Query invalida las bandejas y el seguimiento.

## 4.1 Flujo de una petición: «Registrar desde PDF»

1. En el menú de su categoría, el registrador elige el tipo y sube el PDF. La SPA envía `POST /api/v1/documentos/{administrativos|valor}/extraer` (multipart).
2. El *Extractor PDF* (11) lee el texto **en memoria**, aplica las reglas de extracción del tipo (BR-25), calcula el SHA-256 y responde con los valores propuestos y las advertencias de duplicado (BR-07). **El archivo no se guarda.**
3. El usuario revisa y corrige el formulario y lo confirma. La SPA envía `POST /api/v1/documentos/{administrativos|valor}` con los datos, el nombre y el hash del PDF.
4. El caso de uso `RegistrarDocumento` asigna el número (BR-01, BR-02) y deja el documento `EN_TRAMITE` en la primera etapa, con el plazo corriendo (BR-32, BR-45). El movimiento `REGISTRAR` y la bitácora se guardan en la misma transacción.

## 5. Procesos en segundo plano

Un **job programado** dentro del proceso de la API (cada 15 minutos, configurable) recalcula el vencimiento y el `semaforo` de los documentos en curso, con 30 días hábiles por oficina y los feriados del mantenimiento (BR-45 a BR-47), y genera los avisos de *por vencer* y *vencido* (BR-48). También genera el sello diario de la bitácora a las 23:59, hora de Panamá (BR-75). Usa un *advisory lock* para que no se ejecute dos veces al mismo tiempo. Si la carga crece, se extrae a un servicio `worker` en el mismo Compose.

## 6. Estructura del monorepo (prevista)

```
apps/
  web/                    # React SPA (Vite, shadcn/ui, Tailwind, TanStack Query)
    src/features/         # administrativos/, valor/, bandejas/, seguimiento/, expedientes/, admin/, auditoria/, sig/
  api/                    # Hono
    src/presentacion/     # rutas, middleware (auth, rbac, auditoría), mapeo de errores
    src/aplicacion/       # casos de uso y puertos
    src/dominio/          # entidades, value objects, reglas (tramitacion/: máquina de estados, a quién le toca, requisitos y siguiente etapa)
    src/infraestructura/  # db (Drizzle schema, repositorios), auth (Better Auth), archivos, jobs
packages/
  shared/                 # esquemas Zod, tipos y enums compartidos
docker-compose.yml
```

## 7. Atributos de calidad

| Atributo | Cómo se atiende |
| --- | --- |
| Integridad | Transacciones, `CHECK` por categoría, bitácora de solo inserción con hash encadenado, SHA-256 del PDF de origen guardado en el documento |
| Seguridad | Better Auth, RBAC con todo denegado por defecto, cookies `HttpOnly` + `SameSite`, protección CSRF, validación con Zod |
| Configurabilidad | Tipos, campos, flujos y permisos guardados como datos, no como código |
| Trazabilidad | `movimiento` + `bitacora` y la línea de tiempo por documento |
| Rendimiento | Índices por estado, semáforo y texto; paginación en todas las listas |
| Portabilidad | Docker Compose con el volumen nombrado `pgdata` |

> **Despliegue y TLS:** el diagrama muestra el MVP. En producción, un **proxy inverso** (el de la institución, o Caddy/Nginx dentro del Compose) termina el TLS delante del servicio `api`. Las cookies `Secure` y HSTS (ver [06-seguridad-rbac.md](06-seguridad-rbac.md)) dependen de ese proxy.
