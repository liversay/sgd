---
title: "SGD — Reglas de negocio"
version: "0.4"
date: 2026-12-08
---

# Reglas de negocio

Cada regla tiene un identificador `BR-xx`, que se cita en el modelo de datos, la API, los criterios de aceptación y las pruebas. Una regla solo cambia mediante un PR que actualice todas sus referencias.

## 1. Registro y numeración

| ID | Regla |
| --- | --- |
| BR-01 | Todo documento recibe al registrarse un **número único** con el formato `SGD-AAAA-NNNNNN`, donde `AAAA` es el año del registro y `NNNNNN` un correlativo de 6 dígitos. |
| BR-02 | El correlativo es **global** (compartido por ambas categorías), **consecutivo sin huecos** dentro del año y se reinicia en `000001` cada 1 de enero, según la hora de Panamá (BR-90). Lo asigna el sistema de forma atómica, dentro de la transacción del registro, y nunca el usuario. |
| BR-03 | El número de registro es **inmutable**: no se edita, no se reutiliza y tampoco se libera cuando el documento se anula. |
| BR-04 | Todo documento registra sus **datos de auditoría**: id interno, número, fecha y usuario de creación, fecha y usuario de última modificación. Los asigna el sistema con la hora del servidor. |
| BR-05 | Un documento se registra **de forma manual** o **a partir de un PDF** (BR-06). En ambos casos debe cumplir los campos obligatorios de su categoría y tipo (BR-13, BR-14, BR-18). |
| BR-06 | **La carga de un PDF sirve para extraer datos.** El PDF se usa solo para leer su contenido y **prellenar** los campos del formulario de registro (base y adicionales), según las reglas de extracción del tipo (BR-25). El usuario revisa y corrige los valores antes de guardar. **El SGD no almacena el PDF** ni es un repositorio de archivos: solo conserva el **hash SHA-256** y el nombre del PDF de origen, como evidencia de qué archivo originó el registro. El archivo debe ser `application/pdf`, tener texto seleccionable y no superar el tamaño máximo configurable (BR-90). Un PDF escaneado sin texto no se procesa: ese documento se registra a mano. El servidor **firma** el hash al leer el PDF y verifica esa firma al registrar, para que el cliente no pueda enviar un hash falso. |
| BR-07 | Al registrar, el sistema **advierte sobre un posible duplicado** si en los últimos 7 días se registró otro documento que cumple **todas** estas condiciones: mismo tipo, misma contraparte (*de* en los administrativos, *proveedor/acreedor* en los de valor) y mismo dato clave (*asunto* en los administrativos, *monto* en los de valor). También advierte si ya existe un documento registrado desde un PDF con el mismo hash. La advertencia no bloquea el registro, pero queda en la bitácora. |
| BR-08 | Al registrar, el documento hereda la marca de **confidencial** de su tipo (`confidencial_por_defecto`) y el registrador puede activarla. Si el tipo la exige por defecto, **nadie la puede quitar**. Si el tipo no la exige, solo quien puede editar el documento (BR-52) puede cambiarla, y el cambio queda en la bitácora. |

## 2. Categorías, tipos y campos

