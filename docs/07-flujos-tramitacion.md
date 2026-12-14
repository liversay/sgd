---
title: "SGD — Flujos de tramitación"
version: "0.3"
date: 2026-12-08
---

# Flujos de tramitación

Este documento describe cómo un documento recorre el flujo de su tipo: estados, acciones, validaciones, bandejas, plazos y casos borde. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md) y las tablas y enumeraciones en [04-modelo-de-datos.md](04-modelo-de-datos.md). Cuando una regla no cubre un caso, el texto indica el **supuesto** que usa y lo remite a la sección [11. Puntos abiertos](#11-decisiones-confirmadas).

## 1. Conceptos

| Concepto | Definición | Dónde vive |
| --- | --- | --- |
| **Flujo** | Recorrido que sigue todo documento de un tipo: etapas ordenadas 1..n. Cada tipo tiene **un flujo vigente** (BR-30) | `flujo` (`tipo_documento_id`, `version`, `vigente`) |
| **Versión de flujo** | Cada modificación de un flujo crea una versión nueva. El documento queda ligado a la versión vigente al registrarse y termina con ella (BR-31, BR-32) | `flujo.version`; `documento.flujo_id` |
| **Etapa** | Paso del flujo. Indica la oficina, el rol responsable y las validaciones: campos requeridos y comentario requerido. **No tiene plazo propio**: el plazo es el mismo para todas las oficinas (BR-30, BR-45) | `etapa` (`orden`, `area_id`, `rol_id`, `requiere_comentario`, `campos_requeridos`, `es_adicional`) |
| **Oficina** | Área de la organización. Cada etapa pertenece a una oficina y toda oficina activa tiene un jefe (BR-42) | `area` (`jefe_usuario_id`); `documento.area_actual_id`, `documento.area_origen_id` |
| **Oficina de origen** | Oficina del registrador al registrar. Es una foto que no cambia. Puede recibir el documento devuelto (BR-35) | `documento.area_origen_id` |
| **Umbral de monto** | Monto en balboas (B/.) a partir del cual (inclusive) un documento de valor pasa por una etapa adicional de aprobación (BR-16, BR-38) | `umbral_monto` (`flujo_id`, `monto_desde`, `etapa_id`) |
| **Plazo de oficina** | 30 días hábiles (parámetro `plazo_oficina_dias`) para atender el documento en cada oficina por la que pasa, incluida la de origen cuando se le devuelve (BR-45) | `documento.oficina_ingreso_en`, `documento.oficina_vence_en`, `documento.semaforo` |
| **Estancia en oficina** | Tiempo entre la entrada del documento a una oficina, que inicia un plazo nuevo, y la acción con la que sale de ella o reinicia el plazo (BR-45, BR-49) | `movimiento.duracion_oficina_seg`, `movimiento.vencido` |
| **Movimiento** | Registro inmutable de cada acción de tramitación: etapa, oficina, acción, usuario, motivo, comentario, fecha y hora (BR-39) | `movimiento` (enum `accion_tramite`; `area_id`, `motivo_id`, `etapa_destino_id`, `usuario_destino_id`) |
| **Motivo** | Entrada del catálogo de motivos que exigen rechazar, devolver y anular (BR-34, BR-35, BR-51) | `motivo` (`tipo`: `RECHAZO`, `DEVOLUCION`, `ANULACION`); `movimiento.motivo_id` |
| **Responsable asignado** | Usuario concreto al que el jefe de la oficina asigna el documento, o registrador a cargo de un documento devuelto a la oficina de origen (BR-35, BR-41) | `documento.responsable_usuario_id` |
| **Pasada** | Recorrido del flujo que empieza con `REGISTRAR` o con `REENVIAR` y avanza por las etapas siguientes. Una devolución cierra la pasada y el reenvío abre una nueva (BR-35, BR-37) | Se deriva de la secuencia de `movimiento` |
| **Bandeja** | Vista de trabajo de un usuario con los documentos que le corresponden en su oficina, separada por categoría (BR-10) | Consulta sobre `documento`, `etapa` y `movimiento` |

**Responsable de una etapa.** Por defecto la etapa no se asigna a una persona, sino a la combinación **rol + oficina**: puede actuar cualquier usuario activo que tenga el `rol_id` de la etapa, pertenezca a su oficina (`area_id`) y tenga el permiso correspondiente (BR-36, BR-60). En ese caso la bandeja de la oficina es compartida. Si el jefe **asignó** el documento a un usuario (`documento.responsable_usuario_id` no nulo), solo ese usuario puede actuar (BR-36, BR-41). La asignación vale para la etapa en que se hizo: cuando el documento cambia de etapa, `responsable_usuario_id` vuelve a `null` y el documento entra en la bandeja compartida de la oficina de la nueva etapa.

**Etapas aplicables.** Una etapa con `es_adicional = false` se aplica siempre. Una etapa con `es_adicional = true` se aplica solo si el monto del documento, en B/., es **mayor o igual** al `monto_desde` del `umbral_monto` que la referencia (`monto >= monto_desde`, BR-38). La etapa adicional ocupa su propia posición (`orden`) y, cuando no aplica, se salta. Las etapas adicionales nunca se aplican a documentos `ADMINISTRATIVO`. La aplicabilidad se evalúa al registrar y se vuelve a evaluar al reenviar (BR-38). En adelante, «etapa siguiente» y «etapa anterior» se refieren siempre a etapas **aplicables**, en el orden de `etapa.orden`.

## 2. Estados y acciones

Estados (`estado_documento`): `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO`.
Acciones (`accion_tramite`): `REGISTRAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`.

**El trámite empieza al registrar** (BR-32): no hay un estado previo al envío ni una acción de envío. El documento nace `EN_TRAMITE` en la primera etapa que le aplica y su plazo empieza a correr.

```mermaid
stateDiagram-v2
    [*] --> EN_TRAMITE : REGISTRAR (primera etapa que aplica)
    EN_TRAMITE --> EN_TRAMITE : APROBAR (hay etapa siguiente)
    EN_TRAMITE --> EN_TRAMITE : REASIGNAR (jefe de la oficina)
    EN_TRAMITE --> FINALIZADO : APROBAR (última etapa)
    EN_TRAMITE --> RECHAZADO : RECHAZAR (motivo y comentario)
    EN_TRAMITE --> DEVUELTO : DEVOLVER (etapa anterior u oficina de origen)
    DEVUELTO --> DEVUELTO : REASIGNAR (jefe de la oficina)
    DEVUELTO --> EN_TRAMITE : REENVIAR (nueva pasada)
    FINALIZADO --> ARCHIVADO : ARCHIVAR (con permiso)
    EN_TRAMITE --> ANULADO : ANULAR (motivo y comentario)
    DEVUELTO --> ANULADO : ANULAR (motivo y comentario)
    RECHAZADO --> [*]
    ARCHIVADO --> [*]
    ANULADO --> [*]
```

- `RECHAZADO`, `ARCHIVADO` y `ANULADO` son **terminales** (BR-34, BR-40): no admiten ninguna acción más.
- `FINALIZADO` no es terminal: solo puede pasar a `ARCHIVADO` (BR-40). **No se puede anular** (BR-51).
- `REASIGNAR` no cambia el estado, la etapa ni el plazo: solo cambia `documento.responsable_usuario_id` (BR-41, BR-49).
- En `EN_TRAMITE` y `DEVUELTO` el documento siempre tiene `area_actual_id`, `oficina_ingreso_en`, `oficina_vence_en` y `semaforo`, porque el plazo corre en toda oficina, incluida la de origen (BR-45). Tiene también `etapa_actual_id`, salvo cuando está devuelto a la oficina de origen: entonces `etapa_actual_id` es `null` y `area_actual_id = area_origen_id` (BR-35).
- En `FINALIZADO` y en los estados terminales, `etapa_actual_id`, `area_actual_id`, `responsable_usuario_id`, `oficina_ingreso_en`, `oficina_vence_en` y `semaforo` quedan en `null`.
- La **fecha de cierre** no se guarda en `documento`: se deriva del movimiento cuyo `estado_nuevo` es `FINALIZADO` o `RECHAZADO`.

## 3. Tabla de transiciones

Todas las acciones se ejecutan en **una sola transacción** que actualiza el documento, inserta el `movimiento` (BR-39) y el evento de `bitacora` con su hash encadenado (BR-70, BR-72). Las notificaciones se generan después del commit (ver [02-arquitectura.md §4](02-arquitectura.md)).

Convenciones de la tabla:

- **Plazo nuevo:** `oficina_ingreso_en = ahora`, `oficina_vence_en` = final del trigésimo día hábil posterior (sección 8) y `semaforo = EN_TIEMPO` (BR-45, BR-47).
- **Cierre de estancia:** el movimiento guarda `duracion_oficina_seg = ahora − oficina_ingreso_en` y `vencido = ahora > oficina_vence_en`. Se hace cuando el documento sale de la oficina o se le reinicia el plazo. Si `APROBAR` lleva el documento a otra etapa **de la misma oficina**, el plazo sigue corriendo y el movimiento lleva `duracion_oficina_seg = null` (supuesto, PA-09).
- `movimiento.area_id` es la foto de la oficina en la que ocurre la acción: la de `etapa_id` o, si el documento está devuelto a la oficina de origen, la de origen. En `ARCHIVAR` es `null`.
- `movimiento.etapa_id` es la etapa en la que ocurre la acción. En `REGISTRAR` es la primera etapa que aplica. Es `null` en `ARCHIVAR`, en `ANULAR` y en las acciones sobre un documento devuelto a la oficina de origen.
- Los permisos se escriben `MÓDULO · ACCIÓN`. Las acciones de trámite pertenecen al módulo `TRAMITACION` (BR-60), y el permiso se evalúa con el alcance de la categoría o el tipo del documento.

| # | Estado origen | Acción | Precondiciones y validaciones | Estado destino | Quién puede ejecutarla | Efectos | BR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | — | `REGISTRAR` | Campos base de la categoría (en `VALOR`, `fecha_vencimiento` es opcional) y campos adicionales obligatorios del tipo; tipo (y subtipo) activos; el tipo tiene un flujo vigente; si los datos se extrajeron de un PDF, se reciben su nombre y su hash | `EN_TRAMITE` (primera etapa que aplica) | Usuario con `REGISTRO · CREAR` sobre la categoría o el tipo | Número `SGD-AAAA-NNNNNN`; `area_origen_id` = oficina del registrador; `flujo_id` = versión vigente; se evalúa el umbral; `etapa_actual_id` = primera etapa que aplica; `area_actual_id` = su oficina; plazo nuevo; movimiento `REGISTRAR` con esa etapa; bitácora `documento.registrar`, con la advertencia de duplicado si la hay; notificación `ASIGNADO` a los responsables de la etapa | BR-01 a BR-08, BR-13 a BR-17, BR-23, BR-30 a BR-32, BR-38, BR-45, BR-47, BR-48 |
| T2 | `EN_TRAMITE` | `APROBAR` (hay etapa siguiente) | Validaciones de la etapa actual: `campos_requeridos` con valor y comentario si `requiere_comentario`; segregación de funciones | `EN_TRAMITE` (etapa siguiente) | Responsable de la etapa actual (rol + oficina, o el usuario asignado) con `TRAMITACION · APROBAR`; no puede ser quien aprobó la etapa anterior en la misma pasada ni, en `VALOR`, quien registró el documento | `etapa_actual_id` = etapa siguiente (puede ser la adicional por umbral); `area_actual_id` = su oficina; `responsable_usuario_id = null`; si cambia de oficina, cierre de estancia y plazo nuevo; si sigue en la misma oficina, el plazo continúa (PA-09); movimiento `APROBAR`; bitácora; `ASIGNADO` a los responsables de la nueva etapa | BR-33, BR-36 a BR-39, BR-45, BR-47, BR-48 |
| T3 | `EN_TRAMITE` | `APROBAR` (última etapa) | Igual que T2 | `FINALIZADO` | Igual que T2 | Cierre de estancia; etapa, oficina actual, responsable, plazo y `semaforo` en `null`; movimiento `APROBAR`; bitácora; notificación `FINALIZADO` al registrador | BR-33, BR-36, BR-37, BR-39, BR-45, BR-48 |
| T4 | `EN_TRAMITE` | `RECHAZAR` | Motivo del catálogo (`motivo.tipo = RECHAZO`) y comentario obligatorios | `RECHAZADO` (terminal) | Responsable de la etapa actual con `TRAMITACION · RECHAZAR` | Cierra el trámite; cierre de estancia; etapa, oficina actual, responsable, plazo y `semaforo` en `null`; movimiento `RECHAZAR` con `motivo_id` y comentario; bitácora; notificación `RECHAZADO` al registrador | BR-34, BR-36, BR-39, BR-40, BR-48 |
| T5 | `EN_TRAMITE` | `DEVOLVER` | Motivo del catálogo (`motivo.tipo = DEVOLUCION`) y comentario obligatorios; destino: una etapa **anterior** a la actual o la **oficina de origen**; desde la primera etapa que aplica, la oficina de origen es el único destino posible | `DEVUELTO` | Responsable de la etapa actual con `TRAMITACION · DEVOLVER` | Cierre de estancia y **plazo nuevo** en la oficina de destino. Destino etapa: `etapa_actual_id` = etapa de destino, `area_actual_id` = su oficina, `responsable_usuario_id = null`. Destino oficina de origen: `etapa_actual_id = null`, `area_actual_id = area_origen_id`, `responsable_usuario_id` = registrador (`creado_por`), o `null` si está desactivado (BR-41). Movimiento `DEVOLVER` con `motivo_id`, comentario y `etapa_destino_id` (null si va a la oficina de origen); bitácora; notificación `DEVUELTO` a quien queda a cargo | BR-35, BR-36, BR-39, BR-41, BR-45, BR-47 a BR-49 |
| T6 | `DEVUELTO` | `REENVIAR` | Correcciones hechas (edición permitida en `DEVUELTO`, BR-52); campos obligatorios de la categoría y el tipo. No se aplican las validaciones de etapa ni BR-37: reenviar no es aprobar | `EN_TRAMITE` | Quien quedó a cargo, con `TRAMITACION · REENVIAR`: el usuario asignado o los responsables (rol + oficina) de la etapa de destino; si está en la oficina de origen, el registrador o, si no hay responsable, los usuarios de la oficina de origen con `REGISTRO · EDITAR` | Se reevalúa el umbral con el monto vigente; `etapa_actual_id` = etapa de destino, o la siguiente que aplique si la de destino era la adicional y dejó de aplicar (BR-38), o la primera etapa que aplica si estaba en la oficina de origen; `area_actual_id` = su oficina; `responsable_usuario_id = null`; cierre de estancia y **plazo nuevo**; empieza una pasada nueva; movimiento `REENVIAR`; bitácora; `ASIGNADO` a los responsables de la etapa | BR-35 a BR-38, BR-41, BR-45, BR-47 a BR-49, BR-52 |
| T7 | `EN_TRAMITE`, `DEVUELTO` | `REASIGNAR` | El usuario de destino está activo, pertenece a la oficina actual (`area_actual_id`), tiene el `rol_id` de la etapa actual (en la oficina de origen, `REGISTRO · EDITAR`, supuesto PA-10) y es distinto del asignado actual | Sin cambio | Jefe de la oficina actual (`area.jefe_usuario_id`) con `TRAMITACION · REASIGNAR` | `responsable_usuario_id` = usuario de destino; **el plazo no se reinicia**; movimiento `REASIGNAR` con `usuario_destino_id`; bitácora; notificación `ASIGNADO` al usuario de destino | BR-36, BR-37, BR-39, BR-41, BR-42, BR-48, BR-49 |
| T8 | `FINALIZADO` | `ARCHIVAR` | Ninguna adicional | `ARCHIVADO` (terminal) | Usuario con `TRAMITACION · ARCHIVAR` sobre el tipo o la categoría | Movimiento `ARCHIVAR` (`etapa_id` y `area_id` null); bitácora | BR-39, BR-40, BR-60 |
| T9 | `EN_TRAMITE`, `DEVUELTO` | `ANULAR` | Motivo del catálogo (`motivo.tipo = ANULACION`) y comentario obligatorios | `ANULADO` (terminal) | Usuario con `TRAMITACION · ANULAR` con el alcance de la categoría o el tipo del documento | Conserva el número; etapa, oficina actual, responsable, plazo y `semaforo` en `null`; movimiento `ANULAR` (`etapa_id` null, `area_id` = oficina donde estaba) con `motivo_id` y comentario; bitácora; notificación `ANULADO` al registrador | BR-03, BR-39, BR-48, BR-50, BR-51 |

Una acción solicitada desde un estado que no aparece en la columna *Estado origen* (por ejemplo, anular un documento `FINALIZADO`) se rechaza con un error de transición inválida y no genera movimiento.

## 4. Detalle de las acciones

### 4.1 Registrar

1. El registrador elige el menú de la categoría y el tipo, y llena el formulario a mano o con los datos extraídos de un PDF, que revisa antes de confirmar. El PDF **no se guarda**: el documento conserva solo su nombre y su hash SHA-256 (BR-05, BR-06, BR-25).
2. Se validan los campos base y adicionales (BR-13, BR-14, BR-18) y se advierte de un posible duplicado sin bloquear el registro (BR-07).
3. En la misma transacción se asigna el número (BR-01, BR-02), se fija `flujo_id` con la versión vigente (BR-31), se evalúa el umbral (BR-38) y el documento queda `EN_TRAMITE` en la primera etapa que aplica, con plazo nuevo en su oficina (BR-32, BR-45).
4. Se avisa con `ASIGNADO` a los responsables de esa etapa (BR-48).

### 4.2 Aprobar

1. Se verifica que el documento esté `EN_TRAMITE` y que el usuario sea responsable de la etapa actual: el usuario asignado si lo hay, o si no, un usuario con el rol y la oficina de la etapa (BR-36).
2. **Validaciones de la etapa** (BR-33):
   - cada clave de `campos_requeridos` (campo base o adicional) tiene valor;
   - si `requiere_comentario`, la acción trae comentario.
3. ~~Segregación de funciones (BR-37, ver sección 9)~~: no se aplica.
4. Se calcula la **siguiente etapa que aplica** de la versión del flujo del documento (`documento.flujo_id`), considerando los umbrales (BR-38).
5. Si existe, el documento pasa a ella sin usuario asignado (T2). Si la etapa siguiente es de otra oficina, se cierra la estancia y empieza un plazo nuevo; si es de la misma oficina, el plazo sigue corriendo (PA-09). Si no existe, pasa a `FINALIZADO` y se avisa al registrador (T3).
6. El movimiento guarda `area_id`, `vencido` y, cuando se cierra la estancia, `duracion_oficina_seg`. El SIG usa estos datos.

### 4.3 Rechazar

Exige un **motivo del catálogo** (`motivo.tipo = RECHAZO`) más un **comentario** (BR-34), que se guardan en `movimiento.motivo_id` y `movimiento.comentario`. El trámite se cierra y el documento queda en `RECHAZADO`, estado terminal: no se puede reenviar ni reabrir. Si el asunto debe tramitarse otra vez, se registra un **documento nuevo**, que puede asociarse al mismo expediente con la relación `REFERENCIA`. Se avisa al registrador con `RECHAZADO` (BR-48). Rechazar no está sujeto a BR-37.

### 4.4 Devolver

1. Exige un **motivo del catálogo** (`motivo.tipo = DEVOLUCION`) y un **comentario** (BR-35).
2. **Elección del destino.** La interfaz ofrece las etapas que aplican con `orden` menor al de la etapa actual y la **oficina de origen**. Por defecto propone la etapa inmediatamente anterior. En la primera etapa que aplica, el único destino posible es la oficina de origen.
3. **Destino etapa.** El documento queda en `DEVUELTO` con `etapa_actual_id` = etapa de destino, `area_actual_id` = su oficina y `responsable_usuario_id = null`: queda en la bandeja de esa oficina **sin usuario asignado**, a cargo de los responsables (rol + oficina) de la etapa, y el jefe puede asignarlo (T7). El movimiento registra `etapa_id` (origen de la devolución) y `etapa_destino_id` (destino).
4. **Destino oficina de origen.** El documento queda en `DEVUELTO` con `etapa_actual_id = null` y `area_actual_id = area_origen_id`, a cargo del registrador (`responsable_usuario_id = documento.creado_por`). Si el registrador está desactivado, queda sin asignar, a cargo de los usuarios de la oficina de origen con `REGISTRO · EDITAR` (BR-41). El movimiento lleva `etapa_destino_id = null`. El SIG cuenta el documento en la oficina de origen y lo muestra como *con el registrador* (BR-83).
5. **Reinicio del plazo** (BR-49): en ambos casos se cierra la estancia en la oficina que devuelve y empieza un plazo nuevo de 30 días hábiles **completos** en la oficina de destino, aunque el documento ya hubiera estado antes en ella. El `semaforo` vuelve a `EN_TIEMPO`.
6. Se notifica con tipo `DEVUELTO` a quien queda a cargo (BR-48).

### 4.5 Reenviar

Mientras está `DEVUELTO`, quien quedó a cargo puede **editar** los datos del documento (BR-52; cada edición queda en la bitácora con antes y después). Al reenviar:

1. Se verifican los campos obligatorios de la categoría y el tipo. **No** se aplican las validaciones de la etapa (BR-33) ni la segregación de funciones (BR-37): reenviar no cuenta como aprobación.
2. Como el monto pudo cambiar, la aplicabilidad de las etapas adicionales se **reevalúa** con el monto vigente en B/. (BR-38).
3. El documento vuelve a `EN_TRAMITE` **en la etapa de destino**. Si la etapa de destino era la adicional y el monto corregido ya no alcanza el umbral, se salta y el documento entra en la siguiente etapa que aplique (BR-38). Si estaba en la oficina de origen, entra en la primera etapa que aplique (BR-35).
4. Se cierra la estancia y empieza un plazo nuevo en la oficina en la que entra (BR-49), sin usuario asignado.
5. Empieza una **pasada nueva**: desde esa etapa el documento recorre de nuevo todas las etapas siguientes que aplican, aunque ya las hubiera aprobado antes de la devolución (BR-35).

### 4.6 Reasignar

El jefe de la oficina en la que está el documento lo asigna o reasigna a un usuario concreto (BR-41), por ausencias o por carga de trabajo.

- Solo sobre documentos `EN_TRAMITE` o `DEVUELTO` cuya `area_actual_id` es la oficina del jefe. Como toda oficina activa tiene jefe (BR-42), siempre hay quien reasigne.
- El usuario de destino debe estar activo, pertenecer a la oficina y tener el rol de la etapa (BR-36, BR-41). Si el documento está devuelto a la oficina de origen no hay etapa: se exige `REGISTRO · EDITAR` (supuesto, PA-10).
- Se actualiza `documento.responsable_usuario_id`; desde ese momento solo él puede actuar (BR-36).
- Genera un movimiento `REASIGNAR` con `usuario_destino_id`, y el aviso `ASIGNADO` al nuevo responsable (BR-48).
- **No reinicia el plazo**: `oficina_ingreso_en`, `oficina_vence_en` y `semaforo` no cambian (BR-41, BR-49).

### 4.7 Archivar

Solo desde `FINALIZADO` (BR-40). Es una acción **manual** que ejecuta un usuario con `TRAMITACION · ARCHIVAR`. Es un cierre administrativo: el documento deja de aparecer en las bandejas operativas y queda disponible en la consulta de expedientes. No modifica datos y no se notifica. El movimiento `ARCHIVAR` no tiene etapa ni oficina.

### 4.8 Anular

- Solo en `EN_TRAMITE` o `DEVUELTO`; nunca en `FINALIZADO` ni en un estado terminal (BR-51).
- Exige `TRAMITACION · ANULAR` con el alcance de la categoría o el tipo del documento, un **motivo del catálogo** (`motivo.tipo = ANULACION`) y un **comentario** (BR-51). Ambos quedan en el movimiento (`movimiento.motivo_id` y `movimiento.comentario`); el documento no tiene una columna de motivo de anulación.
- El documento **no se borra** y conserva su número (BR-03, BR-50). Sus movimientos se mantienen.
- Sale de las bandejas y el job deja de recalcular su semáforo.
- Se avisa al registrador con `ANULADO` (BR-48).
- Los documentos anulados se excluyen de los indicadores de tiempos y cumplimiento del SIG y se informan en un contador propio (BR-82).

## 5. Configuración y versionado de flujos

### 5.1 Configuración

El administrador configura el flujo de cada tipo desde el módulo `ADMINISTRACION`, con el permiso `ADMINISTRACION · CONFIGURAR`, sin cambios de código. Por cada etapa define: `orden`, `nombre`, `area_id`, `rol_id`, `requiere_comentario`, `campos_requeridos` y `es_adicional` (BR-30). Las etapas no tienen plazo: todas las oficinas usan el parámetro `plazo_oficina_dias` (BR-45, BR-90). En los tipos `VALOR` define además los `umbral_monto` en B/. (BR-38).

Validaciones al guardar una versión (consistencia de la configuración):

- hay al menos una etapa, y los `orden` son 1..n sin repetirse (única `(flujo_id, orden)`); cada etapa adicional ocupa su propio `orden`;
- la oficina y el rol de cada etapa están activos;
- las claves de `campos_requeridos` existen como campo base de la categoría o como `campo_definicion` activo del tipo;
- cada `umbral_monto.etapa_id` apunta a una etapa del **mismo** flujo con `es_adicional = true`, y cada etapa adicional tiene un umbral con `monto_desde > 0`;
- no se definen umbrales ni etapas adicionales en tipos `ADMINISTRATIVO`;
- **aviso de configuración** (BR-43): si alguna etapa no tiene usuarios activos con su rol en su oficina, el sistema lo advierte al guardar. La advertencia no impide guardar.

### 5.2 Versionado (BR-31)

- Un flujo **no se edita en el lugar**. Guardar cambios crea un registro `flujo` con `version = n + 1` y copia de sus etapas y umbrales; en la misma transacción la versión nueva pasa a `vigente = true` y la anterior a `false`. Solo hay una vigente por tipo.
- El cambio queda en la bitácora con el antes y el después (BR-63, BR-70).
- `documento.flujo_id` se fija al **registrar** (T1, BR-32). Un documento termina con esa versión aunque se publiquen otras (sección 10.3).
- Las versiones anteriores no se borran (BR-50): siguen siendo necesarias para los documentos que las usan y para la línea de tiempo.

### 5.3 Ejemplo: flujo de un tipo administrativo (Memorando, `MEMO`)

Flujo `MEMO`, versión 1. Sin umbrales.

| Orden | Nombre | Oficina | Rol | Validaciones |
| --- | --- | --- | --- | --- |
| 1 | Revisión de la oficina destinataria | Recursos Humanos | `REVISOR` | `campos_requeridos`: `asunto`, `destinatario` |
| 2 | Visto bueno del jefe | Recursos Humanos | `APROBADOR` | `requiere_comentario` |

Recorrido normal: `REGISTRAR` (nace `EN_TRAMITE` en la etapa 1) → `APROBAR` → etapa 2 → `APROBAR` → `FINALIZADO` → `ARCHIVAR` → `ARCHIVADO`. Las dos etapas son de Recursos Humanos, así que el memorando tiene **un solo plazo** de 30 días hábiles para ambas (PA-09).

### 5.4 Ejemplo: flujo de un tipo de valor (Orden de compra, `OC`)

Tipo `OC` con `clase_valor = ORDEN_COMPRA` (BR-24). Flujo `OC`, versión 1. Montos en balboas (BR-16).

| Orden | Nombre | Oficina | Rol | Validaciones | `es_adicional` |
| --- | --- | --- | --- | --- | --- |
| 1 | Revisión de compras | Compras | `REVISOR` | `campos_requeridos`: `tercero_id`, `monto`, `centro_costo` (campo adicional) | no |
| 2 | Aprobación del jefe de Compras | Compras | `APROBADOR` | `requiere_comentario` | no |
| 3 | Control presupuestario | Finanzas | `REVISOR` | `campos_requeridos`: `partida_presupuestaria` (campo adicional) | no |
| 4 | Aprobación de Gerencia | Gerencia General | `APROBADOR` | `requiere_comentario` | **sí** |

Umbral: `umbral_monto { monto_desde: 10000.00, etapa_id: <etapa 4> }`. La etapa 4 aplica si `monto >= 10000.00`.

- Una OC de **B/. 4,500.00** no alcanza el umbral: la etapa 4 se salta, recorre las etapas 1, 2 y 3 y al aprobar la etapa 3 pasa a `FINALIZADO`.
- Una OC de **B/. 10,000.00** cumple el umbral (es igual): al aprobar la etapa 3 pasa a la etapa 4 (Gerencia General).
- Una OC de **B/. 18,000.00** supera el umbral: al aprobar la etapa 3 pasa a la etapa 4 y finaliza cuando Gerencia aprueba.
- **Plazos:** la OC tiene un plazo de 30 días hábiles en Compras (etapas 1 y 2 juntas, PA-09), otro en Finanzas y otro en Gerencia General.
- Si Finanzas devuelve a la etapa 1 una OC de B/. 18,000.00 y en la corrección el monto baja a B/. 9,000.00, al reenviar se reevalúa el umbral: la OC recorre de nuevo las etapas 1, 2 y 3, y la etapa 4 se salta (BR-35, BR-38).
- Si en otro flujo la etapa adicional no es la última y es el destino de una devolución, y el monto corregido ya no alcanza el umbral, al reenviar la etapa adicional se salta y el documento entra en la siguiente etapa que aplique (BR-38). En este flujo no ocurre: la etapa 4 es la última y una devolución siempre va a una etapa anterior a la actual.

## 6. Secuencia: orden de compra que alcanza el umbral

```mermaid
sequenceDiagram
    autonumber
    actor REG as Registrador (Compras)
    actor REV as Revisor (Compras)
    actor JEF as Aprobador (jefe de Compras)
    actor FIN as Revisor (Finanzas)
    actor GER as Aprobador (Gerencia General)
    participant API as SGD (API y casos de uso)
    participant DB as PostgreSQL (documento, movimiento, bitacora)

    REG->>API: POST registrar OC (monto B/. 18,000.00, proveedor, centro_costo)
    API->>API: umbral 18,000.00 >= 10,000.00 activa la etapa 4 (BR-38)
    API->>DB: SGD-2026-000123 EN_TRAMITE en etapa 1, plazo nuevo en Compras, movimiento REGISTRAR, bitácora
    API-->>REG: 201 Creado
    API-->>REV: notificación ASIGNADO
    REV->>API: APROBAR (etapa 1)
    API->>API: valida campos requeridos (BR-33) y rol y oficina (BR-36)
    API->>DB: etapa 2 en la misma oficina, el plazo de Compras sigue, movimiento APROBAR, bitácora
    API-->>JEF: notificación ASIGNADO
    JEF->>API: APROBAR (etapa 2) con comentario
    API->>API: BR-37, JEF no aprobó la etapa 1 en esta pasada ni registró la OC
    API->>DB: etapa 3, cierre de estancia en Compras, plazo nuevo en Finanzas, movimiento APROBAR, bitácora
    API-->>FIN: notificación ASIGNADO
    FIN->>API: APROBAR (etapa 3) con partida presupuestaria
    API->>API: siguiente etapa que aplica, la 4 por el umbral (BR-38)
    API->>DB: etapa 4 (adicional), plazo nuevo en Gerencia General, movimiento APROBAR, bitácora
    API-->>GER: notificación ASIGNADO
    GER->>API: APROBAR (etapa 4) con comentario
    API->>API: BR-37 y validaciones, no quedan etapas que apliquen
    API->>DB: estado FINALIZADO, cierre de estancia, movimiento APROBAR, bitácora
    API-->>GER: 200 OK (documento actualizado)
    API-->>REG: notificación FINALIZADO
```

## 7. Bandejas

Las bandejas están **separadas por categoría** (BR-10): el menú *Administrativos* y el menú *De valor* tienen cada uno su propia bandeja con las mismas pestañas. Cada bandeja es **de la oficina del usuario**: muestra solo documentos cuya `area_actual_id` es la oficina del usuario o que el usuario tiene asignados (BR-36, BR-65). Para ver una bandeja se necesita `TRAMITACION · VER` sobre la categoría (o sobre los tipos que se mostrarán). Un documento **confidencial** aparece solo a quienes pueden verlo según BR-62: el registrador, quienes actuaron sobre él, los responsables de la etapa actual y quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`.

«A cargo del usuario» significa:

- si `documento.responsable_usuario_id` no es nulo, el usuario es ese responsable (asignado por el jefe, BR-41, o registrador de un documento devuelto a la oficina de origen, BR-35);
- si es nulo y hay etapa actual, la etapa tiene un `rol_id` que está entre los roles del usuario y su oficina es la del usuario (BR-36);
- si es nulo y el documento está devuelto a la oficina de origen (`etapa_actual_id` null), el usuario pertenece a esa oficina y tiene `REGISTRO · EDITAR` (BR-41).

| Pestaña | Qué muestra | Orden |
| --- | --- | --- |
| **Pendientes** | Documentos `EN_TRAMITE` a cargo del usuario, con cualquier semáforo | 1) semáforo (`VENCIDO`, `POR_VENCER`, `EN_TIEMPO`); 2) `oficina_vence_en` ascendente |
| **Por vencer** | Subconjunto de Pendientes y Devueltos con `semaforo = POR_VENCER` | `oficina_vence_en` ascendente (el más próximo a vencer primero) |
| **Vencidos** | Subconjunto de Pendientes y Devueltos con `semaforo = VENCIDO` | `oficina_vence_en` ascendente (el más atrasado primero) |
| **Devueltos** | Documentos `DEVUELTO` a cargo del usuario (en una etapa o en la oficina de origen), con el motivo y el comentario de la devolución a la vista. También tienen plazo y semáforo (BR-45) | 1) semáforo; 2) `oficina_vence_en` ascendente |
| **Atendidos** | Documentos sobre los que el usuario registró un movimiento `REGISTRAR`, `APROBAR`, `REENVIAR`, `DEVOLVER`, `RECHAZAR` o `REASIGNAR`, con su estado, etapa, oficina y semáforo actuales. Solo lectura | Fecha del último movimiento del usuario (`ocurrido_en`) descendente |

El jefe de una oficina tiene además la vista **Documentos de la oficina**: los `EN_TRAMITE` y `DEVUELTO` con `area_actual_id` = su oficina, incluidos los devueltos a ella como oficina de origen, con su responsable asignado (si lo hay). Desde ahí ejecuta `REASIGNAR` (BR-41). El jefe no ve las bandejas de otras oficinas (BR-65).

Cada pestaña muestra su contador y las columnas número, tipo, asunto (administrativos) o proveedor y monto en B/. (de valor), etapa (o *con el registrador*), responsable asignado, días hábiles en la oficina y semáforo. Las listas son paginadas y se apoyan en el índice `(area_actual_id, semaforo)`. Después de cada acción, TanStack Query invalida las bandejas ([02-arquitectura.md §4](02-arquitectura.md)).

## 8. Plazos y semáforo

### 8.1 Cálculo en días hábiles

- **Plazo único por oficina** (BR-45): cada documento tiene `plazo_oficina_dias` = **30 días hábiles** (BR-90) en **cada oficina** por la que pasa, incluida la oficina de origen cuando se le devuelve. Las etapas no tienen plazo propio.
- **Entrada a la oficina:** al registrar, al aprobar hacia una etapa de otra oficina, al devolver y al reenviar (BR-45, BR-49). Pasar a otra etapa de la misma oficina no es una entrada nueva (PA-09). Reasignar no reinicia el plazo (BR-41).
- **Hora de Panamá:** los límites de cada día se calculan con la zona horaria `America/Panama` (parámetro `zona_horaria`, BR-90), aunque las fechas se guardan en UTC.
- **Días que cuentan:** solo los **días hábiles completos posteriores** al día de entrada. No cuentan los sábados, los domingos ni los feriados activos de la tabla `feriado` (BR-45, BR-46). El cálculo lo hace el puerto `CalendarioHabil`.
- **Vencimiento:** si el documento entra el día *D*, el plazo vence al **final del trigésimo día hábil posterior a D**. Ese instante se guarda en `oficina_vence_en`.
- **Días hábiles transcurridos:** cantidad de días hábiles completos desde la entrada.
- **Umbral de aviso** (BR-47): `floor(30 × 75 %)` = **22** días hábiles, con el porcentaje del parámetro `semaforo_porcentaje_aviso` (BR-90).
- **Semáforo** (BR-47): `EN_TIEMPO` mientras los días transcurridos son menos de 22; `POR_VENCER` desde que se completan 22 hasta `oficina_vence_en`; `VENCIDO` después de `oficina_vence_en`.

### 8.2 Ejemplo numérico con feriados de Panamá

Una OC entra a Finanzas el **viernes 4 de diciembre de 2026 a las 10:00**. Feriados activos en el mantenimiento: martes 8 de diciembre (Día de las Madres), viernes 25 de diciembre (Navidad) y viernes 1 de enero de 2027 (Año Nuevo). El sábado 9 de enero (Día de los Mártires) cae en fin de semana, así que no altera el conteo. Plazo 30, umbral 22.

| Fecha (hora de Panamá) | Hecho | Día hábil n.º | Semáforo |
| --- | --- | --- | --- |
| Vie 4 dic, 10:00 | Entrada a Finanzas | — (no cuenta) | `EN_TIEMPO` |
| Lun 7 dic | Hábil | 1 | `EN_TIEMPO` |
| Mar 8 dic | Feriado | — | `EN_TIEMPO` |
| Mié 9 a jue 24 dic | Hábiles, sin los fines de semana | 2 a 13 | `EN_TIEMPO` |
| Vie 25 dic | Feriado | — | `EN_TIEMPO` |
| Lun 28 a jue 31 dic | Hábiles | 14 a 17 | `EN_TIEMPO` |
| Vie 1 ene 2027 | Feriado | — | `EN_TIEMPO` |
| Lun 4 a vie 8 ene | Hábiles | 18 a 22 | `EN_TIEMPO` (transcurridos 17 a 21) |
| Sáb 9 ene, 00:00 | Se completan 22 días (umbral) | — | `POR_VENCER` |
| Lun 11 a mié 20 ene | Hábiles | 23 a 30 | `POR_VENCER` |
| Mié 20 ene, 23:59:59 | `oficina_vence_en` | 30 | `POR_VENCER` |
| Jue 21 ene, 00:00 | Plazo superado | — | `VENCIDO` |

**Recálculo por un feriado nuevo (BR-46).** El 15 de diciembre el administrador registra como feriado el **jueves 24 de diciembre** (supongamos un día libre decretado). El job recalcula los documentos en curso: el día 13 pasa a ser el lunes 28, el umbral se completa el lunes 11 de enero (`POR_VENCER` desde el martes 12 a las 00:00) y `oficina_vence_en` pasa al **jueves 21 de enero, 23:59:59**. El cambio del feriado y los vencimientos recalculados quedan en la bitácora.

**Devolución con reinicio (BR-49).** Sin el feriado anterior, si el lunes 18 de enero a las 15:00 Finanzas devuelve la OC a la **oficina de origen** (Compras), el movimiento `DEVOLVER` cierra la estancia con `vencido = false`. En Compras empieza un plazo nuevo de 30 días hábiles: con el martes 9 de febrero (Carnaval) como feriado, el umbral se completa el jueves 18 de febrero y `oficina_vence_en` es el **martes 2 de marzo de 2027, 23:59:59**. Si el registrador reenvía la OC antes, la estancia en Compras se cierra y el documento entra con plazo nuevo en la primera etapa que aplique.

### 8.3 Mantenimiento de feriados (BR-46)

- El administrador registra, edita y desactiva feriados con `ADMINISTRACION · CONFIGURAR`; nunca los borra (BR-50). Cada cambio queda en la bitácora (BR-63).
- Cada alta, cambio o desactivación hace que el job **recalcule** `oficina_vence_en` y `semaforo` de todos los documentos `EN_TRAMITE` y `DEVUELTO`, a partir de `oficina_ingreso_en`. Un feriado nuevo alarga el plazo y uno desactivado lo acorta.
- El recálculo no cambia los movimientos ya registrados: `movimiento.vencido` y `movimiento.duracion_oficina_seg` son fotos del momento de la acción.

### 8.4 Job periódico

Un job programado dentro del proceso de la API ([02-arquitectura.md §5](02-arquitectura.md)), cada **15 minutos** (parámetro `job_plazos_minutos`, BR-90):

1. Toma un *advisory lock* para no ejecutarse dos veces al mismo tiempo.
2. Recorre los documentos `EN_TRAMITE` y `DEVUELTO`, incluidos los devueltos a la oficina de origen, y recalcula su `semaforo` con `oficina_ingreso_en`, `oficina_vence_en` y el calendario (BR-47). Si cambiaron los feriados, recalcula antes `oficina_vence_en` (BR-46).
3. Solo cuando el semáforo **cambia**:
   - actualiza `documento.semaforo` y registra el cambio en la bitácora con `usuario_id = null`, por ser un evento del sistema (BR-70);
   - pasa a `POR_VENCER`: crea una `notificacion` de tipo `POR_VENCER` para el responsable (BR-48): el usuario asignado o, si no hay, cada usuario activo de la oficina con el rol de la etapa (en la oficina de origen, con `REGISTRO · EDITAR`);
   - pasa a `VENCIDO`: crea una `notificacion` de tipo `VENCIDO` para el responsable y para el jefe de la oficina actual (`area.jefe_usuario_id`). Como toda oficina activa tiene jefe (BR-42), siempre hay destinatario.
4. **Aviso de configuración** (BR-43): si una etapa de un flujo vigente no tiene usuarios activos con su rol en su oficina, o su oficina está desactivada, crea una `notificacion` de tipo `CONFIG_FLUJO` para el administrador.
5. Es **idempotente**: como solo actúa ante un cambio, una ejecución repetida no duplica avisos. Al entrar a otra oficina o reiniciarse el plazo, el semáforo vuelve a `EN_TIEMPO` y los avisos pueden volver a generarse para la nueva estancia.

Las notificaciones `ASIGNADO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO` y `ANULADO` no las genera el job: se generan al ejecutar la acción (BR-48). Como el job corre cada 15 minutos, un cambio de semáforo puede mostrarse con hasta 15 minutos de retraso; la pantalla de seguimiento puede calcularlo al vuelo para mostrar el valor exacto.

## 9. Segregación de funciones (BR-37): no se aplica

> **Decisión del 14 de diciembre de 2026:** no hay segregación de funciones. Un mismo usuario puede registrar, revisar y aprobar el mismo documento, incluso en etapas consecutivas, si cumple BR-36. Lo que sigue describe la regla original y **ya no se aplica**; se conserva como referencia histórica.


1. **Misma pasada.** Una pasada empieza con `REGISTRAR` o `REENVIAR` y termina con la siguiente devolución o con el cierre. Al aprobar la etapa *k*, se busca el movimiento `APROBAR` de la etapa que aplica inmediatamente anterior **dentro de la pasada actual**; si lo hizo el mismo usuario, la acción se rechaza. En la primera etapa de una pasada no hay aprobación anterior que comparar. Las etapas adicionales que no aplican no cuentan, así que en una OC bajo el umbral la etapa 3 es la última y no se compara con la 4.
2. **Registrador de un documento de valor.** En `VALOR`, quien registró el documento (`documento.creado_por`) no puede aprobarlo en **ninguna** etapa ni en ninguna pasada.
3. **Reenviar no es aprobar.** Un movimiento `REENVIAR` no cuenta como aprobación: quien reenvía puede aprobar después la etapa en que entra el documento, salvo que lo impida la regla 2.
4. **Historial.** La verificación usa los movimientos del documento, incluidos los de usuarios hoy desactivados.
5. **Interfaz.** Si la regla impide aprobar, la bandeja sigue mostrando el documento al usuario (es responsable de la etapa), pero el botón *Aprobar* aparece deshabilitado con el motivo; puede rechazar o devolver, porque BR-37 solo restringe la aprobación.
6. **Sin usuario habilitado.** Si ningún responsable disponible puede aprobar, el jefe de la oficina asigna el documento a un usuario habilitado con `REASIGNAR` (BR-37, BR-41).

## 10. Casos borde

### 10.1 Usuario desactivado con documentos pendientes

- Los documentos **asignados** al usuario (`responsable_usuario_id`) vuelven a la bandeja de la oficina: `responsable_usuario_id = null` (BR-41). El cambio queda en la bitácora y no reinicia el plazo.
- Los documentos que le estaban **devueltos como registrador** quedan sin asignar en la oficina de origen, a cargo de sus usuarios con `REGISTRO · EDITAR` (BR-41), que pueden editarlos y reenviarlos (BR-52).
- Los documentos sin asignar siguen en la bandeja compartida de los demás usuarios activos con el rol de la etapa en su oficina.
- Un usuario desactivado no inicia sesión, no recibe notificaciones nuevas y no se considera responsable. Sus movimientos anteriores se conservan y siguen contando para BR-37.
- Si era el **único** usuario con el rol de la etapa en la oficina, el jefe no tiene a quién asignar (BR-41 exige el rol de la etapa). El job avisa al administrador (BR-43), que otorga el rol a otro usuario de la oficina desde `SEGURIDAD`; el cambio queda en la bitácora (BR-63) y luego el jefe reasigna. Mientras tanto, el plazo sigue corriendo.

### 10.2 Oficina sin responsables

- **Jefe:** toda oficina activa tiene jefe (BR-42), así que el aviso de `VENCIDO` y la reasignación siempre tienen a quién dirigirse. No se escala a oficinas padre.
- **Oficina sin usuarios activos con el rol de la etapa:** nadie puede actuar. El sistema lo advierte al configurar el flujo y el job avisa al administrador (BR-43). El documento sigue en su estado y el plazo sigue corriendo: el atraso queda reflejado en el SIG.
- **Oficina desactivada** que usa un flujo vigente: el job avisa al administrador (BR-43) para que publique una versión nueva del flujo o reactive la oficina.

### 10.3 Flujo modificado a mitad del trámite

- Por BR-31, el documento termina con la versión con que se registró (`documento.flujo_id`). Agregar, quitar o reordenar etapas, o cambiar umbrales en la versión nueva **no afecta** a los documentos en trámite.
- Las devoluciones, los reenvíos y la aplicabilidad de etapas adicionales se calculan siempre con las etapas y los umbrales de **la versión del documento**.
- El plazo no depende de la versión del flujo: es el parámetro `plazo_oficina_dias` (BR-45). Su cambio se trata en PA-11.

### 10.4 Tipo desactivado

- Un tipo desactivado no se ofrece para registros nuevos y los documentos existentes conservan su tipo (BR-23).
- Los documentos de ese tipo que están `EN_TRAMITE` o `DEVUELTO` **terminan su trámite** con su versión de flujo, que sigue existiendo.
- Un tipo con documentos no se borra (BR-50); la desactivación queda en la bitácora (BR-63).

### 10.5 Documento devuelto a la oficina de origen

- Está `DEVUELTO` con `etapa_actual_id = null` y `area_actual_id = area_origen_id`, a cargo del registrador (BR-35).
- Su plazo de 30 días hábiles corre en la oficina de origen, con semáforo y avisos como en cualquier otra oficina (BR-45, BR-48). El jefe de la oficina de origen lo ve en *Documentos de la oficina* y recibe el aviso de `VENCIDO`.
- Los movimientos que se hacen sobre él (`REENVIAR`, `REASIGNAR`, `ANULAR`) llevan `etapa_id = null` y `area_id = area_origen_id`.
- El SIG lo cuenta en la oficina de origen como *con el registrador* (BR-83).

## 11. Decisiones confirmadas

Estos puntos estaban abiertos. El product owner confirmó el 2026-12-08 el supuesto de cada uno, y ya forman parte de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.4 (BR-06, BR-41, BR-45, BR-46 y BR-65).

| ID | Punto | Decisión |
| --- | --- | --- |
| PA-09 | BR-45 cuenta el plazo «desde que el documento entra en la oficina», pero no dice qué pasa cuando dos etapas **consecutivas** son de la misma oficina (p. ej. las etapas 1 y 2 de la OC, ambas de Compras), ni si `movimiento.duracion_oficina_seg` se llena en el `APROBAR` que no saca al documento de la oficina. | Pasar a otra etapa de la misma oficina no es una entrada nueva: el plazo sigue corriendo. Ese `APROBAR` guarda `vencido`, pero deja `duracion_oficina_seg = null`; la duración se guarda solo en la acción que cierra la estancia (cambio de oficina, cierre, devolución o reenvío). Devolver y reenviar siempre reinician el plazo, aunque sea en la misma oficina (BR-49). |
| PA-10 | BR-41 exige que el usuario de destino de una reasignación tenga «el rol de la etapa», pero un documento devuelto a la oficina de origen no tiene etapa. | El jefe de la oficina de origen puede reasignarlo a un usuario activo de esa oficina con `REGISTRO · EDITAR`, el mismo criterio que BR-41 usa cuando se desactiva el registrador. |
| PA-11 | BR-46 ordena recalcular los vencimientos cuando cambian los feriados, pero ninguna regla dice qué pasa con los documentos en curso si cambian `plazo_oficina_dias` o `semaforo_porcentaje_aviso` (BR-90). | Se tratan igual que un cambio de feriados: el job recalcula `oficina_vence_en` y `semaforo` de los documentos en curso con el valor nuevo, a partir de `oficina_ingreso_en`. Los movimientos ya registrados no cambian. |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acción `REASIGNAR` y responsable asignado, devolución al registrador, reenvío a la etapa de destino con nueva pasada, segregación por pasada, umbral con ≥ y etapa adicional que se salta, catálogo de motivos, archivar con permiso, anular sin `FINALIZADO`, destinatarios de avisos y notificaciones de cierre, plazo al final del N-ésimo día hábil con `floor(N × %)` y zona horaria de la organización, tipo de cambio de la fecha de registro. «Vacíos pendientes» pasa a «Puntos abiertos» y solo conserva lo no resuelto |
| 0.3 | 2026-12-08 | Alineado con 01, 03 y 04 v0.3: el trámite empieza al registrar (sin `REGISTRADO` ni `ENVIAR`; el movimiento `REGISTRAR` lleva la primera etapa); plazo único de 30 días hábiles por oficina, también en la oficina de origen, con `oficina_ingreso_en`, `oficina_vence_en`, `area_actual_id` y `duracion_oficina_seg`; ejemplo numérico con feriados de Panamá y recálculo por mantenimiento de feriados; montos en B/. sin tipo de cambio; sin adjuntos ni `requiere_adjunto`; toda oficina tiene jefe; bandejas por oficina; anulación solo en `EN_TRAMITE` o `DEVUELTO` y sin `motivo_anulacion`; citas renumeradas (plazos BR-45 a BR-49, avisos BR-48). Se cierran PA-01 a PA-08 y se abren PA-09 a PA-11 |
