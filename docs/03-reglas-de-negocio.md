---
title: "SGD — Reglas de negocio"
version: "0.2"
date: 2026-12-06
---

# Reglas de negocio

Cada regla tiene un identificador `BR-xx` que se cita en el modelo de datos, la API, los criterios de aceptación y las pruebas. Una regla solo cambia mediante un PR que actualice todas las referencias.

## 1. Registro y numeración

| ID | Regla |
| --- | --- |
| BR-01 | Todo documento recibe al registrarse un **número único** con el formato `SGD-AAAA-NNNNNN`, donde `AAAA` es el año del registro y `NNNNNN` un correlativo de 6 dígitos. |
| BR-02 | El correlativo es **global** (compartido por ambas categorías), **consecutivo sin huecos** dentro del año y se reinicia en `000001` cada 1 de enero, según la zona horaria de la organización (BR-90). Lo asigna el sistema de forma atómica, dentro de la transacción del registro, y nunca el usuario. |
| BR-03 | El número de registro es **inmutable**: no se edita, no se reutiliza y tampoco se libera cuando el documento se anula. |
| BR-04 | Todo documento registra sus **datos de auditoría**: id interno, número, fecha y usuario de creación, fecha y usuario de última modificación. Los asigna el sistema con la hora del servidor. |
| BR-05 | Un documento se puede registrar **cargando un PDF**, en cuyo caso los datos se ingresan junto al archivo, o **de forma manual**, sin PDF. Lo que no es opcional son los campos obligatorios de su categoría y tipo (BR-10 a BR-14). |
| BR-06 | El PDF adjunto es de tipo `application/pdf`, con un tamaño máximo configurable (20 MB por defecto). Al guardarse se calcula y conserva su **hash SHA-256**. Un adjunto no se reemplaza: los archivos nuevos se agregan como **versiones**. |
| BR-07 | Al registrar, el sistema **advierte sobre un posible duplicado** si en los últimos 7 días se registró otro documento que cumple **todas** estas condiciones: mismo tipo, misma contraparte (*de* en los administrativos, *proveedor/acreedor* en los de valor) y mismo dato clave (*asunto* en los administrativos, *monto y moneda* en los de valor). La advertencia no bloquea el registro, pero queda en la bitácora. |
| BR-08 | Al registrar, el documento hereda la marca de **confidencial** de su tipo (`confidencial_por_defecto`). El registrador puede activarla, pero no quitarla si el tipo la exige por defecto. Después del registro, solo quien puede editar el documento (BR-52) puede cambiarla, y el cambio queda en la bitácora. |

## 2. Categorías, tipos y campos

