---
title: "SGD — Criterios de aceptación"
version: "0.26"
date: 2026-12-14
---

# Criterios de aceptación

Este documento define los **criterios de aceptación** de cada módulo del MVP, en formato Gherkin (*Dado / Cuando / Entonces*). Cada escenario se identifica como `CA-<módulo>-nn`, indica el issue de implementación al que pertenece y las reglas (`BR-xx`) de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.3 que verifica. Los nombres de entidades, columnas y estados son los de [04-modelo-de-datos.md](04-modelo-de-datos.md) v0.3, y los resultados por módulo son los de la tabla 4.2 de [01-problema-outcome.md](01-problema-outcome.md).

Un issue se considera terminado cuando **todos** sus escenarios pasan como pruebas automatizadas (ver [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md)). La [matriz de trazabilidad](#matriz-de-trazabilidad-br--ca) del final muestra que toda regla vigente tiene al menos un escenario.

## 1. Convenciones

- Los bloques usan las palabras clave de Gherkin en español (`# language: es`): **Característica**, **Antecedentes**, **Escenario**, **Esquema del escenario**, **Ejemplos**, **Dado**, **Cuando**, **Entonces**, **Y**, **Pero**.
- Los códigos HTTP son orientativos (`401` sin sesión, `403` sin permiso, `404` no encontrado o no visible, `409` conflicto de estado, `422` error de validación). El contrato definitivo está en [05-api.md](05-api.md).
- Cuando un escenario dice «queda en la bitácora», se entiende un evento en `bitacora` con usuario, acción, entidad, `antes` y `despues`, insertado en la misma transacción (BR-70).
- La fecha y hora las da el **reloj del servidor** (puerto `Reloj`); en las pruebas se usa un reloj controlado.
- Las fechas y horas de los escenarios están en la **hora de Panamá** (parámetro `zona_horaria` = `America/Panama`, fijo en el MVP, BR-90; UTC−5 y sin horario de verano), salvo que el escenario indique «UTC». En la base de datos se guardan en UTC.
- Los permisos se escriben `MÓDULO · ACCIÓN · alcance`, donde el alcance es una categoría, un código de tipo o `todos` (BR-60). Si el permiso tiene alcance de oficina `PROPIA` se agrega `· oficina PROPIA`; si no se indica nada, el alcance de oficina es `TODAS` (BR-65).
- Los montos están siempre en **balboas (B/.)** (BR-16). En los pasos se escriben como `B/. 1,500.00` o, en los datos que se envían a la API, como `1500.00`.

| Módulo | Código | Issue |
| --- | --- | --- |
| Monorepo, Docker Compose y CI | `INF` | #14 |
| Autenticación con Better Auth | `AUT` | #15 |
| RBAC | `RBAC` | #16 |
| Catálogos: áreas, usuarios, terceros | `CAT` | #17 |
| Catálogos de feriados, motivos y parámetros | `CFG` | #29 |
| Mantenimiento de tipos, subtipos y campos por tipo | `TIP` | #18 |
| Registro de documento administrativo | `RADM` | #19 |
| Registro de documento de valor | `RVAL` | #20 |
| Extracción de datos desde PDF y reglas de extracción | `EXT` | #32 |
| Configuración de flujos | `FLU` | #21 |
| Motor de tramitación | `TRA` | #22 |
| Seguimiento y semáforo | `SEG` | #23 |
| Consulta de expedientes | `EXP` | #24 |
| Crear expedientes y asociar/desvincular documentos | `GEX` | #30 |
| Núcleo de la bitácora (solo inserción, misma transacción, cadena de hash) | `BIT` | #34 |
| Verificación de integridad y sello diario de la bitácora | `BIT` | #25 |
| Consulta y exportación CSV de la bitácora | `AUD` | #26 |
| Anulación | `ANU` | #27 |
| Tablero SIG | `SIG` | #28 |
| Ediciones concurrentes (`If-Match`) | `CON` | [13](13-plan-de-mejora.md) fase 1 |

## 2. Datos de prueba comunes

Todos los escenarios parten de estos datos sembrados, salvo que el escenario indique otra cosa.

**Parámetros** (tabla `parametro`, BR-90): `zona_horaria` = `America/Panama`, `plazo_oficina_dias` = 30, `semaforo_porcentaje_aviso` = 75, `pdf_max_mb` = 20, `job_plazos_minutos` = 15, `login_max_intentos` = 5, `login_bloqueo_minutos` = 15 y `sig_meta_a_tiempo` = 90.

**Áreas (oficinas):** `MESA` (Mesa de Entrada), `LEG` (Legal), `FIN` (Finanzas) y `GER` (Gerencia General), todas activas y cada una con su jefe (`area.jefe_usuario_id`, BR-42): MESA → `jef.olga`, LEG → `apr.marta`, FIN → `apr.jorge`, GER → `apr.sofia`.

| Usuario | Rol(es) | Área |
| --- | --- | --- |
| `reg.ana` | `REGISTRADOR` | MESA |
| `jef.olga` | `APROBADOR` (jefa de oficina) | MESA |
| `rev.luis` | `REVISOR` | LEG |
| `rev.tomas` | `REVISOR` | LEG |
| `apr.marta` | `APROBADOR` (jefa de oficina) | LEG |
| `rev.pedro` | `REVISOR` | FIN |
| `apr.jorge` | `APROBADOR` (jefe de oficina) | FIN |
| `multi.raul` | `REVISOR` y `APROBADOR` | FIN |
| `apr.sofia` | `APROBADOR` (jefa de oficina) | GER |
| `con.rosa` | `CONSULTA` | MESA |
| `ger.elena` | `GERENCIA` | GER |
| `adm.carlos` | `ADMIN` | GER |
| `aud.ines` | `AUDITOR` | GER |

**Permisos sembrados por rol.** Las reglas no dependen del nombre de los roles, solo de sus permisos (BR-60); los nombres se usan aquí como etiquetas de los datos de prueba. Cuando un escenario dice que un usuario tiene o no tiene un permiso, eso prevalece sobre esta tabla.

| Rol | Permisos (todos activos) |
| --- | --- |
| `REGISTRADOR` | `REGISTRO · CREAR`, `REGISTRO · EDITAR`, `TRAMITACION · REENVIAR`, `EXPEDIENTES · VER`, `EXPEDIENTES · CREAR`, `EXPEDIENTES · EDITAR` y `SEGUIMIENTO · VER`, con alcance `todos`; `TRAMITACION · ANULAR · ADMINISTRATIVO` |
| `REVISOR` | `TRAMITACION · APROBAR`, `RECHAZAR`, `DEVOLVER` y `REENVIAR`, `REGISTRO · EDITAR`, `EXPEDIENTES · VER` y `SEGUIMIENTO · VER`, con alcance `todos` |
| `APROBADOR` | `TRAMITACION · APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `ARCHIVAR`, `REASIGNAR` y `ANULAR`, y `REGISTRO · EDITAR`, con alcance `todos`; `EXPEDIENTES · VER`, `SEGUIMIENTO · VER` y `SIG · VER`, con alcance `todos` y **oficina PROPIA** (BR-65) |
| `CONSULTA` | `EXPEDIENTES · VER` y `SEGUIMIENTO · VER`, con alcance `todos` |
| `GERENCIA` | `SIG · VER`, `SIG · EXPORTAR`, `EXPEDIENTES · VER` y `SEGUIMIENTO · VER`, con alcance `todos` y oficina `TODAS` |
| `ADMIN` | Todas las acciones de todos los módulos con alcance `todos` y oficina `TODAS`, incluidas `EXPEDIENTES · VER_CONFIDENCIAL`, `ADMINISTRACION · CREAR` y `ADMINISTRACION · CONFIGURAR` |
| `AUDITOR` | `AUDITORIA · VER`, `AUDITORIA · EXPORTAR`, `AUDITORIA · VERIFICAR`, `EXPEDIENTES · VER` y `EXPEDIENTES · VER_CONFIDENCIAL`, con alcance `todos` |

Un usuario con varios roles tiene la unión de sus permisos: `multi.raul` ve todas las oficinas, porque su rol `REVISOR` le da `EXPEDIENTES · VER` con oficina `TODAS`.

**Feriados activos** (tabla `feriado`, BR-46): `2026-12-08`, `2026-12-25` y `2027-01-01`. Ningún otro día de lunes a viernes es feriado en los datos de prueba.

**Terceros:** `Papelera Central S.A.` (identificación `RUC-100`) y `Servicios Técnicos Ltda.` (identificación `RUC-200`).

**Motivos** (catálogo `motivo`):

| Tipo | Código | Descripción |
| --- | --- | --- |
| `RECHAZO` | `NO_CORRESPONDE` | No corresponde al área |
| `DEVOLUCION` | `FALTA_INFO` | Falta información o anexos |
| `ANULACION` | `ERROR_REGISTRO` | Registrado por error |
| `ANULACION` | `COMPRA_CANCELADA` | Compra cancelada |

**Tipos de documento:**

| Código | Nombre | Categoría | Clase de valor (BR-24) | Confidencial por defecto (BR-08) | Subtipos | Campos adicionales |
| --- | --- | --- | --- | :-: | --- | --- |
| `MEMO` | Memorando | `ADMINISTRATIVO` | — | no | — | `prioridad` (`lista`: alta, media, baja; obligatorio) |
| `OFI` | Oficio | `ADMINISTRATIVO` | — | no | — | — |
| `OC` | Orden de compra | `VALOR` | `ORDEN_COMPRA` | no | `BIENES`, `SERVICIOS` | `centro_costo` (`texto`; opcional) |
| `CONT` | Contrato | `VALOR` | `CONTRATO` | no | `ARRENDAMIENTO` | `fecha_fin` (`fecha`) |

**Reglas de extracción desde PDF** (tabla `regla_extraccion`, BR-25):

| Tipo | Campo | Método | Etiqueta o patrón |
| --- | --- | --- | --- |
| `MEMO` | `remitente` | `ETIQUETA` | `De:` |
| `MEMO` | `destinatario` | `ETIQUETA` | `Para:` |
| `MEMO` | `asunto` | `ETIQUETA` | `Asunto:` |
| `MEMO` | `descripcion` | `ETIQUETA` | `Descripción:` |
| `OC` | `monto` | `PATRON` | `Monto:\s*B/\.\s*([\d,]+\.\d{2})` |
| `OC` | `tercero_id` | `ETIQUETA` | `RUC:` (se busca el tercero con esa identificación) |
| `OC` | `descripcion` | `ETIQUETA` | `Descripción:` |
| `OC` | `centro_costo` | `ETIQUETA` | `Centro de costo:` |

`MEMO.prioridad`, `OC.subtipo_documento_id` y los campos de `OFI` y `CONT` **no tienen regla**.

**PDF de ejemplo** (fixtures de [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md) §6, cada uno con su SHA-256 documentado):

| Archivo | Contenido |
| --- | --- |
| `memo-dg.pdf` | PDF con texto seleccionable: «De: Dirección General», «Para: Legal», «Asunto: Revisión de contrato», «Descripción: Solicita revisión del contrato de arriendo» |
| `oc-papelera.pdf` | PDF con texto: «RUC: RUC-100», «Monto: B/. 1,500.00», «Descripción: Resmas de papel», «Centro de costo: CC-10» |
| `oc-sin-centro.pdf` | Igual que `oc-papelera.pdf`, pero sin la línea «Centro de costo» y con «RUC: RUC-999», que no existe en el catálogo |
| `escaneado.pdf` | PDF válido que solo contiene la imagen escaneada de una página, sin texto seleccionable |
| `falso.pdf` | Archivo de texto con extensión `.pdf`, sin la firma `%PDF-` |
| `foto.jpg` | Imagen `image/jpeg` |
| `grande.pdf` | PDF válido de 21 MB |

**Flujos vigentes (versión 1).** No hay plazo por etapa: todas las oficinas usan el parámetro `plazo_oficina_dias` (BR-30, BR-45).

| Tipo | Orden | Etapa | Área | Rol responsable | Validaciones |
| --- | :-: | --- | --- | --- | --- |
| `MEMO` | 1 | Revisión | LEG | `REVISOR` | — |
| `MEMO` | 2 | Aprobación | LEG | `APROBADOR` | comentario requerido |
| `OFI` | 1 | Revisión | LEG | `REVISOR` | — |
| `OC` | 1 | Revisión | FIN | `REVISOR` | — |
| `OC` | 2 | Aprobación | FIN | `APROBADOR` | campo `centro_costo` requerido |
| `OC` | 3 | Aprobación de Gerencia | GER | `APROBADOR` | `es_adicional`; `umbral_monto.monto_desde` = 10000.00; aplica si el monto es **≥** B/. 10,000.00 (BR-38) |

**Plazo y semáforo.** Un documento que entra en una oficina el día *D* (hora de Panamá) vence al **final del trigésimo día hábil posterior a D**; el propio día *D* no cuenta, y solo cuentan los días hábiles completos (BR-45). Pasa a *por vencer* cuando se completan `floor(30 × 75 %)` = **22** días hábiles (BR-47) y a *vencido* cuando se supera el vencimiento. Con los feriados sembrados:

| Entrada en la oficina | Se completa el día hábil 22 (*por vencer* desde el día siguiente) | Vence al final del día hábil 30 |
| --- | --- | --- |
| lunes `2026-11-16` | jueves `2026-12-17` | miércoles `2026-12-30` |
| martes `2026-12-01` | martes `2027-01-05` | viernes `2027-01-15` |
| jueves `2026-12-03` | jueves `2027-01-07` | martes `2027-01-19` |
| viernes `2026-12-04` | viernes `2027-01-08` | miércoles `2027-01-20` |
| lunes `2026-12-14` | viernes `2027-01-15` | miércoles `2027-01-27` |
| miércoles `2026-12-16` | martes `2027-01-19` | viernes `2027-01-29` |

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
  Y existe el volumen "pgdata" y no existe ningún volumen para archivos PDF
  Y las migraciones de Drizzle se aplican sin errores
  Y la API responde a la verificación de salud
  Y la SPA compilada se sirve desde el servicio "api"
```

### CA-INF-02 · Las restricciones de la base de datos protegen las reglas

**Issue:** se completa con #19; cada fila de «Ejemplos» indica el issue que la hace pasar (la migración de #14 es mínima y cada tabla nace con su issue) · **Verifica:** BR-02, BR-13, BR-14, BR-16, BR-32, BR-42, BR-60, BR-71

```gherkin
Esquema del escenario: La base de datos rechaza filas que violan las restricciones de la migración
  Dado una base de datos con las migraciones aplicadas
  Cuando ejecuto directamente en SQL, con el usuario de la aplicación, la operación "<operacion>"
  Entonces PostgreSQL rechaza la operación
  Y la tabla afectada no cambia

  Ejemplos:
    | operacion                                                                 | issue |
    | insertar un documento ADMINISTRATIVO sin asunto                           | #19   |
    | insertar un documento ADMINISTRATIVO con monto                            | #19   |
    | insertar un documento ADMINISTRATIVO con fecha_vencimiento                | #19   |
    | insertar un documento VALOR con monto 0                                   | #19   |
    | insertar un documento VALOR sin tercero_id                                | #19   |
    | insertar un documento con estado REGISTRADO                               | #19   |
    | insertar dos documentos con el mismo par (anio, correlativo)              | #19   |
    | insertar un área activa sin jefe_usuario_id                               | #17   |
    | quitar el jefe_usuario_id de un área activa                               | #17   |
    | insertar un permiso con categoria y tipo_documento_id a la vez            | #16   |
    | insertar dos permisos iguales (rol, modulo, accion, alcance todos)        | #16   |
    | ejecutar UPDATE sobre una fila de bitacora                                | #34   |
    | ejecutar DELETE sobre una fila de bitacora                                | #34   |
```

### CA-INF-03 · Integración continua

**Issue:** #14 · **Verifica:** — (soporte técnico de todo el MVP)

```gherkin
Escenario: La CI bloquea un PR con pruebas fallidas
  Dado un pull request hacia la rama principal
  Cuando GitHub Actions ejecuta el lint y las pruebas del monorepo
  Y una prueba falla
  Entonces el check del pull request queda en rojo
  Y el pull request muestra el fallo a quien lo revisa, que no lo fusiona mientras el check falle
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
  Entonces ve el mensaje genérico "Credenciales inválidas o cuenta bloqueada"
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

### CA-AUT-06 · Sin registro público de usuarios

**Issue:** #15 · **Verifica:** BR-61, BR-64

```gherkin
Escenario: Nadie puede crear su propia cuenta
  Dado que no hay una sesión iniciada
  Cuando se llama a la ruta de alta de cuentas de Better Auth con un correo y una contraseña nuevos
  Entonces la API responde 403 o 404
  Y no se crea ninguna fila en user ni en usuario
  Y la pantalla de inicio de sesión no ofrece la opción «Crear cuenta»
```

### CA-AUT-07 · Bloqueo por intentos fallidos

**Issue:** #15 · **Verifica:** BR-63, BR-64, BR-90

```gherkin
Escenario: Cinco intentos fallidos bloquean la cuenta durante 15 minutos
  Dado el usuario "reg.ana" activo, sin intentos fallidos
  Y los parámetros login_max_intentos = 5 y login_bloqueo_minutos = 15
  Cuando "reg.ana" falla el inicio de sesión 5 veces seguidas y el quinto intento ocurre a las "2026-12-14 10:00"
  Entonces usuario.bloqueado_hasta de "reg.ana" es "2026-12-14 10:15"
  Y la bitácora tiene un evento de bloqueo de la cuenta de "reg.ana"
  Cuando a las "2026-12-14 10:10" intenta iniciar sesión con la contraseña correcta
  Entonces el inicio de sesión es rechazado y no se crea ninguna sesión
  Cuando a las "2026-12-14 10:16" intenta iniciar sesión con la contraseña correcta
  Entonces recibe una sesión válida
  Y usuario.intentos_fallidos de "reg.ana" vuelve a 0

Escenario: Un inicio de sesión correcto reinicia el contador
  Dado el usuario "reg.ana" activo, sin intentos fallidos
  Cuando falla el inicio de sesión 4 veces seguidas
  Y luego inicia sesión con la contraseña correcta
  Entonces recibe una sesión válida
  Y usuario.intentos_fallidos de "reg.ana" es 0 y usuario.bloqueado_hasta es nulo
  Cuando después falla el inicio de sesión otras 4 veces seguidas
  Entonces la cuenta no queda bloqueada

Escenario: Al vencer el bloqueo el contador vuelve a empezar
  Dado el usuario "reg.ana" bloqueado hasta las "2026-12-14 10:15" tras 5 intentos fallidos
  Cuando a las "2026-12-14 10:20" falla el inicio de sesión 1 vez
  Entonces usuario.intentos_fallidos de "reg.ana" es 1
  Y la cuenta no queda bloqueada
```

### CA-AUT-08 · Desbloqueo por el administrador

**Issue:** #15 · **Verifica:** BR-63, BR-64

```gherkin
Escenario: El administrador desbloquea una cuenta antes de que venza el bloqueo
  Dado el usuario "reg.ana" bloqueado hasta dentro de 12 minutos
  Cuando "adm.carlos" desbloquea la cuenta de "reg.ana"
  Entonces usuario.bloqueado_hasta de "reg.ana" queda nulo
  Y "reg.ana" puede iniciar sesión de inmediato con su contraseña correcta
  Y la bitácora tiene un evento de desbloqueo con el usuario "adm.carlos" y el bloqueo en "antes"
```

### CA-AUT-09 · Límite de cambios de contraseña

**Issue:** plan de mejora, límites de peticiones · **Verifica:** BR-64

```gherkin
Escenario: El cuarto cambio de contraseña de un minuto responde 429
  Dado que "reg.ana" intentó cambiar su contraseña 3 veces en el último minuto
  Cuando lo intenta otra vez
  Entonces la respuesta es 429 con el código "DEMASIADAS_SOLICITUDES" y la cabecera Retry-After en segundos
  Y ese intento no se suma a sus intentos fallidos
  Y "reg.ana" puede seguir usando el resto del sistema
```

### CA-AUT-10 · Límite general de peticiones

**Issue:** plan de mejora, límites de peticiones · **Verifica:** BR-61

```gherkin
Escenario: La petición 301 de un minuto responde 429
  Dado que "reg.ana" hizo 300 peticiones a la API en el último minuto
  Cuando hace otra
  Entonces la respuesta es 429 con el código "DEMASIADAS_SOLICITUDES" y la cabecera Retry-After en segundos
  Y "rev.luis" puede seguir usando la API, porque el límite es de cada usuario
  Y la comprobación de salud, que no exige sesión, no cuenta
```

---

## 5. RBAC (#16)

### CA-RBAC-01 · Otorgar un permiso desde la pantalla de permisos

**Issue:** #16 · **Verifica:** BR-60, BR-63, BR-70

```gherkin
Escenario: El administrador otorga un permiso módulo + acción + tipo
  Dado el rol "REVISOR" sin el permiso "TRAMITACION · APROBAR · OFI"
  Cuando "adm.carlos" otorga ese permiso al rol "REVISOR" desde la pantalla de permisos
  Entonces existe una fila en permiso con modulo TRAMITACION, accion APROBAR, tipo_documento_id de OFI y alcance_oficina TODAS
  Y la bitácora tiene un evento "permiso.otorgar" con el usuario "adm.carlos" y el permiso en "despues"

Escenario: Un permiso no puede tener alcance por categoría y por tipo a la vez
  Cuando "adm.carlos" intenta otorgar al rol "REVISOR" un permiso "TRAMITACION · APROBAR" con categoría VALOR y tipo "OC" a la vez
  Entonces la API responde 422 con el error "El alcance es una categoría, un tipo o todos"
  Y no se crea ningún permiso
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
  Y en este escenario el rol "REVISOR" solo tiene "TRAMITACION · APROBAR · MEMO" y el rol "APROBADOR" solo tiene "TRAMITACION · APROBAR · OC"
  Cuando "multi.raul" consulta sus permisos efectivos
  Entonces incluye "TRAMITACION · APROBAR · MEMO" y "TRAMITACION · APROBAR · OC"
  Y no incluye "TRAMITACION · APROBAR · OFI"
```

### CA-RBAC-05 · Todo denegado por defecto y revocación inmediata

**Issue:** #16 · **Verifica:** BR-50, BR-61, BR-63

```gherkin
Escenario: Un rol nuevo no puede hacer nada y una revocación surte efecto de inmediato
  Dado que "adm.carlos" crea el rol personalizado "PASANTE" sin permisos
  Y asigna el rol "PASANTE" al usuario "pasante.leo"
  Cuando "pasante.leo" intenta abrir cualquier módulo
  Entonces la API responde 403 en todos los casos
  Cuando "adm.carlos" otorga "EXPEDIENTES · VER · todos" a "PASANTE" y luego lo revoca
  Entonces la siguiente petición de "pasante.leo" a expedientes responde 403
  Y el permiso sigue existiendo con activo = false
  Y la bitácora tiene los eventos "permiso.otorgar" y "permiso.revocar"
```

### CA-RBAC-06 · Cambio de roles de un usuario en la bitácora

**Issue:** #16 · **Verifica:** BR-50, BR-63, BR-70

```gherkin
Escenario: Asignar o quitar un rol queda auditado
  Cuando "adm.carlos" asigna el rol "APROBADOR" a "rev.pedro"
  Entonces la bitácora tiene un evento con los roles de "rev.pedro" en "antes" y en "despues"
  Cuando "adm.carlos" le quita el rol "APROBADOR"
  Entonces la fila de usuario_rol sigue existiendo con activo = false
  Y la bitácora tiene un evento con activo true en "antes" y false en "despues"
```

### CA-RBAC-07 · Las reglas dependen de los permisos y no del nombre del rol

**Issue:** #16 · **Verifica:** BR-32, BR-51, BR-60

```gherkin
Escenario: Un rol personalizado con los permisos adecuados puede registrar y anular
  Dado que "adm.carlos" crea el rol personalizado "VENTANILLA" con "REGISTRO · CREAR · ADMINISTRATIVO" y "TRAMITACION · ANULAR · ADMINISTRATIVO"
  Y asigna el rol "VENTANILLA" al usuario "pasante.leo" del área MESA, que no tiene otros roles
  Cuando "pasante.leo" registra un "MEMO" válido
  Entonces el documento queda EN_TRAMITE en la etapa 1 "Revisión"
  Cuando "pasante.leo" lo anula con el motivo "ERROR_REGISTRO" y el comentario "Duplicado en papel"
  Entonces el documento pasa a ANULADO
  Pero "pasante.leo" no puede registrar una "OC" (403), porque ningún permiso suyo tiene alcance VALOR
```

### CA-RBAC-08 · Alcance de oficina de un permiso

**Issue:** #16 · **Verifica:** BR-60, BR-63, BR-65

```gherkin
Escenario: El administrador otorga un permiso limitado a la oficina propia
  Dado el rol personalizado "SUPERVISOR" sin permisos
  Cuando "adm.carlos" le otorga "SIG · VER · todos · oficina PROPIA"
  Entonces existe una fila en permiso con modulo SIG, accion VER y alcance_oficina PROPIA
  Y la bitácora tiene un evento "permiso.otorgar" con alcance_oficina PROPIA en "despues"

Esquema del escenario: Solo se aceptan los alcances de oficina definidos
  Cuando "adm.carlos" otorga al rol "SUPERVISOR" un permiso "EXPEDIENTES · VER · todos" con alcance de oficina "<alcance>"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | alcance | resultado |
    | PROPIA  | aceptado  |
    | TODAS   | aceptado  |
    | AREA    | rechazado |
```

### CA-RBAC-09 · Un jefe solo ve los datos de su oficina

**Issue:** #16 · **Verifica:** BR-62, BR-65

```gherkin
Antecedentes:
  Dado un "MEMO" "M1" registrado por "reg.ana" (MESA), que está EN_TRAMITE en la etapa 1 "Revisión" (LEG)
  Y un "MEMO" "M2" registrado por "reg.ana", que pasó por LEG y está FINALIZADO
  Y una "OC" "O1" registrada por "reg.ana", que está EN_TRAMITE en la etapa 1 "Revisión" (FIN)

Esquema del escenario: La oficina del usuario decide qué documentos ve
  Cuando "<usuario>" busca documentos en ambos menús y abre el seguimiento de cada uno
  Entonces ve exactamente <visibles>
  Y abrir por su número cualquier otro de los tres responde 404, como si no existiera

  Ejemplos:
    | usuario    | visibles          | motivo                                                                |
    | apr.marta  | M1 y M2           | jefa de LEG, oficina PROPIA: M1 está en LEG y M2 pasó por LEG         |
    | apr.jorge  | O1                | jefe de FIN, oficina PROPIA: O1 está en FIN                           |
    | jef.olga   | M1, M2 y O1       | jefa de MESA, oficina PROPIA: los tres se originaron en MESA          |
    | ger.elena  | M1, M2 y O1       | Gerencia, oficina TODAS                                               |
    | multi.raul | M1, M2 y O1       | su rol REVISOR le da EXPEDIENTES · VER con oficina TODAS              |

Escenario: Las bandejas de un jefe muestran solo su oficina
  Cuando "apr.marta" abre las bandejas "Administrativos" y "De valor"
  Entonces no ve "O1" en ninguna de ellas
```

---

## 6. Catálogos: áreas, usuarios, terceros (#17)

### CA-CAT-01 · Crear un área con su jefe

**Issue:** #17 · **Verifica:** BR-42, BR-70

```gherkin
Escenario: El administrador crea un área con su jefe
  Dado el usuario "apr.nico", con rol APROBADOR
  Cuando "adm.carlos" crea el área "COM" (Compras) con jefe "apr.nico"
  Entonces el área queda activa con jefe_usuario_id de "apr.nico"
  Y queda disponible para configurar etapas de flujo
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

**Issue:** #17 · **Verifica:** BR-17, BR-60

```gherkin
Escenario: Alta de un proveedor/acreedor
  Dado que "adm.carlos" tiene "ADMINISTRACION · CREAR · todos"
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
  Entonces la API responde 409 con el código RECURSO_DUPLICADO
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

### CA-CAT-06 · Toda oficina activa tiene jefe

**Issue:** #17 · **Verifica:** BR-42, BR-50

```gherkin
Escenario: No se activa una oficina sin jefe
  Cuando "adm.carlos" intenta crear el área "ARC" (Archivo) activa y sin jefe
  Entonces la API responde 422 con el error "Una oficina activa debe tener un jefe"
  Y no se crea el área

Escenario: No se quita el jefe de una oficina activa
  Cuando "adm.carlos" intenta dejar sin jefe el área "LEG"
  Entonces la API responde 422 con el error "Una oficina activa debe tener un jefe"
  Y el jefe de "LEG" sigue siendo "apr.marta"
  Pero "adm.carlos" sí puede cambiar el jefe de "LEG" a "rev.tomas", y el cambio queda en la bitácora

Escenario: Una oficina inactiva sin jefe no se puede reactivar
  Dado el área "ARC" inactiva y sin jefe
  Cuando "adm.carlos" intenta activarla
  Entonces la API responde 422 con el error "Una oficina activa debe tener un jefe"
  Cuando "adm.carlos" le asigna como jefe a "apr.sofia" y la activa
  Entonces el área queda activa
```

---

## 7. Catálogos de feriados, motivos y parámetros (#29)

### CA-CFG-01 · Mantenimiento de feriados

**Issue:** #29 · **Verifica:** BR-46, BR-50, BR-63, BR-70

```gherkin
Escenario: El administrador registra un feriado
  Cuando "adm.carlos" registra el feriado "2026-12-24" (Nochebuena)
  Entonces existe un feriado activo con fecha "2026-12-24"
  Y la bitácora tiene el evento de creación del feriado

Escenario: No hay dos feriados en la misma fecha
  Cuando "adm.carlos" intenta registrar otro feriado con fecha "2026-12-08"
  Entonces la API responde 409 con el error "Ya existe un feriado en esa fecha"

Escenario: Un feriado se edita y la edición queda en la bitácora
  Cuando "adm.carlos" cambia la descripción del feriado "2026-12-25" a "Navidad"
  Entonces la bitácora tiene un evento con la descripción anterior en "antes" y "Navidad" en "despues"

Escenario: Un feriado se desactiva y nunca se borra
  Cuando "adm.carlos" desactiva el feriado "2026-12-08"
  Entonces el feriado sigue existiendo con activo = false
  Y el día "2026-12-08" vuelve a contarse como día hábil
  Cuando "adm.carlos" envía "DELETE" sobre el feriado
  Entonces la API responde 404 o 405 y la fila sigue en la base de datos
```

### CA-CFG-02 · Cambiar un feriado recalcula los plazos en curso

**Issue:** #29 · **Verifica:** BR-45, BR-46, BR-47, BR-70

```gherkin
Escenario: Un feriado nuevo extiende el vencimiento y corrige el semáforo
  Dado un "MEMO" que entró en LEG el martes "2026-12-01 09:00" y vence al final del viernes "2027-01-15"
  Y el reloj marca "2027-01-06 00:30", de modo que lleva 22 días hábiles completos y su semáforo es "por vencer"
  Cuando "adm.carlos" registra el feriado "2026-12-24"
  Y se ejecuta el job de plazos
  Entonces oficina_vence_en del documento pasa al final del lunes "2027-01-18"
  Y el semáforo vuelve a "en tiempo", porque ahora lleva 21 días hábiles completos
  Y la bitácora tiene un evento del documento con el vencimiento anterior en "antes" y el nuevo en "despues"

Escenario: Desactivar un feriado acorta el vencimiento
  Dado un "MEMO" que entró en LEG el viernes "2026-12-04 10:00" y vence al final del miércoles "2027-01-20"
  Cuando "adm.carlos" desactiva el feriado "2026-12-08"
  Y se ejecuta el job de plazos
  Entonces oficina_vence_en del documento pasa al final del martes "2027-01-19"

Escenario: El recálculo no toca los documentos cerrados
  Dado un "MEMO" FINALIZADO cuyo último movimiento tiene vencido = false
  Cuando "adm.carlos" registra el feriado "2026-12-24" y se ejecuta el job de plazos
  Entonces el documento y sus movimientos no cambian
```

### CA-CFG-03 · Catálogo de motivos

**Issue:** #29 · **Verifica:** BR-34, BR-35, BR-50, BR-51

```gherkin
Esquema del escenario: Cada acción acepta solo motivos de su tipo
  Dado un "MEMO" en la etapa 2 "Aprobación"
  Cuando "apr.marta" intenta <accion> con el motivo "<motivo>" y un comentario
  Entonces la API responde 422 con el error "El motivo no corresponde a la acción"
  Y el documento no cambia

  Ejemplos:
    | accion                       | motivo           |
    | rechazarlo                   | FALTA_INFO       |
    | devolverlo a la etapa 1      | NO_CORRESPONDE   |
    | anularlo                     | FALTA_INFO       |

Escenario: Un motivo desactivado ya no se ofrece, pero los movimientos antiguos lo conservan
  Dado un "MEMO" RECHAZADO con el motivo "NO_CORRESPONDE"
  Cuando "adm.carlos" desactiva el motivo "NO_CORRESPONDE"
  Entonces el motivo sigue existiendo con activo = false
  Y el formulario de rechazo ya no lo ofrece y la API lo rechaza con 422
  Y el movimiento RECHAZAR existente sigue mostrando "No corresponde al área"

Escenario: Un motivo nuevo queda disponible para su acción
  Cuando "adm.carlos" crea el motivo de tipo ANULACION "DUPLICADO" (Documento duplicado)
  Entonces el formulario de anulación ofrece "Documento duplicado"
  Y los formularios de rechazo y devolución no lo ofrecen
```

### CA-CFG-04 · Parámetros con sus valores por defecto

**Issue:** #29 · **Verifica:** BR-90

```gherkin
Esquema del escenario: Una instalación nueva tiene los parámetros por defecto
  Dado una base de datos recién migrada con la semilla base
  Cuando "adm.carlos" consulta el parámetro "<clave>"
  Entonces su valor es "<valor>"

  Ejemplos:
    | clave                      | valor          |
    | zona_horaria               | America/Panama |
    | plazo_oficina_dias         | 30             |
    | semaforo_porcentaje_aviso  | 75             |
    | pdf_max_mb                 | 20             |
    | job_plazos_minutos         | 15             |
    | login_max_intentos         | 5              |
    | login_bloqueo_minutos      | 15             |
    | sig_meta_a_tiempo          | 90             |
```

### CA-CFG-05 · Solo quien tiene ADMINISTRACION · CONFIGURAR cambia los parámetros, dentro de su rango

**Issue:** #29 · **Verifica:** BR-61, BR-63, BR-70, BR-90

```gherkin
Escenario: El cambio de un parámetro queda en la bitácora
  Cuando "adm.carlos" cambia semaforo_porcentaje_aviso de 75 a 60
  Entonces el parámetro vale 60
  Y la bitácora tiene un evento con entidad "parametro", entidad_id "semaforo_porcentaje_aviso", 75 en "antes" y 60 en "despues"

Escenario: Sin el permiso de configuración no se cambia un parámetro
  Dado el usuario "ger.elena", que tiene "ADMINISTRACION · CREAR · todos" pero no "ADMINISTRACION · CONFIGURAR"
  Cuando intenta cambiar login_max_intentos a 10
  Entonces la API responde 403
  Y el parámetro sigue valiendo 5

Esquema del escenario: Cada parámetro acepta solo valores de su rango
  Cuando "adm.carlos" cambia el parámetro "<clave>" a "<valor>"
  Entonces el resultado es "<resultado>"
  Y si se rechaza, la API responde 422 y el parámetro conserva su valor anterior

  Ejemplos:
    | clave                      | valor           | resultado                         |
    | zona_horaria               | UTC             | rechazado (fija en el MVP)        |
    | plazo_oficina_dias         | 0               | rechazado                         |
    | plazo_oficina_dias         | 1               | aceptado                          |
    | plazo_oficina_dias         | 365             | aceptado                          |
    | plazo_oficina_dias         | 366             | rechazado                         |
    | semaforo_porcentaje_aviso  | 0               | rechazado                         |
    | semaforo_porcentaje_aviso  | 99              | aceptado                          |
    | semaforo_porcentaje_aviso  | 100             | rechazado                         |
    | pdf_max_mb                 | 50              | aceptado                          |
    | pdf_max_mb                 | 51              | rechazado                         |
    | job_plazos_minutos         | 1441            | rechazado                         |
    | login_max_intentos         | 21              | rechazado                         |
    | login_bloqueo_minutos      | 0               | rechazado                         |
    | sig_meta_a_tiempo          | 100             | aceptado                          |
    | sig_meta_a_tiempo          | 101             | rechazado                         |
    | plazo_oficina_dias         | 2.5             | rechazado (debe ser entero)       |
```

### CA-CFG-06 · Los parámetros surten efecto sin cambiar código

**Issue:** #29 · **Verifica:** BR-02, BR-06, BR-45, BR-47, BR-64, BR-90

```gherkin
Esquema del escenario: El sistema usa el valor vigente de cada parámetro
  Dado que "adm.carlos" cambió el parámetro "<clave>" a "<valor>"
  Cuando <situacion>
  Entonces <resultado>

  Ejemplos:
    | clave                     | valor | situacion                                                                                       | resultado                                                  |
    | pdf_max_mb                | 1     | "reg.ana" carga un PDF de 2 MB para extraer sus datos                                            | la API responde 413 "El PDF supera el tamaño máximo"         |
    | plazo_oficina_dias        | 10    | "reg.ana" registra un "MEMO" el lunes "2026-12-14 09:00"                                         | oficina_vence_en es el final del martes "2026-12-29"         |
    | semaforo_porcentaje_aviso | 50    | un documento que entró en su oficina después del cambio lleva 15 días hábiles completos en ella | el job pone el semáforo en "por vencer"                     |
    | login_max_intentos        | 3     | "reg.ana" falla el inicio de sesión 3 veces seguidas                                              | la cuenta queda bloqueada                                  |
    | login_bloqueo_minutos     | 30    | "reg.ana" queda bloqueada y reintenta 20 minutos después con la contraseña correcta               | el inicio de sesión es rechazado                           |
    | job_plazos_minutos        | 5     | se reprograma el job de plazos                                                                    | el job se ejecuta cada 5 minutos                           |
```

---

## 8. Mantenimiento de tipos, subtipos y campos por tipo (#18)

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
  Entonces la API responde 409 con el error "La clave ya existe en este tipo"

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
    | clave                 |
    | remitente             |
    | destinatario          |
    | asunto                |
    | monto                 |
    | tercero_id            |
    | subtipo_documento_id  |
    | descripcion           |
    | fecha_vencimiento     |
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

### CA-TIP-09 · Los campos se desactivan y nunca se eliminan

**Issue:** #18 · **Verifica:** BR-21, BR-50, BR-63

```gherkin
Esquema del escenario: Ningún campo adicional se puede eliminar, tenga o no datos
  Dado el campo "<campo>" del tipo "<tipo>" <situacion>
  Cuando "adm.carlos" intenta eliminar el campo
  Entonces no existe una ruta para hacerlo y la API responde 404 o 405
  Y el campo sigue existiendo en campo_definicion

  Ejemplos:
    | tipo | campo          | situacion                                          |
    | CONT | fecha_fin      | con valores en documentos registrados              |
    | OFI  | numero_externo | recién creado y sin ningún documento que lo use    |

Escenario: Un campo desactivado sigue visible en los documentos antiguos
  Dado el documento "SGD-2026-000010" de tipo "CONT" con "fecha_fin" = "2027-06-30"
  Cuando "adm.carlos" desactiva el campo "fecha_fin"
  Entonces el campo queda con activo = false
  Y el formulario de registro de "CONT" ya no muestra "fecha_fin"
  Y el documento "SGD-2026-000010" sigue mostrando "fecha_fin: 2027-06-30"
  Y la bitácora tiene un evento "campo.desactivar"
```

### CA-TIP-10 · Volver obligatorio un campo existente

**Issue:** #18 · **Verifica:** BR-22, BR-52

```gherkin
Escenario: La nueva obligatoriedad aplica solo hacia adelante
  Dado el campo opcional "fecha_fin" del tipo "CONT"
  Y el documento "SGD-2026-000011" de tipo "CONT", registrado por "reg.ana" sin "fecha_fin", EN_TRAMITE
  Cuando "adm.carlos" marca "fecha_fin" como obligatorio
  Entonces "SGD-2026-000011" sigue siendo válido y se puede consultar y aprobar sin error
  Pero registrar un nuevo "CONT" sin "fecha_fin" responde 422
  Cuando "SGD-2026-000011" se devuelve a la oficina de origen y "reg.ana" edita su descripción sin completar "fecha_fin"
  Entonces la API responde 422 indicando el campo "fecha_fin"
```

### CA-TIP-11 · Tipo o subtipo desactivado

**Issue:** #18 · **Verifica:** BR-23, BR-31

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

Escenario: Un documento en trámite de un tipo desactivado termina su trámite
  Dado un "MEMO" EN_TRAMITE en la etapa 1 con el flujo versión 1
  Y "adm.carlos" desactiva el tipo "MEMO"
  Cuando "rev.luis" aprueba la etapa 1 y "apr.marta" aprueba la etapa 2 con un comentario
  Entonces el documento pasa a FINALIZADO con el flujo versión 1
```

### CA-TIP-12 · Clase de valor de los tipos de valor

**Issue:** #18 · **Verifica:** BR-24, BR-63

```gherkin
Escenario: Un tipo de valor declara su clase
  Cuando "adm.carlos" crea el tipo "COB" (Cobro) en la categoría VALOR con la clase de valor COBRO
  Entonces tipo_documento.clase_valor de "COB" es COBRO
  Y la bitácora tiene el evento de creación del tipo

Escenario: Un tipo de valor sin clase se rechaza
  Cuando "adm.carlos" intenta crear el tipo "FAC" (Factura) en la categoría VALOR sin clase de valor
  Entonces la API responde 422 indicando el campo "clase de valor"

Esquema del escenario: Solo se aceptan las clases definidas
  Cuando "adm.carlos" crea un tipo de valor con la clase "<clase>"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | clase        | resultado |
    | ORDEN_COMPRA | aceptado  |
    | COBRO        | aceptado  |
    | CONTRATO     | aceptado  |
    | OTRO         | aceptado  |
    | DONACION     | rechazado |
```

### CA-TIP-13 · Marca de confidencial por defecto del tipo

**Issue:** #18 · **Verifica:** BR-08, BR-63

```gherkin
Escenario: El administrador define que un tipo es confidencial por defecto
  Cuando "adm.carlos" marca el tipo "OFI" con confidencial_por_defecto = true
  Entonces el formulario de registro de "OFI" muestra la marca «Confidencial» activada y bloqueada
  Y la bitácora tiene un evento con confidencial_por_defecto false en "antes" y true en "despues"
```

### CA-TIP-14 · El formulario de corrección muestra los campos inactivos con valor

**Issue:** plan de mejora, pendientes del contrato · **Verifica:** BR-21, BR-23

```gherkin
Escenario: Un campo desactivado aparece en solo lectura al corregir el documento que lo tiene
  Dado el documento "SGD-2026-000010" de tipo "CONT" con "fecha_fin" = "2027-06-30", devuelto a "reg.ana"
  Y el campo "fecha_fin" de "CONT" desactivado
  Cuando la SPA pide el esquema del formulario de "CONT" con documentoId = "SGD-2026-000010"
  Entonces el esquema incluye "fecha_fin" con soloLectura = true
  Y el esquema sin documentoId no lo incluye
  Y el esquema para un documento de "CONT" sin "fecha_fin" tampoco lo incluye

Escenario: El documento debe poder verse y ser del tipo
  Cuando "reg.ana" pide el esquema de "OC" con el documentoId de un "CONT"
  Entonces la respuesta es 422 con el detalle "documentoId" y el código "no_corresponde"
  Y con el documentoId de un documento que no puede ver, la respuesta es 404

Escenario: Un tipo desactivado no se ofrece para registrar, pero sus documentos se siguen corrigiendo
  Dado el tipo "OC" desactivado
  Cuando la SPA pide su esquema sin documentoId
  Entonces la respuesta es 422 con la regla "BR-23"
  Y con el documentoId de un documento de "OC" la respuesta es 200
```

---

## 9. Registro de documento administrativo (#19)

### CA-RADM-01 · Registro manual

**Issue:** #19 · **Verifica:** BR-01, BR-04, BR-05, BR-13, BR-32, BR-39, BR-45, BR-70

```gherkin
Escenario: Registrar un memorando a mano inicia su trámite
  Dado que no hay documentos registrados en 2026
  Cuando "reg.ana", desde el menú "Administrativos", registra el lunes "2026-12-14 09:00" un "MEMO" con de "Dirección General", para "Legal", asunto "Revisión de contrato", descripción "Solicita revisión" y prioridad "alta"
  Entonces el documento recibe el número "SGD-2026-000001"
  Y queda EN_TRAMITE con categoría ADMINISTRATIVO, en la etapa 1 "Revisión" y con area_actual_id de LEG
  Y area_origen_id es MESA, el área de "reg.ana"
  Y oficina_ingreso_en es "2026-12-14 09:00" y oficina_vence_en es el final del miércoles "2027-01-27"
  Y pdf_origen_nombre y pdf_origen_sha256 quedan nulos
  Y creado_por y actualizado_por son "reg.ana", y creado_en es la hora del servidor
  Y existe un movimiento REGISTRAR del documento en la etapa 1, con estado_nuevo EN_TRAMITE
  Y la bitácora tiene un evento "documento.registrar"
```

### CA-RADM-02 · Registro a partir de un PDF

**Issue:** #19 · **Verifica:** BR-05, BR-06, BR-32

```gherkin
Escenario: Registrar un memorando con los datos extraídos de un PDF
  Dado que "reg.ana" eligió el tipo "MEMO" y cargó "memo-dg.pdf", y el formulario quedó prellenado (CA-EXT-02)
  Cuando completa la prioridad "alta" y confirma el registro
  Entonces el documento recibe un número y queda EN_TRAMITE en la etapa 1 "Revisión"
  Y pdf_origen_nombre es "memo-dg.pdf" y pdf_origen_sha256 es el SHA-256 documentado del fixture
  Y el documento no tiene ningún archivo asociado (CA-EXT-07)
```

### CA-RADM-03 · Campos obligatorios del documento administrativo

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

### CA-RADM-04 · Menú separado: sin campos de valor

**Issue:** #19 · **Verifica:** BR-10, BR-13

```gherkin
Escenario: El formulario administrativo no muestra campos de valor
  Cuando "reg.ana" abre el registro del menú "Administrativos"
  Entonces el formulario muestra tipo, de, para, asunto, descripción, los campos adicionales del tipo y la opción de cargar un PDF para extraer los datos
  Y no muestra subtipo, monto ni proveedor/acreedor
  Y la lista de tipos ofrece "MEMO" y "OFI", pero no "OC" ni "CONT"

Escenario: La API rechaza datos de valor en un documento administrativo
  Cuando "reg.ana" envía a la API de registro administrativo un "MEMO" con monto 100.00
  Entonces la API responde 422
```

### CA-RADM-05 · Campo adicional obligatorio

**Issue:** #19 · **Verifica:** BR-18

```gherkin
Escenario: Falta un campo adicional obligatorio
  Cuando "reg.ana" registra un "MEMO" con todos los campos base pero sin "prioridad"
  Entonces la API responde 422 indicando el campo "prioridad"

Escenario: Un campo adicional válido se guarda en datos_extra
  Cuando "reg.ana" registra un "MEMO" válido con "prioridad" = "media"
  Entonces documento.datos_extra contiene {"prioridad": "media"}
```

### CA-RADM-06 · Validación del tipo de dato de un campo adicional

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

### CA-RADM-07 · Numeración única, correlativa y global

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

### CA-RADM-08 · Reinicio anual de la numeración

**Issue:** #19 · **Verifica:** BR-01, BR-02, BR-90

```gherkin
Escenario: El correlativo se reinicia el 1 de enero
  Dado que el último número de 2026 es "SGD-2026-004512"
  Y el reloj del servidor marca "2027-01-01 00:00:05"
  Cuando "reg.ana" registra un documento administrativo
  Entonces recibe el número "SGD-2027-000001"
  Y el siguiente documento registrado recibe "SGD-2027-000002"
  Y los documentos de 2026 conservan sus números

Esquema del escenario: El año se determina con la hora de Panamá
  Dado que el último número de 2026 es "SGD-2026-004512" y no hay documentos de 2027
  Y el reloj del servidor marca "<reloj_utc>" UTC, que en Panamá es "<hora_local>"
  Cuando "reg.ana" registra un documento administrativo
  Entonces recibe el número "<numero>"

  Ejemplos:
    | reloj_utc            | hora_local           | numero           |
    | 2027-01-01 04:30:00  | 2026-12-31 23:30:00  | SGD-2026-004513  |
    | 2027-01-01 05:00:05  | 2027-01-01 00:00:05  | SGD-2027-000001  |

Escenario: Los primeros registros del año, en paralelo, crean la secuencia sin errores
  Dado que no existe la fila de 2027 en secuencia_documento
  Y el reloj del servidor marca "2027-01-04 08:00"
  Cuando se registran en paralelo 10 documentos, cada uno en su propia conexión
  Entonces los 10 se registran sin errores de clave duplicada
  Y reciben los números "SGD-2027-000001" a "SGD-2027-000010", sin repetidos ni huecos
  Y existe una sola fila de 2027 en secuencia_documento, con ultimo = 10
```

### CA-RADM-09 · El número lo asigna el sistema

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

### CA-RADM-10 · Número inmutable

**Issue:** #19 · **Verifica:** BR-03

```gherkin
Escenario: El número no se puede editar, ni siquiera en un documento devuelto
  Dado el documento "SGD-2026-000001" DEVUELTO a la oficina de origen, a cargo de "reg.ana"
  Cuando "reg.ana" intenta cambiar su número
  Entonces la API responde 422
  Y el número sigue siendo "SGD-2026-000001"
```

### CA-RADM-11 · Advertencia de posible duplicado

**Issue:** #19 · **Verifica:** BR-07, BR-70

```gherkin
Escenario: Se advierte un posible duplicado sin bloquear
  Dado un "MEMO" registrado hace 3 días de "Dirección General" con asunto "Revisión de contrato"
  Cuando "reg.ana" registra otro "MEMO" de "Dirección General" con asunto "Revisión de contrato"
  Entonces ve la advertencia "Posible duplicado" con el número del documento anterior
  Y puede confirmar el registro, que recibe un número nuevo
  Y la bitácora registra la advertencia de duplicado

Esquema del escenario: Solo hay advertencia si coinciden todas las condiciones
  Dado un "MEMO" registrado a mano hace <dias> días de "Dirección General" con asunto "Revisión de contrato"
  Cuando "reg.ana" registra a mano un "<tipo>" de "<de>" con asunto "<asunto>"
  Entonces <resultado>

  Ejemplos:
    | dias | tipo | de                 | asunto                 | resultado                                       |
    | 8    | MEMO | Dirección General  | Revisión de contrato   | no ve ninguna advertencia (fuera de los 7 días) |
    | 3    | OFI  | Dirección General  | Revisión de contrato   | no ve ninguna advertencia (otro tipo)           |
    | 3    | MEMO | Recursos Humanos   | Revisión de contrato   | no ve ninguna advertencia (otro remitente)      |
    | 3    | MEMO | Dirección General  | Renovación de póliza   | no ve ninguna advertencia (otro asunto)         |
```

### CA-RADM-12 · Edición de datos solo en DEVUELTO

**Issue:** #19 · **Verifica:** BR-12, BR-35, BR-52, BR-70

```gherkin
Escenario: Editar un documento devuelto a la oficina de origen deja antes y después en la bitácora
  Dado un "MEMO" registrado por "reg.ana" y DEVUELTO a la oficina de origen, a cargo de "reg.ana", con asunto "Revisión de contrato"
  Cuando "reg.ana" cambia el asunto a "Revisión de contrato de arriendo"
  Entonces el documento muestra el nuevo asunto y actualizado_por es "reg.ana"
  Y la bitácora tiene un evento con asunto "Revisión de contrato" en "antes" y "Revisión de contrato de arriendo" en "despues"

Esquema del escenario: Quién puede editar un documento devuelto a la oficina de origen
  Dado un "MEMO" registrado por "reg.ana" en el área MESA y DEVUELTO a la oficina de origen, a cargo de "reg.ana"
  Y "<usuario>" <situacion>
  Cuando "<usuario>" cambia su descripción
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario  | situacion                                                                 | resultado         |
    | reg.ana  | es la registradora y tiene "REGISTRO · EDITAR · todos"                    | aceptado          |
    | reg.ana  | es la registradora, pero en este ejemplo se le revocó "REGISTRO · EDITAR" | rechazado (403)   |
    | con.rosa | es del área MESA y tiene "REGISTRO · EDITAR · ADMINISTRATIVO"             | rechazado (403): no está a su cargo |
    | rev.luis | tiene "REGISTRO · EDITAR · todos" pero el documento no está a su cargo    | rechazado (403)   |

Esquema del escenario: Fuera de DEVUELTO los datos no se editan
  Dado un "MEMO" registrado por "reg.ana" en estado <estado>
  Cuando "<usuario>" intenta cambiar su asunto
  Entonces la API responde 409

  Ejemplos:
    | estado     | usuario  |
    | EN_TRAMITE | reg.ana  |
    | EN_TRAMITE | rev.luis |
    | FINALIZADO | reg.ana  |

Escenario: No se cambia el tipo ni la categoría después del registro
  Dado un "MEMO" DEVUELTO a la oficina de origen, a cargo de "reg.ana"
  Cuando "reg.ana" intenta cambiar su tipo a "OFI"
  Entonces la API responde 422
  Y ningún documento puede cambiar su categoría en ningún estado
```

### CA-RADM-13 · Marca de confidencial heredada del tipo

**Issue:** #19 · **Verifica:** BR-08, BR-62

```gherkin
Escenario: El documento hereda la marca de un tipo confidencial por defecto
  Dado el tipo "OFI" con confidencial_por_defecto = true
  Cuando "reg.ana" registra un "OFI" válido sin indicar la marca
  Entonces el documento queda con confidencial = true

Escenario: El registrador no puede quitar la marca que exige el tipo
  Dado el tipo "OFI" con confidencial_por_defecto = true
  Cuando "reg.ana" registra un "OFI" válido con confidencial = false
  Entonces la API responde 422 con el error "El tipo exige que el documento sea confidencial"
  Y no se crea el documento ni se consume un correlativo

Escenario: El registrador puede marcar como confidencial un documento de un tipo no confidencial
  Dado el tipo "MEMO" con confidencial_por_defecto = false
  Cuando "reg.ana" registra un "MEMO" válido con confidencial = true
  Entonces el documento queda con confidencial = true
  Y "con.rosa", que no actuó sobre él ni tiene "EXPEDIENTES · VER_CONFIDENCIAL", no lo encuentra (404)

Escenario: Sin marca, un documento de un tipo no confidencial queda visible para quien tiene VER
  Cuando "reg.ana" registra un "MEMO" válido sin indicar la marca
  Entonces el documento queda con confidencial = false
```

### CA-RADM-14 · Cambio de la marca de confidencial después del registro

**Issue:** #19 · **Verifica:** BR-08, BR-52, BR-70

```gherkin
Escenario: Quien puede editar el documento cambia la marca y queda en la bitácora
  Dado un "MEMO" registrado por "reg.ana", con confidencial = false, DEVUELTO a la oficina de origen a cargo de "reg.ana"
  Cuando "reg.ana" lo marca como confidencial
  Entonces el documento queda con confidencial = true
  Y la bitácora tiene un evento con confidencial false en "antes" y true en "despues"

Esquema del escenario: Quien no puede editar el documento no cambia la marca
  Dado un "MEMO" registrado por "reg.ana" en estado <estado>, con confidencial = false
  Cuando "<usuario>" intenta marcarlo como confidencial
  Entonces la API responde <codigo>
  Y el documento sigue con confidencial = false

  Ejemplos:
    | estado                                    | usuario    | codigo |
    | DEVUELTO a la oficina de origen (reg.ana) | rev.luis   | 403    |
    | EN_TRAMITE                                | reg.ana    | 409    |

Escenario: Nadie quita la marca cuando el tipo la exige
  Dado el tipo "OFI" con confidencial_por_defecto = true
  Y un "OFI" confidencial DEVUELTO a la oficina de origen, a cargo de "reg.ana"
  Cuando "reg.ana" intenta dejarlo con confidencial = false
  Entonces la API responde 422 con el error "El tipo exige que el documento sea confidencial"
  Y "adm.carlos" tampoco puede quitarla (422)
```

---

## 10. Registro de documento de valor (#20)

### CA-RVAL-01 · Registro de una orden de compra

**Issue:** #20 · **Verifica:** BR-01, BR-02, BR-04, BR-14, BR-16, BR-17, BR-32

```gherkin
Escenario: Registrar una orden de compra inicia su trámite
  Dado que el último número de 2026 es "SGD-2026-000081", asignado a un documento administrativo
  Cuando "reg.ana", desde el menú "De valor", registra una "OC" de subtipo "BIENES", monto 1500.00, proveedor/acreedor "Papelera Central S.A.", descripción "Resmas de papel" y centro_costo "CC-10"
  Entonces el documento recibe el número "SGD-2026-000082"
  Y queda EN_TRAMITE con categoría VALOR, en la etapa 1 "Revisión" (FIN)
  Y el monto se muestra como "B/. 1,500.00"
  Y remitente, destinatario y asunto quedan nulos
  Y fecha_vencimiento queda nula, porque es opcional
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
    | proveedor/acreedor   |
    | descripción          |
```

### CA-RVAL-03 · Menú separado: sin campos administrativos

**Issue:** #20 · **Verifica:** BR-10, BR-14, BR-16

```gherkin
Escenario: El formulario de valor tiene sus propios campos
  Cuando "reg.ana" abre el registro del menú "De valor"
  Entonces el formulario muestra tipo, subtipo, monto en B/., proveedor/acreedor, descripción, fecha de vencimiento opcional, los campos adicionales del tipo y la opción de cargar un PDF para extraer los datos
  Y no muestra de, para, asunto ni ningún selector de moneda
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

### CA-RVAL-06 · Monto en balboas

**Issue:** #20 · **Verifica:** BR-16

```gherkin
Esquema del escenario: El monto es mayor que 0 y tiene como máximo 2 decimales
  Cuando "reg.ana" registra una "OC" válida con monto <monto>
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | monto    | resultado                                            |
    | 0        | rechazado: "El monto debe ser mayor que 0"           |
    | -10.00   | rechazado: "El monto debe ser mayor que 0"           |
    | 10.555   | rechazado: "El monto admite como máximo 2 decimales" |
    | 0.01     | aceptado y se muestra "B/. 0.01"                     |
    | 25000.50 | aceptado y se muestra "B/. 25,000.50"                |

Escenario: No existen otras monedas
  Cuando "reg.ana" envía a la API una "OC" válida con monto 1500.00 y un campo "moneda" con valor "EUR"
  Entonces la API responde 422, porque "moneda" no es un campo del documento
  Y no se crea el documento
```

### CA-RVAL-07 · Proveedor/acreedor inexistente

**Issue:** #20 · **Verifica:** BR-17, BR-60, BR-61

```gherkin
Escenario: Crear el tercero desde el registro con permiso
  Dado que "reg.ana" tiene "ADMINISTRACION · CREAR · VALOR"
  Y no existe un tercero con identificación "RUC-400"
  Cuando "reg.ana" crea, desde el formulario de registro, el tercero "Imprenta Sur" con identificación "RUC-400"
  Entonces el tercero queda seleccionado como proveedor/acreedor del documento

Esquema del escenario: Sin el permiso con alcance VALOR no se crea el tercero
  Dado que "reg.ana" <situacion>
  Cuando abre el registro de una "OC"
  Entonces no ve la opción "Crear tercero"
  Y una llamada directa a la API para crear el tercero responde 403

  Ejemplos:
    | situacion                                                         |
    | no tiene ningún permiso "ADMINISTRACION · CREAR"                  |
    | solo tiene "ADMINISTRACION · CREAR · ADMINISTRATIVO"              |
```

### CA-RVAL-08 · Advertencia de posible duplicado en valor

**Issue:** #20 · **Verifica:** BR-07

```gherkin
Escenario: Misma orden de compra registrada dos veces en la semana
  Dado una "OC" registrada hace 2 días con proveedor/acreedor "Papelera Central S.A." y monto 1500.00
  Cuando "reg.ana" registra otra "OC" con el mismo proveedor/acreedor y el mismo monto
  Entonces ve la advertencia "Posible duplicado" y puede confirmar el registro

Esquema del escenario: Sin coincidencia total no hay advertencia
  Dado una "OC" registrada a mano hace 2 días con proveedor/acreedor "Papelera Central S.A." y monto 1500.00
  Cuando "reg.ana" registra a mano un "<tipo>" con proveedor/acreedor "<tercero>" y monto <monto>
  Entonces no ve ninguna advertencia de duplicado

  Ejemplos:
    | tipo | tercero                    | monto   |
    | OC   | Papelera Central S.A.      | 1500.01 |
    | OC   | Servicios Técnicos Ltda.   | 1500.00 |
    | CONT | Papelera Central S.A.      | 1500.00 |
```

### CA-RVAL-09 · Fecha de vencimiento opcional

**Issue:** #20 · **Verifica:** BR-13, BR-14

```gherkin
Escenario: Un contrato se registra con fecha de vencimiento
  Cuando "reg.ana" registra un "CONT" válido de subtipo "ARRENDAMIENTO" con fecha de vencimiento "2027-12-31"
  Entonces documento.fecha_vencimiento es "2027-12-31"

Escenario: Un documento de valor sin fecha de vencimiento es válido
  Cuando "reg.ana" registra un "CONT" válido sin fecha de vencimiento
  Entonces el documento queda EN_TRAMITE con fecha_vencimiento nula

Escenario: Un documento administrativo no admite fecha de vencimiento
  Cuando "reg.ana" envía a la API de registro administrativo un "MEMO" válido con fecha de vencimiento "2027-12-31"
  Entonces la API responde 422
```

---

## 11. Extracción de datos desde PDF y reglas de extracción (#32)

### CA-EXT-01 · Configurar las reglas de extracción de un tipo

**Issue:** #32 · **Verifica:** BR-18, BR-25, BR-50, BR-63

```gherkin
Escenario: El administrador define reglas por etiqueta y por patrón
  Cuando "adm.carlos" define para el tipo "OFI" la regla del campo "asunto" con el método ETIQUETA y la etiqueta "Asunto:"
  Y la regla del campo "descripcion" con el método PATRON y el patrón "Descripción:\s*(.+)"
  Entonces existen dos filas activas en regla_extraccion para "OFI"
  Y la bitácora tiene un evento por cada regla con sus datos en "despues"

Esquema del escenario: Reglas inválidas
  Cuando "adm.carlos" intenta guardar para el tipo "<tipo>" una regla <regla>
  Entonces la API responde 422 con el error "<error>"
  Y no se crea ninguna regla

  Ejemplos:
    | tipo | regla                                                          | error                                         |
    | OFI  | del campo "monto"                                              | El campo no pertenece al tipo                 |
    | MEMO | del campo "color", que no es base ni clave de un campo del tipo | El campo no pertenece al tipo                 |
    | MEMO | del campo "asunto", que ya tiene una regla                     | El campo ya tiene una regla de extracción     |
    | OFI  | PATRON del campo "asunto" con el patrón "Asunto:.+", sin grupo  | El patrón debe tener un grupo de captura      |
    | OFI  | PATRON del campo "asunto" con el patrón "Asunto:(", inválido    | El patrón no es una expresión regular válida  |
    | OFI  | ETIQUETA del campo "asunto" sin etiqueta                        | La regla por etiqueta exige una etiqueta      |

Escenario: Una regla desactivada deja de aplicarse y no se borra
  Cuando "adm.carlos" desactiva la regla del campo "asunto" de "MEMO"
  Entonces la regla sigue existiendo con activo = false
  Y al cargar "memo-dg.pdf" el asunto queda vacío
```

### CA-EXT-02 · El formulario se prellena con los datos extraídos

**Issue:** #32 · **Verifica:** BR-02, BR-06, BR-25

```gherkin
Escenario: Cargar un PDF prellena el formulario sin registrar nada
  Dado que el último número de 2026 es "SGD-2026-000100"
  Cuando "reg.ana", desde el menú "Administrativos", elige el tipo "MEMO" y carga "memo-dg.pdf"
  Entonces "POST /api/v1/documentos/administrativos/extraer" responde con los valores propuestos:
    | campo        | valor                                        |
    | de           | Dirección General                            |
    | para         | Legal                                        |
    | asunto       | Revisión de contrato                         |
    | descripción  | Solicita revisión del contrato de arriendo   |
  Y la respuesta incluye el nombre "memo-dg.pdf" y el SHA-256 documentado del fixture
  Y el formulario muestra esos valores para que "reg.ana" los revise
  Y no se crea ningún documento, movimiento ni evento "documento.registrar", y no se consume ningún correlativo

Escenario: El usuario corrige un valor extraído antes de confirmar
  Dado el formulario de "MEMO" prellenado desde "memo-dg.pdf"
  Cuando "reg.ana" cambia el asunto a "Revisión del contrato de arriendo 2027", completa la prioridad "media" y confirma
  Entonces el documento se registra con el asunto "Revisión del contrato de arriendo 2027"
  Y recibe el número "SGD-2026-000101"

Escenario: Los valores de un documento de valor se normalizan
  Cuando "reg.ana", desde el menú "De valor", elige el tipo "OC" y carga "oc-papelera.pdf"
  Entonces el formulario propone monto 1500.00 (mostrado como "B/. 1,500.00"), proveedor/acreedor "Papelera Central S.A.", descripción "Resmas de papel" y centro_costo "CC-10"
  Y el subtipo queda vacío para elegirlo a mano
```

### CA-EXT-03 · Un campo sin regla o sin valor queda vacío

**Issue:** #32 · **Verifica:** BR-05, BR-17, BR-25

```gherkin
Escenario: Un campo sin regla queda vacío y se llena a mano
  Cuando "reg.ana" elige el tipo "MEMO" y carga "memo-dg.pdf"
  Entonces el campo "prioridad", que no tiene regla, queda vacío
  Cuando "reg.ana" confirma el formulario sin completar "prioridad"
  Entonces la API responde 422 indicando el campo "prioridad", igual que en un registro manual

Escenario: Un valor que no se encuentra en el texto queda vacío
  Cuando "reg.ana" elige el tipo "OC" y carga "oc-sin-centro.pdf"
  Entonces centro_costo queda vacío, porque el texto no tiene la etiqueta "Centro de costo:"
  Y el proveedor/acreedor queda vacío, porque no existe un tercero con identificación "RUC-999"
  Y el monto y la descripción se prellenan con los valores del PDF

Escenario: Un tipo sin reglas deja vacío todo el formulario
  Cuando "reg.ana" elige el tipo "OFI" y carga "memo-dg.pdf"
  Entonces todos los campos del formulario quedan vacíos
  Y la respuesta guarda el nombre y el SHA-256 del PDF para el registro
```

### CA-EXT-04 · Un PDF escaneado sin texto no se procesa

**Issue:** #32 · **Verifica:** BR-05, BR-06

```gherkin
Escenario: El PDF sin texto seleccionable se rechaza y el documento se registra a mano
  Cuando "reg.ana" elige el tipo "MEMO" y carga "escaneado.pdf"
  Entonces la API responde 422 con el error "El PDF no tiene texto seleccionable; registre el documento a mano"
  Y el formulario queda vacío y no se guarda ningún dato del archivo
  Cuando "reg.ana" registra el "MEMO" a mano
  Entonces el documento queda EN_TRAMITE con pdf_origen_nombre y pdf_origen_sha256 nulos
```

### CA-EXT-05 · Archivo inválido

**Issue:** #32 · **Verifica:** BR-06, BR-90

```gherkin
Esquema del escenario: Solo se procesan PDF dentro del tamaño máximo
  Dado el parámetro pdf_max_mb = 20
  Cuando "reg.ana" elige el tipo "MEMO" y carga "<archivo>"
  Entonces la API responde <estado> con el error "<error>"
  Y no se crea ningún documento ni se consume un correlativo

  Ejemplos:
    | archivo    | estado | error                                   |
    | foto.jpg   | 415    | El archivo debe ser un PDF              |
    | falso.pdf  | 415    | El archivo debe ser un PDF              |
    | grande.pdf | 413    | El PDF supera el tamaño máximo          |
```

### CA-EXT-06 · Permiso para extraer

**Issue:** #32 · **Verifica:** BR-60, BR-61

```gherkin
Escenario: Extraer exige poder registrar el tipo
  Dado el usuario "con.rosa", sin ningún permiso "REGISTRO · CREAR"
  Cuando llama a "POST /api/v1/documentos/administrativos/extraer" con el tipo "MEMO" y "memo-dg.pdf"
  Entonces la API responde 403
  Y el archivo no se procesa
```

### CA-EXT-07 · El archivo no queda guardado

**Issue:** #32 · **Verifica:** BR-06, BR-50

```gherkin
Escenario: Solo se conservan el nombre y el hash del PDF de origen
  Dado un "MEMO" registrado desde "memo-dg.pdf"
  Entonces documento.pdf_origen_nombre es "memo-dg.pdf" y documento.pdf_origen_sha256 es el SHA-256 documentado del fixture
  Y ninguna tabla de la base de datos contiene los bytes del archivo
  Y el sistema de archivos del contenedor "api" no contiene ninguna copia del archivo después de la petición
  Y la ficha del documento muestra el nombre y el hash del PDF de origen, sin ninguna opción de descarga
  Y no existe ninguna ruta de la API para descargar o adjuntar un PDF (404)

Escenario: Una extracción que no se confirma no deja rastro del archivo
  Cuando "reg.ana" carga "memo-dg.pdf" y abandona el formulario sin confirmar
  Entonces no queda ningún documento ni ningún archivo
```

### CA-EXT-08 · Advertencia de duplicado por hash del PDF

**Issue:** #32 · **Verifica:** BR-07, BR-70

```gherkin
Escenario: Cargar un PDF que ya originó un registro advierte sin bloquear
  Dado el documento "SGD-2026-000090" registrado hace 30 días desde "memo-dg.pdf"
  Cuando "reg.ana" elige el tipo "MEMO" y carga otra vez "memo-dg.pdf", ahora con el nombre "copia.pdf"
  Entonces la respuesta de extracción incluye la advertencia "Posible duplicado: el PDF ya originó SGD-2026-000090"
  Y "reg.ana" puede confirmar el registro, que recibe un número nuevo
  Y la bitácora registra la advertencia de duplicado

Escenario: Un PDF distinto no genera la advertencia por hash
  Dado el documento "SGD-2026-000090" registrado desde "memo-dg.pdf"
  Cuando "reg.ana" elige el tipo "OC" y carga "oc-papelera.pdf"
  Entonces la respuesta no incluye ninguna advertencia de duplicado por hash
```

### CA-EXT-09 · Límite de extracciones por usuario

**Issue:** plan de mejora, pendientes del contrato · **Verifica:** BR-06

```gherkin
Escenario: La extracción número 21 de un minuto responde 429
  Dado que "reg.ana" hizo 20 peticiones de extracción en el último minuto, válidas o no
  Cuando hace otra, en cualquiera de las dos categorías
  Entonces la respuesta es 429 con el código "DEMASIADAS_SOLICITUDES" y la cabecera Retry-After en segundos
  Y "reg.luis" puede seguir extrayendo, porque el límite es de cada usuario
```

---

## 12. Configuración de flujos (#21)

### CA-FLU-01 · Configurar un flujo con etapas en orden

**Issue:** #21 · **Verifica:** BR-30, BR-45, BR-63

```gherkin
Escenario: El administrador define el flujo de un tipo
  Dado el tipo "CIRC" sin flujo
  Cuando "adm.carlos" configura para "CIRC" la etapa 1 "Revisión" (LEG, REVISOR, comentario requerido) y la etapa 2 "Aprobación" (GER, APROBADOR)
  Entonces "CIRC" tiene un flujo vigente versión 1 con 2 etapas ordenadas
  Y las etapas no tienen plazo propio: ambas usan el parámetro plazo_oficina_dias
  Y la bitácora tiene el evento de configuración del flujo

Escenario: No se define un plazo por etapa
  Cuando "adm.carlos" envía a la API una etapa con un plazo de 5 días hábiles
  Entonces la API responde 422, porque el plazo es el mismo para todas las oficinas
```

### CA-FLU-02 · Etapa incompleta

**Issue:** #21 · **Verifica:** BR-30

```gherkin
Esquema del escenario: Toda etapa indica área y rol responsable
  Cuando "adm.carlos" guarda una etapa sin "<dato>"
  Entonces la API responde 422 indicando "<dato>"

  Ejemplos:
    | dato             |
    | área             |
    | rol responsable  |
```

### CA-FLU-03 · Versionado del flujo

**Issue:** #21 · **Verifica:** BR-30, BR-31

```gherkin
Escenario: Modificar un flujo crea una versión nueva y no afecta a los documentos en trámite
  Dado el documento "SGD-2026-000100" de tipo "MEMO" en trámite con el flujo versión 1
  Cuando "adm.carlos" agrega al flujo de "MEMO" una etapa 3 "Visto bueno de Dirección" (GER, APROBADOR)
  Entonces "MEMO" tiene el flujo versión 2 como único vigente y la versión 1 deja de estar vigente
  Y "SGD-2026-000100" termina su trámite con las 2 etapas de la versión 1
  Y un "MEMO" registrado después del cambio recorre las 3 etapas de la versión 2
```

### CA-FLU-04 · Configurar un umbral de monto

**Issue:** #21 · **Verifica:** BR-16, BR-38, BR-63

```gherkin
Escenario: El administrador define la etapa adicional por monto
  Cuando "adm.carlos" configura en el flujo de "OC" un umbral de B/. 10,000.00 con la etapa adicional "Aprobación de Gerencia" (GER, APROBADOR) en la posición 3
  Entonces existe un umbral_monto con monto_desde 10000.00 asociado a una etapa con es_adicional = true y orden 3
  Y la etapa aplica a los documentos cuyo monto sea mayor o igual a B/. 10,000.00
  Y la bitácora tiene el evento de configuración
```

### CA-FLU-05 · Tipo sin flujo vigente

**Issue:** #21 · **Verifica:** BR-02, BR-30, BR-32

```gherkin
Escenario: No se registra un documento cuyo tipo no tiene flujo
  Dado el tipo "CIRC" activo y sin flujo vigente
  Y que el último número de 2026 es "SGD-2026-000150"
  Cuando "reg.ana" intenta registrar un "CIRC" válido
  Entonces la API responde 409 con el error "El tipo no tiene un flujo vigente"
  Y no se crea el documento ni se consume un correlativo
  Y el siguiente documento registrado recibe "SGD-2026-000151"
```

### CA-FLU-06 · Advertencia de etapas sin usuarios u oficinas inactivas

**Issue:** #21 · **Verifica:** BR-43, BR-48

```gherkin
Escenario: Configurar una etapa sin usuarios con su rol en su oficina genera una advertencia
  Dado el área "COM" activa, cuyo único usuario es su jefe "apr.nico", con rol APROBADOR
  Cuando "adm.carlos" configura para "CIRC" la etapa 1 "Revisión" (COM, REVISOR)
  Entonces el flujo se guarda
  Y la respuesta incluye la advertencia "La etapa 1 no tiene usuarios activos con el rol REVISOR en COM"
  Cuando se ejecuta el job de plazos
  Entonces "adm.carlos" recibe una notificación CONFIG_FLUJO sobre la etapa 1 de "CIRC"
  Y una segunda ejecución del job no duplica la notificación

Escenario: Una oficina desactivada que usa un flujo vigente genera un aviso
  Dado que la etapa 3 "Aprobación de Gerencia" del flujo vigente de "OC" está en GER
  Cuando "adm.carlos" desactiva el área GER
  Entonces la desactivación se guarda y ve la advertencia "La oficina GER la usa el flujo vigente de OC"
  Cuando se ejecuta el job de plazos
  Entonces los usuarios con "ADMINISTRACION · CONFIGURAR" reciben una notificación CONFIG_FLUJO

Escenario: Desactivar al último usuario con el rol de una etapa genera el aviso
  Dado que en este escenario "rev.pedro" y "multi.raul" son los únicos usuarios con rol REVISOR en FIN
  Cuando "adm.carlos" desactiva a "rev.pedro" y a "multi.raul"
  Y se ejecuta el job de plazos
  Entonces "adm.carlos" recibe una notificación CONFIG_FLUJO sobre la etapa 1 "Revisión" de "OC"
```

---

## 13. Motor de tramitación (#22)

### CA-TRA-01 · El trámite empieza al registrar

**Issue:** #22 · **Verifica:** BR-32, BR-38, BR-39, BR-45, BR-48

```gherkin
Escenario: Al registrar, el documento entra directamente en la primera etapa
  Cuando "reg.ana" registra un "MEMO" válido el lunes "2026-12-14 09:00"
  Entonces el documento está EN_TRAMITE en la etapa 1 "Revisión" (LEG), con flujo_id de la versión vigente
  Y su único movimiento es REGISTRAR, con etapa_id de la etapa 1, area_id de LEG y estado_nuevo EN_TRAMITE
  Y oficina_ingreso_en es "2026-12-14 09:00" y el semáforo es "en tiempo"
  Y "rev.luis" y "rev.tomas" reciben una notificación ASIGNADO y ven el documento en su bandeja "Administrativos"

Escenario: No existe un paso de envío aparte
  Dado un "MEMO" recién registrado
  Cuando se llama a "POST /api/v1/documentos/administrativos/:id/acciones/enviar"
  Entonces la API responde 404
  Y ningún documento tiene el estado REGISTRADO ni un movimiento ENVIAR

Escenario: Una orden de compra grande también empieza en la etapa 1
  Cuando "reg.ana" registra una "OC" válida de monto 15000.00
  Entonces el documento está EN_TRAMITE en la etapa 1 "Revisión" (FIN), la primera que le aplica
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
  Entonces el documento pasa a FINALIZADO y ya no tiene etapa ni oficina actual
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
    | OC   | Aprobación | el campo opcional centro_costo está vacío  | Falta el campo requerido centro_costo  |
```

### CA-TRA-05 · Rechazar con motivo

**Issue:** #22 · **Verifica:** BR-34, BR-39, BR-40

```gherkin
Escenario: Rechazar cierra el trámite
  Dado un "MEMO" en la etapa 1
  Cuando "rev.luis" lo rechaza con el motivo "NO_CORRESPONDE" y el comentario "Corresponde a Recursos Humanos"
  Entonces el documento pasa a RECHAZADO
  Y existe un movimiento RECHAZAR con motivo_id de "NO_CORRESPONDE" y el comentario "Corresponde a Recursos Humanos"
  Y ninguna acción de tramitación posterior es posible (409)
```

### CA-TRA-06 · Rechazar sin motivo o sin comentario

**Issue:** #22 · **Verifica:** BR-34

```gherkin
Esquema del escenario: El rechazo exige un motivo del catálogo y un comentario
  Dado un "MEMO" en la etapa 1
  Cuando "rev.luis" intenta rechazarlo <situacion>
  Entonces la API responde 422 con el error "<error>"
  Y el documento sigue EN_TRAMITE en la etapa 1

  Ejemplos:
    | situacion                                              | error                                    |
    | sin motivo y con un comentario                         | El rechazo exige un motivo               |
    | con el motivo "NO_CORRESPONDE" y sin comentario        | El rechazo exige un comentario           |
    | con un motivo que no existe en el catálogo             | El rechazo exige un motivo               |
```

### CA-TRA-07 · Devolver a una etapa anterior

**Issue:** #22 · **Verifica:** BR-35, BR-39, BR-41, BR-48, BR-49

```gherkin
Escenario: Devolver lleva el documento a la bandeja de la oficina de una etapa anterior
  Dado un "MEMO" en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo devuelve a la etapa 1 con el motivo "FALTA_INFO" y el comentario "Falta el anexo B"
  Entonces el documento queda en la etapa 1 con estado DEVUELTO, en la bandeja de LEG y con responsable_usuario_id nulo
  Y existe un movimiento DEVOLVER con etapa_destino_id de la etapa 1, motivo_id de "FALTA_INFO" y el comentario "Falta el anexo B"
  Y el plazo vuelve a empezar en LEG desde la hora de la devolución
  Y los usuarios con rol REVISOR del área LEG ("rev.luis" y "rev.tomas") reciben una notificación de tipo DEVUELTO
```

### CA-TRA-08 · Devolver sin motivo, comentario o destino

**Issue:** #22 · **Verifica:** BR-35

```gherkin
Esquema del escenario: La devolución exige motivo, comentario y destino
  Dado un "MEMO" en la etapa 2
  Cuando "apr.marta" intenta devolverlo <situacion>
  Entonces la API responde 422 con el error "<error>"
  Y el documento sigue EN_TRAMITE en la etapa 2

  Ejemplos:
    | situacion                                                        | error                                 |
    | a la etapa 1, sin motivo y con comentario                        | La devolución exige un motivo         |
    | a la etapa 1, con el motivo "FALTA_INFO" y sin comentario        | La devolución exige un comentario     |
    | sin destino, con el motivo "FALTA_INFO" y un comentario          | La devolución exige un destino        |
```

### CA-TRA-09 · Destino de la devolución inválido

**Issue:** #22 · **Verifica:** BR-35

```gherkin
Escenario: El destino de la devolución debe ser una etapa anterior o la oficina de origen
  Dado un documento de un flujo de 3 etapas en la etapa 2
  Cuando su responsable intenta devolverlo a la etapa 2 o a la etapa 3
  Entonces la API responde 422 con el error "Debe elegir una etapa anterior o la oficina de origen"

Escenario: Desde la etapa 1 el único destino posible es la oficina de origen
  Dado un "MEMO" en la etapa 1 "Revisión"
  Cuando "rev.luis" intenta devolverlo a la etapa 1 con motivo y comentario
  Entonces la API responde 422 con el error "Debe elegir una etapa anterior o la oficina de origen"
  Y el formulario de devolución de la etapa 1 solo ofrece el destino «Oficina de origen (registrador)»
```

### CA-TRA-10 · Reenviar un documento devuelto a una etapa

**Issue:** #22 · **Verifica:** BR-35, BR-49, BR-52

```gherkin
Escenario: El responsable corrige, reenvía y el documento recorre de nuevo las etapas siguientes
  Dado un "MEMO" que "apr.marta" devolvió desde la etapa 2 a la etapa 1, en estado DEVUELTO en la bandeja de LEG
  Cuando "rev.luis", que tiene "REGISTRO · EDITAR · todos", edita la descripción y lo reenvía el miércoles "2026-12-16 10:00"
  Entonces el documento vuelve a EN_TRAMITE en la etapa 1
  Y oficina_ingreso_en es "2026-12-16 10:00" y oficina_vence_en es el final del viernes "2027-01-29"
  Y existe un movimiento REENVIAR
  Y la bitácora tiene la edición con la descripción antes y después
  Cuando "rev.luis" aprueba la etapa 1
  Entonces el documento entra de nuevo en la etapa 2 "Aprobación"
  Y solo pasa a FINALIZADO cuando "apr.marta" aprueba otra vez la etapa 2

Esquema del escenario: En DEVUELTO solo edita quien quedó a cargo
  Dado un "MEMO" registrado por "reg.ana" y devuelto a la etapa 1, en la bandeja de LEG
  Cuando "<usuario>" intenta cambiar su descripción
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario   | resultado                                                |
    | rev.luis  | aceptado (REVISOR de LEG, responsable de la etapa 1)     |
    | reg.ana   | rechazado (403): el documento no está a su cargo         |
    | apr.marta | rechazado (403): la etapa 1 no es de su rol              |
```

### CA-TRA-11 · Usuario no autorizado para la etapa

**Issue:** #22 · **Verifica:** BR-36, BR-60, BR-61

```gherkin
Esquema del escenario: Solo actúa quien tiene el rol, la oficina y el permiso de la etapa
  Dado un "MEMO" en la etapa 1 "Revisión" (LEG, REVISOR), sin responsable asignado
  Cuando "<usuario>" intenta aprobarlo
  Entonces la API responde 403
  Y el documento no cambia

  Ejemplos:
    | usuario    | motivo                                                       |
    | rev.pedro  | tiene el rol REVISOR pero pertenece al área FIN              |
    | apr.marta  | pertenece a LEG pero no tiene el rol REVISOR                 |
    | rev.luis   | es REVISOR de LEG, pero en este ejemplo se revocó TRAMITACION · APROBAR · todos del rol REVISOR |
```

### CA-TRA-12 · Un mismo usuario aprueba etapas consecutivas

**Issue:** #22 · **Verifica:** BR-36, BR-37 (sin segregación de funciones)

```gherkin
Escenario: Un usuario con el rol puede aprobar dos etapas consecutivas del mismo documento
  Dado una "OC" de 2000.00 registrada por "reg.ana"
  Y "multi.raul" aprobó la etapa 1 "Revisión"
  Cuando "multi.raul" aprueba la etapa 2 "Aprobación"
  Entonces la API responde 200 y la "OC" queda FINALIZADA
```

### CA-TRA-13 · El registrador puede aprobar su documento de valor

**Issue:** #22 · **Verifica:** BR-37 (sin segregación de funciones)

```gherkin
Escenario: Quien registró un documento de valor también lo aprueba
  Dado que "apr.jorge" también tiene "REGISTRO · CREAR · VALOR" y registró una "OC"
  Y la "OC" está en la etapa 2 "Aprobación"
  Cuando "apr.jorge" la aprueba
  Entonces la API responde 200
```

### CA-TRA-14 · Umbral de monto que agrega una etapa

**Issue:** #22 · **Verifica:** BR-16, BR-38

```gherkin
Esquema del escenario: La etapa adicional se agrega según el monto en balboas
  Dado una "OC" de monto <monto> registrada por "reg.ana"
  Cuando se aprueban la etapa 1 y la etapa 2 "Aprobación"
  Entonces el documento <resultado>

  Ejemplos:
    | monto    | resultado                                                                    |
    | 15000.00 | pasa a la etapa 3 adicional "Aprobación de Gerencia" (GER)                   |
    | 10000.00 | pasa a la etapa 3, porque B/. 10,000.00 es mayor o igual al umbral          |
    | 9999.99  | pasa a FINALIZADO y la etapa 3 se salta                                      |

Escenario: La etapa adicional exige su propia aprobación
  Dado una "OC" de monto 10000.00 en la etapa 3 "Aprobación de Gerencia"
  Cuando "apr.sofia" la aprueba
  Entonces el documento pasa a FINALIZADO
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

**Issue:** #22 · **Verifica:** BR-40, BR-61

```gherkin
Escenario: Un documento finalizado se archiva
  Dado un "MEMO" FINALIZADO
  Cuando "apr.marta", que tiene "TRAMITACION · ARCHIVAR · todos", lo archiva
  Entonces el documento pasa a ARCHIVADO y existe un movimiento ARCHIVAR

Escenario: Sin el permiso de archivar no se archiva
  Dado un "MEMO" FINALIZADO
  Cuando "rev.luis", que no tiene ningún permiso "TRAMITACION · ARCHIVAR", intenta archivarlo
  Entonces la API responde 403 y el documento sigue FINALIZADO

Esquema del escenario: No hay acciones sobre estados terminales
  Dado un documento en estado <estado>
  Cuando se intenta <accion>
  Entonces la API responde 409 y el estado no cambia

  Ejemplos:
    | estado     | accion                 |
    | ARCHIVADO  | aprobar                |
    | RECHAZADO  | reenviar               |
    | ANULADO    | aprobar                |
    | EN_TRAMITE | archivar               |
```

### CA-TRA-18 · Devolver a la oficina de origen

**Issue:** #22 · **Verifica:** BR-35, BR-45, BR-48, BR-49, BR-52

```gherkin
Escenario: El documento devuelto al registrador vuelve a recorrer todas las etapas
  Dado un "MEMO" registrado por "reg.ana", en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo devuelve a la oficina de origen el lunes "2026-12-14 09:00", con el motivo "FALTA_INFO" y el comentario "Falta el anexo B"
  Entonces el documento queda DEVUELTO con responsable_usuario_id = "reg.ana", area_actual_id de MESA y etapa_actual_id nulo
  Y existe un movimiento DEVOLVER con etapa_destino_id nulo
  Y oficina_ingreso_en es "2026-12-14 09:00" y oficina_vence_en es el final del miércoles "2027-01-27": el plazo también corre en la oficina de origen
  Y "reg.ana" recibe una notificación de tipo DEVUELTO y ve el documento en su bandeja
  Cuando "reg.ana" edita la descripción y lo reenvía el miércoles "2026-12-16 10:00"
  Entonces el documento vuelve a EN_TRAMITE en la etapa 1 "Revisión" (LEG)
  Y oficina_ingreso_en es "2026-12-16 10:00", con el plazo reiniciado en LEG
  Y los usuarios con rol REVISOR del área LEG reciben una notificación ASIGNADO
  Y para llegar a FINALIZADO se deben aprobar otra vez la etapa 1 y la etapa 2

Escenario: Desde la etapa 1 se devuelve a la oficina de origen
  Dado un "MEMO" registrado por "reg.ana", en la etapa 1 "Revisión"
  Cuando "rev.luis" lo devuelve a la oficina de origen con el motivo "FALTA_INFO" y el comentario "Falta el asunto completo"
  Entonces el documento queda DEVUELTO a cargo de "reg.ana", en MESA
```

### CA-TRA-19 · El umbral se reevalúa al reenviar

**Issue:** #22 · **Verifica:** BR-35, BR-38, BR-52

```gherkin
Esquema del escenario: Un cambio de monto durante una devolución cambia las etapas que aplican
  Dado una "OC" registrada por "reg.ana" con monto <monto_inicial>, en la etapa 2 "Aprobación"
  Cuando "apr.jorge" la devuelve a la oficina de origen con el motivo "FALTA_INFO" y un comentario
  Y "reg.ana" cambia el monto a <monto_nuevo> y la reenvía
  Y se aprueban de nuevo la etapa 1 y la etapa 2
  Entonces el documento <resultado>

  Ejemplos:
    | monto_inicial | monto_nuevo | resultado                                              |
    | 9000.00       | 12000.00    | pasa a la etapa 3 "Aprobación de Gerencia"             |
    | 15000.00      | 8000.00     | pasa a FINALIZADO y la etapa 3 se salta                |

Escenario: Si la etapa de destino era la adicional y el monto ya no alcanza el umbral, entra en la siguiente que aplique
  Dado que en este escenario el flujo de "OC" tiene una etapa 4 "Contabilidad" (FIN, REVISOR) después de la etapa adicional 3
  Y una "OC" de monto 15000.00 en la etapa 4, que "rev.pedro" devuelve a la etapa 3 (GER)
  Cuando "apr.sofia", a cargo de la etapa 3 y con "REGISTRO · EDITAR · todos", corrige el monto a 8000.00 y la reenvía
  Entonces el documento entra EN_TRAMITE en la etapa 4 "Contabilidad", porque la etapa 3 ya no aplica
```

### CA-TRA-20 · Devolver y reenviar no cambian quién puede aprobar

**Issue:** #22 · **Verifica:** BR-35, BR-37 (sin segregación de funciones)

```gherkin
Escenario: El mismo usuario recorre el flujo de nuevo tras una devolución
  Dado una "OC" de 2000.00 registrada por "reg.ana"
  Y "multi.raul" aprobó la etapa 1 y "apr.jorge" la devolvió a la etapa 1
  Cuando "multi.raul" la reenvía y aprueba las etapas 1 y 2
  Entonces las dos aprobaciones se aceptan
```

### CA-TRA-21 · Asignar y reasignar un documento

**Issue:** #22 · **Verifica:** BR-36, BR-39, BR-41, BR-48, BR-49

```gherkin
Escenario: El jefe de la oficina asigna un documento a un usuario con el rol de la etapa
  Dado un "MEMO" que entró en la etapa 1 "Revisión" (LEG, REVISOR) el lunes "2026-12-14 09:00" y vence al final del miércoles "2027-01-27"
  Cuando "apr.marta", jefa de LEG, lo asigna a "rev.tomas" el martes "2026-12-15 11:00"
  Entonces documento.responsable_usuario_id es "rev.tomas"
  Y existe un movimiento REASIGNAR con usuario_destino_id "rev.tomas"
  Y oficina_ingreso_en sigue siendo "2026-12-14 09:00" y el vencimiento sigue siendo el final del "2027-01-27"
  Y "rev.tomas" recibe una notificación ASIGNADO
  Y el documento sale de la bandeja de "rev.luis"
  Cuando "rev.luis" intenta aprobarlo
  Entonces la API responde 403
  Pero "rev.tomas" sí puede aprobarlo

Escenario: El jefe reasigna a otro usuario
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando "apr.marta" lo reasigna a "rev.luis"
  Entonces documento.responsable_usuario_id es "rev.luis"
  Y existe un segundo movimiento REASIGNAR, y el vencimiento no cambia

Escenario: También se reasigna un documento devuelto a una etapa
  Dado un "MEMO" DEVUELTO a la etapa 1, en la bandeja de LEG sin usuario asignado
  Cuando "apr.marta" lo asigna a "rev.tomas"
  Entonces documento.responsable_usuario_id es "rev.tomas" y el estado sigue DEVUELTO

Esquema del escenario: Reasignaciones no permitidas
  Dado un "MEMO" en la etapa 1 "Revisión" (LEG, REVISOR)
  Cuando "<actor>" intenta asignarlo a "<destino>"
  Entonces la API responde <codigo>
  Y documento.responsable_usuario_id no cambia

  Ejemplos:
    | actor      | destino    | codigo | motivo                                           |
    | rev.luis   | rev.tomas  | 403    | no es jefe de LEG ni tiene REASIGNAR             |
    | multi.raul | rev.tomas  | 403    | tiene REASIGNAR, pero no es jefe de LEG          |
    | apr.jorge  | rev.tomas  | 403    | es jefe de FIN, no de LEG                        |
    | apr.marta  | con.rosa   | 422    | "con.rosa" no tiene el rol REVISOR de la etapa   |
```

### CA-TRA-22 · Reasignación por el jefe

**Issue:** #22 · **Verifica:** BR-36, BR-41

```gherkin
Escenario: El jefe reasigna a otro usuario con el rol, aunque ya haya aprobado la etapa anterior
  Dado una "OC" de 2000.00 registrada por "apr.jorge" y que "multi.raul" aprobó la etapa 1
  Y que "rev.tomas" (LEG) tiene también el rol APROBADOR
  Cuando "apr.jorge", jefe de FIN, la reasigna a "rev.tomas"
  Entonces existe un movimiento REASIGNAR con usuario_destino_id "rev.tomas"
  Y "rev.tomas" puede aprobar la etapa 2, porque la asignación reemplaza la condición de pertenecer a la oficina
```

### CA-TRA-23 · Usuario que se desactiva con documentos a su cargo

**Issue:** #22 · **Verifica:** BR-41, BR-50, BR-52

```gherkin
Escenario: Los documentos asignados vuelven a la bandeja de la oficina
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando "adm.carlos" desactiva a "rev.tomas"
  Entonces documento.responsable_usuario_id queda nulo
  Y el documento aparece en la bandeja de los usuarios con rol REVISOR del área LEG
  Y "rev.luis" puede aprobarlo
  Y "rev.tomas" sigue existiendo con activo = false

Escenario: Los documentos devueltos al registrador pasan a su oficina de origen
  Dado un "MEMO" registrado por "reg.ana" y DEVUELTO a la oficina de origen, a cargo de "reg.ana"
  Y que en este escenario "con.rosa" (MESA) tiene "REGISTRO · EDITAR · todos" y "TRAMITACION · REENVIAR · todos"
  Cuando "adm.carlos" desactiva a "reg.ana"
  Entonces documento.responsable_usuario_id queda nulo y el documento sigue DEVUELTO en MESA
  Y el documento aparece en la bandeja de los usuarios de MESA con "REGISTRO · EDITAR", entre ellos "con.rosa"
  Y "con.rosa" puede editarlo y reenviarlo
  Pero "rev.luis", que tiene "REGISTRO · EDITAR" y es de LEG, no puede editarlo (403)
```

---

## 14. Seguimiento y semáforo (#23)

### CA-SEG-01 · Ver el estado sin preguntar

**Issue:** #23 · **Verifica:** BR-45, BR-62

```gherkin
Escenario: Seguimiento de un documento en trámite
  Dado un "MEMO" registrado el martes "2026-12-01 09:00", que está en la etapa 1 "Revisión" (LEG)
  Y el reloj del servidor marca "2026-12-03 09:00"
  Cuando "con.rosa", que tiene "SEGUIMIENTO · VER · todos", consulta el documento
  Entonces ve el estado EN_TRAMITE, la etapa "Revisión", la oficina LEG y como responsables a los usuarios con rol REVISOR de LEG
  Y ve que lleva 1 día hábil completo en la oficina y que el plazo vence al final del viernes "2027-01-15"
  Y ve el semáforo "en tiempo"
```

### CA-SEG-02 · Plazo de 30 días hábiles por oficina

**Issue:** #23 · **Verifica:** BR-45, BR-46, BR-90

```gherkin
Escenario: El vencimiento excluye el día de entrada, los fines de semana y los feriados
  Dado que un "MEMO" entra en LEG el viernes "2026-12-04 10:00"
  Cuando se calcula su vencimiento
  Entonces vence al final del miércoles "2027-01-20", el trigésimo día hábil posterior a la entrada
  Y no se cuentan el propio viernes "2026-12-04", los fines de semana ni los feriados "2026-12-08", "2026-12-25" y "2027-01-01"
  Y a las "2027-01-20 23:59" el semáforo todavía no es "vencido"
  Y a las "2027-01-21 00:01" el semáforo es "vencido"

Escenario: Los días se cuentan en hora de Panamá y no en UTC
  Cuando un "MEMO" entra en LEG el jueves "2026-12-03 22:30" de Panamá, que en UTC ya es el viernes "2026-12-04 03:30"
  Entonces el día de entrada es el jueves "2026-12-03"
  Y vence al final del martes "2027-01-19" de Panamá, es decir, en el instante "2027-01-20 05:00" UTC

Escenario: Un día hábil en curso no cuenta
  Dado un "MEMO" que entró en LEG el lunes "2026-12-14 09:00"
  Cuando el reloj marca "2026-12-15 17:00"
  Entonces lleva 0 días hábiles completos en la oficina
  Cuando el reloj marca "2026-12-16 00:01"
  Entonces lleva 1 día hábil completo en la oficina
```

### CA-SEG-03 · Transición de en tiempo a por vencer

**Issue:** #23 · **Verifica:** BR-47, BR-48

```gherkin
Escenario: El semáforo pasa a por vencer al completarse 22 días hábiles y avisa al responsable
  Dado un "MEMO" registrado el lunes "2026-11-16 09:00", que sigue en la etapa 1 "Revisión" (LEG)
  Y el umbral de aviso es floor(30 × 75 %) = 22 días hábiles, que se completan al final del jueves "2026-12-17"
  Cuando el reloj marca "2026-12-17 18:00" y se ejecuta el job de plazos
  Entonces el semáforo es "en tiempo"
  Cuando el reloj marca "2026-12-18 00:01" y se ejecuta el job de plazos
  Entonces el semáforo es "por vencer"
  Y "rev.luis" y "rev.tomas", con rol REVISOR de LEG, reciben una notificación POR_VENCER
  Y una segunda ejecución del job no duplica la notificación
```

### CA-SEG-04 · Transición de por vencer a vencido

**Issue:** #23 · **Verifica:** BR-47, BR-48

```gherkin
Escenario: El semáforo pasa a vencido y avisa también al jefe de la oficina
  Dado el "MEMO" del escenario CA-SEG-03 con semáforo "por vencer", que vence al final del miércoles "2026-12-30"
  Cuando el reloj marca "2026-12-31 00:01" y se ejecuta el job de plazos
  Entonces el semáforo es "vencido"
  Y "rev.luis" y "rev.tomas" reciben una notificación VENCIDO
  Y el jefe de LEG, "apr.marta", recibe una notificación VENCIDO
  Cuando "rev.luis" aprueba el lunes "2027-01-04 09:00"
  Entonces el movimiento APROBAR tiene vencido = true
```

### CA-SEG-05 · Umbral de aviso con floor y porcentaje configurable

**Issue:** #23 · **Verifica:** BR-47, BR-90

```gherkin
Esquema del escenario: El umbral de aviso es floor(plazo × porcentaje)
  Dado el parámetro plazo_oficina_dias = <plazo>
  Y el parámetro semaforo_porcentaje_aviso = <porcentaje>
  Cuando se calcula el umbral de aviso
  Entonces el umbral es <umbral> días hábiles completos

  Ejemplos:
    | plazo | porcentaje | umbral |
    | 30    | 75         | 22     |
    | 30    | 50         | 15     |
    | 30    | 99         | 29     |
    | 10    | 75         | 7      |
    | 1     | 75         | 0      |

Escenario: Con un porcentaje del 50 % el aviso llega antes
  Dado el parámetro semaforo_porcentaje_aviso = 50
  Y un documento que lleva 15 días hábiles completos en su oficina
  Cuando se ejecuta el job de plazos
  Entonces el semáforo es "por vencer"
```

### CA-SEG-06 · Aviso al entrar en la bandeja

**Issue:** #23 · **Verifica:** BR-48

```gherkin
Escenario: El responsable es avisado cuando le llega un documento
  Cuando un "MEMO" entra en la etapa 1 "Revisión"
  Entonces los usuarios con rol REVISOR del área LEG ("rev.luis" y "rev.tomas") reciben una notificación ASIGNADO
  Y el semáforo del documento es "en tiempo"

Escenario: Si el documento tiene un usuario asignado, solo él recibe los avisos de responsable
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando el documento pasa a "por vencer"
  Entonces "rev.tomas" recibe la notificación POR_VENCER
  Y "rev.luis" no la recibe
```

### CA-SEG-07 · Devolver y reenviar reinician el plazo; reasignar no

**Issue:** #23 · **Verifica:** BR-35, BR-41, BR-49

```gherkin
Escenario: El plazo de la oficina de destino vuelve a empezar al devolver
  Dado un "MEMO" en la etapa 2 con semáforo "vencido"
  Cuando "apr.marta" lo devuelve a la etapa 1 el lunes "2026-12-14 09:00"
  Entonces oficina_ingreso_en es "2026-12-14 09:00"
  Y oficina_vence_en es el final del miércoles "2027-01-27"
  Y el semáforo es "en tiempo"

Escenario: Reasignar no reinicia el plazo
  Dado un "MEMO" en la etapa 1 que entró en LEG el lunes "2026-11-16 09:00", con semáforo "por vencer"
  Cuando "apr.marta" lo asigna a "rev.tomas" el viernes "2026-12-18 10:00"
  Entonces oficina_ingreso_en sigue siendo "2026-11-16 09:00", el vencimiento sigue siendo el final del "2026-12-30"
  Y el semáforo sigue siendo "por vencer"
```

### CA-SEG-08 · El plazo también corre en la oficina de origen

**Issue:** #23 · **Verifica:** BR-45, BR-47, BR-48, BR-49

```gherkin
Escenario: Un documento devuelto al registrador vence en la oficina de origen
  Dado un "MEMO" registrado por "reg.ana" que "apr.marta" devolvió a la oficina de origen el lunes "2026-12-14 09:00"
  Y el documento vence en MESA al final del miércoles "2027-01-27"
  Cuando el reloj marca "2027-01-16 00:01" y se ejecuta el job de plazos
  Entonces el semáforo es "por vencer" y "reg.ana" recibe una notificación POR_VENCER
  Cuando el reloj marca "2027-01-28 00:01" y se ejecuta el job de plazos
  Entonces el semáforo es "vencido"
  Y "reg.ana" y el jefe de MESA, "jef.olga", reciben una notificación VENCIDO
  Cuando "reg.ana" lo reenvía el lunes "2027-02-01 09:00"
  Entonces el movimiento REENVIAR tiene vencido = true
  Y el plazo empieza de nuevo en LEG desde "2027-02-01 09:00"
```

### CA-SEG-09 · Avisos al registrador

**Issue:** #23 · **Verifica:** BR-48

```gherkin
Esquema del escenario: El registrador es avisado del cierre de su documento y de las devoluciones a su oficina
  Dado un "MEMO" registrado por "reg.ana", en la etapa <etapa>
  Cuando "<usuario>" <accion>
  Entonces "reg.ana" recibe una notificación de tipo <tipo>

  Ejemplos:
    | etapa | usuario    | accion                                                                      | tipo       |
    | 2     | apr.marta  | lo aprueba con el comentario "Conforme"                                      | FINALIZADO |
    | 1     | rev.luis   | lo rechaza con el motivo "NO_CORRESPONDE" y un comentario                    | RECHAZADO  |
    | 1     | adm.carlos | lo anula con el motivo "ERROR_REGISTRO" y un comentario                      | ANULADO    |
    | 2     | apr.marta  | lo devuelve a la oficina de origen con el motivo "FALTA_INFO" y un comentario | DEVUELTO   |
```

### CA-SEG-10 · Filtros de valor y orden de la consulta

**Issue:** plan de mejora, pendientes del contrato · **Verifica:** BR-10, BR-14

```gherkin
Escenario: La consulta de valor filtra por clase y por vencimiento
  Dados los contratos de "Papelera Central S.A." con vencimiento "2027-03-01", "2027-09-30" y sin vencimiento, y una orden de compra
  Cuando "con.rosa" consulta los documentos de valor con claseValor = "CONTRATO"
  Entonces ve los tres contratos y no la orden de compra
  Y con fechaVencimientoDesde = "2027-01-01" y fechaVencimientoHasta = "2027-06-30" ve solo el de marzo
  Y los extremos del rango se incluyen

Escenario: La consulta ordena por los campos que declara
  Cuando consulta con orden = "-monto"
  Entonces los documentos vienen del monto mayor al menor
  Y con orden = "fechaVencimiento" o "-fechaVencimiento" el contrato sin vencimiento va al final
  Y sin orden vienen los más recientes primero, y el número desempata
```

### CA-SEG-11 · Un orden no declarado responde 400

**Issue:** plan de mejora, pendientes del contrato · **Verifica:** BR-10

```gherkin
Esquema del escenario: Solo se ordena por los campos de cada consulta
  Cuando "con.rosa" consulta "<ruta>" con orden = "<orden>"
  Entonces la respuesta es 400 con el código "SOLICITUD_INVALIDA"

  Ejemplos:
    | ruta                         | orden            |
    | /documentos/valor            | asunto           |
    | /documentos/valor            | actualizadoEn    |
    | /documentos/valor            | monto,monto      |
    | /documentos/administrativos  | monto            |
    | /documentos/administrativos  | fechaVencimiento |
```

---

## 15. Consulta de expedientes (#24)

### CA-EXP-01 · Expediente completo en una sola búsqueda

**Issue:** #24 · **Verifica:** BR-39, BR-62

```gherkin
Escenario: Buscar por número muestra el expediente y la línea de tiempo
  Dado el expediente "EXP-2026-000007" con el documento principal "SGD-2026-000120" y la respuesta "SGD-2026-000131"
  Cuando "con.rosa" busca "SGD-2026-000120"
  Entonces ve el documento, su expediente "EXP-2026-000007" y el documento asociado "SGD-2026-000131" con su relación
  Y ve la línea de tiempo con todos los movimientos en orden cronológico, con usuario, acción, etapa, oficina y comentario
```

### CA-EXP-02 · Búsqueda por filtros

**Issue:** #24 · **Verifica:** BR-10, BR-62

```gherkin
Esquema del escenario: Buscar por cada criterio
  Dado documentos sembrados con datos conocidos
  Cuando "con.rosa" busca en el menú "<menu>" por <criterio> = "<valor>"
  Entonces los resultados son exactamente los documentos sembrados que cumplen el criterio y que sus permisos le permiten ver

  Ejemplos:
    | menu            | criterio              | valor                        |
    | Administrativos | tipo                  | MEMO                         |
    | Administrativos | oficina actual        | LEG                          |
    | Administrativos | estado                | DEVUELTO                     |
    | Administrativos | rango de fechas       | 2026-11-01 a 2026-11-30      |
    | Administrativos | remitente             | Dirección General            |
    | Administrativos | asunto (texto)        | contrato                     |
    | De valor        | proveedor/acreedor    | Papelera Central S.A.        |
```

### CA-EXP-03 · Documento confidencial

**Issue:** #24 · **Verifica:** BR-62

```gherkin
Esquema del escenario: Solo quienes participan y quienes tienen VER_CONFIDENCIAL ven un documento confidencial
  Dado un "MEMO" confidencial registrado por "reg.ana", aprobado en la etapa 1 por "rev.luis" y que está en la etapa 2 "Aprobación" (LEG, APROBADOR)
  Y todos los usuarios del ejemplo tienen "EXPEDIENTES · VER · todos" con oficina TODAS
  Cuando "<usuario>" lo busca por su número
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario    | resultado                                                                     |
    | reg.ana    | lo ve (registradora)                                                          |
    | rev.luis   | lo ve (actuó sobre él: tiene un movimiento APROBAR)                           |
    | apr.marta  | lo ve (responsable de la etapa actual)                                        |
    | aud.ines   | lo ve (tiene EXPEDIENTES · VER_CONFIDENCIAL)                                  |
    | adm.carlos | lo ve (tiene EXPEDIENTES · VER_CONFIDENCIAL)                                  |
    | rev.tomas  | no lo ve: responde 404 (REVISOR de LEG, pero no actuó sobre él)               |
    | con.rosa   | no lo ve: responde 404, como si no existiera                                  |
    | ger.elena  | no lo ve: responde 404, como si no existiera                                  |
    | rev.pedro  | no lo ve: responde 404 (REVISOR, pero de FIN, que no está en el flujo)        |

Escenario: Un documento confidencial no aparece en los listados de quien no puede verlo
  Cuando "con.rosa" busca por asunto un texto que coincide con el "MEMO" confidencial
  Entonces el documento no aparece en los resultados ni en el total
```

### CA-EXP-04 · Documento anulado en la consulta

**Issue:** #24 · **Verifica:** BR-50, BR-51

```gherkin
Escenario: Un documento anulado sigue apareciendo con su marca
  Dado el documento "SGD-2026-000140" ANULADO con el motivo "ERROR_REGISTRO" y el comentario "Se registró dos veces"
  Cuando "con.rosa" lo busca por número
  Entonces lo encuentra con el estado ANULADO, el motivo "Registrado por error" y el comentario "Se registró dos veces"
```

---

## 16. Crear expedientes y asociar/desvincular documentos (#30)

### CA-GEX-01 · Crear un expediente

**Issue:** #30 · **Verifica:** BR-60, BR-70, BR-95

```gherkin
Escenario: El sistema asigna el código del expediente con su propia secuencia
  Dado que el último expediente es "EXP-2026-000006" y el último documento es "SGD-2026-000140"
  Cuando "reg.ana", que tiene "EXPEDIENTES · CREAR · todos", crea un expediente con el título "Contratación de limpieza 2027"
  Entonces el expediente recibe el código "EXP-2026-000007" y queda activo
  Y el siguiente documento que se registre recibe "SGD-2026-000141", porque la secuencia de documentos no cambió
  Y la bitácora tiene un evento de creación del expediente con sus datos en "despues"

Escenario: El usuario no elige el código
  Cuando "reg.ana" envía a la API un expediente nuevo con el código "EXP-2026-999999"
  Entonces el expediente recibe el siguiente código de la secuencia y no "EXP-2026-999999"

Esquema del escenario: La secuencia de expedientes se reinicia cada año en hora de Panamá
  Dado que el último expediente de 2026 es "EXP-2026-000310" y no hay expedientes de 2027
  Y el reloj del servidor marca "<reloj_utc>" UTC
  Cuando "reg.ana" crea un expediente
  Entonces recibe el código "<codigo>"

  Ejemplos:
    | reloj_utc            | codigo           |
    | 2027-01-01 04:30:00  | EXP-2026-000311  |
    | 2027-01-01 05:00:05  | EXP-2027-000001  |
```

### CA-GEX-02 · Asociar documentos a un expediente

**Issue:** #30 · **Verifica:** BR-62, BR-70, BR-95

```gherkin
Escenario: Se asocian documentos con su relación
  Dado el expediente "EXP-2026-000007" sin documentos
  Cuando "reg.ana", que tiene "EXPEDIENTES · EDITAR · todos", asocia "SGD-2026-000120" con la relación PRINCIPAL y "SGD-2026-000131" con la relación RESPUESTA
  Entonces existen dos filas activas en documento_expediente con esas relaciones
  Y al consultar "SGD-2026-000120" se ven el expediente y "SGD-2026-000131" como RESPUESTA
  Y la bitácora tiene un evento por cada asociación

Esquema del escenario: Asociaciones inválidas
  Dado el expediente "EXP-2026-000007" con "SGD-2026-000120" asociado como PRINCIPAL
  Cuando "reg.ana" intenta <accion>
  Entonces la API responde <codigo>

  Ejemplos:
    | accion                                                                     | codigo |
    | asociar "SGD-2026-000131" con la relación "COPIA"                          | 422    |
    | asociar otra vez "SGD-2026-000120", que ya está asociado y activo          | 409    |
    | asociar el documento "SGD-2026-999999", que no existe                      | 404    |

Escenario: Un documento puede estar en más de un expediente
  Dado "SGD-2026-000120" asociado al expediente "EXP-2026-000007"
  Cuando "reg.ana" lo asocia al expediente "EXP-2026-000008" con la relación REFERENCIA
  Entonces la consulta de "SGD-2026-000120" muestra ambos expedientes
```

### CA-GEX-03 · Desvincular sin borrar y volver a vincular

**Issue:** #30 · **Verifica:** BR-50, BR-70, BR-95

```gherkin
Escenario: Desvincular marca la relación como inactiva
  Dado el expediente "EXP-2026-000007" con "SGD-2026-000131" asociado como RESPUESTA
  Cuando "reg.ana" desvincula "SGD-2026-000131" del expediente
  Entonces la fila de documento_expediente sigue existiendo con activo = false
  Y la consulta del expediente ya no muestra "SGD-2026-000131"
  Y el documento "SGD-2026-000131" no cambia de estado
  Y la bitácora tiene un evento con activo true en "antes" y false en "despues"

Escenario: Volver a vincular reactiva el vínculo existente
  Dado "SGD-2026-000131" desvinculado del expediente "EXP-2026-000007"
  Cuando "reg.ana" lo vuelve a asociar con la relación ANEXO
  Entonces sigue existiendo una sola fila (EXP-2026-000007, SGD-2026-000131) en documento_expediente
  Y esa fila queda con activo = true y la relación ANEXO
  Y la bitácora tiene un evento con activo false en "antes" y true en "despues"

Escenario: No existe borrado físico de expedientes ni de relaciones
  Cuando "adm.carlos" envía "DELETE" sobre un expediente o sobre una relación documento-expediente
  Entonces la API responde 404 o 405
  Y las filas siguen en la base de datos
```

### CA-GEX-04 · Visibilidad dentro del expediente

**Issue:** #30 · **Verifica:** BR-62, BR-65, BR-95

```gherkin
Escenario: No se puede asociar un documento que el usuario no puede ver
  Dado que en este escenario "reg.ana" solo tiene "EXPEDIENTES · VER · ADMINISTRATIVO" y "EXPEDIENTES · EDITAR · todos"
  Cuando intenta asociar una "OC" al expediente "EXP-2026-000007"
  Entonces la API responde 404, como si la "OC" no existiera
  Y no se crea ninguna fila en documento_expediente

Escenario: Un documento confidencial asociado no se muestra a quien no puede verlo
  Dado el expediente "EXP-2026-000007" con "SGD-2026-000120" (no confidencial) y un "MEMO" confidencial sobre el que "con.rosa" no actuó
  Cuando "con.rosa" consulta el expediente
  Entonces ve "SGD-2026-000120"
  Y el "MEMO" confidencial no aparece ni se cuenta entre los documentos del expediente

Escenario: Un jefe no ve dentro del expediente los documentos de otra oficina
  Dado el expediente "EXP-2026-000007" con un "MEMO" que pasó por LEG y una "OC" que solo pasó por FIN, ambos registrados en MESA
  Cuando "apr.marta", jefa de LEG, consulta el expediente
  Entonces ve el "MEMO"
  Y la "OC" no aparece ni se cuenta entre los documentos del expediente
```

### CA-GEX-05 · Permisos para gestionar expedientes

**Issue:** #30 · **Verifica:** BR-60, BR-61, BR-95

```gherkin
Esquema del escenario: Sin el permiso correspondiente no se gestiona el expediente
  Dado el usuario "con.rosa", que solo tiene "EXPEDIENTES · VER · todos" y "SEGUIMIENTO · VER · todos"
  Cuando intenta <accion>
  Entonces la API responde 403
  Y no ve el botón correspondiente en la pantalla de expedientes

  Ejemplos:
    | accion                                                     |
    | crear un expediente                                        |
    | asociar "SGD-2026-000120" al expediente "EXP-2026-000007"  |
    | desvincular un documento del expediente "EXP-2026-000007"  |
```

---

## 17. Bitácora (#34 núcleo; #25 verificación y sello)

### CA-BIT-01 · Evento en la misma transacción

**Issue:** núcleo en #34; se completa con #19 y #21, que traen los documentos y sus acciones · **Verifica:** BR-70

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

**Issue:** #34 · **Verifica:** BR-71

```gherkin
Escenario: Nadie puede editar ni borrar la bitácora desde el sistema
  Cuando "adm.carlos" intenta editar o borrar un evento de la bitácora por la API
  Entonces no existe una ruta para hacerlo y la API responde 404 o 405

Escenario: La base de datos impide modificar la bitácora con el usuario de la aplicación
  Cuando se ejecuta "UPDATE bitacora SET despues = '{}' WHERE id = 1" con el usuario de la aplicación
  Entonces PostgreSQL rechaza la operación
```

### CA-BIT-03 · Cadena de hash

**Issue:** #34 · **Verifica:** BR-72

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

**Issue:** #25 · **Verifica:** BR-70, BR-73

```gherkin
Escenario: El auditor verifica la bitácora sin alteraciones
  Dado una bitácora de 500 eventos sin alterar
  Cuando "aud.ines", que tiene "AUDITORIA · VERIFICAR · todos", ejecuta la verificación de integridad
  Entonces el resultado es "Íntegra"
  Y informa la cantidad de eventos verificados
  Y la bitácora tiene un nuevo evento de verificación con el usuario "aud.ines" y el resultado "Íntegra"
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

### CA-BIT-06 · La verificación exige permiso

**Issue:** #25 · **Verifica:** BR-60, BR-61, BR-73

```gherkin
Esquema del escenario: Solo quien tiene AUDITORIA · VERIFICAR ejecuta la verificación
  Dado el usuario "<usuario>", que <situacion>
  Cuando intenta ejecutar la verificación de integridad
  Entonces la API responde 403
  Y no se recalcula la cadena

  Ejemplos:
    | usuario   | situacion                                                        |
    | reg.ana   | no tiene ningún permiso del módulo AUDITORIA                     |
    | ger.elena | tiene "AUDITORIA · VER" y "AUDITORIA · EXPORTAR", pero no "AUDITORIA · VERIFICAR" |
```

### CA-BIT-07 · Sello diario de la bitácora

**Issue:** #25 · **Verifica:** BR-75

```gherkin
Escenario: Cada día a las 23:59 se genera un sello y se avisa a quienes verifican
  Dado una bitácora cuyo último evento tiene id 500 y hash "H500"
  Cuando el reloj marca "2026-12-14 23:59" (hora de Panamá) y se ejecuta el job del sello
  Entonces existe una fila en sello_bitacora con ultimo_bitacora_id 500, ultimo_hash "H500" y generado_en "2026-12-14 23:59"
  Y los usuarios con "AUDITORIA · VERIFICAR", entre ellos "aud.ines" y "adm.carlos", reciben una notificación SELLO_BITACORA
  Y los avisados quedan en sello_bitacora.notificados
  Y "aud.ines" descarga el sello (id 500 y hash "H500") para guardarlo fuera del sistema
  Pero "reg.ana", sin "AUDITORIA · VERIFICAR", no recibe el aviso ni puede descargar el sello (403)
```

### CA-BIT-08 · El sello detecta un truncado de la bitácora

**Issue:** #25 · **Verifica:** BR-72, BR-73, BR-75

```gherkin
Escenario: Eliminar los últimos eventos se detecta con el sello
  Dado el sello del "2026-12-14" con id 500 y hash "H500", que "aud.ines" guardó fuera del sistema
  Y un superusuario de PostgreSQL desactiva el trigger de protección y elimina los eventos 451 a 500
  Cuando "aud.ines" ejecuta la verificación de integridad con ese sello
  Entonces la cadena de los eventos 1 a 450 es consistente
  Pero el resultado es "Alterada", porque el evento 500 del sello ya no existe en la cadena
```

### CA-BIT-09 · El sello detecta un recálculo completo de la cadena

**Issue:** #25 · **Verifica:** BR-72, BR-73, BR-75

```gherkin
Escenario: Alterar un evento y recalcular todos los hashes siguientes se detecta con el sello
  Dado el sello del "2026-12-14" con id 500 y hash "H500", que "aud.ines" guardó fuera del sistema
  Y un superusuario de PostgreSQL cambia el evento 237 y recalcula los hashes de los eventos 237 a 500
  Cuando "aud.ines" ejecuta la verificación de integridad con ese sello
  Entonces el resultado es "Alterada", porque el hash actual del evento 500 no coincide con "H500"
  Y la verificación sin sello no basta para detectarlo: la cadena es internamente consistente
```

---

## 18. Consulta y exportación CSV de la bitácora (#26)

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

### CA-AUD-04 · Toda exportación del sistema queda registrada

**Issue:** #26 · **Verifica:** BR-70, BR-74

```gherkin
Esquema del escenario: Cualquier exportación deja un evento en la bitácora
  Cuando "<usuario>" exporta <exportacion> con los filtros "<filtros>"
  Entonces recibe el archivo exportado
  Y la bitácora tiene un nuevo evento de exportación con el usuario "<usuario>", lo exportado y los filtros "<filtros>"

  Ejemplos:
    | usuario    | exportacion                                  | filtros                              |
    | aud.ines   | la bitácora a CSV                            | documento = SGD-2026-000082          |
    | ger.elena  | un indicador del tablero SIG                 | período = 2026-11, categoría = VALOR |
    | adm.carlos | el listado de documentos de una búsqueda     | tipo = MEMO, estado = DEVUELTO       |
```

### CA-AUD-05 · Estado de los procesos automáticos

**Issue:** plan de mejora (fase 4) · **Verifica:** —

```gherkin
Escenario: Quien audita ve si el job de plazos y el sello están corriendo
  Dado el usuario "aud.ines" con "AUDITORIA · VER"
  Y el job de plazos terminó bien a las "2026-12-15 10:00"
  Y el último intento del sello falló con "lock_timeout"
  Cuando consulta los procesos automáticos
  Entonces el job de plazos aparece "al día", con su última ejecución correcta y su intervalo
  Y el sello aparece "con fallos", con la hora y el mensaje del último fallo
```

### CA-AUD-06 · Procesos automáticos sin permiso

**Issue:** plan de mejora (fase 4) · **Verifica:** BR-61

```gherkin
Escenario: Sin AUDITORIA · VER no se ve el estado de los procesos
  Dado el usuario "reg.ana" sin "AUDITORIA · VER"
  Cuando consulta los procesos automáticos
  Entonces la API responde 403
```

### CA-AUD-07 · Límite de exportaciones

**Issue:** plan de mejora, límites de peticiones · **Verifica:** BR-74

```gherkin
Escenario: La exportación número 11 de una hora responde 429
  Dado que "aud.pedro" exportó 10 CSV en la última hora, entre documentos, expedientes y bitácora
  Cuando exporta otro, de cualquier módulo, también del SIG
  Entonces la respuesta es 429 con el código "DEMASIADAS_SOLICITUDES" y la cabecera Retry-After en segundos
  Y puede seguir consultando los listados sin exportarlos
  Y otro auditor puede seguir exportando
```

---

## 19. Anulación (#27)

### CA-ANU-01 · Anular con motivo

**Issue:** #27 · **Verifica:** BR-03, BR-39, BR-51, BR-70

```gherkin
Escenario: Un documento anulado conserva su número y su historia
  Dado el "MEMO" "SGD-2026-000140" EN_TRAMITE en la etapa 1
  Y "reg.ana" tiene el permiso "TRAMITACION · ANULAR · ADMINISTRATIVO"
  Cuando "reg.ana" lo anula con el motivo "ERROR_REGISTRO" y el comentario "Se registró dos veces"
  Entonces el documento pasa a ANULADO, sin etapa ni oficina actual
  Y conserva el número "SGD-2026-000140"
  Y existe un movimiento ANULAR con motivo_id de "ERROR_REGISTRO" y el comentario "Se registró dos veces"
  Y la bitácora tiene un evento "documento.anular" con el estado antes y después
```

### CA-ANU-02 · Anulación sin motivo o sin comentario

**Issue:** #27 · **Verifica:** BR-51

```gherkin
Esquema del escenario: La anulación exige un motivo del catálogo y un comentario
  Dado un "MEMO" EN_TRAMITE
  Cuando "reg.ana" intenta anularlo <situacion>
  Entonces la API responde 422 con el error "<error>"
  Y el documento no cambia de estado

  Ejemplos:
    | situacion                                              | error                                  |
    | sin motivo y con un comentario                         | La anulación exige un motivo           |
    | con el motivo "ERROR_REGISTRO" y sin comentario        | La anulación exige un comentario       |
```

### CA-ANU-03 · Anulación sin permiso

**Issue:** #27 · **Verifica:** BR-51, BR-61

```gherkin
Escenario: Sin el permiso TRAMITACION · ANULAR no se anula
  Dado que "rev.luis" no tiene ningún permiso "TRAMITACION · ANULAR"
  Cuando intenta anular un "MEMO" con motivo y comentario
  Entonces la API responde 403
  Y no ve la acción «Anular» en la ficha del documento
```

### CA-ANU-04 · El alcance del permiso decide qué se puede anular

**Issue:** #27 · **Verifica:** BR-51, BR-60

```gherkin
Esquema del escenario: Se anula según el alcance del permiso y no según el rol
  Dado una "OC" en estado EN_TRAMITE
  Y "rev.pedro", con rol REVISOR, tiene como único permiso de anulación "<permiso>"
  Cuando "rev.pedro" la anula con el motivo "COMPRA_CANCELADA" y el comentario "Proveedor sin stock"
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | permiso                                   | resultado        |
    | TRAMITACION · ANULAR · VALOR              | ANULADO          |
    | TRAMITACION · ANULAR · OC                 | ANULADO          |
    | TRAMITACION · ANULAR · todos              | ANULADO          |
    | TRAMITACION · ANULAR · ADMINISTRATIVO     | rechazado (403)  |
    | TRAMITACION · ANULAR · CONT               | rechazado (403)  |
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
  Y la fila del documento y sus movimientos siguen en la base de datos
```

### CA-ANU-07 · Estados en los que se puede anular

**Issue:** #27 · **Verifica:** BR-39, BR-40, BR-51

```gherkin
Esquema del escenario: Se anula en EN_TRAMITE o DEVUELTO
  Dado un "MEMO" en estado <estado>
  Cuando "adm.carlos" lo anula con el motivo "ERROR_REGISTRO" y un comentario
  Entonces el documento pasa a ANULADO
  Y existe un movimiento ANULAR con estado_anterior <estado> y estado_nuevo ANULADO

  Ejemplos:
    | estado                                     |
    | EN_TRAMITE                                 |
    | DEVUELTO a una etapa                       |
    | DEVUELTO a la oficina de origen            |

Esquema del escenario: Los estados terminales no se anulan
  Dado un documento en estado <estado>
  Cuando "adm.carlos" intenta anularlo con motivo y comentario
  Entonces la API responde 409
  Y el documento sigue en estado <estado>

  Ejemplos:
    | estado    |
    | ARCHIVADO |
    | RECHAZADO |
    | ANULADO   |
```

### CA-ANU-08 · No se anula un documento FINALIZADO

**Issue:** #27 · **Verifica:** BR-40, BR-51

```gherkin
Escenario: Un documento finalizado no se puede anular, aunque no sea terminal
  Dado un "MEMO" en estado FINALIZADO
  Y "adm.carlos" tiene "TRAMITACION · ANULAR · todos"
  Cuando "adm.carlos" intenta anularlo con el motivo "ERROR_REGISTRO" y un comentario
  Entonces la API responde 409 con el error "Un documento finalizado no se puede anular"
  Y el documento sigue en estado FINALIZADO
  Y no existe ningún movimiento ANULAR del documento
  Y la ficha del documento no ofrece la acción «Anular»
  Pero el documento todavía se puede archivar
```

---

## 20. Tablero SIG (#28)

Los escenarios del SIG usan este conjunto sembrado, registrado por `reg.ana` (oficina de origen MESA) entre el `2026-11-02` y el `2026-11-27`. Los documentos administrativos se tramitan en LEG y los de valor en FIN; ninguno de valor alcanza el umbral de la etapa de GER.

| Doc | Tipo | Estado final | Oficina actual | Monto | Devuelto alguna vez | Duración total (días hábiles) |
| --- | --- | --- | --- | --- | :-: | :-: |
| A1 | MEMO | FINALIZADO | — | — | no | 2 |
| A2 | MEMO | FINALIZADO | — | — | sí | 4 |
| A3 | MEMO | RECHAZADO | — | — | no | — |
| A4 | OFI | EN_TRAMITE | LEG | — | no | — |
| A5 | OFI | DEVUELTO a la oficina de origen | MESA | — | sí | — |
| A6 | OFI | FINALIZADO | — | — | no | 6 |
| V1 | OC | EN_TRAMITE | FIN | B/. 1,000.00 | no | — |
| V2 | OC | DEVUELTO a la etapa 1 | FIN | B/. 2,500.00 | sí | — |
| V3 | OC | EN_TRAMITE | FIN | B/. 1,100.00 | no | — |
| V4 | CONT | FINALIZADO | — | B/. 5,000.00 | no | 4 |

Entre los movimientos APROBAR sembrados hay 12, de los cuales 3 tienen `vencido = true`.

### CA-SIG-01 · Un indicador coincide con los datos sembrados

**Issue:** #28 · **Verifica:** BR-16, BR-80, BR-81

```gherkin
Escenario: Los indicadores salen de lo registrado
  Dado el conjunto sembrado del SIG
  Cuando "ger.elena" abre el tablero SIG para el período "2026-11"
  Entonces ve los indicadores:
    | indicador                                | valor           |
    | Documentos registrados                   | 10              |
    | Documentos administrativos               | 6               |
    | Documentos de valor                      | 4               |
    | Tasa de devoluciones                     | 30 %            |
    | Tasa de rechazos                         | 10 %            |
    | Tiempo promedio de trámite (finalizados) | 4 días hábiles  |
    | Cumplimiento de plazos                   | 75 %            |
    | Montos en trámite                        | B/. 4,600.00    |
  Y cada cifra coincide con una consulta SQL independiente sobre documento y movimiento
  Y ningún monto se muestra en otra moneda ni con una conversión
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
    | filtro    | valor          | indicador              | esperado      |
    | categoría | VALOR          | Documentos registrados | 4             |
    | tipo      | OC             | Montos en trámite      | B/. 4,600.00  |
    | tipo      | CONT           | Montos en trámite      | B/. 0.00      |
    | período   | 2026-10        | Documentos registrados | 0             |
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

### CA-SIG-05 · Indicadores de valor por clase de valor

**Issue:** #28 · **Verifica:** BR-24, BR-80, BR-81

```gherkin
Escenario: Los documentos de valor se agrupan por la clase de su tipo
  Dado el conjunto sembrado del SIG, donde "OC" es de la clase ORDEN_COMPRA y "CONT" de la clase CONTRATO
  Cuando "ger.elena" agrupa los indicadores de valor del período "2026-11" por clase de valor
  Entonces ve:
    | clase de valor | documentos registrados | monto en trámite |
    | ORDEN_COMPRA   | 3                      | B/. 4,600.00     |
    | CONTRATO       | 1                      | B/. 0.00         |
  Y las clases COBRO y OTRO aparecen con 0 documentos

Escenario: Un tipo nuevo se agrupa por su clase sin cambiar código
  Dado que "adm.carlos" crea el tipo "OC2" (Orden de compra menor) con la clase ORDEN_COMPRA y un flujo vigente
  Y se registra un "OC2" de monto 300.00 en el período "2026-11", que queda EN_TRAMITE
  Cuando "ger.elena" agrupa los indicadores de valor del período "2026-11" por clase de valor
  Entonces la clase ORDEN_COMPRA muestra 4 documentos y B/. 4,900.00 en trámite
```

### CA-SIG-06 · Documentos confidenciales en el SIG

**Issue:** #28 · **Verifica:** BR-62, BR-80

```gherkin
Escenario: Los confidenciales se cuentan, pero sin mostrar su detalle
  Dado el conjunto sembrado del SIG, en el que A6 es confidencial
  Y "ger.elena" no actuó sobre A6 ni tiene "EXPEDIENTES · VER_CONFIDENCIAL"
  Cuando "ger.elena" abre el tablero SIG para el período "2026-11"
  Entonces "Documentos registrados" sigue mostrando 10 y "Documentos administrativos" 6
  Y el tiempo promedio de trámite sigue siendo 4 días hábiles
  Pero al abrir el detalle de los documentos finalizados no ve el número, el asunto ni el enlace de A6
```

### CA-SIG-07 · Cada jefe ve los indicadores de su oficina y Gerencia los de todas

**Issue:** #28 · **Verifica:** BR-65, BR-80

```gherkin
Esquema del escenario: El alcance de oficina de SIG · VER filtra los indicadores
  Dado el conjunto sembrado del SIG
  Cuando "<usuario>" abre el tablero SIG para el período "2026-11"
  Entonces "Documentos registrados" muestra <registrados> y "Montos en trámite" muestra "<montos>"

  Ejemplos:
    | usuario    | registrados | montos        | motivo                                                    |
    | apr.marta  | 6           | B/. 0.00      | jefa de LEG: solo A1 a A6, que pasaron por LEG            |
    | apr.jorge  | 4           | B/. 4,600.00  | jefe de FIN: solo V1 a V4, que pasaron por FIN            |
    | jef.olga   | 10          | B/. 4,600.00  | jefa de MESA: los 10 se originaron en MESA                |
    | ger.elena  | 10          | B/. 4,600.00  | Gerencia, oficina TODAS                                   |

Escenario: Un jefe no puede pedir los indicadores de otra oficina
  Cuando "apr.marta" filtra el tablero SIG por el área "FIN"
  Entonces los indicadores se calculan solo con los datos de LEG, de modo que "Documentos registrados" muestra 0 y no se revela ningún dato de FIN
  Y el filtro de área de su tablero solo ofrece "LEG"
  Pero "ger.elena" puede filtrar por cualquier área
```

### CA-SIG-08 · Documentos devueltos a la oficina de origen en el SIG

**Issue:** #28 · **Verifica:** BR-80, BR-83

```gherkin
Escenario: Un documento devuelto al registrador se cuenta en su oficina de origen
  Dado el conjunto sembrado del SIG, en el que A5 está DEVUELTO a la oficina de origen MESA
  Cuando "ger.elena" consulta la carga de trabajo por oficina (pendientes)
  Entonces ve:
    | oficina | pendientes | con el registrador |
    | MESA    | 1          | 1                  |
    | LEG     | 1          | 0                  |
    | FIN     | 3          | 0                  |
  Y el detalle de MESA muestra A5 con la marca «con el registrador»
  Y A5 no se cuenta como pendiente de LEG, aunque su última etapa fue de LEG
```

## 21. Ediciones concurrentes ([13](13-plan-de-mejora.md) fase 1)

Todo `PATCH` y `PUT` exige `If-Match` con la versión que el cliente leyó (`ETag` débil derivado de `actualizadoEn`, [05 §1](05-api.md)). La comprobación y la escritura ocurren en la misma transacción, con la fila bloqueada.

### CA-CON-01 · Edición con la versión vigente

**Issue:** plan de mejora, fase 1 · **Verifica:** —

```gherkin
Escenario: El administrador edita una oficina con la versión que leyó
  Dado que "adm.carlos" leyó la oficina "LEG" y su versión
  Cuando cambia el nombre de "LEG" enviando esa versión en If-Match
  Entonces la respuesta es 200 con el nombre nuevo
  Y la oficina tiene una versión nueva, distinta de la que leyó
```

### CA-CON-02 · Edición con una versión vieja

**Issue:** plan de mejora, fase 1 · **Verifica:** BR-70

```gherkin
Escenario: Otra persona cambió el registro mientras se editaba
  Dado que "adm.carlos" y "adm.lucia" leyeron la oficina "LEG" con la misma versión
  Y "adm.lucia" ya guardó un cambio de nombre
  Cuando "adm.carlos" guarda otro nombre con la versión que leyó
  Entonces la respuesta es 412 con el código EDICION_CONCURRENTE
  Y la oficina conserva el nombre que guardó "adm.lucia"
  Y la bitácora solo tiene el evento de "adm.lucia"
```

### CA-CON-03 · Edición sin versión

**Issue:** plan de mejora, fase 1 · **Verifica:** —

```gherkin
Escenario: Un PATCH sin If-Match no se aplica
  Cuando "adm.carlos" cambia el nombre de "LEG" sin enviar If-Match
  Entonces la respuesta es 428 con el código PRECONDICION_REQUERIDA
  Y la oficina no cambia
```

### CA-CON-04 · Dos ediciones simultáneas con la misma versión

**Issue:** plan de mejora, fase 1 · **Verifica:** —

```gherkin
Escenario: Solo una de dos ediciones simultáneas se guarda
  Dado que "adm.carlos" y "adm.lucia" leyeron el feriado del 2026-12-25 con la misma versión
  Cuando los dos guardan a la vez una descripción distinta, con esa versión
  Entonces una respuesta es 200 y la otra es 412
  Y el feriado tiene la descripción de la edición que respondió 200
```

### CA-CON-05 · Las colecciones usan la versión del recurso que las contiene

**Issue:** plan de mejora, fase 1 · **Verifica:** —

```gherkin
Escenario: Asignar roles cambia la versión del usuario
  Dado que "adm.carlos" leyó al usuario "rev.luis" y su versión
  Cuando le asigna el rol REVISOR con esa versión
  Entonces la respuesta es 200 y la versión de "rev.luis" cambia
  Y otro cambio de roles con la versión anterior responde 412
  Y lo mismo vale para los permisos de un rol (versión del rol) y el orden de los campos de un tipo (versión del tipo)
```

### CA-CON-06 · Un documento que no se puede ver responde 404, no 412

**Issue:** plan de mejora, fase 1 · **Verifica:** BR-62, BR-65

```gherkin
Escenario: La versión no revela documentos ajenos
  Dado un documento confidencial que "rev.luis" no puede ver
  Cuando "rev.luis" intenta editarlo con una versión cualquiera
  Entonces la respuesta es 404, igual que si no existiera
```

### CA-CON-07 · La SPA envía la versión y avisa del conflicto

**Issue:** plan de mejora, fase 1 · **Verifica:** —

```gherkin
Escenario: La pantalla recarga los datos tras un conflicto
  Dado que "adm.carlos" tiene abierta la lista de feriados
  Cuando desactiva un feriado que otra persona cambió después de que él cargara la lista
  Entonces la SPA envía If-Match con la versión de la lista
  Y muestra «Otra persona modificó este registro mientras lo editabas. Recarga los datos y vuelve a intentarlo.»
  Y vuelve a cargar la lista
```

---

## Decisiones confirmadas

Estos puntos estaban abiertos. El product owner confirmó el 2026-12-08 el supuesto de cada uno, y ya forman parte de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.4 (BR-06, BR-41, BR-45, BR-46 y BR-65).

| ID | Punto | Escenarios afectados | Cómo se evitó en los escenarios |
| --- | --- | --- | --- |
| I-19 | BR-45 cuenta el plazo «desde que el documento entra en la oficina», pero no dice qué pasa cuando aprobar lleva el documento a la etapa siguiente **en la misma oficina** (p. ej. las dos etapas de `MEMO` están en LEG): ¿sigue corriendo el plazo de la entrada anterior o empieza otro? | CA-SEG-01 a CA-SEG-04, CA-TRA-02 | Los escenarios de plazo miden desde el registro o desde una devolución, nunca después de pasar de una etapa a otra dentro de la misma oficina |
| I-20 | BR-46 obliga a recalcular los vencimientos cuando cambian los feriados, pero ninguna regla dice si un cambio de `plazo_oficina_dias` (BR-90) también recalcula los documentos que ya están en una oficina | CA-CFG-06 | El ejemplo usa un documento que entra en la oficina después del cambio |
| I-21 | BR-36 y BR-41 permiten asignar un documento a un usuario de **otra oficina**, pero BR-65 limita lo que ve un usuario con permisos de oficina `PROPIA`. No se dice si el asignado puede ver el documento (y su bandeja) cuando sus permisos de `VER` son `PROPIA` | CA-TRA-22 | El asignado (`rev.tomas`) tiene además el rol `REVISOR`, con `EXPEDIENTES · VER` de oficina `TODAS` |

## Matriz de trazabilidad BR → CA

Las 64 reglas vigentes de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.3 tienen al menos un escenario. Los escenarios de soporte técnico CA-INF-01, CA-INF-03 y CA-AUT-01 no verifican una regla concreta. La matriz se obtiene de la línea **Verifica** de cada escenario con un script que también comprueba que toda regla citada existe en 03 y que toda regla de 03 tiene escenario; en CI lo reemplaza `pnpm trazabilidad` ([10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md) §4).

| BR | Regla | Escenarios | Total |
| --- | --- | --- | :-: |
| BR-01 | Número único SGD-AAAA-NNNNNN | CA-RADM-01, CA-RADM-07, CA-RADM-08, CA-RVAL-01 | 4 |
| BR-02 | Correlativo global, sin huecos, reinicio anual en hora de Panamá | CA-INF-02, CA-CFG-06, CA-RADM-07, CA-RADM-08, CA-RADM-09, CA-RVAL-01, CA-EXT-02, CA-FLU-05, CA-ANU-05 | 9 |
| BR-03 | Número inmutable | CA-RADM-09, CA-RADM-10, CA-ANU-01, CA-ANU-05 | 4 |
| BR-04 | Datos de auditoría | CA-RADM-01, CA-RVAL-01 | 2 |
| BR-05 | Registro manual o a partir de un PDF | CA-RADM-01, CA-RADM-02, CA-RADM-03, CA-EXT-03, CA-EXT-04 | 5 |
| BR-06 | El PDF solo sirve para extraer datos; se guardan su hash y su nombre | CA-CFG-06, CA-RADM-02, CA-EXT-02, CA-EXT-04, CA-EXT-05, CA-EXT-07, CA-EXT-09 | 7 |
| BR-07 | Advertencia de posible duplicado (datos clave o hash del PDF) | CA-RADM-11, CA-RVAL-08, CA-EXT-08 | 3 |
| BR-08 | Confidencial heredado del tipo; nadie la quita si el tipo la exige | CA-TIP-13, CA-RADM-13, CA-RADM-14 | 3 |
| BR-10 | Dos categorías en menús separados | CA-RBAC-02, CA-TIP-01, CA-TIP-02, CA-RADM-04, CA-RVAL-03, CA-TRA-15, CA-EXP-02, CA-SEG-10, CA-SEG-11 | 9 |
| BR-11 | Tipo en una sola categoría; catálogo abierto | CA-TIP-01, CA-TIP-02 | 2 |
| BR-12 | Categoría y tipo no cambian | CA-TIP-02, CA-RADM-12 | 2 |
| BR-13 | Campos base administrativos | CA-INF-02, CA-RADM-01, CA-RADM-03, CA-RADM-04, CA-RVAL-09 | 5 |
| BR-14 | Campos base de valor; fecha de vencimiento opcional | CA-INF-02, CA-RVAL-01, CA-RVAL-02, CA-RVAL-03, CA-RVAL-09, CA-SEG-10 | 6 |
| BR-15 | Subtipos solo en VALOR y del tipo elegido | CA-TIP-03, CA-RVAL-04, CA-RVAL-05 | 3 |
| BR-16 | Monto en B/., > 0 y con 2 decimales; sin otras monedas | CA-INF-02, CA-RVAL-01, CA-RVAL-03, CA-RVAL-06, CA-FLU-04, CA-TRA-14, CA-SIG-01 | 7 |
| BR-17 | Proveedor/acreedor del catálogo; crear con ADMINISTRACION · CREAR · VALOR | CA-CAT-03, CA-CAT-04, CA-RVAL-01, CA-RVAL-07, CA-EXT-03 | 5 |
| BR-18 | Campos adicionales por tipo | CA-TIP-01, CA-TIP-04, CA-RADM-05, CA-RADM-06, CA-EXT-01 | 5 |
| BR-19 | Tipos de dato permitidos | CA-TIP-04, CA-TIP-05, CA-RADM-06 | 3 |
| BR-20 | Clave única, inmutable, distinta de las columnas base | CA-TIP-06, CA-TIP-07, CA-TIP-08 | 3 |
| BR-21 | Los campos nunca se eliminan, solo se desactivan | CA-TIP-09, CA-TIP-14 | 2 |
| BR-22 | Obligatoriedad nueva solo hacia adelante | CA-TIP-10 | 1 |
| BR-23 | Tipo o subtipo desactivado | CA-TIP-11, CA-RVAL-05, CA-TIP-14 | 3 |
| BR-24 | Clase de valor de los tipos de valor | CA-TIP-12, CA-SIG-05 | 2 |
| BR-25 | Reglas de extracción desde PDF; campo sin regla queda vacío | CA-EXT-01, CA-EXT-02, CA-EXT-03 | 3 |
| BR-30 | Flujo vigente con etapas ordenadas, sin plazo por etapa | CA-FLU-01, CA-FLU-02, CA-FLU-03, CA-FLU-05 | 4 |
| BR-31 | Versionado del flujo | CA-TIP-11, CA-FLU-03 | 2 |
| BR-32 | El trámite empieza al registrar | CA-INF-02, CA-RBAC-07, CA-RADM-01, CA-RADM-02, CA-RVAL-01, CA-FLU-05, CA-TRA-01 | 7 |
| BR-33 | Aprobar con validaciones | CA-TRA-02, CA-TRA-03, CA-TRA-04 | 3 |
| BR-34 | Rechazar con motivo y comentario | CA-CFG-03, CA-TRA-05, CA-TRA-06 | 3 |
| BR-35 | Devolver a una etapa anterior o a la oficina de origen; reenviar recorre de nuevo | CA-CFG-03, CA-RADM-12, CA-TRA-07, CA-TRA-08, CA-TRA-09, CA-TRA-10, CA-TRA-18, CA-TRA-19, CA-TRA-20, CA-SEG-07 | 10 |
| BR-36 | Rol, oficina y permiso de la etapa; responsable asignado | CA-TRA-02, CA-TRA-11, CA-TRA-21, CA-TRA-22 | 4 |
| BR-37 | Sin segregación de funciones: un mismo usuario puede hacer todas las acciones | CA-TRA-12, CA-TRA-13, CA-TRA-20 | 3 |
| BR-38 | Etapa adicional por monto (≥), reevaluada al reenviar | CA-FLU-04, CA-TRA-01, CA-TRA-14, CA-TRA-19 | 4 |
| BR-39 | Movimientos inmutables | CA-RADM-01, CA-TRA-01, CA-TRA-02, CA-TRA-05, CA-TRA-07, CA-TRA-16, CA-TRA-21, CA-EXP-01, CA-ANU-01, CA-ANU-07 | 10 |
| BR-40 | Archivado y estados terminales | CA-TRA-05, CA-TRA-17, CA-ANU-07, CA-ANU-08 | 4 |
| BR-41 | Asignación y reasignación por el jefe; usuario desactivado | CA-TRA-07, CA-TRA-21, CA-TRA-22, CA-TRA-23, CA-SEG-07 | 5 |
| BR-42 | Toda oficina activa tiene jefe | CA-INF-02, CA-CAT-01, CA-CAT-06 | 3 |
| BR-43 | Advertencia de etapas sin usuarios u oficinas inactivas | CA-FLU-06 | 1 |
| BR-45 | Plazo de 30 días hábiles por oficina, también en la de origen | CA-CFG-02, CA-CFG-06, CA-RADM-01, CA-FLU-01, CA-TRA-01, CA-TRA-18, CA-SEG-01, CA-SEG-02, CA-SEG-08 | 9 |
| BR-46 | Mantenimiento de feriados con recálculo | CA-CFG-01, CA-CFG-02, CA-SEG-02 | 3 |
| BR-47 | Semáforo con floor y porcentaje configurable | CA-CFG-02, CA-CFG-06, CA-SEG-03, CA-SEG-04, CA-SEG-05, CA-SEG-08 | 6 |
| BR-48 | Avisos | CA-FLU-06, CA-TRA-01, CA-TRA-07, CA-TRA-18, CA-TRA-21, CA-SEG-03, CA-SEG-04, CA-SEG-06, CA-SEG-08, CA-SEG-09 | 10 |
| BR-49 | Devolver y reenviar reinician el plazo; reasignar no | CA-TRA-07, CA-TRA-10, CA-TRA-18, CA-TRA-21, CA-SEG-07, CA-SEG-08 | 6 |
| BR-50 | Sin borrado físico | CA-RBAC-05, CA-RBAC-06, CA-CAT-05, CA-CAT-06, CA-CFG-01, CA-CFG-03, CA-TIP-09, CA-EXT-01, CA-EXT-07, CA-TRA-16, CA-TRA-23, CA-EXP-04, CA-GEX-03, CA-ANU-06 | 14 |
| BR-51 | Anulación: estados, permiso por alcance, motivo y comentario | CA-RBAC-07, CA-CFG-03, CA-EXP-04, CA-ANU-01, CA-ANU-02, CA-ANU-03, CA-ANU-04, CA-ANU-07, CA-ANU-08 | 9 |
| BR-52 | Edición solo en DEVUELTO por quien quedó a cargo | CA-TIP-10, CA-RADM-12, CA-RADM-14, CA-TRA-10, CA-TRA-18, CA-TRA-19, CA-TRA-23 | 7 |
| BR-60 | Permiso módulo + acción + alcance + alcance de oficina, sin nombres de rol | CA-INF-02, CA-RBAC-01, CA-RBAC-02, CA-RBAC-03, CA-RBAC-04, CA-RBAC-07, CA-RBAC-08, CA-CAT-02, CA-CAT-03, CA-RVAL-07, CA-EXT-06, CA-TRA-11, CA-GEX-01, CA-GEX-05, CA-BIT-06, CA-ANU-04 | 16 |
| BR-61 | Denegado por defecto | CA-AUT-02, CA-AUT-03, CA-AUT-04, CA-AUT-05, CA-AUT-06, CA-RBAC-02, CA-RBAC-05, CA-CFG-05, CA-RVAL-07, CA-EXT-06, CA-TRA-11, CA-TRA-17, CA-GEX-05, CA-BIT-06, CA-AUD-03, CA-AUD-06, CA-ANU-03, CA-SIG-04, CA-AUT-10 | 19 |
| BR-62 | Visibilidad, confidencialidad y 404 | CA-RBAC-03, CA-RBAC-09, CA-RADM-13, CA-SEG-01, CA-EXP-01, CA-EXP-02, CA-EXP-03, CA-GEX-02, CA-GEX-04, CA-SIG-06 | 10 |
| BR-63 | Cambios de configuración y bloqueos en la bitácora | CA-AUT-07, CA-AUT-08, CA-RBAC-01, CA-RBAC-05, CA-RBAC-06, CA-RBAC-08, CA-CAT-02, CA-CFG-01, CA-CFG-05, CA-TIP-01, CA-TIP-04, CA-TIP-09, CA-TIP-12, CA-TIP-13, CA-EXT-01, CA-FLU-01, CA-FLU-04 | 17 |
| BR-64 | Sin registro público; bloqueo por intentos fallidos y reinicio del contador | CA-AUT-06, CA-AUT-07, CA-AUT-08, CA-CFG-06, CA-AUT-09 | 5 |
| BR-65 | Los jefes solo ven su oficina (PROPIA frente a TODAS) | CA-RBAC-08, CA-RBAC-09, CA-GEX-04, CA-SIG-07 | 4 |
| BR-70 | Bitácora en la misma transacción | CA-RBAC-01, CA-RBAC-06, CA-CAT-01, CA-CAT-05, CA-CFG-01, CA-CFG-02, CA-CFG-05, CA-RADM-01, CA-RADM-11, CA-RADM-12, CA-RADM-14, CA-EXT-08, CA-GEX-01, CA-GEX-02, CA-GEX-03, CA-BIT-01, CA-BIT-04, CA-AUD-02, CA-AUD-04, CA-ANU-01 | 20 |
| BR-71 | Bitácora de solo inserción | CA-INF-02, CA-BIT-02 | 2 |
| BR-72 | Cadena de hash | CA-BIT-03, CA-BIT-05, CA-BIT-08, CA-BIT-09 | 4 |
| BR-73 | Verificación de integridad (AUDITORIA · VERIFICAR) | CA-BIT-04, CA-BIT-05, CA-BIT-06, CA-BIT-08, CA-BIT-09 | 5 |
| BR-74 | Consulta, exportación CSV y registro de toda exportación | CA-AUD-01, CA-AUD-02, CA-AUD-03, CA-AUD-04, CA-AUD-07 | 5 |
| BR-75 | Sello diario como anclaje externo | CA-BIT-07, CA-BIT-08, CA-BIT-09 | 3 |
| BR-80 | Indicadores solo de datos registrados | CA-SIG-01, CA-SIG-03, CA-SIG-04, CA-SIG-05, CA-SIG-06, CA-SIG-07, CA-SIG-08 | 7 |
| BR-81 | Montos del SIG en B/., sin conversión | CA-SIG-01, CA-SIG-03, CA-SIG-05 | 3 |
| BR-82 | Anulados fuera de tiempos y cumplimiento | CA-SIG-02 | 1 |
| BR-83 | Devueltos a la oficina de origen: «con el registrador» | CA-SIG-08 | 1 |
| BR-90 | Parámetros configurables y sus rangos | CA-AUT-07, CA-CFG-04, CA-CFG-05, CA-CFG-06, CA-RADM-08, CA-EXT-05, CA-SEG-02, CA-SEG-05 | 8 |
| BR-95 | Expedientes: permisos, código anual y reactivación del vínculo | CA-GEX-01, CA-GEX-02, CA-GEX-03, CA-GEX-04, CA-GEX-05 | 5 |

---

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial: criterios de aceptación por módulo (issues #14 a #28) y matriz de trazabilidad |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: datos de prueba con parámetros, permisos por rol, motivos, clase de valor y moneda sin tipo de cambio; escenarios ajustados (zona horaria y `ON CONFLICT` en la numeración, duplicados, campos que nunca se eliminan, devolución con motivo y destino, umbral `≥`, vencimiento al final del día hábil con `floor`, anulación por alcance y solo en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`, confidencialidad sin nombres de rol); escenarios nuevos para BR-08, BR-24, BR-41, BR-64, BR-75 y BR-90, devolución al registrador, umbral exactamente igual, falta de tipo de cambio y anulación de un FINALIZADO; secciones nuevas para #29 (`CFG`) y #30 (`GEX`); matriz con las 57 reglas; puntos abiertos actualizados |
| 0.3 | 2026-12-08 | Alineado con 01, 03 y 04 v0.3 y 02 v0.2 (reglas renumeradas: plazos BR-45 a BR-49, avisos BR-48, reasignación BR-41). El trámite empieza al registrar: sin estado `REGISTRADO` ni acción `ENVIAR`; plazo único de 30 días hábiles por oficina, también en la oficina de origen, con días hábiles completos en hora de Panamá y aviso a los 22 días; montos solo en B/.: se eliminan los escenarios de monedas y tipos de cambio; el PDF solo sirve para extraer datos: se eliminan los escenarios de adjuntos, versiones, volumen `pdfs` y PDF alterado, y se agrega la sección `EXT` (#32) con prellenado, campo sin regla, PDF escaneado, archivo no guardado y duplicado por hash; #29 pasa a «Catálogos de feriados, motivos y parámetros». Datos de prueba con jefe en todas las oficinas, permisos con alcance de oficina, reglas de extracción y PDF de ejemplo. Escenarios nuevos para BR-25, BR-42, BR-43, BR-46 (recálculo), BR-49, BR-65 (un jefe no ve otra oficina; Gerencia sí), BR-83 y BR-95, rangos de BR-90 y reinicio del contador de BR-64. Matriz con las 64 reglas vigentes. Se cierran I-08 a I-18 y se registran I-19 a I-21 |
| 0.4 | 2026-12-09 | CA-INF-02 conserva su ID, pero cada ejemplo indica el issue que lo hace pasar (permiso #16, área #17, documento #19, bitácora #25) y el escenario se completa con #25: la migración de #14 es mínima y cada tabla nace con su issue. CA-INF-01 y CA-INF-03 siguen en #14 |
| 0.5 | 2026-12-09 | El núcleo de la bitácora se adelanta a M1 como #34 (CA-BIT-01 a CA-BIT-03 y las filas de `bitacora` de CA-INF-02); #25 queda con la verificación y el sello (CA-BIT-04 a CA-BIT-09). CA-INF-02 se completa con #19. CA-INF-03: sin protección de rama (decisión del product owner), el PR muestra el check en rojo y quien revisa no lo fusiona |
| 0.6 | 2026-12-10 | CA-AUT-02: el mensaje genérico es «Credenciales inválidas o cuenta bloqueada», el de 06 §2.6, que cubre también el bloqueo sin revelarlo (issue #15) |
| 0.7 | 2026-12-10 | CA-BIT-01: su núcleo (el evento en la misma transacción que el cambio) está en #34 y el escenario, que usa documentos, se completa con #19 y #21 (issue #34) |
| 0.8 | 2026-12-13 | CA-CAT-04: la identificación repetida responde `409 RECURSO_DUPLICADO`, como en docs/05 (issue #17) |
| 0.9 | 2026-12-13 | CA-TIP-06: la clave repetida responde `409 RECURSO_DUPLICADO`, como en docs/05; los pasos de CA-TIP-01, 04, 10 y 11 que usan el formulario de registro o documentos se completan con #19 y #20 (issue #18) |
| 0.10 | 2026-12-13 | CA-CFG-01: la fecha repetida responde `409 RECURSO_DUPLICADO`, como en docs/05; CA-CFG-02, 03 (tramitación) y 06 (efecto en otros módulos) se completan con #19, #22 y #23 (issue #29) |
| 0.11 | 2026-12-13 | CA-EXT-05: el archivo que no es PDF responde `415` y el que supera `pdf_max_mb`, `413`, como en docs/05 §2.1; CA-EXT-08 (advertencia de duplicado por hash) se completa con #19 (issue #32) |
| 0.12 | 2026-12-13 | CA-RADM-01 a 14 y las filas de #19 de CA-INF-02 se exigen; CA-EXT-08 se completa; CA-RADM-04 incluye el esquema del formulario y la lista de tipos para quien registra; CA-RADM-12 y 14 se prueban con documentos devueltos que la prueba deja en `DEVUELTO` hasta que exista #22 (issue #19) |
| 0.13 | 2026-12-13 | CA-RVAL-01 a 09 se exigen; CA-RVAL-03 se prueba con el esquema del formulario (sin `de`, `para` ni `asunto`) y la lista de tipos por categoría, y CA-RVAL-06 acepta el monto como cadena o número (issue #20) |
| 0.14 | 2026-12-13 | CA-FLU-01 a 05 se exigen; de CA-FLU-06 se prueban las advertencias al configurar y al desactivar una oficina, y las notificaciones `CONFIG_FLUJO` del job de plazos se completan con #23 (issue #21) |
| 0.15 | 2026-12-13 | CA-TRA-01 a 23 se exigen; las pruebas de la bandeja del registrador y de las acciones usan las rutas reales, y los avisos se comprueban en `notificacion` porque sus endpoints llegan con #23 (issue #22) |
| 0.16 | 2026-12-13 | CA-SEG-01 a 09, CA-CFG-02 y CA-FLU-06 se exigen; de CA-SEG-09 no se prueba la fila `ANULADO`, que llega con #27 (issue #23) |
| 0.17 | 2026-12-13 | CA-EXP-02 y CA-EXP-03 se exigen; CA-EXP-01 espera a los expedientes (#30) y CA-EXP-04 a la anulación (#27). Del CA-EXP-02 no se prueba la fila del proveedor/acreedor ni el rol de auditoría de CA-EXP-03 (issue #24) |
| 0.18 | 2026-12-13 | CA-BIT-04 a 09 se exigen; las pruebas usan una bitácora de unas decenas de eventos en lugar de 500 y restauran la cadena después de alterarla (issue #25) |
| 0.19 | 2026-12-13 | CA-AUD-01 a 03 se exigen; CA-AUD-04 solo se prueba con la bitácora (la exportación de documentos tiene su prueba técnica y la del tablero llega con #28). El filtro por número de documento solo se prueba con un número inexistente (issue #26) |
| 0.20 | 2026-12-13 | CA-ANU-01 a 08 se exigen (issue #27). La sesión de «adm.carlos» se prueba con un rol de prueba con `ANULAR · todos`; la ficha web con la acción «Anular» llega con la pantalla de trámite |
| 0.21 | 2026-12-13 | CA-SIG-01 a 08 se exigen (issue #28). El conjunto sembrado se inserta por SQL; CA-SIG-06 prueba el detalle oculto con la carga de trabajo de un documento en trámite hecho confidencial, porque ningún indicador lista los finalizados; CA-SIG-05 registra el tipo nuevo `OC2` con la API |
| 0.22 | 2026-12-13 | CA-GEX-01 a 05, CA-EXP-01 y CA-EXP-04 se exigen (issues #30, #24, #27). CA-GEX-04 usa `SEGUIMIENTO · VER · ADMINISTRATIVO` (no `EXPEDIENTES · VER`) para la usuaria que no ve la OC, porque la visibilidad del documento la decide el permiso de seguimiento (docs/05 §5.14). CA-EXP-01 se prueba con el detalle del documento y la línea de tiempo del expediente |
| 0.23 | 2026-12-14 | Sección 21: CA-CON-01 a 07, ediciones concurrentes con `If-Match` (`412` si la versión cambió, `428` si falta), del plan de mejora ([13](13-plan-de-mejora.md) fase 1). Se exigen CA-CON-01 a 05; CA-CON-06 se prueba en el servicio de documentos y CA-CON-07 en la pantalla de Administración |
| 0.24 | 2026-12-14 | CA-AUD-05 y 06: estado de los procesos automáticos ([13](13-plan-de-mejora.md) fase 4); se exigen |
| 0.25 | 2026-12-14 | Pendientes del contrato ([13](13-plan-de-mejora.md)): CA-SEG-10 y 11 (filtros de valor y `orden` de la consulta), CA-EXT-09 (límite de extracciones) y CA-TIP-14 (esquema del formulario con `documentoId`) |
| 0.26 | 2026-12-14 | CA-AUT-09, CA-AUT-10 y CA-AUD-07: límites de cambio de contraseña, general y de exportaciones ([06 §8.4](06-seguridad-rbac.md)) |
