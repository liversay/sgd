---
title: "SGD — Indicadores del SIG"
version: "0.1"
date: 2026-12-06
---

# Indicadores del Sistema de Información Gerencial (SIG)

Este documento define los indicadores que el SGD entrega a la Gerencia y a las jefaturas, cómo se calculan sobre el [modelo de datos](04-modelo-de-datos.md) y cómo se presentan. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md). El problema que resuelve está en [01-problema-outcome.md §2](01-problema-outcome.md): hoy la dirección *no sabe cuántos documentos entran, cuánto tardan, dónde se atascan ni cuánto dinero está en trámite*.

## 1. Propósito

- Dar a la dirección **información confiable para gestionar** a partir de lo que ya se registra al tramitar, sin recopilar datos a mano (BR-80).
- Responder cuatro preguntas: **cuánto entra y sale**, **cuánto tarda y dónde se atasca**, **quién carga con el trabajo** y **cuánto dinero está comprometido en trámite**.
- Detectar a tiempo los riesgos de los documentos de valor: órdenes de compra detenidas, cobros sin gestionar y contratos que vencen sin aviso.

## 2. Usuarios

| Usuario | Rol (`rol.codigo`) | Qué ve | Uso típico |
| --- | --- | --- | --- |
| **Gerencia / Dirección** | `GERENCIA` | Todas las áreas, categorías y tipos que su permiso `SIG · VER` le permite (BR-60) | Revisión semanal o mensual, comparación entre áreas, montos en trámite |
| **Jefaturas de área** | `APROBADOR` y jefe del área (`area.jefe_usuario_id`) | Su área y sus áreas hijas (`area.area_padre_id`) | Control diario de vencidos, carga de su equipo y plazos |
| **Auditor** (secundario) | `AUDITOR` | Indicador de anulados y su detalle | Revisión de anulaciones y de su motivo |

El acceso al módulo exige el permiso `SIG · VER`; la exportación exige `SIG · EXPORTAR` (§9).

## 3. Dimensiones de análisis

| Dimensión | Origen en el modelo | Notas |
| --- | --- | --- |
| **Período** | `documento.creado_en` para el volumen de entrada; `movimiento.ocurrido_en` para salidas, tiempos y cumplimiento | Día, semana ISO, mes, trimestre y año. Los cortes se hacen en la zona horaria de la organización (las fechas se guardan en UTC) |
| **Área** | `etapa.area_id` (vía `movimiento.etapa_id` o `documento.etapa_actual_id`) | Para documentos abiertos, el área es la de su **etapa actual**. Para tiempos, la de la **etapa en que ocurrió** el movimiento. Se puede agrupar por `area.area_padre_id` |
| **Categoría** | `documento.categoria` | `ADMINISTRATIVO` / `VALOR` (BR-10) |
| **Tipo** | `documento.tipo_documento_id` → `tipo_documento` | Incluye tipos desactivados con datos históricos (BR-23) |
| **Subtipo** | `documento.subtipo_documento_id` → `subtipo_documento` | Solo `VALOR` (BR-15) |
| **Tercero** | `documento.tercero_id` → `tercero` | Solo `VALOR`; se muestra `razon_social` e `identificacion` |
| **Moneda** | `documento.moneda_codigo` | Filtra por la moneda original; los montos siempre se informan en moneda base (BR-81) |

Dimensiones auxiliares: **estado** (`documento.estado`), **semáforo** (`documento.semaforo`), **etapa** (`etapa.orden`, `etapa.nombre`) y **usuario** (`movimiento.usuario_id`).

## 4. Definiciones comunes

Las fórmulas del catálogo (§5) usan estas definiciones para no repetirlas.

| Símbolo | Definición |
| --- | --- |
| `NO_ANULADO(d)` | `d.estado <> 'ANULADO'` |
| `ABIERTO(d)` | `d.estado IN ('REGISTRADO','EN_TRAMITE','DEVUELTO')` |
| `EN_CURSO(d)` | `d.estado IN ('EN_TRAMITE','DEVUELTO')`: enviado a trámite y aún no cerrado (BR-32, BR-35) |
| `CIERRE_ETAPA(m)` | `m.etapa_id IS NOT NULL AND m.accion IN ('APROBAR','RECHAZAR','DEVOLVER','REENVIAR')`: movimientos que cierran la permanencia de un documento en una etapa |
| `enviado_en(d)` | `MIN(m.ocurrido_en)` de los movimientos de `d` con `m.accion = 'ENVIAR'` |
| `finalizado_en(d)` | `MIN(m.ocurrido_en)` de los movimientos de `d` con `m.estado_nuevo = 'FINALIZADO'` |
| `cerrado_en(d)` | `MIN(m.ocurrido_en)` de los movimientos de `d` con `m.estado_nuevo IN ('FINALIZADO','RECHAZADO')` |
| `entrada(m)` | `m.ocurrido_en - m.duracion_etapa_seg * interval '1 second'`: momento en que el documento entró a la etapa de `m` |
| `dh(a, b)` | Días hábiles entre `a` y `b` (§6.2) |
| `area(m)` | `etapa.area_id` de `m.etapa_id` |
| `area_actual(d)` | `etapa.area_id` de `d.etapa_actual_id` |
| `tc(d)` | `tipo_cambio.valor` de `d.moneda_codigo` con la mayor `fecha <= d.creado_en::date` (fecha local); `1` si `d.moneda_codigo` es la moneda con `moneda.es_base = true` |
| `monto_base(d)` | `d.monto * tc(d)` (BR-81) |
| `PERIODO(x)` | `x >= :desde AND x < :hasta` |

