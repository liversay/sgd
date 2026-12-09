---
title: "SGD — Indicadores del SIG"
version: "0.3"
date: 2026-12-08
---

# Indicadores del Sistema de Información Gerencial (SIG)

Este documento define los indicadores que el SGD entrega a la Gerencia y a los jefes de oficina, cómo se calculan sobre el [modelo de datos](04-modelo-de-datos.md) y cómo se presentan. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md) y el recorrido de los documentos en [07-flujos-tramitacion.md](07-flujos-tramitacion.md). El problema que resuelve está en [01-problema-outcome.md §2](01-problema-outcome.md): hoy la dirección *no sabe cuántos documentos entran, cuánto tardan, dónde se atascan ni cuánto dinero está en trámite*.

## 1. Propósito

- Dar a la dirección **información confiable para gestionar** a partir de lo que ya se registra al tramitar, sin recopilar datos a mano (BR-80).
- Responder cuatro preguntas: **cuánto entra y sale**, **cuánto tarda y dónde se atasca**, **quién carga con el trabajo** y **cuánto dinero está comprometido en trámite**.
- Detectar a tiempo los riesgos de los documentos de valor: órdenes de compra detenidas, cobros sin gestionar y contratos que vencen sin aviso.

## 2. Usuarios

| Usuario | Rol y permiso | Qué ve | Uso típico |
| --- | --- | --- | --- |
| **Gerencia / Dirección** | `GERENCIA`, con `SIG · VER` de alcance de oficina `TODAS` | Todas las oficinas, dentro de las categorías y tipos que su permiso permite (BR-60, BR-65) | Revisión semanal o mensual, comparación entre oficinas, montos en trámite |
| **Jefes de oficina** | Jefe de la oficina (`area.jefe_usuario_id`), con `SIG · VER` de alcance de oficina `PROPIA` | **Solo su oficina** (BR-65, §9.2) | Control diario de vencidos, carga de su equipo y plazos |
| **Auditor** (secundario) | `AUDITOR` | Indicador de anulados y su detalle | Revisión de anulaciones y de su motivo |

El acceso al módulo exige el permiso `SIG · VER`; la exportación exige `SIG · EXPORTAR` (§9).

## 3. Dimensiones de análisis

| Dimensión | Origen en el modelo | Notas |
| --- | --- | --- |
| **Período** | `documento.creado_en` para el volumen de entrada; `movimiento.ocurrido_en` para salidas, tiempos y cumplimiento | Día, semana ISO, mes, trimestre y año. Los cortes se hacen en hora de Panamá (BR-90); las fechas se guardan en UTC |
| **Oficina** | `movimiento.area_id` para tiempos, cumplimiento y acciones; `documento.area_actual_id` para el stock; `documento.area_origen_id` para el volumen de entrada | `movimiento.area_id` es la **foto** de la oficina en el momento de la acción, así que el histórico no cambia si después se modifica la etapa. Un documento devuelto a la oficina de origen tiene `area_actual_id = area_origen_id` y se muestra como *con el registrador* (BR-83) |
| **Categoría** | `documento.categoria` | `ADMINISTRATIVO` / `VALOR` (BR-10) |
| **Tipo** | `documento.tipo_documento_id` → `tipo_documento` | Incluye tipos desactivados con datos históricos (BR-23) |
| **Clase de valor** | `tipo_documento.clase_valor` | Solo `VALOR`: `ORDEN_COMPRA`, `COBRO`, `CONTRATO`, `OTRO` (BR-24). Agrupa los indicadores de documentos de valor sin depender de códigos de tipo |
| **Subtipo** | `documento.subtipo_documento_id` → `subtipo_documento` | Solo `VALOR` (BR-15) |
| **Tercero** | `documento.tercero_id` → `tercero` | Solo `VALOR`; se muestra `razon_social` e `identificacion` |

Dimensiones auxiliares: **estado** (`documento.estado`), **semáforo** (`documento.semaforo`), **etapa** (`etapa.orden`, `etapa.nombre`; *con el registrador* cuando `etapa_actual_id` es null), **usuario** (`movimiento.usuario_id` para lo resuelto; `documento.responsable_usuario_id` para lo pendiente asignado) y **motivo** (`movimiento.motivo_id` → `motivo`, BR-34, BR-35, BR-51). No hay dimensión de moneda: todos los montos están en balboas (BR-16, BR-81).

## 4. Definiciones comunes

Las fórmulas del catálogo (§5) usan estas definiciones para no repetirlas.