| ID | Regla |
| --- | --- |
| BR-10 | Existen exactamente dos **categorías**: `ADMINISTRATIVO` y `VALOR`. Son fijas del sistema y se manejan en **menús separados**: registro, bandejas y consulta propios. |
| BR-11 | Cada **tipo de documento** pertenece a una sola categoría. El catálogo de tipos es abierto: el administrador crea, edita y desactiva tipos. |
| BR-12 | La categoría de un documento la determina su tipo y **no cambia** después del registro. Tampoco se puede cambiar el tipo de un documento que ya inició su trámite. |
| BR-13 | **Campos base de un documento administrativo**, todos obligatorios: tipo, de (remitente), para (destinatario), asunto y descripción. |
| BR-14 | **Campos base de un documento de valor**, obligatorios: tipo, subtipo, monto, moneda, proveedor/acreedor y descripción. Hay además un campo base **opcional**, *fecha de vencimiento*, que se usa en cobros y contratos y alimenta el SIG. |
| BR-15 | Los **subtipos** existen solo para tipos de la categoría `VALOR`. Cada subtipo pertenece a un único tipo. Al registrar, el subtipo elegido debe pertenecer al tipo elegido y estar activo. |
| BR-16 | El **monto** es mayor que 0, tiene como máximo 2 decimales y lleva una moneda del catálogo de monedas (ISO 4217). |
| BR-17 | El **proveedor/acreedor** se elige del catálogo de terceros, que tiene identificación fiscal única. Si el tercero no existe, se puede crear desde el registro cuando el usuario tiene `ADMINISTRACION · CREAR` con alcance `VALOR`. |
| BR-18 | El administrador puede definir **campos adicionales por tipo** sin cambiar código. Cada campo tiene clave, etiqueta, tipo de dato, si es obligatorio, orden, opciones (para las listas), reglas de validación y si está activo. |
| BR-19 | Los tipos de dato permitidos para un campo adicional son: `texto`, `texto_largo`, `numero`, `decimal`, `fecha`, `booleano`, `lista` (opción única) y `lista_multiple`. |
| BR-20 | La **clave** de un campo adicional es única dentro de su tipo, no se puede cambiar después de creada y no puede coincidir con el nombre de columna de un campo base (`remitente`, `destinatario`, `asunto`, `monto`, `moneda_codigo`, `tercero_id`, `subtipo_documento_id`, `descripcion`, `fecha_vencimiento`). |
| BR-21 | Los campos adicionales **nunca se eliminan**, solo se desactivan, tengan o no datos registrados. Así se mantiene la regla general de BR-50. Un campo desactivado ya no aparece en los formularios nuevos, pero sus valores siguen visibles en los documentos existentes. |
| BR-22 | Si se vuelve obligatorio un campo existente, la regla aplica solo a los documentos que se registren o editen **después** del cambio. |
| BR-23 | Un tipo o subtipo desactivado no se ofrece en los registros nuevos. Los documentos existentes conservan su tipo, y los que están en `REGISTRADO` todavía pueden enviarse a trámite con el flujo vigente de su tipo. |
| BR-24 | Cada tipo de la categoría `VALOR` declara su **clase de valor**: `ORDEN_COMPRA`, `COBRO`, `CONTRATO` u `OTRO`. El SIG la usa para agrupar los indicadores de documentos de valor. |

## 3. Tramitación (flujos)

| ID | Regla |
| --- | --- |
| BR-30 | Cada tipo de documento tiene **un flujo vigente**, formado por etapas ordenadas (1..n). Cada etapa indica: área, rol responsable, plazo en días hábiles y validaciones (campos obligatorios, adjunto requerido, comentario requerido). |
| BR-31 | Modificar un flujo crea una **nueva versión** del flujo. Los documentos que ya están en trámite terminan con la versión con la que empezaron. |
| BR-32 | Al registrar un documento, este queda en `REGISTRADO`. Al **enviarlo** a trámite pasa a `EN_TRAMITE` y entra en la primera etapa que le aplique (BR-38). |
| BR-33 | **Aprobar** solo es posible si se cumplen las validaciones de la etapa. Si hay una etapa siguiente que aplique, el documento pasa a ella; si era la última, pasa a `FINALIZADO`. |
| BR-34 | **Rechazar** exige un motivo del catálogo de motivos más un comentario. Cierra el trámite y el documento pasa a `RECHAZADO`, estado terminal. |
| BR-35 | **Devolver** exige un motivo del catálogo de motivos, un comentario y un destino: una **etapa anterior** o el **registrador**, que desde la etapa 1 es el único destino posible. El documento pasa a `DEVUELTO` y queda a cargo del destino. Cuando se **reenvía**, vuelve a `EN_TRAMITE` en la etapa de destino (o en la primera etapa, si el destino era el registrador) y desde ahí **recorre de nuevo** todas las etapas siguientes. |
| BR-36 | Solo puede ejecutar una acción sobre una etapa un usuario que tenga el **rol responsable** de esa etapa, pertenezca a su **área** y tenga el permiso correspondiente (BR-60). Si la etapa tiene un **responsable asignado** (BR-41), solo él puede actuar. |
| BR-37 | **Segregación de funciones:** en una misma pasada del flujo, el usuario que aprobó la etapa anterior no puede aprobar la etapa actual. En los documentos de valor, el usuario que registró el documento no puede aprobarlo en ninguna etapa. Reenviar no cuenta como aprobación. Si ningún usuario habilitado queda disponible, la jefatura del área reasigna el documento (BR-41). |
| BR-38 | Una etapa marcada como **adicional por monto** solo aplica a los documentos de valor cuyo monto, convertido a la moneda base (BR-81), sea **mayor o igual** al umbral configurado. La etapa ocupa su propia posición (`orden`) dentro del flujo, y cuando no aplica se salta. El umbral se evalúa al enviar y se vuelve a evaluar al reenviar, por si el monto se editó durante una devolución. |
| BR-39 | Toda acción de tramitación genera un **movimiento**: etapa, área, acción, usuario, motivo, comentario y fecha y hora. Los movimientos no se editan ni se borran. |
| BR-40 | `FINALIZADO` pasa a `ARCHIVADO` mediante la acción **archivar**, que ejecuta un usuario con ese permiso. Los estados `ARCHIVADO`, `RECHAZADO` y `ANULADO` son terminales. |
| BR-41 | La jefatura de un área puede **asignar o reasignar** un documento en una etapa de su área a un usuario concreto que tenga el rol de la etapa, por ejemplo por ausencias, carga de trabajo o falta de usuarios habilitados. La reasignación genera un movimiento `REASIGNAR` y no reinicia el plazo. Si un usuario se desactiva, sus documentos asignados vuelven a la bandeja del área. |