## 5. Catálogo de indicadores

### 5.1 Volumen

#### IND-01 · Documentos registrados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos entran a la organización en el período? |
| Fórmula | `COUNT(d.id)` de `documento d` con `PERIODO(d.creado_en)`. Incluye los anulados, porque consumieron número (BR-03); su cantidad se muestra aparte en IND-22 |
| Unidad | documentos |
| Granularidad | período × categoría × tipo × subtipo; área de registro (§10, V-03) |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tarjeta KPI con variación frente al período anterior + línea por semana |

#### IND-02 · Documentos finalizados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos trámites se completan con éxito en el período? |
| Fórmula | `COUNT(DISTINCT m.documento_id)` de `movimiento m` con `m.estado_nuevo = 'FINALIZADO'` y `PERIODO(m.ocurrido_en)`, unido a `documento d` con `NO_ANULADO(d)`. Los archivados (`ARCHIVADO`) cuentan, porque pasaron antes por `FINALIZADO` (BR-40) |
| Unidad | documentos |
| Granularidad | período × categoría × tipo × subtipo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tarjeta KPI + línea de entradas (IND-01) frente a salidas (IND-02) |

#### IND-03 · Documentos en trámite (stock)

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos siguen abiertos hoy y dónde están? |
| Fórmula | `COUNT(d.id)` con `EN_CURSO(d)` a la fecha de corte. Se informa aparte `COUNT(d.id)` con `d.estado = 'REGISTRADO'` (registrados aún no enviados a trámite) |
| Unidad | documentos |
| Granularidad | instantánea × `area_actual(d)` × categoría × tipo × estado |
| Quién lo ve | Gerencia, jefaturas (su área) |
| Visualización | Tarjeta KPI + barras horizontales apiladas por área (`EN_TRAMITE` / `DEVUELTO`) |

#### IND-04 · Composición por categoría, tipo y estado

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué clase de documentos mueve la organización y en qué estado se encuentran? |
| Fórmula | `COUNT(d.id)` de `documento d` con `PERIODO(d.creado_en)`, agrupado por `d.categoria`, `tipo_documento.nombre`, `subtipo_documento.nombre` y `d.estado` |
| Unidad | documentos y % del total |
| Granularidad | período × categoría × tipo × subtipo × estado |
| Quién lo ve | Gerencia |
| Visualización | Barras horizontales apiladas por estado, una barra por tipo, ordenadas por volumen |

### 5.2 Tiempos

#### IND-05 · Tiempo de ciclo total

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto tarda un documento desde que se registra hasta que se finaliza? |
| Fórmula | Para cada `documento d` con `finalizado_en(d)` en el período y `NO_ANULADO(d)`: `ciclo(d) = dh(d.creado_en, finalizado_en(d))`. Se informan `AVG(ciclo)`, `percentile_cont(0.5)` (mediana) y `percentile_cont(0.9)` (p90). Variante *tiempo de trámite*: `dh(enviado_en(d), finalizado_en(d))`, que excluye la espera antes del envío |
| Unidad | días hábiles (1 decimal) |
| Granularidad | período de finalización × categoría × tipo × subtipo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tres tarjetas KPI (promedio, mediana, p90) + histograma de ciclo por tipo |

#### IND-06 · Tiempo por etapa

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿En qué etapa del flujo se consume el tiempo? |
| Fórmula | Sobre `movimiento m` con `CIERRE_ETAPA(m)`, `PERIODO(m.ocurrido_en)` y documento `NO_ANULADO`: `t(m) = dh(entrada(m), m.ocurrido_en)`. Se informan `AVG`, mediana y p90 de `t(m)` y `SUM(m.duracion_etapa_seg)/3600` como horas naturales. Comparación con el plazo: `AVG(t(m)) / etapa.plazo_dias_habiles` |
| Unidad | días hábiles; % del plazo |
| Granularidad | período × tipo × versión de flujo (`etapa.flujo_id`) × etapa (`etapa.orden`, `etapa.nombre`) |
| Quién lo ve | Gerencia, jefaturas (etapas de su área) |
| Visualización | Barras horizontales por etapa en el orden del flujo, con una marca del plazo de la etapa |

#### IND-07 · Tiempo por área

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué áreas resuelven más rápido o más lento? |
| Fórmula | Igual que IND-06, agrupado por `area(m)`. Mediana y p90 de `t(m)`, y `% del plazo` ponderado: `SUM(t(m)) / SUM(etapa.plazo_dias_habiles)` |
| Unidad | días hábiles; % del plazo |
| Granularidad | período × área × categoría × tipo |
| Quién lo ve | Gerencia; cada jefatura ve su área frente al promedio de la organización |
| Visualización | Barras horizontales ordenadas por mediana, con bigote hasta el p90 |