| ID | Regla |
| --- | --- |
| BR-10 | Existen exactamente dos **categorías**, `ADMINISTRATIVO` y `VALOR`, fijas del sistema. Cada una se maneja en su **propio menú**, con registro, bandejas y consulta separados. |
| BR-11 | Cada **tipo de documento** pertenece a una sola categoría. El catálogo de tipos es abierto: el administrador crea, edita y desactiva tipos. |
| BR-12 | La categoría y el tipo de un documento **no cambian** después del registro. |
| BR-13 | **Campos base de un documento administrativo**, todos obligatorios: tipo, de (remitente), para (destinatario), asunto y descripción. |
| BR-14 | **Campos base de un documento de valor.** Son obligatorios el tipo, el subtipo, el monto, el proveedor/acreedor y la descripción. Hay además un campo base **opcional**, *fecha de vencimiento*, que se usa en cobros y contratos y alimenta el SIG. |
| BR-15 | Los **subtipos** existen solo para tipos de la categoría `VALOR`. Cada subtipo pertenece a un único tipo. Al registrar, el subtipo elegido debe pertenecer al tipo elegido y estar activo. |
| BR-16 | El **monto** se expresa siempre en **balboas (B/.)**, equivalentes 1:1 al dólar estadounidense. Es mayor que 0, tiene como máximo 2 decimales y se muestra como `B/. 1,234.56`. No hay otras monedas ni conversiones. |
| BR-17 | El **proveedor/acreedor** se elige del catálogo de terceros, en el que cada tercero tiene una identificación fiscal única. Si el tercero no existe, se puede crear desde el registro cuando el usuario tiene `ADMINISTRACION · CREAR` con alcance `VALOR`. |
| BR-18 | El administrador puede definir **campos adicionales por tipo** sin cambiar código. Cada campo tiene clave, etiqueta, tipo de dato, si es obligatorio, orden, opciones (para las listas), reglas de validación, regla de extracción desde PDF (BR-25) y si está activo. |
| BR-19 | Los tipos de dato permitidos para un campo adicional son: `texto`, `texto_largo`, `numero`, `decimal`, `fecha`, `booleano`, `lista` (opción única) y `lista_multiple`. |
| BR-20 | La **clave** de un campo adicional es única dentro de su tipo, no se puede cambiar después de creada y no puede coincidir con el nombre de columna de un campo base (`remitente`, `destinatario`, `asunto`, `monto`, `tercero_id`, `subtipo_documento_id`, `descripcion`, `fecha_vencimiento`). |
| BR-21 | Los campos adicionales **nunca se eliminan**, solo se desactivan, tengan o no datos registrados (BR-50). Un campo desactivado deja de aparecer en los formularios nuevos, pero sus valores siguen visibles en los documentos existentes. |
| BR-22 | Si se vuelve obligatorio un campo existente, la regla aplica solo a los documentos que se registren o editen **después** del cambio. |
| BR-23 | Un tipo o subtipo desactivado no se ofrece en los registros nuevos. Los documentos existentes conservan su tipo y terminan su trámite con la versión del flujo con la que empezaron. |
| BR-24 | Cada tipo de la categoría `VALOR` declara su **clase de valor**: `ORDEN_COMPRA`, `COBRO`, `CONTRATO` u `OTRO`. El SIG la usa para agrupar los indicadores de documentos de valor. |
| BR-25 | **Reglas de extracción desde PDF.** Para cada campo base y adicional de un tipo, el administrador define cómo encontrar su valor en el texto del PDF: la etiqueta que lo precede (p. ej. `Asunto:`) o un patrón. Si un campo no tiene regla, o no se encuentra su valor, queda vacío para llenarlo a mano. Ningún valor extraído se guarda sin que el usuario confirme el formulario. |

## 3. Tramitación (flujos)

