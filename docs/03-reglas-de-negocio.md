---
title: "SGD — Reglas de negocio"
version: "0.1"
date: 2026-12-06
---

# Reglas de negocio

Cada regla tiene un identificador `BR-xx` que se cita en el modelo de datos, la API, los criterios de aceptación y las pruebas. Una regla solo cambia mediante un PR que actualice todas las referencias.

## 1. Registro y numeración

| ID | Regla |
| --- | --- |
| BR-01 | Todo documento recibe al registrarse un **número único** con el formato `SGD-AAAA-NNNNNN`, donde `AAAA` es el año del registro y `NNNNNN` un correlativo de 6 dígitos. |
| BR-02 | El correlativo es **global** (compartido por ambas categorías), **consecutivo sin huecos** dentro del año y se reinicia en `000001` cada 1 de enero. Lo asigna el sistema de forma atómica y nunca el usuario. |
| BR-03 | El número de registro es **inmutable**: no se edita, no se reutiliza y tampoco se libera cuando el documento se anula. |
| BR-04 | Todo documento registra sus **datos de auditoría**: id interno, número, fecha y usuario de creación, fecha y usuario de última modificación. Los asigna el sistema con la hora del servidor. |
| BR-05 | Un documento se puede registrar **cargando un PDF**, en cuyo caso los datos se ingresan junto al archivo, o **de forma manual**, sin PDF. Lo que no es opcional son los campos obligatorios de su categoría y tipo (BR-10 a BR-14). |
| BR-06 | El PDF adjunto es de tipo `application/pdf`, con un tamaño máximo configurable (20 MB por defecto). Al guardarse se calcula y conserva su **hash SHA-256**. Un adjunto no se reemplaza: los archivos nuevos se agregan como **versiones**. |
| BR-07 | Al registrar, el sistema **advierte sobre un posible duplicado** si ya existe un documento del mismo tipo con la misma contraparte (de / proveedor-acreedor), el mismo asunto o monto y fecha de registro en los últimos 7 días. La advertencia no bloquea el registro, pero queda en la bitácora. |

## 2. Categorías, tipos y campos

| ID | Regla |
| --- | --- |
| BR-10 | Existen exactamente dos **categorías**: `ADMINISTRATIVO` y `VALOR`. Son fijas del sistema y se manejan en **menús separados**: registro, bandejas y consulta propios. |
| BR-11 | Cada **tipo de documento** pertenece a una sola categoría. El catálogo de tipos es abierto: el administrador crea, edita y desactiva tipos. |
| BR-12 | La categoría de un documento la determina su tipo y **no cambia** después del registro. Tampoco se puede cambiar el tipo de un documento que ya inició su trámite. |
| BR-13 | **Campos base de un documento administrativo**, todos obligatorios: tipo, de (remitente), para (destinatario), asunto y descripción. |
| BR-14 | **Campos base de un documento de valor**, todos obligatorios: tipo, subtipo, monto, moneda, proveedor/acreedor y descripción. |
| BR-15 | Los **subtipos** existen solo para tipos de la categoría `VALOR`. Cada subtipo pertenece a un único tipo. Al registrar, el subtipo elegido debe pertenecer al tipo elegido y estar activo. |
| BR-16 | El **monto** es mayor que 0, tiene como máximo 2 decimales y lleva una moneda del catálogo de monedas (ISO 4217). |
| BR-17 | El **proveedor/acreedor** se elige del catálogo de terceros, que tiene identificación fiscal única. Si el tercero no existe, se puede crear desde el registro cuando el usuario tiene permiso para ello. |
| BR-18 | El administrador puede definir **campos adicionales por tipo** sin cambiar código. Cada campo tiene clave, etiqueta, tipo de dato, si es obligatorio, orden, opciones (para las listas), reglas de validación y si está activo. |
| BR-19 | Los tipos de dato permitidos para un campo adicional son: `texto`, `texto_largo`, `numero`, `decimal`, `fecha`, `booleano`, `lista` (opción única) y `lista_multiple`. |
| BR-20 | La **clave** de un campo adicional es única dentro de su tipo, no se puede cambiar después de creada y no puede coincidir con el nombre de un campo base. |
| BR-21 | Un campo adicional que **ya tiene datos registrados no se elimina**, solo se desactiva. Un campo desactivado ya no aparece en los formularios nuevos, pero sus valores siguen visibles en los documentos existentes. |
| BR-22 | Si se vuelve obligatorio un campo existente, la regla aplica solo a los documentos que se registren o editen **después** del cambio. |
| BR-23 | Un tipo o subtipo desactivado no se ofrece en los registros nuevos. Los documentos existentes conservan su tipo. |

## 3. Tramitación (flujos)

