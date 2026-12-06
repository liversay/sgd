---
title: "SGD — Criterios de aceptación"
version: "0.1"
date: 2026-12-06
---

# Criterios de aceptación

Este documento define los **criterios de aceptación** de cada módulo del MVP, en formato Gherkin (*Dado / Cuando / Entonces*). Cada escenario se identifica como `CA-<módulo>-nn`, indica el issue de implementación al que pertenece y las reglas (`BR-xx`) de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) que verifica. Los nombres de entidades, columnas y estados son los de [04-modelo-de-datos.md](04-modelo-de-datos.md), y los resultados por módulo son los de la tabla 4.2 de [01-problema-outcome.md](01-problema-outcome.md).

Un issue se considera terminado cuando **todos** sus escenarios pasan como pruebas automatizadas (ver [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md)). La [matriz de trazabilidad](#matriz-de-trazabilidad-br--ca) del final muestra que toda regla tiene al menos un escenario.

## 1. Convenciones

- Los bloques usan las palabras clave de Gherkin en español (`# language: es`): **Característica**, **Antecedentes**, **Escenario**, **Esquema del escenario**, **Ejemplos**, **Dado**, **Cuando**, **Entonces**, **Y**, **Pero**.
- Los códigos HTTP son orientativos (`401` sin sesión, `403` sin permiso, `404` no encontrado o no visible, `409` conflicto de estado, `422` error de validación). El contrato definitivo está en [05-api.md](05-api.md).
- Cuando un escenario dice «queda en la bitácora», se entiende un evento en `bitacora` con usuario, acción, entidad, `antes` y `despues`, insertado en la misma transacción (BR-70).
- La fecha y hora las da el **reloj del servidor** (puerto `Reloj`); en las pruebas se usa un reloj controlado.

| Módulo | Código | Issue |
| --- | --- | --- |
| Monorepo, Docker Compose y CI | `INF` | #14 |
| Autenticación con Better Auth | `AUT` | #15 |
| RBAC | `RBAC` | #16 |
| Catálogos: áreas, usuarios, terceros | `CAT` | #17 |
| Mantenimiento de tipos, subtipos y campos por tipo | `TIP` | #18 |
| Registro de documento administrativo | `RADM` | #19 |
| Registro de documento de valor | `RVAL` | #20 |
| Configuración de flujos | `FLU` | #21 |
| Motor de tramitación | `TRA` | #22 |
| Seguimiento y semáforo | `SEG` | #23 |
| Consulta de expedientes | `EXP` | #24 |
| Bitácora con verificación de integridad | `BIT` | #25 |
| Consulta y exportación CSV de la bitácora | `AUD` | #26 |
| Anulación | `ANU` | #27 |
| Tablero SIG | `SIG` | #28 |

## 2. Datos de prueba comunes

Todos los escenarios parten de estos datos sembrados, salvo que el escenario indique otra cosa.

**Áreas:** `MESA` (Mesa de Entrada), `LEG` (Legal), `FIN` (Finanzas), `GER` (Gerencia General; jefe: `apr.sofia`).

| Usuario | Rol(es) | Área |
| --- | --- | --- |
| `reg.ana` | `REGISTRADOR` | MESA |
| `rev.luis` | `REVISOR` | LEG |
| `apr.marta` | `APROBADOR` (jefa de área) | LEG |
| `rev.pedro` | `REVISOR` | FIN |
| `apr.jorge` | `APROBADOR` (jefe de área) | FIN |
| `multi.raul` | `REVISOR` y `APROBADOR` | FIN |
| `apr.sofia` | `APROBADOR` | GER |
| `con.rosa` | `CONSULTA` | MESA |
| `ger.elena` | `GERENCIA` | GER |
| `adm.carlos` | `ADMIN` | GER |
| `aud.ines` | `AUDITOR` | GER |

Cada rol tiene los permisos (módulo + acción + alcance) que su nombre sugiere. El escenario indica cuándo un usuario **no** tiene un permiso.

**Monedas:** `USD` (moneda base) y `EUR`. **Tipo de cambio** `EUR` → `USD`: `1.10` para todas las fechas de prueba.

**Feriados:** `2026-12-08` y `2026-12-25`.

**Terceros:** `Papelera Central S.A.` (identificación `RUC-100`) y `Servicios Técnicos Ltda.` (identificación `RUC-200`).

**Tipos de documento:**

| Código | Nombre | Categoría | Subtipos | Campos adicionales |
| --- | --- | --- | --- | --- |
| `MEMO` | Memorando | `ADMINISTRATIVO` | — | `prioridad` (`lista`: alta, media, baja; obligatorio) |
| `OFI` | Oficio | `ADMINISTRATIVO` | — | — |
| `OC` | Orden de compra | `VALOR` | `BIENES`, `SERVICIOS` | `centro_costo` (`texto`; obligatorio) |
| `CONT` | Contrato | `VALOR` | `ARRENDAMIENTO` | `fecha_fin` (`fecha`) |

**Flujos vigentes (versión 1):**

| Tipo | Orden | Etapa | Área | Rol responsable | Plazo (días hábiles) | Validaciones |
| --- | :-: | --- | --- | --- | :-: | --- |
| `MEMO` | 1 | Revisión | LEG | `REVISOR` | 2 | — |
| `MEMO` | 2 | Aprobación | LEG | `APROBADOR` | 4 | comentario requerido |
| `OC` | 1 | Revisión | FIN | `REVISOR` | 2 | adjunto requerido |
| `OC` | 2 | Aprobación | FIN | `APROBADOR` | 4 | campo `centro_costo` requerido |
| `OC` | adicional | Aprobación de Gerencia | GER | `APROBADOR` | 2 | `es_adicional`; `umbral_monto.monto_desde` = 10 000.00 USD |

---

## 3. Monorepo, Docker Compose y CI (#14)

### CA-INF-01 · Levantar el entorno con Docker Compose

**Issue:** #14 · **Verifica:** — (soporte técnico de todo el MVP)

```gherkin
Escenario: El entorno completo arranca con un solo comando
  Dado un equipo con Docker y el repositorio clonado
  Y un archivo de entorno creado a partir de la plantilla
  Cuando ejecuto "docker compose up"
  Entonces quedan en ejecución los servicios "api" y "db"
  Y existen los volúmenes "pgdata" y "pdfs"
  Y las migraciones de Drizzle se aplican sin errores
  Y la API responde a la verificación de salud
  Y la SPA compilada se sirve desde el servicio "api"
```

### CA-INF-02 · Las restricciones de la base de datos protegen las reglas

**Issue:** #14 · **Verifica:** BR-02, BR-13, BR-14, BR-16, BR-71

```gherkin
Esquema del escenario: La base de datos rechaza filas que violan las restricciones de la migración
  Dado una base de datos con las migraciones aplicadas
  Cuando ejecuto directamente en SQL, con el usuario de la aplicación, la operación "<operacion>"
  Entonces PostgreSQL rechaza la operación
  Y la tabla afectada no cambia

  Ejemplos:
    | operacion                                                                 |
    | insertar un documento ADMINISTRATIVO sin asunto                           |
    | insertar un documento ADMINISTRATIVO con monto                            |
    | insertar un documento VALOR con monto 0                                   |
    | insertar un documento VALOR sin tercero_id                                |
    | insertar dos documentos con el mismo par (anio, correlativo)              |
    | ejecutar UPDATE sobre una fila de bitacora                                |
    | ejecutar DELETE sobre una fila de bitacora                                |
```

### CA-INF-03 · Persistencia de los PDF entre reinicios

**Issue:** #14 · **Verifica:** BR-06, BR-50

```gherkin
Escenario: Los PDF sobreviven a un reinicio del entorno
  Dado un documento con un PDF adjunto guardado en el volumen "pdfs"
  Cuando ejecuto "docker compose down" sin eliminar volúmenes
  Y ejecuto "docker compose up"
  Entonces el PDF se puede descargar
  Y su SHA-256 coincide con el valor de adjunto.sha256
```

### CA-INF-04 · Integración continua

**Issue:** #14 · **Verifica:** — (soporte técnico de todo el MVP)

```gherkin
Escenario: La CI bloquea un PR con pruebas fallidas
  Dado un pull request hacia la rama principal
  Cuando GitHub Actions ejecuta el lint y las pruebas del monorepo
  Y una prueba falla
  Entonces el check del pull request queda en rojo
  Y el pull request no se puede fusionar mientras el check falle
```

---

## 4. Autenticación con Better Auth (#15)

### CA-AUT-01 · Inicio de sesión correcto

**Issue:** #15 · **Verifica:** — (soporte técnico; precondición de las reglas de seguridad)

```gherkin
Escenario: Un usuario activo inicia sesión
  Dado el usuario "reg.ana" activo con su contraseña correcta
  Cuando inicia sesión
  Entonces recibe una cookie de sesión HttpOnly y SameSite
  Y ve solo los menús que sus permisos le otorgan
```

### CA-AUT-02 · Credenciales inválidas

**Issue:** #15 · **Verifica:** BR-61

```gherkin
Escenario: Una contraseña incorrecta no abre sesión
  Dado el usuario "reg.ana"
  Cuando intenta iniciar sesión con una contraseña incorrecta
  Entonces ve el mensaje genérico "Usuario o contraseña incorrectos"
  Y no se crea ninguna sesión
```

### CA-AUT-03 · Petición sin sesión

**Issue:** #15 · **Verifica:** BR-61

```gherkin
Escenario: La API rechaza peticiones sin sesión
  Dado que no hay una sesión iniciada
  Cuando se llama a "GET /api/v1/documentos"
  Entonces la API responde 401
  Y no devuelve ningún dato de documentos
```

### CA-AUT-04 · Cierre de sesión

**Issue:** #15 · **Verifica:** BR-61

```gherkin
Escenario: Cerrar sesión invalida la cookie
  Dado el usuario "reg.ana" con una sesión iniciada
  Cuando cierra sesión
  Y se vuelve a usar la cookie anterior para llamar a la API
  Entonces la API responde 401
```

### CA-AUT-05 · Usuario desactivado

**Issue:** #15 · **Verifica:** BR-61

```gherkin
Escenario: Un usuario desactivado no puede entrar
  Dado el usuario "con.rosa" con sesión iniciada
  Cuando "adm.carlos" desactiva a "con.rosa"
  Entonces la sesión vigente de "con.rosa" deja de ser válida
  Y un nuevo intento de inicio de sesión de "con.rosa" es rechazado
```

---

## 5. RBAC (#16)

### CA-RBAC-01 · Otorgar un permiso desde la pantalla de permisos

**Issue:** #16 · **Verifica:** BR-60, BR-63, BR-70

```gherkin
Escenario: El administrador otorga un permiso módulo + acción + tipo
  Dado el rol "REVISOR" sin el permiso "TRAMITACION · APROBAR · OFI"
  Cuando "adm.carlos" otorga ese permiso al rol "REVISOR" desde la pantalla de permisos
  Entonces existe una fila en permiso con modulo TRAMITACION, accion APROBAR y tipo_documento_id de OFI
  Y la bitácora tiene un evento "permiso.otorgar" con el usuario "adm.carlos" y el permiso en "despues"
```

### CA-RBAC-02 · Acceso denegado por falta de permiso

**Issue:** #16 · **Verifica:** BR-10, BR-60, BR-61

```gherkin
Escenario: Un registrador sin permiso de valor no puede registrar documentos de valor
  Dado el usuario "reg.ana" con el permiso "REGISTRO · CREAR · ADMINISTRATIVO"
  Pero sin ningún permiso "REGISTRO · CREAR" con alcance VALOR ni todos
  Cuando "reg.ana" abre la aplicación
  Entonces no ve el menú "De valor"
  Cuando "reg.ana" llama directamente a la API para registrar un documento de tipo "OC"
  Entonces la API responde 403
  Y no se crea ningún documento ni se consume ningún correlativo
```

### CA-RBAC-03 · Alcance por tipo de documento

**Issue:** #16 · **Verifica:** BR-60, BR-62

```gherkin
Escenario: Un permiso por tipo no habilita los demás tipos de la categoría
  Dado el usuario "con.rosa" con el único permiso "EXPEDIENTES · VER · MEMO"
  Y existen documentos de tipo "MEMO" y de tipo "OFI"
  Cuando "con.rosa" busca documentos administrativos
  Entonces los resultados incluyen solo documentos de tipo "MEMO"
  Y abrir por su número un documento de tipo "OFI" responde 404
```

### CA-RBAC-04 · Los permisos de varios roles se suman

**Issue:** #16 · **Verifica:** BR-60

```gherkin
Escenario: Un usuario con dos roles tiene la unión de sus permisos
  Dado el usuario "multi.raul" con los roles "REVISOR" y "APROBADOR"
  Y solo el rol "APROBADOR" tiene "TRAMITACION · APROBAR · OC"
  Cuando "multi.raul" consulta sus permisos efectivos
  Entonces incluye "TRAMITACION · APROBAR · OC"
```

### CA-RBAC-05 · Todo denegado por defecto y revocación inmediata

**Issue:** #16 · **Verifica:** BR-61, BR-63

```gherkin
Escenario: Un rol nuevo no puede hacer nada y una revocación surte efecto de inmediato
  Dado que "adm.carlos" crea el rol personalizado "PASANTE" sin permisos
  Y asigna el rol "PASANTE" al usuario "pasante.leo"
  Cuando "pasante.leo" intenta abrir cualquier módulo
  Entonces la API responde 403 en todos los casos
  Cuando "adm.carlos" otorga "EXPEDIENTES · VER · todos" a "PASANTE" y luego lo revoca
  Entonces la siguiente petición de "pasante.leo" a expedientes responde 403
  Y la bitácora tiene los eventos "permiso.otorgar" y "permiso.revocar"
```

### CA-RBAC-06 · Cambio de roles de un usuario en la bitácora

**Issue:** #16 · **Verifica:** BR-63, BR-70

```gherkin
Escenario: Asignar o quitar un rol queda auditado
  Cuando "adm.carlos" asigna el rol "APROBADOR" a "rev.pedro"
  Entonces la bitácora tiene un evento con los roles de "rev.pedro" en "antes" y en "despues"
```

---

## 6. Catálogos: áreas, usuarios, terceros (#17)

### CA-CAT-01 · Crear un área

**Issue:** #17 · **Verifica:** BR-70

```gherkin
Escenario: El administrador crea un área con su jefatura
  Cuando "adm.carlos" crea el área "COM" (Compras) con área padre "FIN" y jefe "apr.jorge"
  Entonces el área queda activa y disponible para configurar etapas de flujo
  Y la bitácora tiene un evento de creación del área con sus datos en "despues"
```

### CA-CAT-02 · Crear un usuario con área y roles

**Issue:** #17 · **Verifica:** BR-60, BR-63

```gherkin
Escenario: Alta de un usuario
  Cuando "adm.carlos" crea el usuario "rev.nora" en el área "LEG" con el rol "REVISOR"
  Entonces existe el perfil en usuario vinculado a la tabla user de Better Auth
  Y "rev.nora" puede iniciar sesión y tiene los permisos del rol "REVISOR"
  Y la bitácora registra la creación del usuario y la asignación del rol
```

### CA-CAT-03 · Crear un tercero

**Issue:** #17 · **Verifica:** BR-17

```gherkin
Escenario: Alta de un proveedor/acreedor
  Cuando "adm.carlos" crea el tercero "Ferretería Norte" con identificación "RUC-300"
  Entonces el tercero queda activo
  Y se puede elegir como proveedor/acreedor al registrar un documento de valor
```

### CA-CAT-04 · Identificación fiscal duplicada

**Issue:** #17 · **Verifica:** BR-17

```gherkin
Escenario: No se admiten dos terceros con la misma identificación
  Dado el tercero "Papelera Central S.A." con identificación "RUC-100"
  Cuando "adm.carlos" intenta crear otro tercero con identificación "RUC-100"
  Entonces la API responde 422 con el error "La identificación ya existe"
  Y no se crea el tercero
```

### CA-CAT-05 · Desactivar un tercero con documentos

**Issue:** #17 · **Verifica:** BR-50, BR-70

```gherkin
Escenario: Un tercero con documentos se desactiva y no se borra
  Dado un documento de valor con proveedor/acreedor "Servicios Técnicos Ltda."
  Cuando "adm.carlos" desactiva el tercero "Servicios Técnicos Ltda."
  Entonces el tercero sigue existiendo con activo = false
  Y ya no se ofrece al registrar documentos de valor nuevos
  Y el documento existente sigue mostrando "Servicios Técnicos Ltda." como proveedor/acreedor
```

---

## 7. Mantenimiento de tipos, subtipos y campos por tipo (#18)

### CA-TIP-01 · Crear un tipo sin cambiar código

**Issue:** #18 · **Verifica:** BR-10, BR-11, BR-18, BR-63

```gherkin
Escenario: Un tipo nuevo aparece de inmediato en el menú de su categoría
  Cuando "adm.carlos" crea el tipo "CIRC" (Circular) en la categoría ADMINISTRATIVO
  Entonces "CIRC" aparece en el formulario de registro del menú "Administrativos" sin reiniciar la aplicación
  Y "CIRC" no aparece en el menú "De valor"
  Y la bitácora tiene el evento de creación del tipo
```

### CA-TIP-02 · La categoría de un tipo es fija

**Issue:** #18 · **Verifica:** BR-10, BR-11, BR-12

```gherkin
Escenario: No se puede cambiar la categoría de un tipo
  Dado el tipo "MEMO" de categoría ADMINISTRATIVO
  Cuando "adm.carlos" intenta cambiar su categoría a VALOR
  Entonces la API responde 422
  Y "MEMO" sigue en la categoría ADMINISTRATIVO
```

### CA-TIP-03 · Subtipos solo en tipos de valor

**Issue:** #18 · **Verifica:** BR-15

```gherkin
Escenario: No se puede crear un subtipo en un tipo administrativo
  Cuando "adm.carlos" intenta crear el subtipo "URGENTE" en el tipo "MEMO"
  Entonces la API responde 422 con el error "Los subtipos solo existen en tipos de valor"

Escenario: Se crea un subtipo en un tipo de valor
  Cuando "adm.carlos" crea el subtipo "CONSUMIBLES" en el tipo "OC"
  Entonces "CONSUMIBLES" se ofrece al registrar una orden de compra
```

### CA-TIP-04 · Crear un campo adicional obligatorio

**Issue:** #18 · **Verifica:** BR-18, BR-19, BR-63

```gherkin
Escenario: Un campo adicional obligatorio aparece en el formulario de su tipo
  Cuando "adm.carlos" agrega al tipo "OFI" el campo con clave "numero_externo", etiqueta "N.º de oficio externo", tipo de dato "texto", obligatorio y orden 1
  Entonces el formulario de registro de "OFI" muestra "N.º de oficio externo" como obligatorio, en la posición 1
  Y el formulario de "MEMO" no lo muestra
  Y la bitácora tiene un evento de creación del campo
```

### CA-TIP-05 · Tipos de dato permitidos

**Issue:** #18 · **Verifica:** BR-19

```gherkin
Esquema del escenario: Solo se aceptan los tipos de dato definidos
  Cuando "adm.carlos" crea un campo adicional con tipo de dato "<tipo_dato>"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | tipo_dato      | resultado  |
    | texto          | aceptado   |
    | texto_largo    | aceptado   |
    | numero         | aceptado   |
    | decimal        | aceptado   |
    | fecha          | aceptado   |
    | booleano       | aceptado   |
    | lista          | aceptado   |
    | lista_multiple | aceptado   |
    | imagen         | rechazado  |

Escenario: Una lista sin opciones se rechaza
  Cuando "adm.carlos" crea un campo de tipo de dato "lista" sin opciones
  Entonces la API responde 422
```

### CA-TIP-06 · Clave duplicada

**Issue:** #18 · **Verifica:** BR-20

```gherkin
Escenario: La clave de un campo es única dentro de su tipo
  Dado el tipo "MEMO" con el campo de clave "prioridad"
  Cuando "adm.carlos" intenta crear otro campo con clave "prioridad" en "MEMO"
  Entonces la API responde 422 con el error "La clave ya existe en este tipo"

Escenario: La misma clave se puede usar en otro tipo
  Cuando "adm.carlos" crea un campo con clave "prioridad" en el tipo "OFI"
  Entonces el campo se crea correctamente
```

### CA-TIP-07 · Clave igual a un campo base

**Issue:** #18 · **Verifica:** BR-20

```gherkin
Esquema del escenario: La clave no puede coincidir con un campo base
  Cuando "adm.carlos" intenta crear en "OC" un campo con clave "<clave>"
  Entonces la API responde 422 con el error "La clave coincide con un campo base"

  Ejemplos:
    | clave        |
    | asunto       |
    | monto        |
    | descripcion  |
    | remitente    |
```

### CA-TIP-08 · La clave es inmutable

**Issue:** #18 · **Verifica:** BR-20

```gherkin
Escenario: No se puede cambiar la clave de un campo existente
  Dado el campo "centro_costo" del tipo "OC"
  Cuando "adm.carlos" intenta cambiar su clave a "cc"
  Entonces la API responde 422
  Pero sí puede cambiar su etiqueta a "Centro de costo"
```

### CA-TIP-09 · Campo desactivado que sigue visible en documentos antiguos

**Issue:** #18 · **Verifica:** BR-21, BR-50, BR-63

```gherkin
Escenario: Un campo con datos se desactiva, no se elimina
  Dado el documento "SGD-2026-000010" de tipo "CONT" con "fecha_fin" = "2027-06-30"
  Cuando "adm.carlos" intenta eliminar el campo "fecha_fin"
  Entonces la API responde 409 con el error "El campo tiene datos; solo se puede desactivar"
  Cuando "adm.carlos" desactiva el campo "fecha_fin"
  Entonces el formulario de registro de "CONT" ya no muestra "fecha_fin"
  Y el documento "SGD-2026-000010" sigue mostrando "fecha_fin: 2027-06-30"
  Y la bitácora tiene un evento "campo.desactivar"
```

### CA-TIP-10 · Volver obligatorio un campo existente

**Issue:** #18 · **Verifica:** BR-22, BR-52

```gherkin
Escenario: La nueva obligatoriedad aplica solo hacia adelante
  Dado el campo opcional "fecha_fin" del tipo "CONT"
  Y el documento "SGD-2026-000011" de tipo "CONT" sin "fecha_fin" en estado REGISTRADO
  Cuando "adm.carlos" marca "fecha_fin" como obligatorio
  Entonces "SGD-2026-000011" sigue siendo válido y se puede consultar sin error
  Pero registrar un nuevo "CONT" sin "fecha_fin" responde 422
  Y editar "SGD-2026-000011" sin completar "fecha_fin" responde 422
```

### CA-TIP-11 · Tipo o subtipo desactivado

**Issue:** #18 · **Verifica:** BR-23

```gherkin
Escenario: Un subtipo desactivado no se ofrece, pero los documentos lo conservan
  Dado el documento "SGD-2026-000012" de tipo "OC" y subtipo "SERVICIOS"
  Cuando "adm.carlos" desactiva el subtipo "SERVICIOS"
  Entonces el formulario de "OC" ya no ofrece "SERVICIOS"
  Y "SGD-2026-000012" sigue mostrando el subtipo "SERVICIOS"

Escenario: Un tipo desactivado no se ofrece en registros nuevos
  Cuando "adm.carlos" desactiva el tipo "OFI"
  Entonces el menú "Administrativos" ya no ofrece "OFI"
  Y los documentos existentes de tipo "OFI" conservan su tipo
```

---

## 8. Registro de documento administrativo (#19)

### CA-RADM-01 · Registro manual

**Issue:** #19 · **Verifica:** BR-01, BR-04, BR-05, BR-13, BR-32, BR-39, BR-70

```gherkin
Escenario: Registrar un memorando sin PDF
  Dado que no hay documentos registrados en 2026
  Cuando "reg.ana", desde el menú "Administrativos", registra un "MEMO" con de "Dirección General", para "Legal", asunto "Revisión de contrato", descripción "Solicita revisión" y prioridad "alta"
  Entonces el documento recibe el número "SGD-2026-000001"
  Y queda en estado REGISTRADO con categoría ADMINISTRATIVO
  Y creado_por y actualizado_por son "reg.ana", y creado_en es la hora del servidor
  Y existe un movimiento REGISTRAR del documento
  Y la bitácora tiene un evento "documento.registrar"
```

### CA-RADM-02 · Registro con PDF

**Issue:** #19 · **Verifica:** BR-05, BR-06

```gherkin
Escenario: Registrar un oficio cargando un PDF
  Cuando "reg.ana" registra un "OFI" con todos sus campos obligatorios y el archivo "oficio.pdf" de 1 MB
  Entonces el documento tiene un adjunto con version 1, mime "application/pdf" y tamano_bytes del archivo
  Y adjunto.sha256 es igual al SHA-256 calculado del archivo
```

### CA-RADM-03 · Adjunto inválido

**Issue:** #19 · **Verifica:** BR-06

```gherkin
Esquema del escenario: Solo se aceptan PDF dentro del tamaño máximo
  Cuando "reg.ana" registra un "OFI" válido con el archivo "<archivo>"
  Entonces la API responde 422 con el error "<error>"
  Y no se crea el documento ni se consume un correlativo

  Ejemplos:
    | archivo                        | error                                  |
    | foto.jpg (image/jpeg)          | El adjunto debe ser un PDF             |
    | anexo.pdf de 21 MB             | El adjunto supera el tamaño máximo     |
```

### CA-RADM-04 · Campos obligatorios del documento administrativo

**Issue:** #19 · **Verifica:** BR-05, BR-13

```gherkin
Esquema del escenario: Falta un campo base obligatorio
  Cuando "reg.ana" registra un "MEMO" con todos los datos válidos excepto "<campo>" vacío
  Entonces la API responde 422 indicando el campo "<campo>"
  Y el formulario marca el campo "<campo>" como obligatorio

  Ejemplos:
    | campo        |
    | tipo         |
    | de           |
    | para         |
    | asunto       |
    | descripción  |
```

### CA-RADM-05 · Menú separado: sin campos de valor

**Issue:** #19 · **Verifica:** BR-10, BR-13

```gherkin
Escenario: El formulario administrativo no muestra campos de valor
  Cuando "reg.ana" abre el registro del menú "Administrativos"
  Entonces el formulario muestra tipo, de, para, asunto, descripción, los campos adicionales del tipo y el PDF opcional
  Y no muestra subtipo, monto, moneda ni proveedor/acreedor
  Y la lista de tipos ofrece "MEMO" y "OFI", pero no "OC" ni "CONT"

Escenario: La API rechaza datos de valor en un documento administrativo
  Cuando "reg.ana" envía a la API de registro administrativo un "MEMO" con monto 100.00
  Entonces la API responde 422
```

### CA-RADM-06 · Campo adicional obligatorio

**Issue:** #19 · **Verifica:** BR-18

```gherkin
Escenario: Falta un campo adicional obligatorio
  Cuando "reg.ana" registra un "MEMO" con todos los campos base pero sin "prioridad"
  Entonces la API responde 422 indicando el campo "prioridad"

Escenario: Un campo adicional válido se guarda en datos_extra
  Cuando "reg.ana" registra un "MEMO" válido con "prioridad" = "media"
  Entonces documento.datos_extra contiene {"prioridad": "media"}
```

### CA-RADM-07 · Validación del tipo de dato de un campo adicional

**Issue:** #19 · **Verifica:** BR-18, BR-19

```gherkin
Esquema del escenario: El valor debe respetar el tipo de dato y sus opciones
  Cuando "reg.ana" registra un "MEMO" válido con "prioridad" = "<valor>"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | valor     | resultado |
    | alta      | aceptado  |
    | urgente   | rechazado |
```

### CA-RADM-08 · Numeración única, correlativa y global

**Issue:** #19 · **Verifica:** BR-01, BR-02

```gherkin
Escenario: El correlativo es global y no tiene huecos ni repetidos
  Dado que el último número de 2026 es "SGD-2026-000041"
  Cuando se registran en paralelo 20 documentos administrativos y 20 de valor
  Entonces los 40 documentos reciben los números "SGD-2026-000042" a "SGD-2026-000081"
  Y no hay números repetidos
  Y no falta ningún número en el rango
  Y secuencia_documento.ultimo de 2026 es 81
```

### CA-RADM-09 · Reinicio anual de la numeración

**Issue:** #19 · **Verifica:** BR-01, BR-02

```gherkin
Escenario: El correlativo se reinicia el 1 de enero
  Dado que el último número de 2026 es "SGD-2026-004512"
  Y el reloj del servidor marca "2027-01-01 00:00:05"
  Cuando "reg.ana" registra un documento administrativo
  Entonces recibe el número "SGD-2027-000001"
  Y el siguiente documento registrado recibe "SGD-2027-000002"
  Y los documentos de 2026 conservan sus números
```

### CA-RADM-10 · El número lo asigna el sistema

**Issue:** #19 · **Verifica:** BR-02, BR-03

```gherkin
Escenario: El usuario no puede elegir el número
  Cuando "reg.ana" envía a la API un registro válido con numero "SGD-2026-999999"
  Entonces el documento recibe el siguiente número del correlativo y no "SGD-2026-999999"

Escenario: Un registro fallido no consume número
  Dado que el último número de 2026 es "SGD-2026-000050"
  Cuando "reg.ana" intenta registrar un "MEMO" sin asunto y la API responde 422
  Y luego registra un "MEMO" válido
  Entonces este recibe "SGD-2026-000051"
```

### CA-RADM-11 · Número inmutable

**Issue:** #19 · **Verifica:** BR-03

```gherkin
Escenario: El número no se puede editar
  Dado el documento "SGD-2026-000001" en estado REGISTRADO
  Cuando "reg.ana" intenta cambiar su número
  Entonces la API responde 422
  Y el número sigue siendo "SGD-2026-000001"
```

### CA-RADM-12 · Advertencia de posible duplicado

**Issue:** #19 · **Verifica:** BR-07, BR-70

```gherkin
Escenario: Se advierte un posible duplicado sin bloquear
  Dado un "MEMO" registrado hace 3 días de "Dirección General" con asunto "Revisión de contrato"
  Cuando "reg.ana" registra otro "MEMO" de "Dirección General" con asunto "Revisión de contrato"
  Entonces ve la advertencia "Posible duplicado" con el número del documento anterior
  Y puede confirmar el registro, que recibe un número nuevo
  Y la bitácora registra la advertencia de duplicado

Escenario: No hay advertencia fuera de la ventana de 7 días
  Dado un "MEMO" igual registrado hace 8 días
  Cuando "reg.ana" registra el mismo "MEMO"
  Entonces no ve ninguna advertencia de duplicado
```

### CA-RADM-13 · Nueva versión del PDF

**Issue:** #19 · **Verifica:** BR-06, BR-50

```gherkin
Escenario: Un PDF nuevo se agrega como versión y no reemplaza al anterior
  Dado un documento en estado REGISTRADO con el adjunto versión 1
  Cuando "reg.ana" adjunta un nuevo PDF
  Entonces el documento tiene los adjuntos versión 1 y versión 2, cada uno con su SHA-256
  Y la versión 1 se sigue pudiendo descargar
```

### CA-RADM-14 · Edición de datos según el estado

**Issue:** #19 · **Verifica:** BR-12, BR-52, BR-70

```gherkin
Escenario: Editar un documento REGISTRADO deja antes y después en la bitácora
  Dado un "MEMO" en estado REGISTRADO a cargo de "reg.ana" con asunto "Revisión de contrato"
  Cuando "reg.ana" cambia el asunto a "Revisión de contrato de arriendo"
  Entonces el documento muestra el nuevo asunto y actualizado_por es "reg.ana"
  Y la bitácora tiene un evento con asunto "Revisión de contrato" en "antes" y "Revisión de contrato de arriendo" en "despues"

Escenario: No se edita un documento en trámite
  Dado un "MEMO" en estado EN_TRAMITE
  Cuando "reg.ana" intenta cambiar su asunto
  Entonces la API responde 409

Escenario: No se cambia el tipo ni la categoría después de iniciado el trámite
  Dado un "MEMO" en estado EN_TRAMITE
  Cuando "adm.carlos" intenta cambiar su tipo a "OFI"
  Entonces la API responde 409
  Y ningún documento puede cambiar su categoría en ningún estado
```

---

## 9. Registro de documento de valor (#20)

### CA-RVAL-01 · Registro de una orden de compra

**Issue:** #20 · **Verifica:** BR-01, BR-02, BR-04, BR-14, BR-16, BR-17, BR-32

```gherkin
Escenario: Registrar una orden de compra
  Dado que el último número de 2026 es "SGD-2026-000081", asignado a un documento administrativo
  Cuando "reg.ana", desde el menú "De valor", registra una "OC" de subtipo "BIENES", monto 1500.00, moneda "USD", proveedor/acreedor "Papelera Central S.A.", descripción "Resmas de papel" y centro_costo "CC-10"
  Entonces el documento recibe el número "SGD-2026-000082"
  Y queda en estado REGISTRADO con categoría VALOR
  Y remitente, destinatario y asunto quedan nulos
```

### CA-RVAL-02 · Campos obligatorios del documento de valor

**Issue:** #20 · **Verifica:** BR-14

```gherkin
Esquema del escenario: Ningún documento de valor queda sin sus datos base
  Cuando "reg.ana" registra una "OC" con todos los datos válidos excepto "<campo>" vacío
  Entonces la API responde 422 indicando el campo "<campo>"
  Y no se crea el documento

  Ejemplos:
    | campo                |
    | tipo                 |
    | subtipo              |
    | monto                |
    | moneda               |
    | proveedor/acreedor   |
    | descripción          |
```

### CA-RVAL-03 · Menú separado: sin campos administrativos

**Issue:** #20 · **Verifica:** BR-10, BR-14

```gherkin
Escenario: El formulario de valor tiene sus propios campos
  Cuando "reg.ana" abre el registro del menú "De valor"
  Entonces el formulario muestra tipo, subtipo, monto, moneda, proveedor/acreedor, descripción, los campos adicionales del tipo y el PDF opcional
  Y no muestra de, para ni asunto
  Y la lista de tipos ofrece "OC" y "CONT", pero no "MEMO" ni "OFI"

Escenario: La API rechaza un tipo administrativo en el registro de valor
  Cuando "reg.ana" envía a la API de registro de valor un documento de tipo "MEMO"
  Entonces la API responde 422
```

### CA-RVAL-04 · Subtipo que no pertenece al tipo

**Issue:** #20 · **Verifica:** BR-15

```gherkin
Escenario: El subtipo debe pertenecer al tipo elegido
  Cuando "reg.ana" registra una "OC" con el subtipo "ARRENDAMIENTO", que pertenece a "CONT"
  Entonces la API responde 422 con el error "El subtipo no pertenece al tipo"
  Y no se crea el documento

Escenario: El formulario solo ofrece los subtipos del tipo elegido
  Cuando "reg.ana" elige el tipo "OC" en el formulario
  Entonces la lista de subtipos ofrece "BIENES" y "SERVICIOS", pero no "ARRENDAMIENTO"
```

### CA-RVAL-05 · Subtipo inactivo

**Issue:** #20 · **Verifica:** BR-15, BR-23

```gherkin
Escenario: No se registra con un subtipo inactivo
  Dado el subtipo "SERVICIOS" desactivado
  Cuando "reg.ana" envía a la API una "OC" con subtipo "SERVICIOS"
  Entonces la API responde 422 con el error "El subtipo no está activo"
```

### CA-RVAL-06 · Monto inválido

**Issue:** #20 · **Verifica:** BR-16

```gherkin
Esquema del escenario: El monto es mayor que 0 y tiene como máximo 2 decimales
  Cuando "reg.ana" registra una "OC" válida con monto <monto>
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | monto    | resultado                                         |
    | 0        | rechazado: "El monto debe ser mayor que 0"        |
    | -10.00   | rechazado: "El monto debe ser mayor que 0"        |
    | 10.555   | rechazado: "El monto admite como máximo 2 decimales" |
    | 0.01     | aceptado                                          |
    | 25000.50 | aceptado                                          |
```

### CA-RVAL-07 · Moneda fuera del catálogo

**Issue:** #20 · **Verifica:** BR-16

```gherkin
Escenario: La moneda debe existir en el catálogo
  Cuando "reg.ana" registra una "OC" válida con moneda "XYZ"
  Entonces la API responde 422 con el error "Moneda no válida"
```

### CA-RVAL-08 · Proveedor/acreedor inexistente

**Issue:** #20 · **Verifica:** BR-17, BR-60, BR-61

```gherkin
Escenario: Crear el tercero desde el registro con permiso
  Dado que "reg.ana" tiene permiso para crear terceros
  Y no existe un tercero con identificación "RUC-400"
  Cuando "reg.ana" crea, desde el formulario de registro, el tercero "Imprenta Sur" con identificación "RUC-400"
  Entonces el tercero queda seleccionado como proveedor/acreedor del documento

Escenario: Sin permiso no se crea el tercero
  Dado que "reg.ana" no tiene permiso para crear terceros
  Cuando abre el registro de una "OC"
  Entonces no ve la opción "Crear tercero"
  Y una llamada directa a la API para crear el tercero responde 403
```

### CA-RVAL-09 · Advertencia de posible duplicado en valor

**Issue:** #20 · **Verifica:** BR-07

```gherkin
Escenario: Misma orden de compra registrada dos veces en la semana
  Dado una "OC" registrada hace 2 días con proveedor/acreedor "Papelera Central S.A." y monto 1500.00 USD
  Cuando "reg.ana" registra otra "OC" con el mismo proveedor/acreedor y el mismo monto
  Entonces ve la advertencia "Posible duplicado" y puede confirmar el registro
```

---

## 10. Configuración de flujos (#21)

### CA-FLU-01 · Configurar un flujo con etapas en orden

**Issue:** #21 · **Verifica:** BR-30, BR-63

```gherkin
Escenario: El administrador define el flujo de un tipo
  Dado el tipo "OFI" sin flujo
  Cuando "adm.carlos" configura para "OFI" la etapa 1 "Revisión" (LEG, REVISOR, 3 días hábiles, comentario requerido) y la etapa 2 "Aprobación" (LEG, APROBADOR, 2 días hábiles, adjunto requerido)
  Entonces "OFI" tiene un flujo vigente versión 1 con 2 etapas ordenadas
  Y la bitácora tiene el evento de configuración del flujo
```

### CA-FLU-02 · Etapa incompleta

**Issue:** #21 · **Verifica:** BR-30

```gherkin
Esquema del escenario: Toda etapa indica área, rol responsable y plazo
  Cuando "adm.carlos" guarda una etapa sin "<dato>"
  Entonces la API responde 422 indicando "<dato>"

  Ejemplos:
    | dato             |
    | área             |
    | rol responsable  |
    | plazo            |
```

### CA-FLU-03 · Versionado del flujo

**Issue:** #21 · **Verifica:** BR-30, BR-31

```gherkin
Escenario: Modificar un flujo crea una versión nueva y no afecta a los documentos en trámite
  Dado el documento "SGD-2026-000100" de tipo "MEMO" en trámite con el flujo versión 1
  Cuando "adm.carlos" agrega al flujo de "MEMO" una etapa 3 "Visto bueno de Dirección"
  Entonces "MEMO" tiene el flujo versión 2 como único vigente y la versión 1 deja de estar vigente
  Y "SGD-2026-000100" termina su trámite con las 2 etapas de la versión 1
  Y un "MEMO" enviado a trámite después del cambio recorre las 3 etapas de la versión 2
```

### CA-FLU-04 · Configurar un umbral de monto

**Issue:** #21 · **Verifica:** BR-38, BR-63

```gherkin
Escenario: El administrador define la etapa adicional por monto
  Cuando "adm.carlos" configura en el flujo de "OC" un umbral de 10000.00 en moneda base con la etapa adicional "Aprobación de Gerencia" (GER, APROBADOR, 2 días hábiles)
  Entonces existe un umbral_monto con monto_desde 10000.00 asociado a una etapa con es_adicional = true
  Y la bitácora tiene el evento de configuración
```

### CA-FLU-05 · Tipo sin flujo vigente

**Issue:** #21 · **Verifica:** BR-30, BR-32

```gherkin
Escenario: No se envía a trámite un documento cuyo tipo no tiene flujo
  Dado el tipo "CIRC" sin flujo vigente y un documento "CIRC" en estado REGISTRADO
  Cuando "reg.ana" intenta enviarlo a trámite
  Entonces la API responde 409 con el error "El tipo no tiene un flujo vigente"
  Y el documento sigue en REGISTRADO
```

---

## 11. Motor de tramitación (#22)

### CA-TRA-01 · Enviar a trámite

**Issue:** #22 · **Verifica:** BR-32, BR-39, BR-47

```gherkin
Escenario: Un documento registrado entra en la etapa 1
  Dado un "MEMO" en estado REGISTRADO
  Cuando "reg.ana" lo envía a trámite
  Entonces el documento pasa a EN_TRAMITE en la etapa 1 "Revisión" con flujo_id de la versión vigente
  Y existe un movimiento ENVIAR con estado_anterior REGISTRADO y estado_nuevo EN_TRAMITE
  Y el documento aparece en la bandeja "Administrativos" de "rev.luis"
```

### CA-TRA-02 · Aprobar una etapa intermedia

**Issue:** #22 · **Verifica:** BR-33, BR-36, BR-39

```gherkin
Escenario: Aprobar pasa el documento a la etapa siguiente
  Dado un "MEMO" en la etapa 1 "Revisión"
  Cuando "rev.luis" lo aprueba
  Entonces el documento pasa a la etapa 2 "Aprobación" y sigue EN_TRAMITE
  Y existe un movimiento APROBAR de "rev.luis" en la etapa 1 con su fecha y hora
  Y el documento sale de la bandeja de "rev.luis" y entra en la de "apr.marta"
```

### CA-TRA-03 · Aprobar la última etapa

**Issue:** #22 · **Verifica:** BR-33

```gherkin
Escenario: Aprobar la última etapa finaliza el trámite
  Dado un "MEMO" en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo aprueba con el comentario "Conforme"
  Entonces el documento pasa a FINALIZADO y ya no tiene etapa actual
```

### CA-TRA-04 · Aprobar sin cumplir las validaciones de la etapa

**Issue:** #22 · **Verifica:** BR-33

```gherkin
Esquema del escenario: No se aprueba sin cumplir las validaciones
  Dado un documento de tipo "<tipo>" en la etapa "<etapa>"
  Y <situacion>
  Cuando el responsable intenta aprobarlo
  Entonces la API responde 422 con el error "<error>"
  Y el documento sigue en la etapa "<etapa>"
  Y no se crea ningún movimiento APROBAR

  Ejemplos:
    | tipo | etapa      | situacion                                  | error                                  |
    | MEMO | Aprobación | el comentario está vacío                   | La etapa exige un comentario           |
    | OC   | Revisión   | el documento no tiene ningún PDF adjunto   | La etapa exige un adjunto              |
    | OC   | Aprobación | el campo centro_costo está vacío           | Falta el campo requerido centro_costo  |
```

### CA-TRA-05 · Rechazar con motivo

**Issue:** #22 · **Verifica:** BR-34, BR-39, BR-40

```gherkin
Escenario: Rechazar cierra el trámite
  Dado un "MEMO" en la etapa 1
  Cuando "rev.luis" lo rechaza con el motivo "No corresponde al área"
  Entonces el documento pasa a RECHAZADO
  Y existe un movimiento RECHAZAR con el comentario "No corresponde al área"
  Y ninguna acción de tramitación posterior es posible (409)
```

### CA-TRA-06 · Rechazar sin motivo

**Issue:** #22 · **Verifica:** BR-34

```gherkin
Escenario: El rechazo exige motivo
  Dado un "MEMO" en la etapa 1
  Cuando "rev.luis" intenta rechazarlo sin motivo
  Entonces la API responde 422 con el error "El rechazo exige un motivo"
  Y el documento sigue EN_TRAMITE
```

### CA-TRA-07 · Devolver con observación

**Issue:** #22 · **Verifica:** BR-35, BR-39, BR-47

```gherkin
Escenario: Devolver lleva el documento a una etapa anterior
  Dado un "MEMO" en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo devuelve a la etapa 1 con la observación "Falta el anexo B"
  Entonces el documento queda en la etapa 1 con estado DEVUELTO
  Y existe un movimiento DEVOLVER con etapa_destino_id de la etapa 1 y el comentario "Falta el anexo B"
  Y "rev.luis" recibe una notificación de tipo DEVUELTO
```

### CA-TRA-08 · Devolver sin observación

**Issue:** #22 · **Verifica:** BR-35

```gherkin
Escenario: La devolución exige observación
  Dado un "MEMO" en la etapa 2
  Cuando "apr.marta" intenta devolverlo a la etapa 1 sin observación
  Entonces la API responde 422 con el error "La devolución exige una observación"
  Y el documento sigue EN_TRAMITE en la etapa 2
```

### CA-TRA-09 · Devolver a una etapa que no es anterior

**Issue:** #22 · **Verifica:** BR-35

```gherkin
Escenario: El destino de la devolución debe ser una etapa anterior
  Dado un documento de un flujo de 3 etapas en la etapa 2
  Cuando su responsable intenta devolverlo a la etapa 2 o a la etapa 3
  Entonces la API responde 422 con el error "Debe elegir una etapa anterior"
```

### CA-TRA-10 · Reenviar un documento devuelto

**Issue:** #22 · **Verifica:** BR-35, BR-52

```gherkin
Escenario: El responsable corrige y reenvía
  Dado un "MEMO" DEVUELTO en la etapa 1 a cargo de "rev.luis"
  Cuando "rev.luis" edita la descripción y lo reenvía
  Entonces el documento vuelve a EN_TRAMITE en la etapa 1
  Y existe un movimiento REENVIAR
  Y la bitácora tiene la edición con la descripción antes y después
```

### CA-TRA-11 · Usuario no autorizado para la etapa

**Issue:** #22 · **Verifica:** BR-36, BR-60, BR-61

```gherkin
Esquema del escenario: Solo actúa quien tiene el rol, el área y el permiso de la etapa
  Dado un "MEMO" en la etapa 1 "Revisión" (LEG, REVISOR)
  Cuando "<usuario>" intenta aprobarlo
  Entonces la API responde 403
  Y el documento no cambia

  Ejemplos:
    | usuario    | motivo                                                       |
    | rev.pedro  | tiene el rol REVISOR pero pertenece al área FIN              |
    | apr.marta  | pertenece a LEG pero no tiene el rol REVISOR                 |
    | rev.luis   | es REVISOR de LEG, pero en este ejemplo se revocó TRAMITACION · APROBAR · MEMO del rol REVISOR |
```

### CA-TRA-12 · Segregación de funciones en etapas consecutivas

**Issue:** #22 · **Verifica:** BR-37

```gherkin
Escenario: Un usuario no aprueba dos etapas consecutivas del mismo documento
  Dado una "OC" de 2000.00 USD registrada por "reg.ana"
  Y "multi.raul" aprobó la etapa 1 "Revisión"
  Cuando "multi.raul" intenta aprobar la etapa 2 "Aprobación"
  Entonces la API responde 403 con el error "Segregación de funciones: aprobó la etapa anterior"
  Pero "apr.jorge" sí puede aprobar la etapa 2
```

### CA-TRA-13 · El registrador no aprueba su documento de valor

**Issue:** #22 · **Verifica:** BR-37

```gherkin
Escenario: Quien registró un documento de valor no lo aprueba
  Dado que "apr.jorge" también tiene el rol REGISTRADOR y registró una "OC"
  Y la "OC" está en la etapa 2 "Aprobación"
  Cuando "apr.jorge" intenta aprobarla
  Entonces la API responde 403 con el error "Segregación de funciones: registró el documento"
```

### CA-TRA-14 · Umbral de monto que agrega una etapa

**Issue:** #22 · **Verifica:** BR-38

```gherkin
Esquema del escenario: La etapa adicional se agrega según el monto en moneda base
  Dado una "OC" de <monto> <moneda> en trámite
  Cuando "apr.jorge" aprueba la etapa 2 "Aprobación"
  Entonces el documento <resultado>

  Ejemplos:
    | monto    | moneda | resultado                                                       |
    | 15000.00 | USD    | pasa a la etapa adicional "Aprobación de Gerencia" (GER)         |
    | 9000.00  | USD    | pasa a FINALIZADO                                                |
    | 10000.00 | EUR    | pasa a la etapa adicional, porque equivale a 11000.00 USD        |
    | 9000.00  | EUR    | pasa a FINALIZADO, porque equivale a 9900.00 USD                 |
    | 10000.00 | USD    | pasa a FINALIZADO, porque no supera el umbral (ver punto abierto I-03) |
```

### CA-TRA-15 · Bandejas separadas por categoría

**Issue:** #22 · **Verifica:** BR-10

```gherkin
Escenario: Cada categoría tiene su bandeja
  Dado que "multi.raul" tiene pendientes un "MEMO" y una "OC"
  Cuando abre la bandeja del menú "De valor"
  Entonces ve solo la "OC"
  Cuando abre la bandeja del menú "Administrativos"
  Entonces ve solo el "MEMO"
```

### CA-TRA-16 · Movimientos inmutables

**Issue:** #22 · **Verifica:** BR-39, BR-50

```gherkin
Escenario: Los movimientos no se editan ni se borran
  Dado un documento con movimientos
  Cuando "adm.carlos" intenta editar o eliminar un movimiento por la API
  Entonces no existe una ruta para hacerlo y la API responde 404 o 405
  Y los movimientos del documento no cambian
```

### CA-TRA-17 · Archivar y estados terminales

**Issue:** #22 · **Verifica:** BR-40

```gherkin
Escenario: Un documento finalizado se archiva
  Dado un "MEMO" FINALIZADO
  Cuando "apr.marta" lo archiva
  Entonces el documento pasa a ARCHIVADO y existe un movimiento ARCHIVAR

Esquema del escenario: No hay acciones sobre estados terminales
  Dado un documento en estado <estado>
  Cuando se intenta <accion>
  Entonces la API responde 409 y el estado no cambia

  Ejemplos:
    | estado     | accion                 |
    | ARCHIVADO  | aprobar                |
    | RECHAZADO  | reenviar               |
    | ANULADO    | enviar a trámite       |
    | EN_TRAMITE | archivar               |
```

---

## 12. Seguimiento y semáforo (#23)

### CA-SEG-01 · Ver el estado sin preguntar

**Issue:** #23 · **Verifica:** BR-45, BR-62

```gherkin
Escenario: Seguimiento de un documento en trámite
  Dado un "MEMO" que entró en la etapa 2 "Aprobación" el "2026-12-01 09:00"
  Y el reloj del servidor marca "2026-12-03 09:00"
  Cuando "con.rosa", con permiso de seguimiento sobre "MEMO", consulta el documento
  Entonces ve el estado EN_TRAMITE, la etapa "Aprobación", el área LEG y el responsable "APROBADOR de LEG"
  Y ve que lleva 2 días hábiles en la etapa
```

### CA-SEG-02 · Plazo en días hábiles

**Issue:** #23 · **Verifica:** BR-45

```gherkin
Escenario: El vencimiento excluye fines de semana y feriados
  Dado que un "MEMO" entra en la etapa 2 (plazo 4 días hábiles) el viernes "2026-12-04 10:00"
  Y "2026-12-08" es feriado
  Cuando se calcula el vencimiento de la etapa
  Entonces etapa_vence_en es el viernes "2026-12-11 10:00"
  Y el sábado "2026-12-05", el domingo "2026-12-06" y el martes "2026-12-08" no se cuentan
```

### CA-SEG-03 · Transición de en tiempo a por vencer

**Issue:** #23 · **Verifica:** BR-46, BR-47

```gherkin
Escenario: El semáforo pasa a por vencer al 75 % del plazo y avisa al responsable
  Dado un "MEMO" que entró en la etapa 2 (plazo 4 días hábiles) el lunes "2026-12-14 09:00"
  Y el umbral de aviso es 75 %
  Y el reloj marca "2026-12-16 18:00"
  Cuando se ejecuta el job del semáforo
  Entonces el semáforo es "en tiempo"
  Cuando el reloj marca "2026-12-17 09:00" y se ejecuta el job del semáforo
  Entonces el semáforo es "por vencer"
  Y "apr.marta" recibe una notificación POR_VENCER antes de "2026-12-18 09:00", fecha de vencimiento
  Y una segunda ejecución del job no duplica la notificación
```

### CA-SEG-04 · Transición de por vencer a vencido

**Issue:** #23 · **Verifica:** BR-46, BR-47

```gherkin
Escenario: El semáforo pasa a vencido y avisa a la jefatura del área
  Dado el "MEMO" del escenario CA-SEG-03 con semáforo "por vencer"
  Cuando el reloj marca "2026-12-18 09:01" y se ejecuta el job del semáforo
  Entonces el semáforo es "vencido"
  Y la jefatura del área LEG ("apr.marta") recibe una notificación VENCIDO
  Cuando "apr.marta" aprueba después del vencimiento
  Entonces el movimiento APROBAR tiene vencido = true
```

### CA-SEG-05 · Umbral de aviso configurable

**Issue:** #23 · **Verifica:** BR-46

```gherkin
Escenario: Con un umbral del 50 % el aviso llega antes
  Dado el umbral de aviso configurado en 50 %
  Y un documento con 4 días hábiles de plazo que lleva 2 días hábiles en la etapa
  Cuando se ejecuta el job del semáforo
  Entonces el semáforo es "por vencer"
```

### CA-SEG-06 · Aviso al entrar en la bandeja

**Issue:** #23 · **Verifica:** BR-47

```gherkin
Escenario: El responsable es avisado cuando le llega un documento
  Cuando un "MEMO" entra en la etapa 1 "Revisión"
  Entonces los usuarios con rol REVISOR del área LEG reciben una notificación ASIGNADO
  Y el semáforo del documento es "en tiempo"
```

### CA-SEG-07 · La devolución reinicia el plazo

**Issue:** #23 · **Verifica:** BR-48

```gherkin
Escenario: El plazo de la etapa de destino vuelve a empezar
  Dado un "MEMO" que estuvo en la etapa 1 con semáforo "vencido" y luego avanzó a la etapa 2
  Cuando "apr.marta" lo devuelve a la etapa 1 el "2026-12-14 09:00"
  Entonces etapa_ingreso_en es "2026-12-14 09:00"
  Y etapa_vence_en es "2026-12-16 09:00" (2 días hábiles)
  Y el semáforo es "en tiempo"
```

---

## 13. Consulta de expedientes (#24)

### CA-EXP-01 · Expediente completo en una sola búsqueda

**Issue:** #24 · **Verifica:** BR-39, BR-62

```gherkin
Escenario: Buscar por número muestra el expediente y la línea de tiempo
  Dado el expediente "EXP-2026-007" con el documento principal "SGD-2026-000120" y la respuesta "SGD-2026-000131"
  Cuando "con.rosa" busca "SGD-2026-000120"
  Entonces ve el documento, su expediente "EXP-2026-007" y el documento asociado "SGD-2026-000131" con su relación
  Y ve la línea de tiempo con todos los movimientos en orden cronológico, con usuario, acción, etapa y comentario
```

### CA-EXP-02 · Búsqueda por filtros

**Issue:** #24 · **Verifica:** BR-10, BR-62

```gherkin
Esquema del escenario: Buscar por cada criterio
  Dado documentos sembrados con datos conocidos
  Cuando "con.rosa" busca en el menú "<menu>" por <criterio> = "<valor>"
  Entonces los resultados son exactamente los documentos sembrados que cumplen el criterio y que su rol puede ver

  Ejemplos:
    | menu            | criterio              | valor                        |
    | Administrativos | tipo                  | MEMO                         |
    | Administrativos | área de la etapa      | LEG                          |
    | Administrativos | estado                | DEVUELTO                     |
    | Administrativos | rango de fechas       | 2026-11-01 a 2026-11-30      |
    | Administrativos | remitente             | Dirección General            |
    | Administrativos | asunto (texto)        | contrato                     |
    | De valor        | proveedor/acreedor    | Papelera Central S.A.        |
```

### CA-EXP-03 · Documento confidencial

**Issue:** #24 · **Verifica:** BR-62

```gherkin
Esquema del escenario: Solo los participantes, auditores y administradores ven un documento confidencial
  Dado un "MEMO" confidencial en trámite, registrado por "reg.ana" y revisado por "rev.luis"
  Y todos los usuarios del ejemplo tienen permiso de consulta sobre "MEMO"
  Cuando "<usuario>" lo busca por su número
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario    | resultado                     |
    | reg.ana    | lo ve (participa en el flujo) |
    | rev.luis   | lo ve (participa en el flujo) |
    | aud.ines   | lo ve (auditor)               |
    | adm.carlos | lo ve (administrador)         |
    | con.rosa   | no lo ve (404)                |

Escenario: Un documento confidencial no aparece en los listados de quien no participa
  Cuando "con.rosa" busca por asunto un texto que coincide con el "MEMO" confidencial
  Entonces el documento no aparece en los resultados ni en el total
```

### CA-EXP-04 · Documento anulado en la consulta

**Issue:** #24 · **Verifica:** BR-50, BR-51

```gherkin
Escenario: Un documento anulado sigue apareciendo con su marca
  Dado el documento "SGD-2026-000140" ANULADO con motivo "Registrado por error"
  Cuando "con.rosa" lo busca por número
  Entonces lo encuentra con el estado ANULADO y el motivo "Registrado por error"
```

---

## 14. Bitácora con verificación de integridad (#25)

### CA-BIT-01 · Evento en la misma transacción

**Issue:** #25 · **Verifica:** BR-70

```gherkin
Escenario: Cada acción deja un evento completo
  Cuando "rev.luis" aprueba un "MEMO" en la etapa 1
  Entonces la bitácora tiene un evento con usuario "rev.luis", acción, ocurrido_en, entidad "documento", entidad_id, documento_id, ip, y los valores antes y después

Escenario: Si la acción falla, no queda ni el cambio ni el evento
  Dado que la inserción en la bitácora falla por un error simulado
  Cuando "rev.luis" aprueba un "MEMO"
  Entonces la API responde 500
  Y el documento sigue en la etapa 1 y no existe el movimiento APROBAR
```

### CA-BIT-02 · Solo inserción

**Issue:** #25 · **Verifica:** BR-71

```gherkin
Escenario: Nadie puede editar ni borrar la bitácora desde el sistema
  Cuando "adm.carlos" intenta editar o borrar un evento de la bitácora por la API
  Entonces no existe una ruta para hacerlo y la API responde 404 o 405

Escenario: La base de datos impide modificar la bitácora con el usuario de la aplicación
  Cuando se ejecuta "UPDATE bitacora SET despues = '{}' WHERE id = 1" con el usuario de la aplicación
  Entonces PostgreSQL rechaza la operación
```

### CA-BIT-03 · Cadena de hash

**Issue:** #25 · **Verifica:** BR-72

```gherkin
Escenario: Cada evento encadena el hash anterior
  Dado una bitácora vacía
  Cuando se registran 3 eventos
  Entonces el evento 1 tiene hash_anterior igual a 64 ceros
  Y el hash de cada evento es SHA-256(hash_anterior ‖ JSON canónico del evento)
  Y el hash_anterior de los eventos 2 y 3 es el hash del evento previo

Escenario: La cadena se mantiene con escrituras concurrentes
  Cuando 50 acciones de distintos usuarios se ejecutan en paralelo
  Entonces no hay dos eventos con el mismo hash_anterior
  Y la verificación de integridad resulta íntegra
```

### CA-BIT-04 · Verificación de una bitácora íntegra

**Issue:** #25 · **Verifica:** BR-73

```gherkin
Escenario: El auditor verifica la bitácora sin alteraciones
  Dado una bitácora de 500 eventos sin alterar y PDF sin alterar
  Cuando "aud.ines" ejecuta la verificación de integridad
  Entonces el resultado es "Íntegra"
  Y informa la cantidad de eventos y de PDF verificados
```

### CA-BIT-05 · Bitácora alterada directamente en la base de datos

**Issue:** #25 · **Verifica:** BR-72, BR-73

```gherkin
Escenario: Una modificación hecha en la BD se detecta
  Dado una bitácora de 500 eventos íntegra
  Y un superusuario de PostgreSQL desactiva el trigger de protección
  Y cambia en el evento 237 el valor de "despues" de {"estado": "RECHAZADO"} a {"estado": "FINALIZADO"}
  Cuando "aud.ines" ejecuta la verificación de integridad
  Entonces el resultado es "Alterada"
  Y reporta el evento 237 como el primer evento cuyo hash no coincide

Escenario: La eliminación de un evento intermedio se detecta
  Dado una bitácora de 500 eventos íntegra
  Y un superusuario de PostgreSQL elimina el evento 300
  Cuando "aud.ines" ejecuta la verificación de integridad
  Entonces el resultado es "Alterada"
  Y reporta el evento 301 como el primer evento cuyo hash no coincide
```

### CA-BIT-06 · PDF alterado

**Issue:** #25 · **Verifica:** BR-06, BR-73

```gherkin
Escenario: Un PDF modificado en el volumen se detecta
  Dado el documento "SGD-2026-000082" con el adjunto versión 1
  Y alguien reemplaza el archivo en el volumen "pdfs" por otro PDF
  Cuando "aud.ines" ejecuta la verificación de integridad
  Entonces el resultado informa el adjunto versión 1 de "SGD-2026-000082" con "SHA-256 no coincide"
```

### CA-BIT-07 · La verificación exige permiso

**Issue:** #25 · **Verifica:** BR-60, BR-61

```gherkin
Escenario: Un usuario sin permiso de auditoría no verifica
  Cuando "reg.ana" intenta ejecutar la verificación de integridad
  Entonces la API responde 403
```

---

## 15. Consulta y exportación CSV de la bitácora (#26)

### CA-AUD-01 · Consulta con filtros

**Issue:** #26 · **Verifica:** BR-74

```gherkin
Esquema del escenario: El auditor filtra la bitácora
  Dado una bitácora sembrada con eventos conocidos
  Cuando "aud.ines" filtra por <filtro> = "<valor>"
  Entonces ve exactamente los eventos sembrados que cumplen el filtro, paginados y ordenados por id

  Ejemplos:
    | filtro          | valor                      |
    | usuario         | apr.marta                  |
    | entidad         | campo_definicion           |
    | documento       | SGD-2026-000082            |
    | acción          | documento.anular           |
    | rango de fechas | 2026-12-01 a 2026-12-05    |
```

### CA-AUD-02 · Exportación a CSV

**Issue:** #26 · **Verifica:** BR-70, BR-74

```gherkin
Escenario: Exportar a CSV lo filtrado y dejar constancia
  Dado que "aud.ines" filtró la bitácora por documento "SGD-2026-000082" y obtuvo 7 eventos
  Cuando exporta el resultado a CSV
  Entonces descarga un archivo CSV en UTF-8 con una fila de encabezados y 7 filas
  Y las columnas incluyen id, ocurrido_en, usuario, accion, entidad, entidad_id, documento, antes, despues y hash
  Y los valores de cada fila coinciden con los de la consulta
  Y la bitácora tiene un nuevo evento de exportación de "aud.ines" con los filtros usados
```

### CA-AUD-03 · Exportación sin permiso

**Issue:** #26 · **Verifica:** BR-61, BR-74

```gherkin
Escenario: Sin el permiso AUDITORIA · EXPORTAR no se exporta
  Dado el usuario "ger.elena" con "AUDITORIA · VER" pero sin "AUDITORIA · EXPORTAR"
  Cuando intenta exportar la bitácora a CSV
  Entonces no ve el botón de exportar
  Y una llamada directa a la API responde 403
```

---

## 16. Anulación (#27)

### CA-ANU-01 · Anular con motivo

**Issue:** #27 · **Verifica:** BR-03, BR-39, BR-51, BR-70

```gherkin
Escenario: Un documento anulado conserva su número y su historia
  Dado el "MEMO" "SGD-2026-000140" en estado REGISTRADO
  Y "reg.ana" tiene el permiso "REGISTRO · ANULAR · ADMINISTRATIVO"
  Cuando "reg.ana" lo anula con el motivo "Registrado por error"
  Entonces el documento pasa a ANULADO con motivo_anulacion "Registrado por error"
  Y conserva el número "SGD-2026-000140"
  Y existe un movimiento ANULAR con el comentario "Registrado por error"
  Y la bitácora tiene un evento "documento.anular" con el estado antes y después
```

### CA-ANU-02 · Anulación sin motivo

**Issue:** #27 · **Verifica:** BR-51

```gherkin
Escenario: La anulación exige un motivo
  Cuando "reg.ana" intenta anular un "MEMO" sin motivo
  Entonces la API responde 422 con el error "La anulación exige un motivo"
  Y el documento no cambia de estado
```

### CA-ANU-03 · Anulación sin permiso

**Issue:** #27 · **Verifica:** BR-51, BR-61

```gherkin
Escenario: Sin permiso específico no se anula
  Dado que "rev.luis" no tiene ningún permiso de anulación
  Cuando intenta anular un "MEMO" con motivo
  Entonces la API responde 403
```

### CA-ANU-04 · Anulación de documentos de valor

**Issue:** #27 · **Verifica:** BR-51

```gherkin
Esquema del escenario: Solo un aprobador o un administrador anula documentos de valor
  Dado una "OC" en estado EN_TRAMITE
  Y "<usuario>" tiene el permiso de anulación con alcance VALOR
  Cuando "<usuario>" la anula con el motivo "Compra cancelada"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario    | resultado                 |
    | apr.jorge  | ANULADO                   |
    | adm.carlos | ANULADO                   |
    | reg.ana    | rechazado (403)           |
```

### CA-ANU-05 · El número anulado no se reutiliza

**Issue:** #27 · **Verifica:** BR-02, BR-03

```gherkin
Escenario: Anular no libera el número
  Dado que el último número de 2026 es "SGD-2026-000140" y ese documento se anula
  Cuando "reg.ana" registra un documento nuevo
  Entonces recibe "SGD-2026-000141"
```

### CA-ANU-06 · Ningún documento se borra

**Issue:** #27 · **Verifica:** BR-50

```gherkin
Escenario: No existe borrado físico
  Cuando "adm.carlos" envía "DELETE /api/v1/documentos/:id"
  Entonces la API responde 404 o 405
  Y la fila del documento, sus adjuntos y sus movimientos siguen en la base de datos
```

### CA-ANU-07 · No se anula un documento en estado terminal

**Issue:** #27 · **Verifica:** BR-40, BR-51

```gherkin
Esquema del escenario: Los estados terminales no se anulan
  Dado un documento en estado <estado>
  Cuando "adm.carlos" intenta anularlo con motivo
  Entonces la API responde 409

  Ejemplos:
    | estado    |
    | ARCHIVADO |
    | RECHAZADO |
    | ANULADO   |
```

---

## 17. Tablero SIG (#28)

Los escenarios del SIG usan este conjunto sembrado, registrado entre el `2026-11-02` y el `2026-11-27`. Todos los documentos se enviaron a trámite.

| Doc | Tipo | Estado final | Monto | Devuelto alguna vez | Duración total (días hábiles) |
| --- | --- | --- | --- | :-: | :-: |
| A1 | MEMO | FINALIZADO | — | no | 2 |
| A2 | MEMO | FINALIZADO | — | sí | 4 |
| A3 | MEMO | RECHAZADO | — | no | — |
| A4 | OFI | EN_TRAMITE | — | no | — |
| A5 | OFI | DEVUELTO | — | sí | — |
| A6 | OFI | FINALIZADO | — | no | 6 |
| V1 | OC | EN_TRAMITE | 1000.00 USD | no | — |
| V2 | OC | DEVUELTO | 2500.00 USD | sí | — |
| V3 | OC | EN_TRAMITE | 1000.00 EUR (= 1100.00 USD) | no | — |
| V4 | CONT | FINALIZADO | 5000.00 USD | no | 4 |

Entre los movimientos APROBAR sembrados hay 12, de los cuales 3 tienen `vencido = true`.

### CA-SIG-01 · Un indicador coincide con los datos sembrados

**Issue:** #28 · **Verifica:** BR-80, BR-81

```gherkin
Escenario: Los indicadores salen de lo registrado
  Dado el conjunto sembrado del SIG
  Cuando "ger.elena" abre el tablero SIG para el período "2026-11"
  Entonces ve los indicadores:
    | indicador                                | valor        |
    | Documentos registrados                   | 10           |
    | Documentos administrativos               | 6            |
    | Documentos de valor                      | 4            |
    | Tasa de devoluciones                     | 30 %         |
    | Tasa de rechazos                         | 10 %         |
    | Tiempo promedio de trámite (finalizados) | 4 días hábiles |
    | Cumplimiento de plazos                   | 75 %         |
    | Montos en trámite                        | 4600.00 USD  |
  Y cada cifra coincide con una consulta SQL independiente sobre documento y movimiento
```

### CA-SIG-02 · Documentos anulados

**Issue:** #28 · **Verifica:** BR-82

```gherkin
Escenario: Los anulados no alteran tiempos ni cumplimiento y tienen su propio contador
  Dado el conjunto sembrado del SIG
  Y se agregan dos "MEMO" ANULADOS en el período, uno de ellos con 20 días hábiles en trámite y un movimiento APROBAR vencido
  Cuando "ger.elena" abre el tablero SIG para el período "2026-11"
  Entonces el tiempo promedio de trámite sigue siendo 4 días hábiles
  Y el cumplimiento de plazos sigue siendo 75 %
  Y el contador "Documentos anulados" muestra 2
```

### CA-SIG-03 · Filtros del tablero

**Issue:** #28 · **Verifica:** BR-80, BR-81

```gherkin
Esquema del escenario: Los indicadores se recalculan con los filtros
  Dado el conjunto sembrado del SIG
  Cuando "ger.elena" filtra por <filtro> = "<valor>"
  Entonces "<indicador>" muestra "<esperado>"

  Ejemplos:
    | filtro    | valor          | indicador              | esperado     |
    | categoría | VALOR          | Documentos registrados | 4            |
    | tipo      | OC             | Montos en trámite      | 4600.00 USD  |
    | tipo      | CONT           | Montos en trámite      | 0.00 USD     |
    | período   | 2026-10        | Documentos registrados | 0            |
```

### CA-SIG-04 · Sin carga manual y acceso restringido

**Issue:** #28 · **Verifica:** BR-61, BR-80

```gherkin
Escenario: No hay forma de cargar cifras a mano
  Cuando cualquier usuario busca en la API una ruta para escribir valores de indicadores
  Entonces no existe ninguna; las rutas del SIG son solo de lectura

Escenario: Solo quien tiene SIG · VER ve el tablero
  Cuando "reg.ana", sin el permiso "SIG · VER", abre el tablero SIG
  Entonces no ve el menú SIG y la API responde 403
```

---

## Puntos abiertos

Los escenarios marcados abajo dependen de una decisión que las fuentes no cierran. Se deben resolver con un PR sobre [03-reglas-de-negocio.md](03-reglas-de-negocio.md) o [04-modelo-de-datos.md](04-modelo-de-datos.md) antes de implementar el issue correspondiente.

| ID | Punto | Escenarios afectados | Supuesto usado aquí |
| --- | --- | --- | --- |
| I-01 | BR-02 no dice en qué zona horaria se determina el año del registro, y el modelo guarda las fechas en UTC | CA-RADM-09 | Zona horaria de la organización |
| I-02 | BR-37 y BR-51 se apoyan en roles (`APROBADOR`, `ADMIN`) y no solo en permisos (BR-60) | CA-TRA-13, CA-ANU-04 | Se exigen ambos: el rol y el permiso |
| I-03 | BR-38 dice que el monto «**supera** el umbral» (>), pero la columna se llama `umbral_monto.monto_desde`, que sugiere ≥ | CA-TRA-14 | Mayor estricto (>), según BR-38 |
| I-04 | BR-38 no indica qué tipo de cambio usar ni qué pasa si no hay `tipo_cambio` para la fecha | CA-TRA-14 | El de la fecha del documento, como BR-81 |
| I-05 | No se define qué estados se pueden anular ni qué permiso exige archivar (`accion_permiso` no tiene `ARCHIVAR`) | CA-ANU-07, CA-TRA-17 | Se anula cualquier estado no terminal; archiva el aprobador de la última etapa |
| I-06 | «Montos en trámite» y las fórmulas de los indicadores no están definidas (se esperan en [08-indicadores-sig.md](08-indicadores-sig.md)) | CA-SIG-01 a CA-SIG-03 | En trámite = `EN_TRAMITE` + `DEVUELTO` |

## Matriz de trazabilidad BR → CA

Toda regla de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) tiene al menos un escenario. Los escenarios de soporte técnico CA-INF-01, CA-INF-04 y CA-AUT-01 no verifican una regla concreta.