| ID | Regla |
| --- | --- |
| BR-30 | Cada tipo de documento tiene **un flujo vigente**, formado por etapas ordenadas (1..n). Cada etapa corresponde a una **oficina (área)** e indica el rol responsable y sus validaciones (campos obligatorios y si exige comentario). El plazo es el mismo para todas las oficinas (BR-45). |
| BR-31 | Modificar un flujo crea una **nueva versión** del flujo. Los documentos que ya están en trámite terminan con la versión con la que empezaron. |
| BR-32 | **El trámite empieza al registrar.** Al guardar el registro, el documento queda directamente `EN_TRAMITE` en la **primera etapa** que le aplique (BR-38), y su plazo empieza a correr. No hay un paso de envío aparte. |
| BR-33 | Solo se puede **aprobar** si se cumplen las validaciones de la etapa. **Toda acción de tramitación** (aprobar, rechazar, devolver, reenviar, reasignar, archivar y anular) exige un **comentario de al menos 20 caracteres**. Si hay una etapa siguiente que aplique, el documento pasa a ella; si era la última, pasa a `FINALIZADO`. |
| BR-34 | **Rechazar** exige un motivo del catálogo de motivos y un comentario. Cierra el trámite y el documento pasa a `RECHAZADO`, que es un estado terminal. |
| BR-35 | **Devolver** exige un motivo del catálogo, un comentario y un destino: una **etapa anterior** o la **oficina de origen** (el registrador). Desde la etapa 1, la oficina de origen es el único destino posible. El documento pasa a `DEVUELTO` en la oficina de destino. Si se devuelve a una etapa, queda en la bandeja de esa oficina sin usuario asignado (BR-41). Al **reenviarlo**, vuelve a `EN_TRAMITE` en la etapa de destino (o en la primera etapa que aplique, si el destino era la oficina de origen) y desde ahí **recorre de nuevo** todas las etapas siguientes. |
| BR-36 | Solo puede actuar sobre una etapa el usuario que tenga el **rol responsable** de esa etapa, pertenezca a su **oficina** y tenga el permiso correspondiente (BR-60). Si el documento tiene un **responsable asignado** (BR-41), solo actúa ese usuario, y la asignación reemplaza la condición de pertenecer a la oficina. |
| BR-37 | **Sin segregación de funciones (decisión del 14 de diciembre de 2026):** un mismo usuario puede registrar, revisar y aprobar el mismo documento, y aprobar etapas consecutivas, siempre que tenga el rol y la oficina de la etapa y el permiso (BR-36). La trazabilidad la dan los movimientos y la bitácora (BR-39, BR-70). |
| BR-38 | Una etapa marcada como **adicional por monto** solo aplica a los documentos de valor cuyo monto sea **mayor o igual** al umbral configurado. La etapa tiene su propia posición (`orden`) en el flujo y se salta cuando no aplica. El umbral se evalúa al registrar y otra vez al reenviar: si la etapa de destino era la adicional y el monto corregido ya no alcanza el umbral, el documento entra en la siguiente etapa que aplique. |
| BR-39 | Toda acción de tramitación genera un **movimiento** con la etapa, la oficina, la acción, el usuario, el motivo, el comentario y la fecha y hora. Los movimientos no se editan ni se borran. |
| BR-40 | Un documento `FINALIZADO` pasa a `ARCHIVADO` con la acción **archivar**, que ejecuta un usuario con ese permiso. `ARCHIVADO`, `RECHAZADO` y `ANULADO` son estados terminales. |
| BR-41 | El **jefe** de una oficina puede **asignar o reasignar** un documento de su oficina (`EN_TRAMITE` o `DEVUELTO`) a un usuario concreto que tenga el rol de la etapa, por ejemplo por ausencias o carga de trabajo. Cada reasignación genera un movimiento `REASIGNAR` y no reinicia el plazo. Si un usuario se desactiva, sus documentos asignados vuelven a la bandeja de la oficina, y los que le estaban devueltos como registrador pasan a los usuarios de la oficina de origen con `REGISTRO · EDITAR`. Un documento devuelto a la oficina de origen no tiene etapa: su jefe lo puede reasignar a un usuario de esa oficina con `REGISTRO · EDITAR`. |
| BR-42 | Toda oficina (área) activa tiene **un jefe**. No se puede activar una oficina sin jefe ni quitarle el jefe a una oficina activa. |
| BR-43 | Cuando una etapa no tiene usuarios activos con su rol en su oficina, o su oficina está desactivada y la usa un flujo vigente, el sistema lo **advierte al configurar el flujo** y el job de plazos **avisa al administrador**. |

## 4. Plazos y semáforo

| ID | Regla |
| --- | --- |
| BR-45 | **Plazo por oficina:** cada documento tiene **30 días hábiles** (parámetro, BR-90) para ser atendido en **cada oficina** por la que pasa, incluida la oficina de origen cuando se le devuelve. El plazo se cuenta desde que el documento entra en la oficina, con la hora de Panamá. Solo cuentan los **días hábiles completos** posteriores al día de entrada; no cuentan los fines de semana ni los feriados activos (BR-46). El plazo vence al final del trigésimo día hábil. Pasar a otra etapa de la **misma oficina** no es una entrada nueva: el plazo sigue corriendo. |
| BR-46 | **Mantenimiento de feriados:** el administrador registra, edita y desactiva los días feriados; nunca los borra (BR-50). Cada vez que se agrega, cambia o desactiva un feriado, el job **recalcula** el vencimiento y el semáforo de los documentos en curso y deja el cambio en la bitácora. El mismo recálculo se hace si cambia el plazo por oficina o el porcentaje de aviso (BR-90). |
| BR-47 | **Semáforo** por oficina: *en tiempo* mientras los días hábiles transcurridos no alcanzan el umbral de aviso; *por vencer* desde ese umbral hasta el vencimiento; *vencido* cuando se supera el vencimiento. El umbral es `floor(30 × 75 %)`, es decir 22 días por defecto, y el porcentaje es configurable (BR-90). |
| BR-48 | **Avisos:** el sistema avisa al responsable cuando un documento entra a su bandeja, cuando pasa a *por vencer* y cuando le es devuelto. El responsable es el usuario asignado o, si no hay, los usuarios de la oficina con el rol de la etapa. Cuando el documento pasa a *vencido*, avisa también al jefe de la oficina. Al registrador le avisa cuando su documento se finaliza, se rechaza o se anula. |
| BR-49 | Devolver y reenviar **reinician el plazo** en la oficina a la que entra el documento. Reasignar no lo reinicia. |