### 5.3 Cumplimiento y vencimientos

#### IND-08 · Cumplimiento de plazos por etapa (% a tiempo)

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de las etapas se resuelve dentro del plazo? |
| Fórmula | `100 * COUNT(m.id) FILTER (WHERE NOT m.vencido) / NULLIF(COUNT(m.id), 0)` sobre `movimiento m` con `CIERRE_ETAPA(m)`, `PERIODO(m.ocurrido_en)` y documento `NO_ANULADO` (BR-82). Se usa el indicador `m.vencido` que se guardó al ejecutar la acción, no se recalcula |
| Unidad | % |
| Granularidad | período × área × etapa × categoría × tipo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tarjeta KPI con meta (p. ej. 90 %) + línea mensual por área |

#### IND-09 · Cumplimiento de plazos por documento

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los trámites terminados pasó por todas sus etapas sin vencerse? |
| Fórmula | Sobre los documentos con `cerrado_en(d)` en el período y `NO_ANULADO(d)`: `100 * COUNT(d) FILTER (WHERE NOT EXISTS movimiento m de d con CIERRE_ETAPA(m) AND m.vencido) / COUNT(d)` |
| Unidad | % |
| Granularidad | período × categoría × tipo |
| Quién lo ve | Gerencia |
| Visualización | Tarjeta KPI |

#### IND-10 · Documentos vencidos

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos están hoy fuera de plazo y en qué área? |
| Fórmula | `COUNT(d.id)` con `EN_CURSO(d)` y `d.semaforo = 'VENCIDO'`. Se informa también `d.semaforo = 'POR_VENCER'` como alerta temprana (BR-46). Proporción: vencidos / `IND-03` |
| Unidad | documentos; % del stock |
| Granularidad | instantánea × `area_actual(d)` × etapa × categoría × tipo |
| Quién lo ve | Gerencia, jefaturas (su área) |
| Visualización | Tarjeta KPI en rojo + barras por área con el semáforo (en tiempo / por vencer / vencido) |

#### IND-11 · Antigüedad de los vencidos

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Hace cuánto están vencidos los documentos atrasados? |
| Fórmula | Para cada `d` con `EN_CURSO(d)` y `d.semaforo = 'VENCIDO'`: `atraso(d) = dh(d.etapa_vence_en, now())`. Se agrupa en tramos: 1–5, 6–10, 11–20 y más de 20 días hábiles. Se informan también el máximo y la mediana |
| Unidad | días hábiles; documentos por tramo |
| Granularidad | instantánea × área × tipo × tramo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Barras apiladas por tramo para cada área + tabla de los 20 más atrasados (detalle sujeto a §9.2) |

#### IND-12 · Ranking de cuellos de botella

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué áreas frenan el flujo y deben atenderse primero? |
| Fórmula | Por `area_id`, se combinan: (a) vencidos actuales (IND-10), (b) p90 de `t(m)` en el período (IND-07) y (c) `100 − IND-08`. El orden es por (a) descendente, luego (b) y luego (c). Se muestra además la **espera acumulada**: `SUM(dh(d.etapa_ingreso_en, now()))` de los `EN_CURSO(d)` del área |
| Unidad | posición; documentos; días hábiles; % |
| Granularidad | período × área (top 10) |
| Quién lo ve | Gerencia |
| Visualización | Tabla ordenada con barras en línea en cada columna y flecha de tendencia frente al período anterior |

### 5.4 Carga de trabajo

#### IND-13 · Carga de trabajo por área

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto trabajo pendiente tiene cada área y cuánto resuelve? |
| Fórmula | **Pendientes:** `COUNT(d.id)` con `EN_CURSO(d)` agrupado por `area_actual(d)`. **Resueltos:** `COUNT(m.id)` con `CIERRE_ETAPA(m)` y `PERIODO(m.ocurrido_en)` agrupado por `area(m)`. **Pendientes por persona:** pendientes / número de `usuario` activos del área con el rol de la etapa (`usuario_rol.rol_id = etapa.rol_id`) |
| Unidad | documentos; documentos por persona |
| Granularidad | instantánea (pendientes) y período (resueltos) × área × categoría |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Barras agrupadas pendientes frente a resueltos por área |

#### IND-14 · Carga de trabajo por usuario

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cómo se reparte el trabajo entre las personas de un área? |
| Fórmula | `COUNT(m.id)` de `movimiento m` con `CIERRE_ETAPA(m)` y `PERIODO(m.ocurrido_en)`, agrupado por `m.usuario_id` y `m.accion`. Complementos: `AVG(t(m))` del usuario y `% m.vencido`. La carga **pendiente** no se asigna a una persona sino a la etapa (área + rol); ver §10, V-04 |
| Unidad | acciones; días hábiles; % |
| Granularidad | período × usuario (dentro de su área) × acción |
| Quién lo ve | Jefatura de su propia área. La Gerencia ve los agregados por área, no el detalle por persona |
| Visualización | Barras horizontales apiladas por acción (aprobar / devolver / rechazar / reenviar), una por usuario |