| ID | Regla |
| --- | --- |
| BR-30 | Cada tipo de documento tiene **un flujo vigente**, formado por etapas ordenadas (1..n). Cada etapa indica: área, rol responsable, plazo en días hábiles y validaciones (campos obligatorios, adjunto requerido, comentario requerido). |
| BR-31 | Modificar un flujo crea una **nueva versión** del flujo. Los documentos que ya están en trámite terminan con la versión con la que empezaron. |
| BR-32 | Al registrar un documento, este queda en estado `REGISTRADO`. Al enviarlo a trámite pasa a `EN_TRAMITE` y entra en la etapa 1. |
| BR-33 | **Aprobar** solo es posible si se cumplen las validaciones de la etapa. Si hay una etapa siguiente, el documento pasa a ella; si era la última, el documento pasa a `FINALIZADO`. |
| BR-34 | **Rechazar** exige un motivo. Cierra el trámite y el documento pasa a `RECHAZADO`, estado terminal. |
| BR-35 | **Devolver** exige una observación y la elección de una **etapa anterior** como destino. El documento pasa a esa etapa con el estado `DEVUELTO` hasta que su responsable lo vuelva a enviar. |
| BR-36 | Solo puede ejecutar una acción sobre una etapa un usuario que tenga el **rol responsable** de esa etapa, pertenezca a su **área** y tenga el permiso correspondiente (BR-60). |
| BR-37 | Un usuario no puede aprobar en dos etapas consecutivas del mismo documento (**segregación de funciones**). En los documentos de valor, el usuario que registró el documento tampoco puede aprobarlo. |
| BR-38 | Los documentos de valor cuyo monto (convertido a la moneda base) **supera el umbral** configurado en su flujo agregan automáticamente la etapa de aprobación adicional definida para ese umbral. |
| BR-39 | Toda acción de tramitación genera un **movimiento**: etapa, acción, usuario, comentario y fecha y hora. Los movimientos no se editan ni se borran. |
| BR-40 | `FINALIZADO` puede pasar a `ARCHIVADO`. Los estados `ARCHIVADO`, `RECHAZADO` y `ANULADO` son terminales. |

## 4. Plazos y semáforo

| ID | Regla |
| --- | --- |
| BR-45 | El plazo de cada etapa se cuenta en **días hábiles** desde que el documento entra en ella. Se excluyen los fines de semana y los feriados del calendario configurable. |
| BR-46 | **Semáforo** de cada etapa: *en tiempo* mientras el tiempo transcurrido es menor que el umbral de aviso (75 % del plazo por defecto, configurable); *por vencer* desde ese umbral hasta el plazo; *vencido* cuando se supera el plazo. |
| BR-47 | El sistema avisa al responsable cuando un documento entra a su bandeja y cuando pasa a *por vencer*. Avisa también a la jefatura del área cuando pasa a *vencido*. |
| BR-48 | Una devolución **reinicia el plazo** de la etapa de destino. |

## 5. Anulación y conservación

| ID | Regla |
| --- | --- |
| BR-50 | **Ningún documento, movimiento ni adjunto se borra** físicamente. |
| BR-51 | Anular un documento exige un permiso específico y un motivo. El documento pasa a `ANULADO` y conserva su número (BR-03). Los documentos de valor solo los puede anular un aprobador o un administrador. |
| BR-52 | Los datos de un documento solo se pueden **editar** en los estados `REGISTRADO` o `DEVUELTO`, y solo los edita quien tiene el documento a su cargo. Cada edición queda en la bitácora con los valores antes y después. |

## 6. Seguridad

| ID | Regla |
| --- | --- |
| BR-60 | Un permiso es la combinación **módulo + acción + alcance**. El alcance es una categoría o un tipo de documento específico, o *todos*. Un usuario puede hacer algo solo si alguno de sus roles tiene el permiso. |
| BR-61 | Por defecto todo está denegado: si un permiso no está otorgado, no existe. |
| BR-62 | Un usuario consulta solo los documentos de las categorías y tipos que su rol le permite ver. Los documentos marcados como **confidenciales** solo los ven quienes participan en su flujo, los auditores y los administradores. |
| BR-63 | Los cambios de roles, permisos, flujos, tipos y campos también quedan en la bitácora. |

## 7. Bitácora

| ID | Regla |
| --- | --- |
| BR-70 | Toda acción que crea, modifica o cambia el estado de un documento, de un catálogo o de la configuración se registra en la **bitácora**: quién, qué acción, cuándo, sobre qué entidad y los valores antes y después. Se registra en la **misma transacción** que la acción. |
| BR-71 | La bitácora es **de solo inserción**: ningún usuario, ni siquiera el administrador, puede editarla o borrarla desde el sistema. |
| BR-72 | Cada evento guarda `hash = SHA-256(hash_anterior + contenido_canónico_del_evento)`. Así se forma una **cadena** que permite verificar la integridad desde el primer evento. |
| BR-73 | La **verificación de integridad** recalcula la cadena completa y reporta el primer evento cuyo hash no coincide. También compara el hash de cada PDF con el almacenado (BR-06). |
| BR-74 | La bitácora se consulta con filtros (usuario, entidad, documento, acción, rango de fechas) y se **exporta a CSV**. La exportación misma también queda registrada en la bitácora. |

## 8. Información gerencial

| ID | Regla |
| --- | --- |
| BR-80 | Los indicadores del SIG se calculan **solo a partir de los datos registrados** (documentos, movimientos, bitácora). No hay carga manual de cifras. |
| BR-81 | Los montos en trámite se expresan en la **moneda base** de la organización, convertidos con el tipo de cambio registrado a la fecha del documento. |
| BR-82 | Los documentos anulados se excluyen de los indicadores de tiempos y cumplimiento, pero se informan en un contador propio. |