## 4. Plazos y semáforo

| ID | Regla |
| --- | --- |
| BR-45 | El plazo de cada etapa se cuenta en **días hábiles** según la zona horaria de la organización (BR-90): una etapa con plazo *N* que comienza el día *D* vence al **final del N-ésimo día hábil** contado después de *D*. Se excluyen los fines de semana y los feriados activos del calendario. |
| BR-46 | **Semáforo** de cada etapa: *en tiempo* mientras los días hábiles transcurridos no alcanzan el umbral de aviso (`floor(N × 75 %)` por defecto; el porcentaje es configurable, BR-90); *por vencer* desde ese umbral hasta el vencimiento; *vencido* cuando se supera el vencimiento. |
| BR-47 | El sistema avisa al responsable (el usuario asignado, o si no hay, los usuarios del área con el rol de la etapa) cuando un documento entra a su bandeja, cuando pasa a *por vencer* y cuando le es devuelto. Cuando pasa a *vencido* avisa también a la jefatura del área; si el área no tiene jefe, avisa a la jefatura del área padre. Al registrador le avisa cuando su documento se finaliza, se rechaza o se anula. |
| BR-48 | Una devolución y un reenvío **reinician el plazo** de la etapa en la que entra el documento. |

## 5. Anulación y conservación

| ID | Regla |
| --- | --- |
| BR-50 | **Nada se borra físicamente:** ni documentos, movimientos y adjuntos, ni catálogos y permisos. Los catálogos y permisos se **desactivan**, y la relación de un documento con un expediente se marca como inactiva. |
| BR-51 | Solo se pueden **anular** documentos en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`, nunca un documento finalizado. Anular exige el permiso `TRAMITACION · ANULAR` con el alcance de la categoría o tipo del documento, un motivo del catálogo y un comentario. El documento pasa a `ANULADO` y conserva su número (BR-03). |
| BR-52 | Los datos de un documento solo se **editan** en `REGISTRADO`, por el registrador o por un usuario del área del registro con `REGISTRO · EDITAR`, o en `DEVUELTO`, por quien quedó a cargo según BR-35. Durante `EN_TRAMITE`, el responsable de la etapa actual solo puede **agregar adjuntos** (nuevas versiones, BR-06). Cada cambio queda en la bitácora con los valores antes y después. |

## 6. Seguridad

| ID | Regla |
| --- | --- |
| BR-60 | Un permiso es la combinación **módulo + acción + alcance**. El alcance es una categoría, un tipo de documento específico o *todos*, nunca categoría y tipo a la vez. Un usuario puede hacer algo solo si alguno de sus roles tiene el permiso activo. Las reglas no dependen del nombre de los roles, solo de sus permisos. Las acciones de trámite (`ENVIAR`, `REENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`) pertenecen al módulo `TRAMITACION`. |
| BR-61 | Por defecto todo está denegado: si un permiso no está otorgado, no existe. |
| BR-62 | Un usuario consulta solo los documentos de las categorías y tipos para los que tiene `VER`. Un documento **confidencial** solo lo ven quienes participaron o participan en su flujo (el registrador, los responsables de las etapas recorridas y la actual, y los asignados) y quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`. Un documento que el usuario no puede ver responde como **inexistente**. En los indicadores del SIG, los confidenciales se cuentan, pero sin mostrar su detalle. |
| BR-63 | Los cambios de usuarios, roles, permisos, flujos, tipos, campos y parámetros, y los bloqueos y desbloqueos de cuentas, quedan en la bitácora. |
| BR-64 | No hay registro público de usuarios: los crea el administrador. Tras 5 intentos fallidos de inicio de sesión, la cuenta se bloquea 15 minutos (valores configurables en BR-90). |