### 5.5 Calidad del trámite

#### IND-15 · Tasa de devolución

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los documentos se devuelve al menos una vez? |
| Fórmula | `100 * COUNT(DISTINCT d) con algún movimiento m.accion = 'DEVOLVER' / COUNT(DISTINCT d)`, sobre los documentos con `enviado_en(d)` en el período y `NO_ANULADO(d)`. Complemento: devoluciones por documento = `COUNT(m) FILTER (WHERE m.accion='DEVOLVER') / COUNT(DISTINCT d)` |
| Unidad | %; devoluciones por documento |
| Granularidad | período × área que devuelve (`area(m)`) × etapa de destino (`m.etapa_destino_id`) × tipo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tarjeta KPI + matriz área que devuelve × etapa de destino |

#### IND-16 · Tasa de rechazo

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los trámites cerrados termina rechazada? |
| Fórmula | `100 * COUNT(d) con m.estado_nuevo = 'RECHAZADO' / COUNT(d) cerrados`, donde *cerrados* son los `d` con `cerrado_en(d)` en el período y `NO_ANULADO(d)` |
| Unidad | % |
| Granularidad | período × área que rechaza × categoría × tipo × subtipo × tercero |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Tarjeta KPI + barras por tipo |

#### IND-17 · Motivos de devolución y de rechazo

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Por qué se devuelven o rechazan los documentos? |
| Fórmula | `movimiento.comentario` de los movimientos con `m.accion IN ('DEVOLVER','RECHAZAR')` en el período. Hoy el motivo es **texto libre** (BR-34, BR-35), así que el MVP muestra la lista de comentarios y los términos más frecuentes. Con un catálogo de motivos (§10, V-05) sería `COUNT(m.id)` por motivo |
| Unidad | menciones; % del total |
| Granularidad | período × acción × área × tipo |
| Quién lo ve | Gerencia, jefaturas |
| Visualización | Pareto de motivos (cuando exista el catálogo); en el MVP, tabla de comentarios con filtro (sujeta a §9.2) |

### 5.6 Documentos de valor

#### IND-18 · Monto en trámite en moneda base

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto dinero está comprometido en documentos que aún no se resuelven? |
| Fórmula | `SUM(monto_base(d))` de `documento d` con `d.categoria = 'VALOR'` y `EN_CURSO(d)`, convertido con `tipo_cambio` a la fecha del documento (BR-81). Se informa aparte el número de documentos sin tipo de cambio disponible, que quedan fuera de la suma |
| Unidad | moneda base (2 decimales) |
| Granularidad | instantánea × tipo × subtipo × tercero × moneda original × área actual |
| Quién lo ve | Gerencia; jefaturas solo para su área |
| Visualización | Tarjeta KPI + treemap tipo → subtipo + tabla top 10 de terceros por monto |

#### IND-19 · Órdenes de compra por aprobar

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántas compras están detenidas esperando aprobación y por cuánto? |
| Fórmula | `COUNT(d.id)` y `SUM(monto_base(d))` con `tipo_documento.codigo = 'OC'`, `EN_CURSO(d)`. Desglose por `d.semaforo` y por `dh(enviado_en(d), now())` |
| Unidad | documentos; moneda base |
| Granularidad | instantánea × subtipo × tercero × etapa actual |
| Quién lo ve | Gerencia, jefatura de compras |
| Visualización | Tarjeta KPI (cantidad y monto) + tabla ordenada por antigüedad |

**Supuesto:** el código del tipo de las órdenes de compra es `OC` (ejemplo del modelo de datos). El catálogo de tipos es abierto, así que el SIG debe permitir configurar qué tipos corresponden a cada indicador (§10, V-06).

#### IND-20 · Cobros pendientes

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto hay por cobrar que aún no se gestiona por completo? |
| Fórmula | `COUNT(d.id)` y `SUM(monto_base(d))` con `tipo_documento.codigo = 'COBRO'` y `ABIERTO(d)` (incluye los registrados no enviados). Si el tipo tiene un campo adicional `fecha_vencimiento`, se separan los cobros con `(d.datos_extra->>'fecha_vencimiento')::date < current_date` como **cobros vencidos** |
| Unidad | documentos; moneda base |
| Granularidad | instantánea × subtipo × tercero |
| Quién lo ve | Gerencia, jefatura de finanzas |
| Visualización | Tarjeta KPI + barras por tercero (top 10) |

**Supuesto:** código `COBRO` y campo adicional opcional `fecha_vencimiento` de `tipo_dato = 'fecha'`.