## 5. Anulación y conservación

| ID | Regla |
| --- | --- |
| BR-50 | **Nada se borra físicamente:** ni los documentos, los movimientos, los catálogos, los permisos o las asignaciones de roles. Los catálogos, permisos y asignaciones se **desactivan**, y la relación de un documento con un expediente se marca como inactiva. |
| BR-51 | Solo se pueden **anular** documentos en `EN_TRAMITE` o `DEVUELTO`; nunca uno finalizado. Anular exige el permiso `TRAMITACION · ANULAR`, con el alcance de la categoría o el tipo del documento, más un motivo del catálogo y un comentario, que quedan en el movimiento. El documento pasa a `ANULADO` y conserva su número (BR-03). |
| BR-52 | Los datos de un documento solo se **editan** cuando está `DEVUELTO`. Los edita quien quedó a cargo según BR-35, y siempre con `REGISTRO · EDITAR`, que el rol Registrador tiene por defecto. Cada cambio queda en la bitácora con los valores de antes y de después. |

## 6. Seguridad

| ID | Regla |
| --- | --- |
| BR-60 | Un permiso es la combinación **módulo + acción + alcance**. El alcance es una categoría, un tipo de documento específico o *todos*, pero nunca una categoría y un tipo a la vez. Además, cada permiso tiene un **alcance de oficina**, `TODAS` o `PROPIA` (BR-65). Un usuario puede hacer algo solo si alguno de sus roles tiene el permiso activo. Las reglas dependen de los permisos, no del nombre de los roles. Las acciones de trámite (`REENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`) pertenecen al módulo `TRAMITACION`. |
| BR-61 | Por defecto todo está denegado: si un permiso no está otorgado, no existe. |
| BR-62 | Un usuario consulta solo los documentos de las categorías y tipos para los que tiene `VER`. Un documento **confidencial** solo lo ven el registrador, quienes **actuaron** sobre él (según sus movimientos), los responsables de la etapa actual y quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`. Si un usuario no puede ver un documento, el sistema responde como si **no existiera**. En el SIG, los confidenciales se cuentan, pero no se muestra su detalle. |
| BR-63 | Quedan en la bitácora los cambios de usuarios, roles, permisos, flujos, tipos, campos, reglas de extracción, feriados y parámetros, así como los bloqueos y desbloqueos de cuentas. |
| BR-64 | No hay registro público de usuarios: los crea el administrador. Tras 5 intentos fallidos de inicio de sesión, la cuenta se bloquea 15 minutos (ambos valores son configurables, BR-90). El contador se reinicia con un inicio de sesión correcto o cuando vence el bloqueo. |
| BR-65 | **Los jefes de oficina solo ven los datos de su oficina:** bandejas, seguimiento, expedientes, reportes y SIG. Los datos de una oficina son los documentos que se **originaron** en ella y los que **pasaron o están** en ella según sus movimientos. Un permiso con alcance de oficina `PROPIA` restringe lo que ve el usuario de esta forma; uno con alcance `TODAS` (p. ej. el del rol Gerencia) le deja ver todas las oficinas. Por defecto, los roles Registrador, Revisor y Consulta ven `TODAS`. Un jefe ve los expedientes que contienen **al menos un documento** de su oficina. Un documento **asignado** a un usuario de otra oficina (BR-41) es visible para ese usuario aunque su alcance sea `PROPIA`. |

## 7. Bitácora

| ID | Regla |
| --- | --- |
| BR-70 | Toda acción que crea, modifica o cambia el estado de un documento, de un catálogo o de la configuración se registra en la **bitácora**: quién, qué acción, cuándo, sobre qué entidad y los valores de antes y de después. El registro se hace en la **misma transacción** que la acción. |
| BR-71 | La bitácora es **de solo inserción**: ningún usuario, ni siquiera el administrador, puede editarla o borrarla desde el sistema. El usuario de base de datos de la aplicación no tiene permisos de `UPDATE` ni `DELETE` sobre ella. |
| BR-72 | Cada evento guarda `hash = SHA-256(hash_anterior + contenido_canónico_del_evento)`. Así se forma una **cadena** que permite verificar la integridad desde el primer evento. |
| BR-73 | La **verificación de integridad** (permiso `AUDITORIA · VERIFICAR`) recalcula la cadena completa y reporta el primer evento cuyo hash no coincide. Si recibe un sello (BR-75), comprueba además que la cadena actual lo contiene. El resultado de cada verificación queda en la bitácora. |
| BR-74 | La bitácora se puede consultar con filtros (usuario, entidad, documento, acción, rango de fechas) y **exportar a CSV**. **Toda exportación** del sistema queda registrada en la bitácora, sea de la bitácora, del SIG o de un listado. |
| BR-75 | **Anclaje externo:** cada día a las 23:59 (hora de Panamá), el sistema genera un *sello* con el último id y el último hash de la bitácora. Avisa dentro del sistema a los usuarios con `AUDITORIA · VERIFICAR`, que descargan el sello y lo guardan fuera del sistema. Al verificar con un sello guardado se detecta si la cadena fue truncada o recalculada. |

## 8. Información gerencial

| ID | Regla |
| --- | --- |
| BR-80 | Los indicadores del SIG se calculan **solo a partir de los datos registrados** (documentos, movimientos, bitácora). No se cargan cifras a mano. |
| BR-81 | Todos los montos del SIG se expresan en **balboas (B/.)** (BR-16), sin conversión. |
| BR-82 | Los documentos anulados no cuentan en los indicadores de tiempos y cumplimiento, pero se informan en un contador propio. |
| BR-83 | Mientras un documento está devuelto a su oficina de origen, el SIG lo cuenta en esa oficina y lo muestra como *con el registrador*. |

## 9. Parámetros

| ID | Regla |
| --- | --- |
| BR-90 | Los valores configurables se guardan en la tabla de **parámetros** y solo los cambia quien tiene `ADMINISTRACION · CONFIGURAR`. Cada parámetro tiene un rango válido: <br>• zona horaria: `America/Panama`, fija en el MVP <br>• plazo por oficina: 30 días hábiles (entero de 1 a 365) <br>• porcentaje de aviso del semáforo: 75 (entero de 1 a 99) <br>• tamaño máximo del PDF: 20 MB (entero de 1 a 50) <br>• intervalo del job de plazos: 15 min (entero de 1 a 1440) <br>• intentos de inicio de sesión antes del bloqueo: 5 (entero de 1 a 20) <br>• minutos de bloqueo: 15 (entero de 1 a 1440) <br>• meta de cumplimiento del SIG: 90 % (entero de 1 a 100) |

## 10. Expedientes

| ID | Regla |
| --- | --- |
| BR-95 | Crear un expediente exige `EXPEDIENTES · CREAR`. El sistema asigna su código `EXP-AAAA-NNNNNN` con una secuencia propia, que se reinicia cada año igual que la de BR-02. Asociar o desvincular un documento exige `EXPEDIENTES · EDITAR` y poder ver el documento. Si se vuelve a vincular un documento desvinculado, se **reactiva** el vínculo que ya existía. |

## Historial

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Se resuelven los vacíos que detectaron los agentes redactores |
| 0.3 | 2026-12-08 | Decisiones del product owner: el trámite empieza al registrar; plazo de 30 días hábiles por oficina; mantenimiento de feriados con recálculo; montos solo en B/.; el PDF sirve para extraer datos y no se almacena (BR-06, BR-25); toda oficina tiene jefe (BR-42); los jefes solo ven su oficina (BR-65); los puntos abiertos quedan cerrados (BR-43, BR-83, BR-95 y rangos de BR-90) |
| 0.4 | 2026-12-08 | El product owner confirma que el plazo es en días hábiles y los supuestos N-01 a N-07 (BR-06, BR-41, BR-45, BR-46, BR-65) |