## 7. Bitácora

| ID | Regla |
| --- | --- |
| BR-70 | Toda acción que crea, modifica o cambia el estado de un documento, de un catálogo o de la configuración se registra en la **bitácora**: quién, qué acción, cuándo, sobre qué entidad y los valores antes y después. Se registra en la **misma transacción** que la acción. |
| BR-71 | La bitácora es **de solo inserción**: ningún usuario, ni siquiera el administrador, puede editarla o borrarla desde el sistema. El usuario de base de datos de la aplicación no tiene permisos de `UPDATE` ni `DELETE` sobre ella. |
| BR-72 | Cada evento guarda `hash = SHA-256(hash_anterior + contenido_canónico_del_evento)`. Así se forma una **cadena** que permite verificar la integridad desde el primer evento. |
| BR-73 | La **verificación de integridad** (permiso `AUDITORIA · VERIFICAR`) recalcula la cadena completa y reporta el primer evento cuyo hash no coincide. También compara el hash de cada PDF con el almacenado (BR-06). El resultado de cada verificación queda en la bitácora. |
| BR-74 | La bitácora se consulta con filtros (usuario, entidad, documento, acción, rango de fechas) y se **exporta a CSV**. **Toda exportación** del sistema, sea de la bitácora, del SIG o de listados, queda registrada en la bitácora. |
| BR-75 | **Anclaje externo:** cada día, el sistema genera un *sello* con el último id y el último hash de la bitácora, y lo envía a los auditores para que lo conserven fuera del sistema. Así la verificación también detecta si se truncó o se recalculó la cadena completa: el auditor compara los sellos que guardó con la cadena actual. |

## 8. Información gerencial

| ID | Regla |
| --- | --- |
| BR-80 | Los indicadores del SIG se calculan **solo a partir de los datos registrados** (documentos, movimientos, bitácora). No hay carga manual de cifras. |
| BR-81 | Los montos se convierten a la **moneda base** con el tipo de cambio vigente a la **fecha de registro** del documento, que es el último valor registrado en esa fecha o antes. `tipo_cambio.valor` expresa cuántas unidades de moneda base vale 1 unidad de la otra moneda. Si no hay ningún tipo de cambio para esa moneda, no se puede enviar el documento a trámite. |
| BR-82 | Los documentos anulados se excluyen de los indicadores de tiempos y cumplimiento, pero se informan en un contador propio. |

## 9. Parámetros

| ID | Regla |
| --- | --- |
| BR-90 | Los valores configurables se guardan en la tabla de **parámetros** y solo los cambia quien tiene `ADMINISTRACION · CONFIGURAR`. Son: zona horaria de la organización (por defecto `America/Panama`), moneda base, porcentaje de aviso del semáforo (75), tamaño máximo del PDF (20 MB), intervalo del job de plazos (15 min), intentos de login antes del bloqueo (5) y minutos de bloqueo (15). |