#### IND-21 · Contratos por vencer

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué contratos vencen en los próximos 30, 60 y 90 días? |
| Fórmula | `COUNT(d.id)` y `SUM(monto_base(d))` con `tipo_documento.codigo = 'CONTRATO'`, `d.estado IN ('FINALIZADO','ARCHIVADO')` (contrato aprobado y vigente) y `(d.datos_extra->>'fecha_vencimiento')::date` entre `current_date` y `current_date + 90`, agrupado en tramos 0–30, 31–60 y 61–90 días naturales. Se informan aparte los contratos **ya vencidos** en los últimos 30 días |
| Unidad | contratos; moneda base |
| Granularidad | tramo de vencimiento × subtipo × tercero |
| Quién lo ve | Gerencia, jefatura legal o de compras |
| Visualización | Tres tarjetas por tramo + tabla ordenada por fecha de vencimiento |

**Supuesto:** el tipo `CONTRATO` tiene en `campo_definicion` un campo con `clave = 'fecha_vencimiento'` y `tipo_dato = 'fecha'`, guardado en `datos_extra` en formato ISO `AAAA-MM-DD`. Los documentos sin ese valor se cuentan como *sin fecha de vencimiento* para que el dato faltante sea visible. El plazo se mide en días naturales, porque es una fecha contractual y no un plazo de trámite.

### 5.7 Anulados y calidad de datos

#### IND-22 · Documentos anulados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos se anulan, de qué tipo, en qué momento del trámite y por qué? |
| Fórmula | `COUNT(m.documento_id)` de `movimiento m` con `m.accion = 'ANULAR'` y `PERIODO(m.ocurrido_en)` (BR-82). Desglose por `m.estado_anterior` (en qué estado se anuló), por `m.usuario_id` y por categoría y tipo. Para `VALOR`, `SUM(monto_base(d))` anulado. Motivo: `documento.motivo_anulacion`. Control cruzado: el número de eventos en `bitacora` con `entidad = 'documento'` y acción de anulación debe coincidir con el de movimientos `ANULAR` |
| Unidad | documentos; % sobre IND-01; moneda base |
| Granularidad | período × categoría × tipo × estado anterior |
| Quién lo ve | Gerencia, Auditor |
| Visualización | Tarjeta KPI (contador propio, separado del resto) + tabla de anulados con motivo |

#### IND-23 · Cobertura del tipo de cambio

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Los montos en moneda base son completos o faltan cotizaciones? |
| Fórmula | `COUNT(d.id)` de `VALOR` con `ABIERTO(d)` y moneda distinta de la base para los que no existe ninguna fila de `tipo_cambio` de su `moneda_codigo` con `fecha <= d.creado_en::date` |
| Unidad | documentos |
| Granularidad | instantánea × moneda |
| Quién lo ve | Gerencia (aviso), Administrador |
| Visualización | Aviso junto a IND-18 cuando el valor es mayor que 0 |

## 6. Reglas de cálculo

### 6.1 Exclusión de los anulados (BR-82)

- Los documentos en `ANULADO` se **excluyen** de los indicadores de tiempo (IND-05 a IND-07), cumplimiento (IND-08, IND-09), cuellos de botella (IND-12), tasas (IND-15, IND-16) y montos en trámite (IND-18 a IND-21). La exclusión se aplica también a sus movimientos anteriores a la anulación: se filtra por el estado **actual** del documento, no por el del movimiento.
- Se **incluyen** en el volumen de registrados (IND-01), porque consumieron número (BR-03), y se informan en su propio contador (IND-22).

### 6.2 Días hábiles (BR-45)

- Los tiempos y plazos se informan en **días hábiles**: se excluyen sábados, domingos y las fechas de la tabla `feriado`.
- `dh(a, b)` se implementa como una función SQL estable (propuesta: `sig_dias_habiles(desde timestamptz, hasta timestamptz) returns numeric`) que cuenta los días hábiles completos entre ambas fechas, en la zona horaria de la organización, y suma la fracción de los días hábiles extremos. Es la misma lógica que usa el puerto `CalendarioHabil` del dominio, y ambas deben probarse con los mismos casos.
- Las horas naturales se ofrecen solo como dato complementario (IND-06).

### 6.3 Uso de `movimiento.duracion_etapa_seg`

- `duracion_etapa_seg` es la **fuente** del tiempo en etapa: se guarda al ejecutar cada acción que cierra la etapa, por lo que el SIG no tiene que reconstruir pares entrada/salida.
- Como se mide en segundos naturales, el SIG obtiene la entrada a la etapa como `entrada(m)` y aplica `dh(entrada(m), m.ocurrido_en)` para expresar el tiempo en días hábiles.
- Tras una devolución, el plazo de la etapa de destino se reinicia (BR-48): cada permanencia en una etapa es una muestra distinta. Por eso IND-06 cuenta permanencias, no documentos.
- Solo se usan los movimientos con `CIERRE_ETAPA(m)`. Los movimientos `REGISTRAR`, `ENVIAR`, `ARCHIVAR` y `ANULAR` no aportan tiempo de etapa.

### 6.4 Uso de `movimiento.vencido`

