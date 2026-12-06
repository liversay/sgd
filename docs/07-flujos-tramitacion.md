---
title: "SGD — Flujos de tramitación"
version: "0.1"
date: 2026-12-06
---

# Flujos de tramitación

Este documento describe cómo un documento recorre el flujo de su tipo: estados, acciones, validaciones, bandejas, plazos y casos borde. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md) y las tablas y enumeraciones en [04-modelo-de-datos.md](04-modelo-de-datos.md). Cuando una regla no cubre un caso, el texto lo indica como **propuesta** y lo remite a la sección [11. Vacíos pendientes](#11-vacíos-pendientes).

## 1. Conceptos

| Concepto | Definición | Dónde vive |
| --- | --- | --- |
| **Flujo** | Recorrido que sigue todo documento de un tipo: etapas ordenadas 1..n. Cada tipo tiene **un flujo vigente** (BR-30) | `flujo` (`tipo_documento_id`, `version`, `vigente`) |
| **Versión de flujo** | Cada modificación de un flujo crea una versión nueva. El documento queda ligado a la versión con la que empezó y termina con ella (BR-31) | `flujo.version`; `documento.flujo_id` |
| **Etapa** | Paso del flujo. Indica área, rol responsable, plazo en días hábiles y validaciones: campos requeridos, adjunto requerido y comentario requerido (BR-30) | `etapa` (`orden`, `area_id`, `rol_id`, `plazo_dias_habiles`, `requiere_adjunto`, `requiere_comentario`, `campos_requeridos`, `es_adicional`) |
| **Umbral de monto** | Monto en moneda base a partir del cual un documento de valor agrega una etapa adicional de aprobación (BR-38) | `umbral_monto` (`flujo_id`, `monto_desde`, `etapa_id`) |
| **Movimiento** | Registro inmutable de cada acción de tramitación: etapa, acción, usuario, comentario, fecha y hora (BR-39) | `movimiento` (enum `accion_tramite`) |
| **Bandeja** | Vista de trabajo de un usuario con los documentos que le corresponden, separada por categoría (BR-10) | Consulta sobre `documento`, `etapa` y `movimiento` |

**Responsable de una etapa.** La etapa no se asigna a una persona, sino a la combinación **rol + área**. Puede actuar sobre ella cualquier usuario activo que tenga el `rol_id` de la etapa, pertenezca a su `area_id` y tenga el permiso correspondiente (BR-36, BR-60). Por eso la bandeja de una etapa es compartida entre todos los usuarios que cumplen esas tres condiciones.

**Etapas aplicables.** Una etapa con `es_adicional = false` se aplica siempre. Una etapa con `es_adicional = true` se aplica solo si el monto del documento, convertido a moneda base, supera el `monto_desde` del `umbral_monto` que la referencia (BR-38). Las etapas adicionales nunca se aplican a documentos `ADMINISTRATIVO`. En adelante, «etapa siguiente» y «etapa anterior» se refieren siempre a etapas **aplicables**, en el orden de `etapa.orden`.

## 2. Estados y acciones

Estados (`estado_documento`): `REGISTRADO`, `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO`.
Acciones (`accion_tramite`): `REGISTRAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `ARCHIVAR`, `ANULAR`.

```mermaid
stateDiagram-v2
    [*] --> REGISTRADO : REGISTRAR
    REGISTRADO --> EN_TRAMITE : ENVIAR (entra a la etapa 1)
    EN_TRAMITE --> EN_TRAMITE : APROBAR (hay etapa siguiente)
    EN_TRAMITE --> FINALIZADO : APROBAR (última etapa)
    EN_TRAMITE --> RECHAZADO : RECHAZAR (motivo)
    EN_TRAMITE --> DEVUELTO : DEVOLVER (observación + etapa anterior)
    DEVUELTO --> EN_TRAMITE : REENVIAR
    FINALIZADO --> ARCHIVADO : ARCHIVAR
    REGISTRADO --> ANULADO : ANULAR (motivo)
    EN_TRAMITE --> ANULADO : ANULAR (motivo)
    DEVUELTO --> ANULADO : ANULAR (motivo)
    FINALIZADO --> ANULADO : ANULAR (motivo)
    RECHAZADO --> [*]
    ARCHIVADO --> [*]
    ANULADO --> [*]
```

- `RECHAZADO`, `ARCHIVADO` y `ANULADO` son **terminales** (BR-34, BR-40): no admiten ninguna acción más.
- `FINALIZADO` no es terminal: puede pasar a `ARCHIVADO` (BR-40). La transición `FINALIZADO → ANULADO` no está prohibida por BR-40 ni por BR-51, pero tampoco está prevista de forma explícita (ver V-08).
- Durante `EN_TRAMITE` y `DEVUELTO` el documento siempre tiene `etapa_actual_id`, `etapa_ingreso_en`, `etapa_vence_en` y `semaforo`. En `REGISTRADO` y en los estados de cierre esos campos quedan en `null`.

## 3. Tabla de transiciones

Todas las acciones se ejecutan en **una sola transacción** que actualiza el documento, inserta el `movimiento` (BR-39) y el evento de `bitacora` con su hash encadenado (BR-70, BR-72). Las notificaciones se generan después del commit (ver [02-arquitectura.md §4](02-arquitectura.md)). «Plazo nuevo» significa: `etapa_ingreso_en = ahora`, `etapa_vence_en` calculado según la sección 8 y `semaforo = EN_TIEMPO`.

| # | Estado origen | Acción | Precondiciones y validaciones | Estado destino | Quién puede ejecutarla | Efectos | BR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | — | `REGISTRAR` | Campos base de la categoría y campos adicionales obligatorios del tipo; tipo (y subtipo) activos; PDF válido si se carga | `REGISTRADO` | Usuario con `REGISTRO · CREAR` sobre la categoría o el tipo | Número `SGD-AAAA-NNNNNN`; movimiento `REGISTRAR` (sin etapa); bitácora `documento.registrar`; posible advertencia de duplicado en bitácora | BR-01 a BR-07, BR-13 a BR-17, BR-23, BR-32 |
| T2 | `REGISTRADO` | `ENVIAR` | El tipo tiene un flujo vigente; la etapa 1 tiene validaciones cumplidas en lo que corresponde al registro (campos requeridos, adjunto) | `EN_TRAMITE` | Quien registró el documento o quien lo tiene a su cargo; permiso no definido (V-01) | Se fija `flujo_id` = versión vigente; `etapa_actual_id` = etapa 1; plazo nuevo; movimiento `ENVIAR` (etapa 1); bitácora; notificación `ASIGNADO` a los responsables de la etapa 1 | BR-30, BR-31, BR-32, BR-45, BR-47 |
| T3 | `EN_TRAMITE` | `APROBAR` (hay etapa siguiente aplicable) | Validaciones de la etapa actual: `campos_requeridos` con valor, adjunto si `requiere_adjunto`, comentario si `requiere_comentario`; segregación de funciones | `EN_TRAMITE` (etapa siguiente) | Responsable de la etapa actual (rol + área) con `TRAMITACION · APROBAR` sobre el tipo o la categoría; no puede ser quien aprobó la etapa aplicable anterior ni, en `VALOR`, quien registró el documento | `etapa_actual_id` = siguiente etapa aplicable (puede ser la adicional por umbral); plazo nuevo; movimiento `APROBAR` con `duracion_etapa_seg` y `vencido`; bitácora; `ASIGNADO` a los responsables de la nueva etapa | BR-33, BR-36, BR-37, BR-38, BR-39, BR-45, BR-47 |
| T4 | `EN_TRAMITE` | `APROBAR` (última etapa aplicable) | Igual que T3 | `FINALIZADO` | Igual que T3 | `etapa_actual_id`, plazo y `semaforo` en `null`; movimiento `APROBAR`; bitácora; sin tipo de notificación definido (V-07) | BR-33, BR-36, BR-37, BR-39 |
| T5 | `EN_TRAMITE` | `RECHAZAR` | Motivo obligatorio (`comentario`) | `RECHAZADO` (terminal) | Responsable de la etapa actual con `TRAMITACION · RECHAZAR` | Cierra el trámite; `etapa_actual_id`, plazo y `semaforo` en `null`; movimiento `RECHAZAR` con motivo; bitácora; sin tipo de notificación definido (V-07) | BR-34, BR-36, BR-39, BR-40 |
| T6 | `EN_TRAMITE` | `DEVOLVER` | Observación obligatoria; etapa de destino elegida entre las etapas aplicables **anteriores** a la actual; no disponible en la etapa 1 | `DEVUELTO` | Responsable de la etapa actual con `TRAMITACION · DEVOLVER` | `etapa_actual_id` = etapa destino; **plazo nuevo** en la etapa destino; movimiento `DEVOLVER` con `etapa_destino_id`; bitácora; notificación `DEVUELTO` a los responsables de la etapa destino | BR-35, BR-36, BR-39, BR-45, BR-47, BR-48 |
| T7 | `DEVUELTO` | `REENVIAR` | Correcciones hechas (edición permitida en `DEVUELTO`); validaciones de la etapa destino cumplidas; segregación de funciones | `EN_TRAMITE` (etapa siguiente aplicable) | Responsable de la etapa donde quedó el documento; permiso no definido (V-01) | Como T3: avanza a la siguiente etapa aplicable con plazo nuevo; se reevalúa el umbral con el monto vigente; movimiento `REENVIAR`; bitácora; `ASIGNADO` a los nuevos responsables | BR-33, BR-35, BR-36, BR-37, BR-38, BR-52 |
| T8 | `FINALIZADO` | `ARCHIVAR` | Ninguna adicional | `ARCHIVADO` (terminal) | No definido (V-01, V-09) | Movimiento `ARCHIVAR`; bitácora | BR-39, BR-40 |
| T9 | `REGISTRADO`, `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO` | `ANULAR` | Motivo obligatorio; permiso específico de anulación; en `VALOR`, el usuario tiene rol `APROBADOR` o `ADMIN` | `ANULADO` (terminal) | Usuario con permiso `ANULAR` sobre el tipo o la categoría | Guarda `motivo_anulacion`; conserva el número; `etapa_actual_id`, plazo y `semaforo` en `null`; movimiento `ANULAR` (sin etapa) con el motivo; bitácora | BR-03, BR-50, BR-51 |

Una acción solicitada desde un estado que no aparece en la columna *Estado origen* se rechaza con un error de transición inválida y no genera movimiento.

## 4. Detalle de las acciones

### 4.1 Aprobar

1. Se verifica que el documento esté `EN_TRAMITE` y que el usuario sea responsable de la etapa actual (BR-36).
2. **Validaciones de la etapa** (BR-33):
   - cada clave de `campos_requeridos` (campo base o adicional) tiene valor;
   - si `requiere_adjunto`, el documento tiene al menos un `adjunto`;
   - si `requiere_comentario`, la acción trae comentario.
3. **Segregación de funciones** (BR-37, ver sección 9).
4. Se calcula la **siguiente etapa aplicable** de la versión del flujo del documento (`documento.flujo_id`), considerando los umbrales (BR-38).
5. Si existe, el documento pasa a ella con plazo nuevo (T3). Si no existe, pasa a `FINALIZADO` (T4).
6. El movimiento guarda `duracion_etapa_seg` (desde `etapa_ingreso_en`) y `vencido = ahora > etapa_vence_en`, datos que usa el SIG.

### 4.2 Rechazar

Exige un **motivo** (BR-34), que se guarda en `movimiento.comentario`. El trámite se cierra y el documento queda en `RECHAZADO`, estado terminal: no se puede reenviar ni reabrir. Si el asunto debe tramitarse otra vez, se registra un **documento nuevo**, que puede asociarse al mismo expediente con la relación `REFERENCIA`. Rechazar no está sujeto a BR-37.

### 4.3 Devolver

1. Exige una **observación** (BR-35), que se guarda en `movimiento.comentario`.
2. **Elección de la etapa anterior.** La interfaz ofrece solo las etapas aplicables con `orden` menor al de la etapa actual. Por defecto propone la inmediatamente anterior, pero el usuario puede elegir cualquiera, incluida la etapa 1. Si la etapa actual es la 1, la acción no se ofrece (no hay etapa anterior; ver V-05).
3. El documento queda en `DEVUELTO` con `etapa_actual_id` = etapa destino, y el movimiento registra `etapa_id` (origen) y `etapa_destino_id` (destino).
4. **Reinicio del plazo** (BR-48): `etapa_ingreso_en = ahora` y `etapa_vence_en` se calcula con el `plazo_dias_habiles` **completo** de la etapa destino, sin descontar el tiempo que el documento estuvo antes en ella. El `semaforo` vuelve a `EN_TIEMPO`.
5. Se notifica con tipo `DEVUELTO` a los responsables de la etapa destino (BR-47).

### 4.4 Reenviar

Mientras está `DEVUELTO`, los responsables de la etapa destino pueden **editar** los datos del documento y agregar adjuntos (BR-52; cada edición queda en la bitácora con antes y después). Al reenviar:

1. Se aplican las validaciones de la etapa en la que está el documento, igual que al aprobar (BR-33).
2. Se aplica BR-37 (ver V-04 sobre si `REENVIAR` cuenta como aprobación).
3. El documento vuelve a `EN_TRAMITE` y pasa a la **siguiente etapa aplicable**, recorriendo de nuevo las etapas intermedias que había entre la etapa destino y la que devolvió (interpretación de BR-35; ver V-03).
4. Como el monto pudo cambiar, la aplicabilidad de las etapas adicionales se **reevalúa** con el monto vigente.

### 4.5 Archivar

Solo desde `FINALIZADO` (BR-40). Es un cierre administrativo: el documento deja de aparecer en las bandejas operativas y queda disponible en la consulta de expedientes. No modifica datos y no se notifica. Quién archiva y si el archivo es manual o automático no está definido (V-09).

### 4.6 Anular

- Exige un permiso específico y un **motivo** (BR-51), que se guarda en `documento.motivo_anulacion` y en `movimiento.comentario`.
- En los documentos `VALOR`, solo pueden anular usuarios con rol `APROBADOR` o `ADMIN` (BR-51).
- El documento **no se borra** y conserva su número (BR-03, BR-50). Sus movimientos y adjuntos se mantienen.
- Si estaba `EN_TRAMITE` o `DEVUELTO`, sale de las bandejas y el job deja de recalcular su semáforo.
- Los documentos anulados se excluyen de los indicadores de tiempos y cumplimiento del SIG (BR-82).

## 5. Configuración y versionado de flujos

### 5.1 Configuración

El administrador configura el flujo de cada tipo desde el módulo `ADMINISTRACION`, con el permiso `ADMINISTRACION · CONFIGURAR`, sin cambios de código. Por cada etapa define: `orden`, `nombre`, `area_id`, `rol_id`, `plazo_dias_habiles`, `requiere_adjunto`, `requiere_comentario`, `campos_requeridos` y `es_adicional` (BR-30). En los tipos `VALOR` define además los `umbral_monto` (BR-38).

Validaciones al guardar una versión (consistencia de la configuración):

- hay al menos una etapa, y los `orden` son 1..n sin repetirse (única `(flujo_id, orden)`);
- `plazo_dias_habiles` ≥ 1;
- el área y el rol de cada etapa están activos;
- las claves de `campos_requeridos` existen como campo base de la categoría o como `campo_definicion` activo del tipo;
- cada `umbral_monto.etapa_id` apunta a una etapa del **mismo** flujo con `es_adicional = true`, y cada etapa adicional tiene un umbral;
- no se definen umbrales ni etapas adicionales en tipos `ADMINISTRATIVO`;
- **propuesta:** advertir si alguna etapa no tiene ningún usuario activo con su rol en su área (ver sección 10.2).

### 5.2 Versionado (BR-31)

- Un flujo **no se edita en el lugar**. Guardar cambios crea un registro `flujo` con `version = n + 1` y copia de sus etapas y umbrales; en la misma transacción la versión nueva pasa a `vigente = true` y la anterior a `false`. Solo hay una vigente por tipo.
- El cambio queda en la bitácora con el antes y el después (BR-63, BR-70).
- `documento.flujo_id` se fija al **enviar** (T2). Por eso un documento `REGISTRADO` usa la versión vigente en el momento del envío, y un documento ya enviado termina con su versión aunque se publiquen otras (sección 10.3).
- Las versiones anteriores no se borran (BR-50): siguen siendo necesarias para los documentos que las usan y para la línea de tiempo.

### 5.3 Ejemplo: flujo de un tipo administrativo (Memorando, `MEMO`)

Flujo `MEMO`, versión 1. Sin umbrales.

| Orden | Nombre | Área | Rol | Plazo (días hábiles) | Validaciones |
| --- | --- | --- | --- | --- | --- |
| 1 | Revisión del área destinataria | Área destinataria (p. ej. Recursos Humanos) | `REVISOR` | 3 | `campos_requeridos`: `asunto`, `destinatario` |
| 2 | Visto bueno de jefatura | Recursos Humanos | `APROBADOR` | 2 | `requiere_comentario` |

Recorrido normal: `REGISTRADO` → `ENVIAR` → etapa 1 → `APROBAR` → etapa 2 → `APROBAR` → `FINALIZADO` → `ARCHIVAR` → `ARCHIVADO`.

### 5.4 Ejemplo: flujo de un tipo de valor (Orden de compra, `OC`)

Flujo `OC`, versión 1. Moneda base del ejemplo: USD.

| Orden | Nombre | Área | Rol | Plazo (días hábiles) | Validaciones | `es_adicional` |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Revisión de compras | Compras | `REVISOR` | 2 | `campos_requeridos`: `tercero_id`, `monto`, `centro_costo` (campo adicional) | no |
| 2 | Aprobación de jefatura de Compras | Compras | `APROBADOR` | 2 | `requiere_comentario` | no |
| 3 | Control presupuestario | Finanzas | `REVISOR` | 3 | `requiere_adjunto` (cotización o proforma) | no |
| 4 | Aprobación de Gerencia | Gerencia General | `APROBADOR` | 2 | `requiere_comentario` | **sí** |

Umbral: `umbral_monto { monto_desde: 10000.00, etapa_id: <etapa 4> }`.

- Una OC de **USD 4 500** recorre las etapas 1, 2 y 3; al aprobar la etapa 3 pasa a `FINALIZADO`.
- Una OC de **USD 18 000** supera el umbral: al aprobar la etapa 3 pasa a la etapa 4 (Gerencia) y finaliza cuando Gerencia aprueba.
- Una OC en otra moneda se convierte a USD con el tipo de cambio de la fecha del documento (BR-81; ver V-06) antes de compararla con el umbral.

## 6. Secuencia: orden de compra que supera el umbral

```mermaid
sequenceDiagram
    autonumber
    actor REG as Registrador (Compras)
    actor REV as Revisor (Compras)
    actor JEF as Aprobador (jefe de Compras)
    actor FIN as Revisor (Finanzas)
    actor GER as Aprobador (Gerencia General)
    participant API as SGD (API + casos de uso)
    participant DB as PostgreSQL (documento, movimiento, bitacora)

    REG->>API: POST registrar OC (monto USD 18 000, proveedor, centro_costo)
    API->>DB: número SGD-2026-000123, estado REGISTRADO, movimiento REGISTRAR, bitácora
    API-->>REG: 201 Creado
    REG->>API: ENVIAR
    API->>DB: flujo_id = OC v1, etapa 1, plazo nuevo, movimiento ENVIAR, bitácora
    API-->>REV: notificación ASIGNADO
    REV->>API: APROBAR (etapa 1)
    API->>API: valida campos requeridos (BR-33) y rol + área (BR-36)
    API->>DB: etapa 2, plazo nuevo, movimiento APROBAR, bitácora
    API-->>JEF: notificación ASIGNADO
    JEF->>API: APROBAR (etapa 2) con comentario
    API->>API: BR-37: JEF no aprobó la etapa 1 ni registró la OC
    API->>DB: etapa 3, plazo nuevo, movimiento APROBAR, bitácora
    API-->>FIN: notificación ASIGNADO
    FIN->>API: APROBAR (etapa 3) con cotización adjunta
    API->>API: siguiente etapa aplicable: 18 000 > 10 000 (BR-38) activa la etapa 4
    API->>DB: etapa 4 (adicional), plazo nuevo, movimiento APROBAR, bitácora
    API-->>GER: notificación ASIGNADO
    GER->>API: APROBAR (etapa 4) con comentario
    API->>API: BR-37 y validaciones; no quedan etapas aplicables
    API->>DB: estado FINALIZADO, movimiento APROBAR, bitácora
    API-->>GER: 200 OK (documento actualizado)
```

## 7. Bandejas

Las bandejas están **separadas por categoría** (BR-10): el menú *Administrativos* y el menú *De valor* tienen cada uno su propia bandeja con las mismas pestañas. Para ver una bandeja se necesita `TRAMITACION · VER` sobre la categoría (o sobre los tipos que se mostrarán). Un documento **confidencial** aparece solo a quienes participan en su flujo (BR-62); estar asignado como responsable de su etapa actual cuenta como participar.

«Asignado al usuario» significa: `etapa_actual_id` apunta a una etapa cuyo `rol_id` está entre los roles del usuario y cuyo `area_id` es el área del usuario (BR-36).

| Pestaña | Qué muestra | Orden |
| --- | --- | --- |
| **Pendientes** | Documentos `EN_TRAMITE` asignados al usuario, con cualquier semáforo, y los documentos `REGISTRADO` que el usuario registró y aún no envía | 1) semáforo (`VENCIDO`, `POR_VENCER`, `EN_TIEMPO`); 2) `etapa_vence_en` ascendente; los `REGISTRADO` al final por `creado_en` |
| **Por vencer** | Subconjunto de Pendientes y Devueltos con `semaforo = POR_VENCER` | `etapa_vence_en` ascendente (el más próximo a vencer primero) |
| **Vencidos** | Subconjunto de Pendientes y Devueltos con `semaforo = VENCIDO` | `etapa_vence_en` ascendente (el más atrasado primero) |
| **Devueltos** | Documentos `DEVUELTO` cuya etapa destino está asignada al usuario, con la observación de la devolución a la vista | 1) semáforo; 2) `etapa_vence_en` ascendente |
| **Enviados** | Documentos sobre los que el usuario registró un movimiento `ENVIAR`, `APROBAR`, `REENVIAR`, `DEVOLVER` o `RECHAZAR`, con su estado, etapa y semáforo actuales. Solo lectura | Fecha del último movimiento del usuario (`ocurrido_en`) descendente |

Cada pestaña muestra su contador y las columnas número, tipo, asunto (administrativos) o proveedor y monto (de valor), etapa, días en la etapa y semáforo. Las listas son paginadas y se apoyan en el índice `(etapa_actual_id, semaforo)`. Después de cada acción, TanStack Query invalida las bandejas ([02-arquitectura.md §4](02-arquitectura.md)).

## 8. Plazos y semáforo

### 8.1 Cálculo en días hábiles

- El plazo de cada etapa se cuenta en **días hábiles** desde que el documento entra en ella. Se excluyen sábados, domingos y las fechas de la tabla `feriado` (BR-45). El cálculo lo hace el puerto `CalendarioHabil`.
- **Convención de conteo:** el día de ingreso no cuenta. Si el documento entra el día *D*, el plazo de *N* días vence al **final del N-ésimo día hábil posterior a D**. Ese instante se guarda en `etapa_vence_en`.
- **Días hábiles transcurridos:** cantidad de días hábiles completos desde el ingreso.
- **Umbral de aviso:** 75 % del plazo por defecto, configurable (BR-46). Si el resultado no es entero, se redondea **hacia abajo**, para que el aviso nunca llegue más tarde de lo que indica el porcentaje (ver V-11).
- **Semáforo** (BR-46): `EN_TIEMPO` mientras los días transcurridos son menores que el umbral; `POR_VENCER` desde el umbral hasta `etapa_vence_en`; `VENCIDO` después de `etapa_vence_en`.
- Los límites de día se calculan en la zona horaria de la organización, aunque las fechas se guardan en UTC (ver V-10).

### 8.2 Ejemplo numérico

Etapa con plazo de **8 días hábiles**, umbral 75 %. Feriado configurado: martes 8 de diciembre de 2026.

| Fecha | Día | Día hábil n.º | Semáforo |
| --- | --- | --- | --- |
| Lun 7 dic, 10:00 | Ingreso a la etapa | — (no cuenta) | `EN_TIEMPO` |
| Mar 8 dic | Feriado | — | `EN_TIEMPO` |
| Mié 9 a mié 16 dic | Hábiles (sin el fin de semana 12–13) | 1 a 6 | `EN_TIEMPO` (transcurridos 0 a 5) |
| Jue 17 dic, 00:00 | Se completan 6 días (6 = 75 % × 8) | 7 | `POR_VENCER` |
| Vie 18 dic, 23:59:59 | `etapa_vence_en` | 8 | `POR_VENCER` |
| Sáb 19 dic, 00:00 | Plazo superado | — | `VENCIDO` |

**Devolución con reinicio (BR-48).** Si el jueves 17 a las 15:00 el documento se devuelve a una etapa de plazo 3, el plazo empieza de nuevo: hábiles vie 18 (1), lun 21 (2) y mar 22 (3). `etapa_vence_en` = mar 22 dic 23:59:59; umbral = ⌊75 % × 3⌋ = 2, así que pasa a `POR_VENCER` el mar 22 a las 00:00.

### 8.3 Job periódico

Un job programado dentro del proceso de la API ([02-arquitectura.md §5](02-arquitectura.md)), cada **15 minutos** (configurable):

1. Toma un *advisory lock* para no ejecutarse dos veces al mismo tiempo.
2. Recorre los documentos `EN_TRAMITE` y `DEVUELTO` y recalcula su `semaforo` con `etapa_ingreso_en`, `etapa_vence_en` y el calendario (BR-46).
3. Solo cuando el semáforo **cambia**:
   - actualiza `documento.semaforo` y registra el cambio en la bitácora con `usuario_id = null`, por ser un evento del sistema (BR-70);
   - pasa a `POR_VENCER`: crea una `notificacion` de tipo `POR_VENCER` para cada responsable activo de la etapa (BR-47);
   - pasa a `VENCIDO`: crea una `notificacion` de tipo `VENCIDO` para la jefatura del área de la etapa (`area.jefe_usuario_id`) (BR-47).
4. Es **idempotente**: como solo actúa ante un cambio de semáforo, una ejecución repetida no duplica avisos. Al cambiar de etapa o reiniciarse el plazo, el semáforo vuelve a `EN_TIEMPO` y los avisos pueden volver a generarse para la nueva estancia en la etapa.

La notificación `ASIGNADO` (al entrar a la bandeja) y la de `DEVUELTO` no las genera el job: se generan al ejecutar la acción. Como el job corre cada 15 minutos, un cambio de semáforo puede mostrarse con hasta 15 minutos de retraso; la pantalla de seguimiento puede calcularlo al vuelo para mostrar el valor exacto.

## 9. Segregación de funciones (BR-37)

1. **Etapas consecutivas.** Un usuario no puede aprobar dos etapas consecutivas del mismo documento. Al aprobar la etapa *k*, se busca el último movimiento `APROBAR` de la etapa aplicable inmediatamente anterior; si lo hizo el mismo usuario, la acción se rechaza. Las etapas adicionales no activadas no cuentan, así que en una OC bajo el umbral la etapa 3 es la última y no se compara con la 4.
2. **Registrador de un documento de valor.** En `VALOR`, quien registró el documento (`documento.creado_por`) no puede aprobarlo en **ninguna** etapa.
3. **Historial completo.** La verificación usa todos los movimientos del documento, incluidos los anteriores a una devolución y los hechos por usuarios hoy desactivados.
4. **Interfaz.** Si la regla impide aprobar, la bandeja sigue mostrando el documento al usuario (es responsable de la etapa), pero el botón *Aprobar* aparece deshabilitado con el motivo; puede rechazar o devolver, porque BR-37 solo restringe la aprobación.
5. **Riesgo de bloqueo.** Si el único responsable activo de una etapa queda impedido por BR-37, el documento no puede avanzar (ver V-04).

## 10. Casos borde

### 10.1 Usuario desactivado con documentos pendientes

- Como las etapas se asignan a **rol + área**, desactivar un usuario no deja documentos «a su nombre»: siguen en la bandeja compartida de los demás usuarios activos con ese rol en esa área.
- Un usuario desactivado no inicia sesión, no recibe notificaciones nuevas y no se considera responsable activo. Sus movimientos anteriores se conservan y siguen contando para BR-37.
- Si era el **único** responsable activo de una etapa, los documentos quedan sin quien pueda actuar. **Reasignación por la jefatura (propuesta):** el jefe del área (`area.jefe_usuario_id`) solicita que se otorgue el rol de la etapa a otro usuario de su área; el administrador lo asigna desde `SEGURIDAD` y el cambio queda en la bitácora (BR-63). Los documentos aparecen de inmediato en la bandeja del nuevo usuario, sin modificar el documento. El modelo no tiene una acción `REASIGNAR` ni un responsable individual por documento, por lo que no existe una reasignación documento por documento (ver V-02).
- Los documentos `REGISTRADO` que el usuario desactivado registró y no envió quedan sin quien los envíe (V-01).

### 10.2 Área sin responsable

- **Área sin jefatura** (`jefe_usuario_id = null`): el aviso de `VENCIDO` no tiene destinatario. **Propuesta:** enviarlo a la jefatura del área padre (`area_padre_id`) y, si tampoco existe, a los usuarios con rol `ADMIN` (V-12).
- **Área sin usuarios activos con el rol de la etapa:** nadie puede actuar. Se previene al configurar el flujo (advertencia de la sección 5.1) y, como **propuesta**, el job informa al administrador de las etapas con documentos y sin responsables activos. El documento sigue en su estado y el plazo sigue corriendo: el atraso queda reflejado en el SIG.
- **Área desactivada** que figura en una etapa de una versión en uso: los documentos de esa versión no tienen cómo avanzar. No hay una regla para este caso (V-12).

### 10.3 Flujo modificado a mitad del trámite

- Por BR-31, el documento termina con la versión con que empezó (`documento.flujo_id`). Agregar, quitar o reordenar etapas, o cambiar plazos y umbrales en la versión nueva **no afecta** a los documentos en trámite.
- Las devoluciones y la aplicabilidad de etapas adicionales se calculan siempre con las etapas y los umbrales de **la versión del documento**.
- Los documentos `REGISTRADO` aún no tienen versión: toman la vigente al enviarse.
- Un plazo modificado en la versión nueva solo rige para los documentos que entren a esa etapa con la versión nueva.

### 10.4 Tipo desactivado

- Un tipo desactivado no se ofrece para registros nuevos y los documentos existentes conservan su tipo (BR-23).
- Los documentos de ese tipo que están `EN_TRAMITE` o `DEVUELTO` **terminan su trámite** con su versión de flujo, que sigue existiendo.
- Los documentos `REGISTRADO` de un tipo desactivado: BR-23 no dice si se pueden enviar. Se propone permitir el envío, porque el documento ya existe y BR-23 solo restringe los registros nuevos (V-13).
- Un tipo con documentos no se borra (BR-50); la desactivación queda en la bitácora (BR-63).

## 11. Vacíos pendientes

Casos que las reglas actuales no resuelven. Este documento propone una interpretación, pero cada punto requiere una decisión y, si corresponde, una nueva regla en [03-reglas-de-negocio.md](03-reglas-de-negocio.md).

| ID | Vacío |
| --- | --- |
| V-01 | `accion_permiso` no incluye `ENVIAR`, `REENVIAR` ni `ARCHIVAR`, y ninguna regla dice quién puede ejecutarlas. Tampoco se define el módulo del permiso de anulación (`REGISTRO` o `TRAMITACION`). |
| V-02 | No hay acción ni regla de **reasignación**: el modelo no tiene responsable individual por documento ni el valor `REASIGNAR` en `accion_tramite`. |
| V-03 | BR-35 no dice si, tras `REENVIAR`, el documento recorre de nuevo las etapas intermedias o vuelve directo a la etapa que lo devolvió. |
| V-04 | BR-37 no dice si `REENVIAR` cuenta como aprobación, ni qué ocurre si el único responsable activo queda impedido. |
| V-05 | No se puede devolver desde la etapa 1 ni devolver al registrador antes de la etapa 1. |
| V-06 | BR-38 dice «supera» (>) pero la columna se llama `monto_desde` (≥); no fija la fecha del tipo de cambio ni si el umbral se reevalúa cuando se edita el monto. |
| V-07 | `notificacion.tipo` no tiene valores para `FINALIZADO`, `RECHAZADO` ni `ANULADO`: el registrador no recibe aviso del cierre. |
| V-08 | No está definido si se puede anular un documento `FINALIZADO`. |
| V-09 | No está definido quién archiva ni si el archivo es manual o automático. Además, `movimiento.etapa_id` solo es `null` en `REGISTRAR` y `ANULAR`, pero en `ARCHIVAR` el documento no tiene etapa. |
| V-10 | No hay una configuración de zona horaria de la organización ni de horario laboral para el cálculo de días hábiles. |
| V-11 | No se define el redondeo del umbral de aviso cuando el 75 % del plazo no es entero. |
| V-12 | No se define el destinatario del aviso `VENCIDO` cuando el área no tiene jefatura, ni qué ocurre con las etapas de un área desactivada. |
| V-13 | BR-23 no aclara si un documento `REGISTRADO` de un tipo desactivado puede enviarse a trámite. |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