| BR | Regla | Escenarios | Total |
| --- | --- | --- | :-: |
| BR-01 | Número único SGD-AAAA-NNNNNN | CA-RADM-01, CA-RADM-08, CA-RADM-09, CA-RVAL-01 | 4 |
| BR-02 | Correlativo global, sin huecos, reinicio anual | CA-INF-02, CA-RADM-08, CA-RADM-09, CA-RADM-10, CA-RVAL-01, CA-ANU-05 | 6 |
| BR-03 | Número inmutable | CA-RADM-10, CA-RADM-11, CA-ANU-01, CA-ANU-05 | 4 |
| BR-04 | Datos de auditoría | CA-RADM-01, CA-RVAL-01 | 2 |
| BR-05 | Registro con PDF o manual | CA-RADM-01, CA-RADM-02, CA-RADM-04 | 3 |
| BR-06 | PDF, tamaño máximo, SHA-256, versiones | CA-INF-03, CA-RADM-02, CA-RADM-03, CA-RADM-13, CA-BIT-06 | 5 |
| BR-07 | Advertencia de posible duplicado | CA-RADM-12, CA-RVAL-09 | 2 |
| BR-10 | Dos categorías en menús separados | CA-RBAC-02, CA-TIP-01, CA-TIP-02, CA-RADM-05, CA-RVAL-03, CA-TRA-15, CA-EXP-02 | 7 |
| BR-11 | Tipo en una sola categoría; catálogo abierto | CA-TIP-01, CA-TIP-02 | 2 |
| BR-12 | Categoría y tipo no cambian | CA-TIP-02, CA-RADM-14 | 2 |
| BR-13 | Campos base administrativos | CA-INF-02, CA-RADM-01, CA-RADM-04, CA-RADM-05 | 4 |
| BR-14 | Campos base de valor | CA-INF-02, CA-RVAL-01, CA-RVAL-02, CA-RVAL-03 | 4 |
| BR-15 | Subtipos solo en VALOR y del tipo elegido | CA-TIP-03, CA-RVAL-04, CA-RVAL-05 | 3 |
| BR-16 | Monto > 0, 2 decimales, moneda ISO 4217 | CA-INF-02, CA-RVAL-01, CA-RVAL-06, CA-RVAL-07 | 4 |
| BR-17 | Proveedor/acreedor del catálogo de terceros | CA-CAT-03, CA-CAT-04, CA-RVAL-01, CA-RVAL-08 | 4 |
| BR-18 | Campos adicionales por tipo | CA-TIP-01, CA-TIP-04, CA-RADM-06, CA-RADM-07 | 4 |
| BR-19 | Tipos de dato permitidos | CA-TIP-04, CA-TIP-05, CA-RADM-07 | 3 |
| BR-20 | Clave única, inmutable, distinta de campos base | CA-TIP-06, CA-TIP-07, CA-TIP-08 | 3 |
| BR-21 | Campo con datos solo se desactiva | CA-TIP-09 | 1 |
| BR-22 | Obligatoriedad nueva solo hacia adelante | CA-TIP-10 | 1 |
| BR-23 | Tipo o subtipo desactivado | CA-TIP-11, CA-RVAL-05 | 2 |
| BR-30 | Flujo vigente con etapas ordenadas | CA-FLU-01, CA-FLU-02, CA-FLU-03, CA-FLU-05 | 4 |
| BR-31 | Versionado del flujo | CA-FLU-03 | 1 |
| BR-32 | REGISTRADO → EN_TRAMITE | CA-RADM-01, CA-RVAL-01, CA-FLU-05, CA-TRA-01 | 4 |
| BR-33 | Aprobar con validaciones | CA-TRA-02, CA-TRA-03, CA-TRA-04 | 3 |
| BR-34 | Rechazar con motivo | CA-TRA-05, CA-TRA-06 | 2 |
| BR-35 | Devolver con observación a etapa anterior | CA-TRA-07, CA-TRA-08, CA-TRA-09, CA-TRA-10 | 4 |
| BR-36 | Rol, área y permiso de la etapa | CA-TRA-02, CA-TRA-11 | 2 |
| BR-37 | Segregación de funciones | CA-TRA-12, CA-TRA-13 | 2 |
| BR-38 | Umbral de monto agrega etapa | CA-FLU-04, CA-TRA-14 | 2 |
| BR-39 | Movimientos inmutables | CA-RADM-01, CA-TRA-01, CA-TRA-02, CA-TRA-05, CA-TRA-07, CA-TRA-16, CA-EXP-01, CA-ANU-01 | 8 |
| BR-40 | Archivado y estados terminales | CA-TRA-05, CA-TRA-17, CA-ANU-07 | 3 |
| BR-45 | Plazo en días hábiles | CA-SEG-01, CA-SEG-02 | 2 |
| BR-46 | Semáforo | CA-SEG-03, CA-SEG-04, CA-SEG-05 | 3 |
| BR-47 | Avisos | CA-TRA-01, CA-TRA-07, CA-SEG-03, CA-SEG-04, CA-SEG-06 | 5 |
| BR-48 | Devolución reinicia el plazo | CA-SEG-07 | 1 |
| BR-50 | Sin borrado físico | CA-INF-03, CA-CAT-05, CA-TIP-09, CA-RADM-13, CA-TRA-16, CA-EXP-04, CA-ANU-06 | 7 |
| BR-51 | Anulación con permiso y motivo | CA-EXP-04, CA-ANU-01, CA-ANU-02, CA-ANU-03, CA-ANU-04, CA-ANU-07 | 6 |
| BR-52 | Edición solo en REGISTRADO o DEVUELTO | CA-TIP-10, CA-RADM-14, CA-TRA-10 | 3 |
| BR-60 | Permiso módulo + acción + alcance | CA-RBAC-01, CA-RBAC-02, CA-RBAC-03, CA-RBAC-04, CA-CAT-02, CA-RVAL-08, CA-TRA-11, CA-BIT-07 | 8 |
| BR-61 | Denegado por defecto | CA-AUT-02, CA-AUT-03, CA-AUT-04, CA-AUT-05, CA-RBAC-02, CA-RBAC-05, CA-RVAL-08, CA-TRA-11, CA-BIT-07, CA-AUD-03, CA-ANU-03, CA-SIG-04 | 12 |
| BR-62 | Visibilidad y confidencialidad | CA-RBAC-03, CA-SEG-01, CA-EXP-01, CA-EXP-02, CA-EXP-03 | 5 |
| BR-63 | Cambios de configuración en la bitácora | CA-RBAC-01, CA-RBAC-05, CA-RBAC-06, CA-CAT-02, CA-TIP-01, CA-TIP-04, CA-TIP-09, CA-FLU-01, CA-FLU-04 | 9 |
| BR-70 | Registro en bitácora en la misma transacción | CA-RBAC-01, CA-RBAC-06, CA-CAT-01, CA-CAT-05, CA-RADM-01, CA-RADM-12, CA-RADM-14, CA-BIT-01, CA-AUD-02, CA-ANU-01 | 10 |
| BR-71 | Bitácora de solo inserción | CA-INF-02, CA-BIT-02 | 2 |
| BR-72 | Cadena de hash | CA-BIT-03, CA-BIT-05 | 2 |
| BR-73 | Verificación de integridad | CA-BIT-04, CA-BIT-05, CA-BIT-06 | 3 |
| BR-74 | Consulta y exportación CSV | CA-AUD-01, CA-AUD-02, CA-AUD-03 | 3 |
| BR-80 | Indicadores solo de datos registrados | CA-SIG-01, CA-SIG-03, CA-SIG-04 | 3 |
| BR-81 | Montos en moneda base | CA-SIG-01, CA-SIG-03 | 2 |
| BR-82 | Anulados fuera de tiempos y cumplimiento | CA-SIG-02 | 1 |

---

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial: criterios de aceptación por módulo (issues #14 a #28) y matriz de trazabilidad |