- `vencido` es la **foto** del cumplimiento en el momento de la acción y es el único dato que usan IND-08 e IND-09. No se recalcula con el calendario actual, de modo que un feriado agregado después no cambia el pasado.
- Para los documentos **abiertos** se usa `documento.semaforo`, que el job actualiza cada 15 minutos (BR-46). Los indicadores IND-10 e IND-11 heredan ese desfase.

### 6.5 Otras reglas

- **Moneda base (BR-81):** se convierte con el tipo de cambio de la fecha del documento (`documento.creado_en`, fecha local). Si no hay cotización ese día, se usa la última anterior. Si no hay ninguna, el documento se excluye de la suma y se cuenta en IND-23. Se asume que `tipo_cambio.valor` expresa **unidades de moneda base por una unidad de la moneda** (§10, V-08).
- **Solo datos registrados (BR-80):** ningún indicador admite ajustes manuales. Las metas (p. ej. 90 % a tiempo) son parámetros de configuración, no cifras.
- **Versiones de flujo (BR-31):** IND-06 agrupa por `etapa.id`, que pertenece a una versión concreta. Para comparar entre versiones se agrupa por `(tipo_documento_id, etapa.orden)` y se advierte si cambió el número de etapas.
- **Etapa adicional por umbral (BR-38):** las etapas con `etapa.es_adicional = true` se muestran marcadas, para distinguir el tiempo que agrega la aprobación por monto.
- **Período:** los indicadores de flujo filtran por la fecha del hecho (`movimiento.ocurrido_en`); los de entrada, por `documento.creado_en`; los de stock, por la fecha de corte (`now()`).

## 7. Ejemplos de consulta SQL

Los parámetros `:desde`, `:hasta` y `:zona` los pone la API. Los filtros de permisos (§9) se agregan en la capa de aplicación.

### 7.1 IND-05 · Tiempo de ciclo total (promedio, mediana y p90)

```sql
WITH fin AS (
  SELECT m.documento_id, MIN(m.ocurrido_en) AS finalizado_en
  FROM movimiento m
  WHERE m.estado_nuevo = 'FINALIZADO'
  GROUP BY m.documento_id
),
ciclo AS (
  SELECT d.categoria,
         td.nombre AS tipo,
         sig_dias_habiles(d.creado_en, f.finalizado_en) AS dias
  FROM documento d
  JOIN fin f            ON f.documento_id = d.id
  JOIN tipo_documento td ON td.id = d.tipo_documento_id
  WHERE d.estado <> 'ANULADO'                          -- BR-82
    AND f.finalizado_en >= :desde AND f.finalizado_en < :hasta
)
SELECT categoria,
       tipo,
       COUNT(*)                                             AS finalizados,
       ROUND(AVG(dias), 1)                                  AS promedio_dh,
       ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY dias)::numeric, 1) AS mediana_dh,
       ROUND(percentile_cont(0.9) WITHIN GROUP (ORDER BY dias)::numeric, 1) AS p90_dh
FROM ciclo
GROUP BY categoria, tipo
ORDER BY p90_dh DESC;
```

### 7.2 IND-08 · Cumplimiento de plazos por área y etapa

```sql
SELECT a.nombre                                   AS area,
       e.orden,
       e.nombre                                   AS etapa,
       COUNT(*)                                   AS permanencias,
       COUNT(*) FILTER (WHERE NOT m.vencido)      AS a_tiempo,
       ROUND(100.0 * COUNT(*) FILTER (WHERE NOT m.vencido)
             / NULLIF(COUNT(*), 0), 1)            AS pct_a_tiempo,
       ROUND(AVG(sig_dias_habiles(
               m.ocurrido_en - m.duracion_etapa_seg * interval '1 second',
               m.ocurrido_en)), 1)                AS promedio_dh,
       e.plazo_dias_habiles
FROM movimiento m
JOIN etapa e     ON e.id = m.etapa_id
JOIN area a      ON a.id = e.area_id
JOIN documento d ON d.id = m.documento_id
WHERE m.accion IN ('APROBAR', 'RECHAZAR', 'DEVOLVER', 'REENVIAR')
  AND m.ocurrido_en >= :desde AND m.ocurrido_en < :hasta
  AND d.estado <> 'ANULADO'                        -- BR-82
GROUP BY a.nombre, e.orden, e.nombre, e.plazo_dias_habiles
ORDER BY pct_a_tiempo ASC, permanencias DESC;
```

### 7.3 IND-18 · Monto en trámite en moneda base por tipo, subtipo y tercero

