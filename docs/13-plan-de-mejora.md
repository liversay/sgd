# Plan de mejora del SGD

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.9 | 2026-12-14 | Las seis fases, los pendientes del contrato y los límites de peticiones hechos |

Este plan sale de una revisión completa de la aplicación cuando el backlog M0–M4 ya estaba cerrado. En ese momento, el typecheck pasaba limpio, las 839 pruebas unitarias y web estaban en verde y `pnpm audit --prod` no encontraba vulnerabilidades. El plan no agrega funciones nuevas: corrige diferencias con la especificación y prepara el sistema para crecer.

## 1. Hallazgos

| # | Hallazgo | Evidencia | Impacto |
| --- | --- | --- | --- |
| H1 | La API no controla las ediciones simultáneas, aunque el contrato lo exige | [05 §1](05-api.md) pide `If-Match` en `PATCH` y `PUT` y `412 EDICION_CONCURRENTE`; la API solo devuelve `ETag` en documentos y nunca lo valida | Si dos personas editan el mismo recurso, gana la última y el cambio de la primera se pierde sin aviso |
| H2 | La SPA se descarga en un único archivo de unos 565 KB | `apps/web/dist/assets/index-*.js`; no hay `React.lazy`; `new QueryClient()` sin configurar en `apps/web/src/main.tsx` | La primera carga es lenta; se vuelven a pedir los datos al volver a la pestaña y se reintentan los errores 4xx |
| H3 | Los fallos de los procesos en segundo plano solo quedan en la consola | `console.error` en `apps/api/src/main.ts` para el job de plazos y el sello; no hay log estructurado con `traceId` ([05 §1](05-api.md) lo promete) | Si el sello o el recálculo de plazos falla, nadie se entera |
| H4 | La documentación dice cosas que ya no son ciertas | [06 §3](06-seguridad-rbac.md) da como pendientes #17 y #29; notas «Hoy (#…)» en [05](05-api.md); estado del README; el CHANGELOG no tiene versión cerrada | La especificación es la fuente de verdad y hoy contradice el código |
| H5 | Las búsquedas por texto se volverán lentas con muchos documentos | `ILIKE '%…%'` en `apps/api/src/infraestructura/db/tramitacion-pg.ts`, sin índice trigrama ni `unaccent` | Cada búsqueda recorre la tabla completa al crecer el volumen ([10](10-estrategia-de-pruebas.md) pide p95 < 2 s); «gestion» no encuentra «gestión» |
| H6 | Hay archivos demasiado grandes y lógica en la capa equivocada | `servicio-tramitacion.ts` (913 líneas) y `servicio-documentos.ts` (873) en la capa de aplicación; `dominio/` no tiene `tramitacion/`; `PantallaInicio` sin pruebas; las pruebas no revisan la accesibilidad | Cuesta más cambiar el código y la arquitectura se aleja de [02](02-arquitectura.md) |

## 2. Fases

