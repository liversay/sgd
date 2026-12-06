---
title: "ADR-001 — Stack tecnológico del MVP"
status: "Aceptada"
date: 2026-12-06
---

# ADR-001: Stack tecnológico del MVP

## Contexto
El SGD necesita una interfaz web con formularios dinámicos (los campos varían según el tipo de documento), bandejas que se actualizan con frecuencia, una API con control de acceso fino (módulo + acción + categoría/tipo), una bitácora transaccional verificable y consultas agregadas para el SIG. El equipo es pequeño, desarrolla con agentes de IA (ver [12-metodologia-desarrollo.md](../12-metodologia-desarrollo.md)) y necesita un stack tipado de punta a punta para que agentes y humanos compartan contratos.

## Decisión

| Capa | Tecnología | Motivo |
| --- | --- | --- |
| Frontend | **React SPA** (Vite) | La app está detrás de un login y no necesita SSR ni SEO |
| UI | **shadcn/ui + Tailwind CSS** | Componentes accesibles que se copian al repo (sin dependencia cerrada) y diseño consistente |
| Estado del servidor | **TanStack Query** | Caché, invalidación de las bandejas después de cada acción, reintentos |
| API | **Hono** sobre Node.js | Liviano, tipado, middleware simple para autenticación, RBAC y auditoría; cliente RPC tipado (`hc`) |
| ORM | **Drizzle ORM** | SQL explícito, tipos inferidos, migraciones versionadas, soporte de `jsonb` y `CHECK` |
| Autenticación | **Better Auth** | Sesiones, adaptador Drizzle, se integra con Hono; el RBAC propio va encima |
| Base de datos | **PostgreSQL** | Transacciones, `jsonb` + GIN, búsqueda de texto, `numeric` exacto para los montos |
| Validación | **Zod** (en `packages/shared`) | Un mismo esquema en el cliente y en el servidor, y esquemas dinámicos para los campos adicionales |
| Arquitectura | **Monolito** con Clean Architecture | Ver [02-arquitectura.md](../02-arquitectura.md) |
| Ejecución | **Docker Compose** | API, PostgreSQL y un volumen de PDF reproducibles en cualquier equipo |
| Pruebas | Vitest, Testing Library, Playwright | Ver [10-estrategia-de-pruebas.md](../10-estrategia-de-pruebas.md) |
| Lenguaje | **TypeScript** estricto en todo el monorepo | Contratos compartidos entre la web y la API |

## Alternativas consideradas
- **Next.js (full-stack):** se descarta porque no hace falta SSR y porque separar la SPA de la API simplifica la arquitectura en capas.
- **NestJS / Express:** NestJS trae más estructura de la necesaria y Express ofrece menos tipado. Hono cubre lo que se necesita con menos código.
- **Prisma:** se prefiere Drizzle por su control del SQL (`CHECK`, triggers, índices GIN) y porque no requiere un motor aparte.
- **Microservicios:** el dominio y el equipo no lo justifican, así que se opta por un monolito modular.

## Consecuencias
- (+) Tipos compartidos entre el frontend y la API, y contratos que los agentes pueden verificar con las pruebas.
- (+) Agregar campos y tipos de documento no requiere migraciones (`jsonb`).
- (−) Los formularios dinámicos y el RBAC por alcance se implementan a mano.
- (−) El job de plazos corre en el mismo proceso que la API. Si crece, se extrae a un worker.