```sql
WITH base AS (
  SELECT codigo FROM moneda WHERE es_base
)
SELECT td.nombre                     AS tipo,
       sd.nombre                     AS subtipo,
       t.razon_social                AS tercero,
       COUNT(*)                      AS documentos,
       SUM(d.monto * CASE WHEN d.moneda_codigo = (SELECT codigo FROM base)
                          THEN 1 ELSE tc.valor END)            AS monto_base,
       COUNT(*) FILTER (WHERE d.moneda_codigo <> (SELECT codigo FROM base)
                          AND tc.valor IS NULL)                AS sin_tipo_cambio
FROM documento d
JOIN tipo_documento td    ON td.id = d.tipo_documento_id
JOIN subtipo_documento sd ON sd.id = d.subtipo_documento_id
JOIN tercero t            ON t.id = d.tercero_id
LEFT JOIN LATERAL (
  SELECT x.valor
  FROM tipo_cambio x
  WHERE x.moneda_codigo = d.moneda_codigo
    AND x.fecha <= (d.creado_en AT TIME ZONE :zona)::date    -- BR-81
  ORDER BY x.fecha DESC
  LIMIT 1
) tc ON true
WHERE d.categoria = 'VALOR'
  AND d.estado IN ('EN_TRAMITE', 'DEVUELTO')
GROUP BY td.nombre, sd.nombre, t.razon_social
ORDER BY monto_base DESC NULLS LAST;
```

## 8. Diseño del tablero

### 8.1 Filtros globales

Una barra fija en la parte superior aplica a todo el tablero y se conserva en la URL para compartir la vista:

- **Período:** atajos (esta semana, este mes, trimestre, año, últimos 12 meses) y rango personalizado. Muestra el período de comparación (el anterior de igual duración).
- **Categoría:** Todas / Administrativo / De valor. Al elegir *Administrativo* se ocultan los bloques de valor.
- **Tipo** y **subtipo** (selección múltiple; el subtipo depende del tipo).
- **Área:** árbol de áreas; para una jefatura viene fijada en su área.
- **Tercero** (búsqueda por razón social o identificación) y **moneda original**: solo visibles con la categoría *De valor*.
- Un rótulo **«Datos al hh:mm»** indica la frescura (§9.3) y un botón **Exportar CSV** (§9.1).

### 8.2 Tarjetas KPI (fila superior)

Seis tarjetas con el valor, la variación frente al período anterior y una minilínea de tendencia:

1. **Registrados** (IND-01)
2. **Finalizados** (IND-02)
3. **En trámite hoy** (IND-03), con el número de vencidos (IND-10) destacado en rojo
4. **Tiempo de ciclo**: mediana, con el p90 en texto secundario (IND-05)
5. **% a tiempo** (IND-08), con la meta como referencia
6. **Monto en trámite** en moneda base (IND-18), visible solo con permiso sobre `VALOR`

Debajo, en una línea más discreta: tasa de devolución (IND-15), tasa de rechazo (IND-16) y anulados (IND-22).

### 8.3 Secciones y gráficos

El tablero se organiza en tres pestañas.

**Operación**
- Línea de entradas frente a salidas por semana (IND-01, IND-02): muestra si el stock crece o baja.
- Barras horizontales por área con el semáforo actual de sus documentos (IND-03, IND-10).
- Tabla de cuellos de botella (IND-12) con las 10 áreas peor ubicadas.
- Barras por etapa del flujo de un tipo elegido, con la marca del plazo (IND-06).
- Barras apiladas por tramo de antigüedad de los vencidos (IND-11).

**Equipo** (pensada para las jefaturas)
- Barras agrupadas pendientes frente a resueltos por área (IND-13).
- Barras apiladas por acción para cada usuario del área (IND-14).
- Tiempo por área frente al promedio de la organización (IND-07).

**Documentos de valor**
- Treemap del monto en trámite por tipo y subtipo (IND-18) y tabla de los 10 terceros con mayor monto.
- Tres bloques de alerta: órdenes de compra por aprobar (IND-19), cobros pendientes (IND-20) y contratos por vencer en 30/60/90 días (IND-21), cada uno con su tabla ordenada por urgencia.
- Aviso de cobertura del tipo de cambio cuando IND-23 es mayor que 0.

**Interacción común:** al pulsar una barra o una celda se filtra el resto del tablero; el ícono de lista abre el **detalle** (los documentos que forman la cifra), que respeta las reglas de §9.2. Cada gráfico tiene un texto de ayuda con la pregunta y la fórmula del indicador.

## 9. Exportación, seguridad y frescura

### 9.1 Exportación a CSV

- Requiere el permiso `SIG · EXPORTAR`, con el mismo alcance de categoría o tipo que `SIG · VER` (BR-60).
- Se exporta **lo que se ve**: el indicador agregado con los filtros activos, o el detalle de un indicador.
- Formato: UTF-8 con BOM (para abrir bien en Excel), separador coma, fechas ISO 8601, punto decimal, montos con 2 decimales y una columna con el código de la moneda base. El nombre del archivo incluye el indicador y la fecha de corte, por ejemplo `IND-18_monto-en-tramite_2026-12-06.csv`.
- Las celdas que empiezan por `=`, `+`, `-` o `@` se escapan para evitar la inyección de fórmulas.
- Cada exportación se registra en la `bitacora` (acción propuesta `sig.exportar`, con los filtros en `despues`), igual que la exportación de la bitácora (BR-74).

### 9.2 Seguridad (BR-60 a BR-62)