| Fase | Trabajo | Esfuerzo | Hallazgo |
| --- | --- | :-: | :-: |
| 1. Corrección | Exigir `If-Match` en todos los `PATCH` y `PUT`, dentro de la misma transacción que la edición: `428` si falta y `412` si el recurso cambió. `ETag` en las respuestas, y `actualizadoEn` en los listados para que la SPA lo pueda enviar. La SPA manda la versión y, si hay conflicto, avisa y recarga los datos. Pruebas unitarias y de integración, y criterios de aceptación en [09](09-criterios-de-aceptacion.md) | M | H1 |
| 2. Documentación al día | Corregir [06 §3](06-seguridad-rbac.md), quitar las notas «Hoy (#…)» de [05](05-api.md), actualizar el estado del README y cerrar el CHANGELOG como `v1.0.0` | S | H4 |
| 3. Rendimiento web | Cargar cada pantalla por separado (`React.lazy`) y los gráficos del SIG aparte. Configurar `QueryClient` (`staleTime` y sin reintentos en 4xx). Presupuesto de tamaño del bundle en el job `build` de la CI | S–M | H2 |
| 4. Operación | Logger estructurado (pino) con `traceId` en las peticiones y en los procesos en segundo plano. Mostrar la hora del último sello y del último recálculo de plazos | M | H3 |
| 5. Búsquedas | Migración con `pg_trgm` y `unaccent`, e índices GIN sobre número, asunto y descripción | S | H5 |
| 6. Mantenibilidad | Mover a `dominio/tramitacion/` la máquina de estados y el cálculo de la siguiente etapa, como funciones puras con cobertura de dominio del 90 %. Partir `servicio-documentos` por categoría. Prueba de `PantallaInicio` y revisión de accesibilidad con axe en la E2E | L | H6 |

**Orden:** la fase 1 va primero porque es la única que corrige un defecto. La 2 conviene hacerla en la misma tanda. Las fases 3 y 5 son de bajo riesgo. La 6 queda para el final, porque toca mucho código que hoy funciona.

### Diferencias que quedan fuera de las fases

Al poner la documentación al día (fase 2) aparecieron tres diferencias entre el contrato y el código que ninguna fase cubría. Ya están implementadas (CA-SEG-10, CA-SEG-11, CA-EXT-09 y CA-TIP-14 en [09](09-criterios-de-aceptacion.md)):

- La consulta de documentos admite `claseValor`, `fechaVencimientoDesde`, `fechaVencimientoHasta` y `orden`.
- `POST …/extraer` responde `429` después de 20 peticiones por minuto del mismo usuario.
- `GET /tipos-documento/:id/esquema-formulario` admite `documentoId`, y la corrección de un devuelto muestra en solo lectura los campos que el tipo ya no usa.

Después se completaron los otros límites de [06 §8.4](06-seguridad-rbac.md): cambio de contraseña (3 por minuto), exportaciones (10 por hora) y el general de `/api/v1` (300 por minuto), todos por usuario (CA-AUT-09, CA-AUT-10 y CA-AUD-07).

## 3. Historial

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-14 | Primera versión, a partir de la revisión de la aplicación |
| 0.2 | 2026-12-14 | Fase 1 hecha: `If-Match` obligatorio en la API (`428` y `412`), versión en los listados y la SPA, CA-CON-01 a 07 en [09 §21](09-criterios-de-aceptacion.md) |
| 0.3 | 2026-12-14 | Fase 2 hecha: [04](04-modelo-de-datos.md) v0.13, [05](05-api.md) v0.25 y [06](06-seguridad-rbac.md) v0.11 sin notas de issues cerrados; CHANGELOG cerrado como 1.0.0; diferencias que quedan fuera de las fases |
| 0.4 | 2026-12-14 | Fase 3 hecha: cada sección se carga con `React.lazy` (el script inicial baja de 166 a 132 KB con gzip); consultas vigentes 30 s, sin reintentos en 4xx y vencidas tras cada edición guardada; presupuesto de tamaño en el job `build` ([10 §7.1](10-estrategia-de-pruebas.md)) |
| 0.5 | 2026-12-14 | Fase 4 hecha, con un ajuste: en lugar de pino, un registro JSON propio (`infraestructura/registro-json.ts`) solo para los procesos automáticos, que no tienen `X-Request-Id`. Los logs de las peticiones ya llevan ese identificador y conservan su formato, que [06](06-seguridad-rbac.md) y las pruebas fijan. Un monitor anota cada ejecución del job de plazos y del sello; `GET /auditoria/procesos` y la pantalla de Auditoría muestran su estado (CA-AUD-05 y 06) |
| 0.6 | 2026-12-14 | Fase 5 hecha: migración `0013` con `pg_trgm`, `unaccent`, la función `sgd_normalizar` e índices trigrama sobre número, asunto, descripción, remitente y destinatario; la consulta, la bandeja y la exportación de documentos buscan sin tildes ni mayúsculas ([04 §3.2](04-modelo-de-datos.md)) |
| 0.7 | 2026-12-14 | Fase 6 hecha. `dominio/tramitacion/`: máquina de estados (`estados.ts`), a quién le toca un documento (`responsable.ts`), campos requeridos y comentario mínimo (`requisitos.ts`) y siguiente etapa (`etapas.ts`, antes en `dominio/documentos/`), todo con pruebas. `servicio-documentos` se parte en `categorias.ts`, `datos-valor.ts`, `visibilidad.ts` y `comun.ts`. `PantallaInicio` tiene pruebas. La E2E revisa la accesibilidad con axe ([10 §7.1](10-estrategia-de-pruebas.md)), que encontró y dejó corregidos el nombre accesible del logo y de la campana de avisos (WCAG 2.5.3) y la animación de entrada sin «reducir movimiento» |
| 0.8 | 2026-12-14 | Los tres pendientes del contrato, implementados |
| 0.9 | 2026-12-14 | Los límites de peticiones que faltaban, implementados |