| Símbolo | Definición |
| --- | --- |
| `NO_ANULADO(d)` | `d.estado <> 'ANULADO'` |
| `EN_CURSO(d)` | `d.estado IN ('EN_TRAMITE','DEVUELTO')`: en trámite y aún no cerrado. Como el trámite empieza al registrar (BR-32), todo documento abierto está en curso |
| `ACCION_TRAMITE(m)` | `m.accion IN ('APROBAR','RECHAZAR','DEVOLVER','REENVIAR')`: acciones con las que alguien atiende el documento. `REGISTRAR`, `REASIGNAR`, `ARCHIVAR` y `ANULAR` no cuentan |
| `SALIDA_OFICINA(m)` | `ACCION_TRAMITE(m) AND m.duracion_oficina_seg IS NOT NULL`: movimiento que cierra una **estancia en oficina**, porque el documento sale de ella, se cierra o se le reinicia el plazo. El `APROBAR` que pasa a otra etapa de la misma oficina deja `duracion_oficina_seg` en null ([07 §3 y PA-09](07-flujos-tramitacion.md#11-decisiones-confirmadas)) |
| `entrada(m)` | `m.ocurrido_en - m.duracion_oficina_seg * interval '1 second'`: momento en que el documento entró a la oficina de `m` |
| `t_oficina(m)` | `dh(entrada(m), m.ocurrido_en)`: días hábiles de la estancia en oficina |
| `ESTANCIA_ETAPA(m)` | `ACCION_TRAMITE(m) AND m.etapa_id IS NOT NULL`: movimiento que cierra la permanencia del documento en una etapa |
| `previo(m)` | Movimiento inmediatamente anterior de `m.documento_id`, sin contar `REASIGNAR` (`LAG(ocurrido_en)` sobre los movimientos del documento ordenados por `ocurrido_en`) |
| `t_etapa(m)` | `dh(previo(m).ocurrido_en, m.ocurrido_en)`: días hábiles que el documento pasó en la etapa de `m` |
| `finalizado_en(d)` | `MIN(m.ocurrido_en)` de los movimientos de `d` con `m.estado_nuevo = 'FINALIZADO'` |
| `cerrado_en(d)` | `MIN(m.ocurrido_en)` de los movimientos de `d` con `m.estado_nuevo IN ('FINALIZADO','RECHAZADO')`. La fecha de cierre se deriva siempre de los movimientos; `documento` no tiene esa columna |
| `dh(a, b)` | Días hábiles entre `a` y `b` (§6.2) |
| `area(m)` | `m.area_id`: foto de la oficina en el momento del movimiento |
| `area_actual(d)` | `d.area_actual_id`: oficina de la etapa actual o, si el documento está devuelto a la oficina de origen, la de origen (BR-83) |
| `area_origen(d)` | `d.area_origen_id`: oficina del registrador al registrar, fija |
| `OFICINA(d, X)` | `d.area_origen_id = X OR d.area_actual_id = X OR EXISTS (movimiento m de d con m.area_id = X)`: el documento pertenece a los datos de la oficina `X` (BR-65) |
| `CLASE(d, c)` | `tipo_documento.clase_valor = c` para el tipo de `d` (BR-24) |
| `:plazo` | Parámetro `plazo_oficina_dias` (30 por defecto, BR-45, BR-90) |
| `:meta` | Parámetro `sig_meta_a_tiempo` (90 % por defecto, BR-90) |
| `PERIODO(x)` | `x >= :desde AND x < :hasta` |

Los montos se suman directamente desde `d.monto`, que siempre está en balboas (B/.) (BR-16, BR-81). No hay conversión.

## 5. Catálogo de indicadores

### 5.1 Volumen

#### IND-01 · Documentos registrados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos entran a la organización en el período? |
| Fórmula | `COUNT(d.id)` de `documento d` con `PERIODO(d.creado_en)`. Incluye los anulados, porque consumieron número (BR-03); su cantidad se muestra aparte en IND-22 |
| Unidad | documentos |
| Granularidad | período × categoría × tipo × subtipo × oficina de origen (`area_origen(d)`) |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI con variación frente al período anterior + línea por semana |

#### IND-02 · Documentos finalizados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos trámites se completan con éxito en el período? |
| Fórmula | `COUNT(DISTINCT m.documento_id)` de `movimiento m` con `m.estado_nuevo = 'FINALIZADO'` y `PERIODO(m.ocurrido_en)`, unido a `documento d` con `NO_ANULADO(d)`. Los archivados (`ARCHIVADO`) cuentan, porque pasaron antes por `FINALIZADO` (BR-40) |
| Unidad | documentos |
| Granularidad | período × categoría × tipo × subtipo |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI + línea de entradas (IND-01) frente a salidas (IND-02) |

#### IND-03 · Documentos en trámite (stock)

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos siguen abiertos hoy y dónde están? |
| Fórmula | `COUNT(d.id)` con `EN_CURSO(d)` a la fecha de corte, agrupado por `area_actual(d)`. Los `DEVUELTO` con `etapa_actual_id` null se cuentan en la oficina de origen y se muestran como *con el registrador* (BR-83) |
| Unidad | documentos |
| Granularidad | instantánea × `area_actual(d)` × categoría × tipo × estado |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Tarjeta KPI + barras horizontales apiladas por oficina (`EN_TRAMITE` / `DEVUELTO` / *con el registrador*) |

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
| Fórmula | Para cada `documento d` con `finalizado_en(d)` en el período y `NO_ANULADO(d)`: `ciclo(d) = dh(d.creado_en, finalizado_en(d))`. Como el trámite empieza al registrar (BR-32), el ciclo es todo el tiempo de trámite. Se informan `AVG(ciclo)`, `percentile_cont(0.5)` (mediana) y `percentile_cont(0.9)` (p90) |
| Unidad | días hábiles (1 decimal) |
| Granularidad | período de finalización × categoría × tipo × subtipo |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tres tarjetas KPI (promedio, mediana, p90) + histograma de ciclo por tipo |

#### IND-06 · Tiempo por etapa

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿En qué etapa del flujo se consume el tiempo? |
| Fórmula | Sobre `movimiento m` con `ESTANCIA_ETAPA(m)`, `PERIODO(m.ocurrido_en)` y documento `NO_ANULADO`: `t_etapa(m)`. Se informan `AVG`, mediana y p90. Es un dato descriptivo: las etapas no tienen plazo propio (BR-30, BR-45); el plazo se controla por oficina en IND-07 e IND-08 |
| Unidad | días hábiles |
| Granularidad | período × tipo × versión de flujo (`etapa.flujo_id`) × etapa (`etapa.orden`, `etapa.nombre`) |
| Quién lo ve | Gerencia, jefes (etapas de su oficina) |
| Visualización | Barras horizontales por etapa en el orden del flujo, coloreadas por oficina |

#### IND-07 · Tiempo por oficina

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué oficinas resuelven más rápido o más lento? |
| Fórmula | Sobre `movimiento m` con `SALIDA_OFICINA(m)`, `PERIODO(m.ocurrido_en)` y documento `NO_ANULADO`: `t_oficina(m)`, agrupado por `area(m)`. Se informan `AVG`, mediana y p90, y `% del plazo = AVG(t_oficina(m)) / :plazo`. Las estancias en la oficina de origen (`m.etapa_id IS NULL`) se informan aparte como *con el registrador* (BR-83). Se ofrece `SUM(m.duracion_oficina_seg) / 3600` como horas naturales complementarias |
| Unidad | días hábiles; % del plazo |
| Granularidad | período × oficina × categoría × tipo |
| Quién lo ve | Gerencia compara todas las oficinas; cada jefe ve solo la suya (BR-65) |
| Visualización | Barras horizontales ordenadas por mediana, con bigote hasta el p90 y una marca en el plazo de 30 días hábiles |

### 5.3 Cumplimiento y vencimientos

#### IND-08 · Cumplimiento de plazos por oficina (% a tiempo)

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de las estancias en oficina se resuelve dentro del plazo de 30 días hábiles? |
| Fórmula | `100 * COUNT(m.id) FILTER (WHERE NOT m.vencido) / NULLIF(COUNT(m.id), 0)` sobre `movimiento m` con `SALIDA_OFICINA(m)`, `PERIODO(m.ocurrido_en)` y documento `NO_ANULADO` (BR-82). Se usa `m.vencido`, que se guardó al ejecutar la acción, y no se recalcula. Se compara con `:meta` |
| Unidad | % |
| Granularidad | período × oficina × categoría × tipo |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Tarjeta KPI con la meta `sig_meta_a_tiempo` + línea mensual por oficina |

#### IND-09 · Cumplimiento de plazos por documento

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los trámites terminados pasó por todas sus oficinas sin vencerse? |
| Fórmula | Sobre los documentos con `cerrado_en(d)` en el período y `NO_ANULADO(d)`: `100 * COUNT(d) FILTER (WHERE NOT EXISTS movimiento m de d con SALIDA_OFICINA(m) AND m.vencido) / COUNT(d)`. Se compara con `:meta` |
| Unidad | % |
| Granularidad | período × categoría × tipo |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI con la meta |

#### IND-10 · Documentos vencidos

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos están hoy fuera de plazo y en qué oficina? |
| Fórmula | `COUNT(d.id)` con `EN_CURSO(d)` y `d.semaforo = 'VENCIDO'`. Se informa también `d.semaforo = 'POR_VENCER'` como alerta temprana (BR-47). Proporción: vencidos / IND-03 |
| Unidad | documentos; % del stock |
| Granularidad | instantánea × `area_actual(d)` × etapa (o *con el registrador*) × categoría × tipo |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Tarjeta KPI en rojo + barras por oficina con el semáforo (en tiempo / por vencer / vencido) |

#### IND-11 · Antigüedad de los vencidos

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Hace cuánto están vencidos los documentos atrasados? |
| Fórmula | Para cada `d` con `EN_CURSO(d)` y `d.semaforo = 'VENCIDO'`: `atraso(d) = dh(d.oficina_vence_en, now())`. Se agrupa en tramos: 1–5, 6–10, 11–20 y más de 20 días hábiles. Se informan también el máximo y la mediana |
| Unidad | días hábiles; documentos por tramo |
| Granularidad | instantánea × oficina × tipo × tramo |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Barras apiladas por tramo para cada oficina + tabla de los 20 más atrasados (detalle sujeto a §9.2) |

#### IND-12 · Ranking de cuellos de botella

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué oficinas frenan el flujo y deben atenderse primero? |
| Fórmula | Por oficina, se combinan: (a) vencidos actuales (IND-10), (b) p90 de `t_oficina(m)` en el período (IND-07) y (c) `100 − IND-08`. El orden es por (a) descendente, luego (b) y luego (c). Se muestra además la **espera acumulada**: `SUM(dh(d.oficina_ingreso_en, now()))` de los `EN_CURSO(d)` agrupados por `area_actual(d)` |
| Unidad | posición; documentos; días hábiles; % |
| Granularidad | período × oficina (top 10) |
| Quién lo ve | Gerencia (compara oficinas, así que no aplica a los jefes, BR-65) |
| Visualización | Tabla ordenada con barras en línea en cada columna y flecha de tendencia frente al período anterior |

### 5.4 Carga de trabajo

#### IND-13 · Carga de trabajo por oficina

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto trabajo pendiente tiene cada oficina y cuánto resuelve? |
| Fórmula | **Pendientes:** `COUNT(d.id)` con `EN_CURSO(d)` agrupado por `area_actual(d)`. **Resueltos:** `COUNT(m.id)` con `ACCION_TRAMITE(m)` y `PERIODO(m.ocurrido_en)` agrupado por `area(m)`. **Pendientes por persona:** pendientes / número de `usuario` activos de la oficina con el rol de la etapa actual (`usuario_rol.rol_id = etapa.rol_id`, `usuario_rol.activo`); para los documentos *con el registrador*, los usuarios de la oficina de origen con `REGISTRO · EDITAR`. Los pendientes se separan en **asignados** (`d.responsable_usuario_id IS NOT NULL`) y **en bandeja de la oficina** (sin asignar) |
| Unidad | documentos; documentos por persona |
| Granularidad | instantánea (pendientes) y período (resueltos) × oficina × categoría |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Barras agrupadas pendientes frente a resueltos por oficina |

#### IND-14 · Carga de trabajo por usuario

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cómo se reparte el trabajo entre las personas de una oficina? |
| Fórmula | **Resuelto:** `COUNT(m.id)` de `movimiento m` con `ACCION_TRAMITE(m)` y `PERIODO(m.ocurrido_en)`, agrupado por `m.usuario_id` y `m.accion`. Complementos: `AVG(t_etapa(m))` del usuario y `% m.vencido`. **Pendiente asignado:** `COUNT(d.id)` con `EN_CURSO(d)` agrupado por `d.responsable_usuario_id` (no nulo), con desglose por `d.semaforo`; el resto de los pendientes de la oficina está en la bandeja compartida (IND-13). **Reasignaciones:** `COUNT(m.id)` con `m.accion = 'REASIGNAR'` por `m.usuario_destino_id` (recibidas) (BR-41) |
| Unidad | acciones; documentos; días hábiles; % |
| Granularidad | período (resuelto, reasignaciones) e instantánea (pendiente) × usuario (dentro de su oficina) × acción |
| Quién lo ve | Jefe de la oficina, solo para su oficina. La Gerencia ve los agregados por oficina, no el detalle por persona |
| Visualización | Barras horizontales apiladas por acción (aprobar / devolver / rechazar / reenviar), una por usuario, junto a una columna con su pendiente asignado por semáforo |

### 5.5 Calidad del trámite

#### IND-15 · Tasa de devolución

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los documentos se devuelve al menos una vez? |
| Fórmula | `100 * COUNT(DISTINCT d) con algún movimiento m.accion = 'DEVOLVER' / COUNT(DISTINCT d)`, sobre los documentos con `PERIODO(d.creado_en)` y `NO_ANULADO(d)`. Complemento: devoluciones por documento = `COUNT(m) FILTER (WHERE m.accion='DEVOLVER') / COUNT(DISTINCT d)` |
| Unidad | %; devoluciones por documento |
| Granularidad | período × oficina que devuelve (`area(m)`) × destino (`m.etapa_destino_id`; *oficina de origen* cuando es null, BR-35) × motivo (`m.motivo_id`) × tipo |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI + matriz oficina que devuelve × destino (etapas y oficina de origen) |

#### IND-16 · Tasa de rechazo

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué proporción de los trámites cerrados termina rechazada? |
| Fórmula | `100 * COUNT(d) con m.estado_nuevo = 'RECHAZADO' / COUNT(d) cerrados`, donde *cerrados* son los `d` con `cerrado_en(d)` en el período y `NO_ANULADO(d)` |
| Unidad | % |
| Granularidad | período × oficina que rechaza × categoría × tipo × subtipo × tercero |
| Quién lo ve | Gerencia, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI + barras por tipo |

#### IND-17 · Motivos de devolución y de rechazo

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Por qué se devuelven o rechazan los documentos? |
| Fórmula | `COUNT(m.id)` de `movimiento m` con `m.accion IN ('DEVOLVER','RECHAZAR')` y `PERIODO(m.ocurrido_en)`, agrupado por `m.motivo_id` → `motivo.codigo`, `motivo.descripcion` (catálogo de motivos, `motivo.tipo` `DEVOLUCION` o `RECHAZO`; BR-34, BR-35). Porcentaje: sobre el total de devoluciones o rechazos del período. El `movimiento.comentario` se muestra solo en el detalle |
| Unidad | movimientos; % del total |
| Granularidad | período × acción × motivo × oficina (`area(m)`) × tipo |
| Quién lo ve | Gerencia, jefes (su oficina) |
| Visualización | Pareto de motivos por acción + detalle con los comentarios (sujeto a §9.2) |

### 5.6 Documentos de valor

Todos los montos se expresan en **balboas (B/.)**, con 2 decimales y el formato `B/. 1,234.56` (BR-16, BR-81).

#### IND-18 · Monto en trámite

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto dinero está comprometido en documentos que aún no se resuelven? |
| Fórmula | `SUM(d.monto)` de `documento d` con `d.categoria = 'VALOR'` y `EN_CURSO(d)` |
| Unidad | B/. |
| Granularidad | instantánea × clase de valor × tipo × subtipo × tercero × oficina actual |
| Quién lo ve | Gerencia; jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI + treemap tipo → subtipo + tabla top 10 de terceros por monto |

#### IND-19 · Órdenes de compra por aprobar

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántas compras están detenidas esperando aprobación y por cuánto? |
| Fórmula | `COUNT(d.id)` y `SUM(d.monto)` con `CLASE(d, 'ORDEN_COMPRA')` y `EN_CURSO(d)`. Desglose por `d.semaforo`, por `dh(d.creado_en, now())` (antigüedad del trámite) y por si la etapa actual es la adicional por monto (`etapa.es_adicional`) |
| Unidad | documentos; B/. |
| Granularidad | instantánea × tipo × subtipo × tercero × etapa actual |
| Quién lo ve | Gerencia; jefe de Compras (documentos de su oficina) |
| Visualización | Tarjeta KPI (cantidad y monto) + tabla ordenada por antigüedad |

Todos los tipos con `clase_valor = 'ORDEN_COMPRA'` cuentan, cualquiera sea su código (BR-24).

#### IND-20 · Cobros pendientes

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuánto hay por cobrar que aún no se gestiona por completo? |
| Fórmula | `COUNT(d.id)` y `SUM(d.monto)` con `CLASE(d, 'COBRO')` y `EN_CURSO(d)`. Con el campo base opcional `d.fecha_vencimiento` (BR-14) se separan: **cobros vencidos** (`d.fecha_vencimiento < hoy`), **por vencer** (`d.fecha_vencimiento >= hoy`) y **sin fecha de vencimiento** (`d.fecha_vencimiento IS NULL`). *hoy* es la fecha actual en hora de Panamá |
| Unidad | documentos; B/. |
| Granularidad | instantánea × tipo × subtipo × tercero × situación de vencimiento |
| Quién lo ve | Gerencia; jefe de Finanzas (documentos de su oficina) |
| Visualización | Tarjeta KPI + barras por tercero (top 10) |

#### IND-21 · Contratos por vencer

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Qué contratos vencen en los próximos 30, 60 y 90 días? |
| Fórmula | `COUNT(d.id)` y `SUM(d.monto)` con `CLASE(d, 'CONTRATO')`, `d.estado IN ('FINALIZADO','ARCHIVADO')` (contrato aprobado) y `d.fecha_vencimiento` entre *hoy* y *hoy* + 90, agrupado en tramos 0–30, 31–60 y 61–90 días naturales. Se informan aparte los contratos **ya vencidos** en los últimos 30 días y los que no tienen `fecha_vencimiento` |
| Unidad | contratos; B/. |
| Granularidad | tramo de vencimiento × tipo × subtipo × tercero |
| Quién lo ve | Gerencia; jefe de la oficina legal o de compras (documentos de su oficina) |
| Visualización | Tres tarjetas por tramo + tabla ordenada por fecha de vencimiento |

`fecha_vencimiento` es un campo base opcional de los documentos de valor (`documento.fecha_vencimiento date`, BR-14), así que no depende de campos adicionales. Los contratos sin ese valor se cuentan como *sin fecha de vencimiento* para que el dato faltante sea visible. El plazo se mide en días naturales, porque es una fecha contractual y no un plazo de trámite.

### 5.7 Anulados

#### IND-22 · Documentos anulados

| Atributo | Valor |
| --- | --- |
| Pregunta | ¿Cuántos documentos se anulan, de qué tipo, en qué momento del trámite y por qué? |
| Fórmula | `COUNT(m.documento_id)` de `movimiento m` con `m.accion = 'ANULAR'` y `PERIODO(m.ocurrido_en)` (BR-82). Desglose por `m.estado_anterior` (`EN_TRAMITE` o `DEVUELTO`, BR-51), por `m.area_id` (oficina donde estaba), por `m.usuario_id` y por categoría y tipo. Para `VALOR`, `SUM(d.monto)` anulado en B/. Motivo: `m.motivo_id` → `motivo` (`tipo = 'ANULACION'`, BR-51), con el comentario del movimiento en el detalle. Control cruzado: el número de eventos en `bitacora` con `entidad = 'documento'` y acción de anulación debe coincidir con el de movimientos `ANULAR` |
| Unidad | documentos; % sobre IND-01; B/. |
| Granularidad | período × categoría × tipo × estado anterior × oficina × motivo |
| Quién lo ve | Gerencia, Auditor, jefes (documentos de su oficina) |
| Visualización | Tarjeta KPI (contador propio, separado del resto) + barras por motivo + tabla de anulados con motivo y comentario |

## 6. Reglas de cálculo

### 6.1 Exclusión de los anulados (BR-82)

- Los documentos en `ANULADO` se **excluyen** de los indicadores de tiempo (IND-05 a IND-07), cumplimiento (IND-08, IND-09), cuellos de botella (IND-12), tasas (IND-15, IND-16) y montos en trámite (IND-18 a IND-21). La exclusión se aplica también a sus movimientos anteriores a la anulación: se filtra por el estado **actual** del documento, no por el del movimiento.
- Se **incluyen** en el volumen de registrados (IND-01), porque consumieron número (BR-03), y se informan en su propio contador (IND-22).

### 6.2 Días hábiles (BR-45, BR-46)

- Los tiempos y plazos se informan en **días hábiles**: se excluyen sábados, domingos y los feriados activos de la tabla `feriado`, que mantiene el administrador (BR-46).
- `dh(a, b)` se implementa como una función SQL estable (`sig_dias_habiles(desde timestamptz, hasta timestamptz) returns numeric`) que cuenta los días hábiles entre ambas fechas en hora de Panamá (parámetro `zona_horaria`, BR-90). Para medir tiempos con precisión suma la fracción de los días hábiles extremos; el **semáforo y el vencimiento**, en cambio, cuentan solo días hábiles completos posteriores al día de entrada (BR-45). Ambas variantes usan el mismo calendario que el puerto `CalendarioHabil` del dominio y se prueban con los mismos casos.
- Las horas naturales se ofrecen solo como dato complementario (IND-07).

### 6.3 Uso de `movimiento.duracion_oficina_seg`

- `duracion_oficina_seg` es la **fuente** del tiempo en oficina: se guarda en la acción que cierra la estancia (el documento sale de la oficina, se cierra, se devuelve o se reenvía), por lo que el SIG no tiene que reconstruir pares entrada/salida. El `APROBAR` que pasa a otra etapa de la misma oficina la deja en null, porque el plazo sigue corriendo ([07 PA-09](07-flujos-tramitacion.md#11-decisiones-confirmadas)).
- Como se mide en segundos naturales, el SIG obtiene la entrada a la oficina como `entrada(m)` y aplica `dh(entrada(m), m.ocurrido_en)` para expresar el tiempo en días hábiles.
- Devolver y reenviar reinician el plazo en la oficina a la que entra el documento (BR-49): cada estancia es una muestra distinta. Por eso IND-07 e IND-08 cuentan estancias, no documentos.
- Las estancias en la oficina de origen tras una devolución cuentan: el plazo también corre ahí (BR-45). Sus movimientos tienen `etapa_id` null y `area_id` = oficina de origen, y se muestran como *con el registrador* (BR-83).
- `REGISTRAR`, `REASIGNAR`, `ARCHIVAR` y `ANULAR` no aportan tiempo. Una reasignación no parte la estancia en dos, porque no reinicia el plazo (BR-41, BR-49).
- El tiempo **por etapa** (IND-06) no usa `duracion_oficina_seg`: se obtiene de la diferencia entre movimientos consecutivos (`t_etapa(m)`).

### 6.4 Uso de `movimiento.vencido`

- `vencido` es la **foto** del cumplimiento en el momento de la acción y es el único dato que usan IND-08 e IND-09. No se recalcula: el recálculo por cambio de feriados (BR-46) solo afecta a `oficina_vence_en` y `semaforo` de los documentos en curso, no a los movimientos ya registrados.
- Para los documentos **en curso** se usa `documento.semaforo`, que el job actualiza cada 15 minutos (BR-47). Los indicadores IND-10 e IND-11 heredan ese desfase.

### 6.5 Otras reglas

- **Montos (BR-16, BR-81):** se suman directamente desde `documento.monto`, siempre en balboas. No hay moneda, tipo de cambio ni conversión.
- **Solo datos registrados (BR-80):** ningún indicador admite ajustes manuales. La meta de cumplimiento se lee del parámetro `sig_meta_a_tiempo` (90 % por defecto, BR-90); es una referencia del tablero, no una cifra de los indicadores.
- **Clases de valor (BR-24):** IND-19 a IND-21 filtran por `tipo_documento.clase_valor`, no por códigos de tipo. Los tipos con `clase_valor = 'OTRO'` solo aparecen en los indicadores generales de valor (IND-18).
- **Oficina (foto):** los indicadores de flujo usan `movimiento.area_id`, que se guarda al insertar el movimiento; los de entrada usan `documento.area_origen_id`, y los de stock `documento.area_actual_id`. Ninguno se reasigna si después cambia la configuración de las etapas o la oficina del usuario.
- **Con el registrador (BR-83):** un documento devuelto a la oficina de origen se atribuye a esa oficina en el stock, los vencidos, la carga y los tiempos, y se rotula *con el registrador*.
- **Versiones de flujo (BR-31):** IND-06 agrupa por `etapa.id`, que pertenece a una versión concreta. Para comparar entre versiones se agrupa por `(tipo_documento_id, etapa.orden)` y se advierte si cambió el número de etapas.
- **Etapa adicional por umbral (BR-38):** las etapas con `etapa.es_adicional = true` se muestran marcadas, para distinguir el tiempo que agrega la aprobación por monto.
- **Período:** los indicadores de flujo filtran por la fecha del hecho (`movimiento.ocurrido_en`); los de entrada, por `documento.creado_en`; los de stock, por la fecha de corte (`now()`).

## 7. Ejemplos de consulta SQL

Los parámetros `:desde`, `:hasta`, `:zona`, `:plazo`, `:meta` y `:oficina` los pone la API; `:zona` es el parámetro `zona_horaria`, `:plazo` es `plazo_oficina_dias` y `:meta` es `sig_meta_a_tiempo` (BR-90). `:oficina` es la oficina del jefe cuando su permiso tiene alcance `PROPIA`, y null con alcance `TODAS` (BR-65). Los filtros de categoría, tipo y confidencialidad (§9) se agregan en la capa de aplicación.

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
  JOIN fin f             ON f.documento_id = d.id
  JOIN tipo_documento td ON td.id = d.tipo_documento_id
  WHERE d.estado <> 'ANULADO'                          -- BR-82
    AND f.finalizado_en >= :desde AND f.finalizado_en < :hasta
    AND (:oficina::uuid IS NULL                        -- OFICINA(d, X), BR-65
         OR d.area_origen_id = :oficina
         OR d.area_actual_id = :oficina
         OR EXISTS (SELECT 1 FROM movimiento x
                    WHERE x.documento_id = d.id AND x.area_id = :oficina))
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

### 7.2 IND-08 · Cumplimiento de plazos por oficina

```sql
SELECT a.nombre                                   AS oficina,
       COUNT(*)                                   AS estancias,
       COUNT(*) FILTER (WHERE m.etapa_id IS NULL) AS con_registrador,   -- BR-83
       COUNT(*) FILTER (WHERE NOT m.vencido)      AS a_tiempo,
       ROUND(100.0 * COUNT(*) FILTER (WHERE NOT m.vencido)
             / NULLIF(COUNT(*), 0), 1)            AS pct_a_tiempo,
       :meta                                      AS meta_pct,
       ROUND(AVG(sig_dias_habiles(
               m.ocurrido_en - m.duracion_oficina_seg * interval '1 second',
               m.ocurrido_en)), 1)                AS promedio_dh,
       :plazo                                     AS plazo_dh
FROM movimiento m
JOIN area a      ON a.id = m.area_id              -- foto de la oficina (BR-39)
JOIN documento d ON d.id = m.documento_id
WHERE m.accion IN ('APROBAR', 'RECHAZAR', 'DEVOLVER', 'REENVIAR')
  AND m.duracion_oficina_seg IS NOT NULL          -- SALIDA_OFICINA(m)
  AND m.ocurrido_en >= :desde AND m.ocurrido_en < :hasta
  AND d.estado <> 'ANULADO'                       -- BR-82
  AND (:oficina::uuid IS NULL OR m.area_id = :oficina)   -- BR-65
GROUP BY a.nombre
ORDER BY pct_a_tiempo ASC, estancias DESC;
```

### 7.3 IND-18 · Monto en trámite por tipo, subtipo y tercero

```sql
SELECT td.nombre          AS tipo,
       sd.nombre          AS subtipo,
       t.razon_social     AS tercero,
       COUNT(*)           AS documentos,
       SUM(d.monto)       AS monto_b                 -- B/. (BR-16, BR-81)
FROM documento d
JOIN tipo_documento td    ON td.id = d.tipo_documento_id
JOIN subtipo_documento sd ON sd.id = d.subtipo_documento_id
JOIN tercero t            ON t.id = d.tercero_id
WHERE d.categoria = 'VALOR'
  AND d.estado IN ('EN_TRAMITE', 'DEVUELTO')
  AND (:oficina::uuid IS NULL                        -- OFICINA(d, X), BR-65
       OR d.area_origen_id = :oficina
       OR d.area_actual_id = :oficina
       OR EXISTS (SELECT 1 FROM movimiento x
                  WHERE x.documento_id = d.id AND x.area_id = :oficina))
GROUP BY td.nombre, sd.nombre, t.razon_social
ORDER BY monto_b DESC;
```

## 8. Diseño del tablero

### 8.1 Filtros globales

Una barra fija en la parte superior aplica a todo el tablero y se conserva en la URL para compartir la vista:

- **Período:** atajos (esta semana, este mes, trimestre, año, últimos 12 meses) y rango personalizado. Muestra el período de comparación (el anterior de igual duración).
- **Categoría:** Todas / Administrativo / De valor. Al elegir *Administrativo* se ocultan los bloques de valor.
- **Tipo** y **subtipo** (selección múltiple; el subtipo depende del tipo). Con la categoría *De valor*, también **clase de valor**.
- **Oficina:** lista de oficinas para la Gerencia; para un jefe viene fijada en su oficina y no se puede cambiar (BR-65).
- **Tercero** (búsqueda por razón social o identificación): solo visible con la categoría *De valor*.
- Un rótulo **«Datos al hh:mm»** indica la frescura (§9.3) y un botón **Exportar CSV** (§9.1).

### 8.2 Tarjetas KPI (fila superior)

Seis tarjetas con el valor, la variación frente al período anterior y una minilínea de tendencia:

1. **Registrados** (IND-01)
2. **Finalizados** (IND-02)
3. **En trámite hoy** (IND-03), con el número de vencidos (IND-10) destacado en rojo
4. **Tiempo de ciclo**: mediana, con el p90 en texto secundario (IND-05)
5. **% a tiempo** (IND-08), con la meta del parámetro `sig_meta_a_tiempo` como referencia
6. **Monto en trámite** en B/. (IND-18), visible solo con permiso sobre `VALOR`

Debajo, en una línea más discreta: tasa de devolución (IND-15), tasa de rechazo (IND-16) y anulados (IND-22).

### 8.3 Secciones y gráficos

El tablero se organiza en tres pestañas.

**Operación**
- Línea de entradas frente a salidas por semana (IND-01, IND-02): muestra si el stock crece o baja.
- Barras horizontales por oficina con el semáforo actual de sus documentos (IND-03, IND-10).
- Tabla de cuellos de botella (IND-12) con las 10 oficinas peor ubicadas (solo Gerencia).
- Barras por etapa del flujo de un tipo elegido (IND-06).
- Barras apiladas por tramo de antigüedad de los vencidos (IND-11).

**Equipo** (pensada para los jefes)
- Barras agrupadas pendientes frente a resueltos por oficina (IND-13).
- Barras apiladas por acción para cada usuario de la oficina, con su pendiente asignado (IND-14).
- Tiempo por oficina con la marca del plazo de 30 días hábiles (IND-07). La Gerencia compara todas las oficinas; el jefe ve solo la suya.

**Documentos de valor**
- Treemap del monto en trámite por tipo y subtipo (IND-18) y tabla de los 10 terceros con mayor monto.
- Tres bloques de alerta, uno por clase de valor (BR-24): órdenes de compra por aprobar (IND-19), cobros pendientes y vencidos (IND-20) y contratos por vencer en 30/60/90 días (IND-21), cada uno con su tabla ordenada por urgencia.

**Interacción común:** al pulsar una barra o una celda se filtra el resto del tablero; el ícono de lista abre el **detalle** (los documentos que forman la cifra), que respeta las reglas de §9.2. Cada gráfico tiene un texto de ayuda con la pregunta y la fórmula del indicador.

## 9. Exportación, seguridad y frescura

### 9.1 Exportación a CSV

- Requiere el permiso `SIG · EXPORTAR`, con el mismo alcance de categoría o tipo y de oficina que `SIG · VER` (BR-60, BR-65).
- Se exporta **lo que se ve**: el indicador agregado con los filtros activos, o el detalle de un indicador.
- Formato: UTF-8 con BOM (para abrir bien en Excel), separador coma, fechas ISO 8601, punto decimal y montos en B/. con 2 decimales. El nombre del archivo incluye el indicador y la fecha de corte, por ejemplo `IND-18_monto-en-tramite_2026-12-08.csv`.
- Las celdas que empiezan por `=`, `+`, `-` o `@` se escapan para evitar la inyección de fórmulas.
- **Toda** exportación del SIG, agregada o de detalle, queda registrada en la `bitacora` (BR-74), con la acción `sig.exportar`, el indicador y los filtros en `despues`.

### 9.2 Seguridad (BR-60 a BR-62, BR-65)

- **Alcance por categoría y tipo:** el SIG solo considera los documentos de las categorías y tipos que los roles del usuario permiten ver (BR-60, BR-62). Un usuario sin permiso sobre `VALOR` no ve los montos ni la pestaña de valor.
- **Alcance por oficina (BR-65):** lo define `permiso.alcance_oficina` del permiso `SIG · VER`.
  - `TODAS` (Gerencia): ve todas las oficinas.
  - `PROPIA` (jefes): ve solo los datos de su oficina `X` = `usuario.area_id`. Los indicadores por documento (IND-01, IND-02, IND-04, IND-05, IND-09, IND-15, IND-16, IND-18 a IND-22) se calculan sobre los documentos con `OFICINA(d, X)`: originados en ella o que pasaron o están en ella según sus movimientos. Los indicadores por oficina (IND-03, IND-06 a IND-08, IND-10, IND-11, IND-13, IND-14, IND-17) muestran solo la oficina `X` (`area(m) = X` o `area_actual(d) = X`). IND-12 compara oficinas y no se muestra con este alcance.
- **Documentos confidenciales (BR-62):**
  - En los **agregados** (conteos, tiempos, montos) se **cuentan**, sin mostrar su detalle.
  - En el **detalle** (listas, tablas de los más atrasados, comentarios de motivos, CSV de detalle) se **excluyen** los documentos con `documento.confidencial = true`, salvo que el usuario pueda verlos según BR-62 (el registrador, quienes actuaron sobre él según sus movimientos, los responsables de la etapa actual o quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`). En su lugar aparece una fila *«N documentos confidenciales no mostrados»*.
  - Para que un agregado no identifique un documento confidencial, cuando un grupo por **tercero** o **asunto** contiene un solo documento y este es confidencial, se muestra dentro del grupo *«Confidencial»*.
- **Detalle por persona:** IND-14 con nombres (resuelto y pendiente asignado) solo lo ve el jefe de la oficina; la Gerencia lo ve en modo agregado. No se exporta el detalle por usuario de otras oficinas.
- Todas las consultas del SIG son de **solo lectura** y se ejecutan con un usuario de base de datos sin permisos de escritura.

### 9.3 Frescura de los datos

| Opción | Cómo funciona | Ventajas | Desventajas |
| --- | --- | --- | --- |
| **Cálculo en línea** | La API ejecuta las consultas de §7 sobre las tablas en cada petición | Datos al instante, sin infraestructura extra, sin riesgo de desincronización | El costo crece con el volumen de `movimiento`; los percentiles y `sig_dias_habiles` son costosos con muchos registros |
| **Vistas materializadas** | Vistas `sig_*` (p. ej. `sig_estancia_oficina`, `sig_documento_ciclo`, `sig_monto_en_tramite`) que se refrescan con `REFRESH MATERIALIZED VIEW CONCURRENTLY` desde un job periódico | Respuesta rápida y estable, cálculo de días hábiles hecho una sola vez | Datos con desfase; requiere un índice único por vista y vigilar que el refresco termine |

**Recomendación para el MVP:**

1. **Cálculo en línea** sobre vistas SQL normales (`CREATE VIEW sig_*`), que encapsulan las definiciones de §4 y sirven de única fuente para la API y la exportación. El volumen esperado del MVP (miles de documentos) lo permite.
2. Índices de apoyo, los del modelo de datos: en `movimiento`, `(documento_id, ocurrido_en)`, `(area_id, accion, ocurrido_en)` y `(usuario_id, ocurrido_en)`; en `documento`, `(area_actual_id, semaforo)` y `(area_origen_id)`.
3. Caché de respuesta en la API de **5 minutos** por combinación de filtros y usuario, y el rótulo «Datos al hh:mm» en el tablero.
4. **Criterio de cambio:** cuando una consulta del tablero supere 2 s en el p95, las vistas más pesadas pasan a materializadas y se refrescan desde el mismo job programado del semáforo (cada 15 minutos, §5 de [02-arquitectura.md](02-arquitectura.md)), justo después de recalcularlo. Como la API consume las vistas por nombre, el cambio no afecta al frontend.

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial: catálogo IND-01 a IND-23, reglas de cálculo, consultas de ejemplo, tablero, exportación, seguridad y frescura |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: `clase_valor` en IND-19 a IND-21, campo base `fecha_vencimiento`, `area_origen_id`, `movimiento.area_id` (foto del área), catálogo de motivos (`motivo_id`) en IND-15, IND-17 e IND-22, carga pendiente por persona con `responsable_usuario_id`, `REASIGNAR`, tipo de cambio de la fecha de registro, confidenciales contados sin detalle y exportación siempre en bitácora. «Vacíos detectados» pasa a «Puntos abiertos» y solo conserva lo no resuelto |
| 0.3 | 2026-12-08 | Alineado con 01, 03 y 04 v0.3: montos siempre en B/. sin moneda ni tipo de cambio (se elimina IND-23 *Cobertura del tipo de cambio*; no hay renumeración porque era el último); el trámite empieza al registrar (sin `REGISTRADO` ni `enviado_en`); tiempos y cumplimiento por estancia en oficina con `duracion_oficina_seg` y plazo de 30 días hábiles (IND-07 pasa a *Tiempo por oficina* e IND-08 a *Cumplimiento por oficina*; IND-06 se deriva de movimientos consecutivos); stock por `area_actual_id`; meta del parámetro `sig_meta_a_tiempo`; alcance por oficina con `permiso.alcance_oficina` (los jefes solo ven su oficina, BR-65); documentos devueltos al registrador atribuidos a la oficina de origen (BR-83); fecha de cierre derivada de los movimientos; citas renumeradas (semáforo BR-47, reinicio BR-49). Se eliminan los puntos abiertos P-01 a P-04, todos resueltos |