- **Alcance por categoría y tipo:** el SIG solo considera los documentos de las categorías y tipos que los roles del usuario permiten ver (BR-60, BR-62). Un usuario sin permiso sobre `VALOR` no ve los montos ni la pestaña de valor.
- **Alcance por área:** la jefatura ve su área y sus áreas hijas. Se resuelve con `area.jefe_usuario_id` y `usuario.area_id`, porque el permiso no tiene alcance por área (§10, V-07).
- **Documentos confidenciales (BR-62):**
  - En los **agregados** (conteos, tiempos, montos) se incluyen, porque no revelan el documento y omitirlos distorsionaría las cifras.
  - En el **detalle** (listas, tablas de los más atrasados, comentarios de motivos, CSV de detalle) se **excluyen** los documentos con `documento.confidencial = true`, salvo que el usuario participe en su flujo (tiene algún `movimiento` sobre él) o sea `AUDITOR` o `ADMIN`. En su lugar aparece una fila *«N documentos confidenciales no mostrados»*.
  - Para que un agregado no identifique un documento confidencial, cuando un grupo por **tercero** o **asunto** contiene un solo documento y este es confidencial, se muestra dentro del grupo *«Confidencial»*.
- **Detalle por persona:** IND-14 con nombres solo lo ven la jefatura del área y la Gerencia en modo agregado; no se exporta el detalle por usuario de otras áreas.
- Todas las consultas del SIG son de **solo lectura** y se ejecutan con un usuario de base de datos sin permisos de escritura.

### 9.3 Frescura de los datos

| Opción | Cómo funciona | Ventajas | Desventajas |
| --- | --- | --- | --- |
| **Cálculo en línea** | La API ejecuta las consultas de §7 sobre las tablas en cada petición | Datos al instante, sin infraestructura extra, sin riesgo de desincronización | El costo crece con el volumen de `movimiento`; los percentiles y `sig_dias_habiles` son costosos con muchos registros |
| **Vistas materializadas** | Vistas `sig_*` (p. ej. `sig_permanencia_etapa`, `sig_documento_ciclo`, `sig_monto_en_tramite`) que se refrescan con `REFRESH MATERIALIZED VIEW CONCURRENTLY` desde un job periódico | Respuesta rápida y estable, cálculo de días hábiles hecho una sola vez | Datos con desfase; requiere un índice único por vista y vigilar que el refresco termine |

**Recomendación para el MVP:**

1. **Cálculo en línea** sobre vistas SQL normales (`CREATE VIEW sig_*`), que encapsulan las definiciones de §4 y sirven de única fuente para la API y la exportación. El volumen esperado del MVP (miles de documentos) lo permite.
2. Índices de apoyo en `movimiento`: `(documento_id, ocurrido_en)`, `(etapa_id, accion, ocurrido_en)` y `(usuario_id, ocurrido_en)`.
3. Caché de respuesta en la API de **5 minutos** por combinación de filtros y usuario, y el rótulo «Datos al hh:mm» en el tablero.
4. **Criterio de cambio:** cuando una consulta del tablero supere 2 s en el p95, las vistas más pesadas pasan a materializadas y se refrescan desde el mismo job programado del semáforo (cada 15 minutos, §5 de [02-arquitectura.md](02-arquitectura.md)), justo después de recalcularlo. Como la API consume las vistas por nombre, el cambio no afecta al frontend.

## 10. Vacíos detectados en el modelo

| ID | Vacío | Efecto en el SIG | Propuesta |
| --- | --- | --- | --- |
| V-01 | `movimiento` no guarda el área; se deduce de `etapa.area_id` | Si se cambia el área de una etapa sin versionar el flujo, el histórico se reasigna | Copiar `area_id` en `movimiento` al insertarlo |
| V-02 | No hay columna de fecha de cierre en `documento` | IND-02, IND-05 e IND-16 la derivan de `movimiento` | Aceptable; opcionalmente `cerrado_en` en `documento` |
| V-03 | No hay área de origen del documento | «Registrados por área» se aproxima con el área actual del `creado_por` | Agregar `area_origen_id` en `documento` |
| V-04 | No hay usuario asignado en la etapa actual (solo área + rol) | La carga pendiente por persona no se puede medir; IND-14 mide lo resuelto | Aceptar o agregar `responsable_usuario_id` si se asignan tareas |
| V-05 | Los motivos de rechazo y devolución son texto libre | IND-17 no se puede agrupar de forma fiable | Catálogo `motivo` y `movimiento.motivo_id` |
| V-06 | No hay forma de marcar qué tipos son «orden de compra», «cobro» o «contrato» | IND-19 a IND-21 dependen de códigos fijos | Parámetro de configuración del SIG o atributo en `tipo_documento` |
| V-07 | El permiso no tiene alcance por área | La restricción de las jefaturas se resuelve fuera del RBAC | Definir la regla de alcance por área |
| V-08 | No se define el sentido de `tipo_cambio.valor` ni qué pasa sin cotización del día | Riesgo de montos invertidos o faltantes | Documentarlo en BR-81 |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial: catálogo IND-01 a IND-23, reglas de cálculo, consultas de ejemplo, tablero, exportación, seguridad y frescura |
