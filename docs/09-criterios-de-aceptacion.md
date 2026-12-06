---
title: "SGD — Criterios de aceptación"
version: "0.2"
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
- Las fechas y horas de los escenarios están en la **zona horaria de la organización** (parámetro `zona_horaria`, BR-90; en los datos de prueba, `America/Panama`, UTC−5 y sin horario de verano), salvo que el escenario indique «UTC». En la base de datos se guardan en UTC.
- Los permisos se escriben `MÓDULO · ACCIÓN · alcance`, donde el alcance es una categoría, un código de tipo o `todos` (BR-60).

| Módulo | Código | Issue |
| --- | --- | --- |
| Monorepo, Docker Compose y CI | `INF` | #14 |
| Autenticación con Better Auth | `AUT` | #15 |
| RBAC | `RBAC` | #16 |
| Catálogos: áreas, usuarios, terceros | `CAT` | #17 |
| Catálogos de monedas, tipos de cambio, feriados, motivos y parámetros | `CFG` | #29 |
| Mantenimiento de tipos, subtipos y campos por tipo | `TIP` | #18 |
| Registro de documento administrativo | `RADM` | #19 |
| Registro de documento de valor | `RVAL` | #20 |
| Configuración de flujos | `FLU` | #21 |
| Motor de tramitación | `TRA` | #22 |
| Seguimiento y semáforo | `SEG` | #23 |
| Consulta de expedientes | `EXP` | #24 |
| Crear expedientes y asociar/desvincular documentos | `GEX` | #30 |
| Bitácora con verificación de integridad | `BIT` | #25 |
| Consulta y exportación CSV de la bitácora | `AUD` | #26 |
| Anulación | `ANU` | #27 |
| Tablero SIG | `SIG` | #28 |

## 2. Datos de prueba comunes

Todos los escenarios parten de estos datos sembrados, salvo que el escenario indique otra cosa.

**Parámetros** (tabla `parametro`, BR-90): `zona_horaria` = `America/Panama`, `moneda_base` = `USD`, `semaforo_porcentaje_aviso` = 75, `pdf_max_mb` = 20, `job_plazos_minutos` = 15, `login_max_intentos` = 5 y `login_bloqueo_minutos` = 15.

**Áreas:** `MESA` (Mesa de Entrada), `LEG` (Legal), `FIN` (Finanzas), `GER` (Gerencia General). Ninguna tiene área padre. Jefaturas (`area.jefe_usuario_id`): LEG → `apr.marta`, FIN → `apr.jorge`, GER → `apr.sofia`; MESA no tiene jefe.

| Usuario | Rol(es) | Área |
| --- | --- | --- |
| `reg.ana` | `REGISTRADOR` | MESA |
| `rev.luis` | `REVISOR` | LEG |
| `rev.tomas` | `REVISOR` | LEG |
| `apr.marta` | `APROBADOR` (jefa de área) | LEG |
| `rev.pedro` | `REVISOR` | FIN |
| `apr.jorge` | `APROBADOR` (jefe de área) | FIN |
| `multi.raul` | `REVISOR` y `APROBADOR` | FIN |
| `apr.sofia` | `APROBADOR` (jefa de área) | GER |
| `con.rosa` | `CONSULTA` | MESA |
| `ger.elena` | `GERENCIA` | GER |
| `adm.carlos` | `ADMIN` | GER |
| `aud.ines` | `AUDITOR` | GER |

**Permisos sembrados por rol.** Las reglas no dependen del nombre de los roles, solo de sus permisos (BR-60); los nombres se usan aquí como etiquetas de los datos de prueba. Cuando un escenario dice que un usuario tiene o no tiene un permiso, eso prevalece sobre esta tabla.

| Rol | Permisos (todos activos) |
| --- | --- |
| `REGISTRADOR` | `REGISTRO · CREAR`, `REGISTRO · EDITAR`, `TRAMITACION · ENVIAR`, `TRAMITACION · REENVIAR`, `EXPEDIENTES · VER`, `EXPEDIENTES · CREAR`, `EXPEDIENTES · EDITAR` y `SEGUIMIENTO · VER`, con alcance `todos`; `TRAMITACION · ANULAR · ADMINISTRATIVO` |
| `REVISOR` | `TRAMITACION · APROBAR`, `RECHAZAR`, `DEVOLVER` y `REENVIAR`, `EXPEDIENTES · VER` y `SEGUIMIENTO · VER`, con alcance `todos` |
| `APROBADOR` | Los del `REVISOR`, más `TRAMITACION · ARCHIVAR`, `TRAMITACION · REASIGNAR` y `TRAMITACION · ANULAR`, con alcance `todos` |
| `CONSULTA` | `EXPEDIENTES · VER` y `SEGUIMIENTO · VER`, con alcance `todos` |
| `GERENCIA` | `SIG · VER`, `SIG · EXPORTAR` y `EXPEDIENTES · VER`, con alcance `todos` |
| `ADMIN` | Todas las acciones de todos los módulos con alcance `todos`, incluidas `EXPEDIENTES · VER_CONFIDENCIAL`, `ADMINISTRACION · CREAR` y `ADMINISTRACION · CONFIGURAR` |
| `AUDITOR` | `AUDITORIA · VER`, `AUDITORIA · EXPORTAR`, `AUDITORIA · VERIFICAR`, `EXPEDIENTES · VER` y `EXPEDIENTES · VER_CONFIDENCIAL`, con alcance `todos` |

**Monedas:** `USD` (moneda base, `es_base = true`), `EUR` y `GBP`, todas activas.
**Tipos de cambio** (`tipo_cambio.valor` = unidades de moneda base por 1 unidad de la moneda, BR-81): un único registro `EUR`, fecha `2026-01-01`, valor `1.10` (1 EUR = 1.10 USD), que es el vigente para todas las fechas de prueba. `GBP` **no tiene ningún** tipo de cambio.

**Feriados:** `2026-12-08` y `2026-12-25`.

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
| `OC` | Orden de compra | `VALOR` | `ORDEN_COMPRA` | no | `BIENES`, `SERVICIOS` | `centro_costo` (`texto`; obligatorio) |
| `CONT` | Contrato | `VALOR` | `CONTRATO` | no | `ARRENDAMIENTO` | `fecha_fin` (`fecha`) |

**Flujos vigentes (versión 1):**

| Tipo | Orden | Etapa | Área | Rol responsable | Plazo (días hábiles) | Validaciones |
| --- | :-: | --- | --- | --- | :-: | --- |
| `MEMO` | 1 | Revisión | LEG | `REVISOR` | 2 | — |
| `MEMO` | 2 | Aprobación | LEG | `APROBADOR` | 4 | comentario requerido |
| `OC` | 1 | Revisión | FIN | `REVISOR` | 2 | adjunto requerido |
| `OC` | 2 | Aprobación | FIN | `APROBADOR` | 4 | campo `centro_costo` requerido |
| `OC` | 3 | Aprobación de Gerencia | GER | `APROBADOR` | 2 | `es_adicional`; `umbral_monto.monto_desde` = 10000.00 (moneda base); aplica si el monto en USD es **≥** 10000.00 (BR-38) |

Con un plazo de *N* días hábiles, una etapa que comienza el día *D* vence al **final del N-ésimo día hábil posterior a D** (BR-45), y el umbral de aviso es `floor(N × 75 %)` días hábiles (BR-46).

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

**Issue:** #14 · **Verifica:** BR-02, BR-13, BR-14, BR-16, BR-60, BR-71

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
    | insertar un documento ADMINISTRATIVO con fecha_vencimiento                |
    | insertar un documento VALOR con monto 0                                   |
    | insertar un documento VALOR sin tercero_id                                |
    | insertar dos documentos con el mismo par (anio, correlativo)              |
    | insertar un permiso con categoria y tipo_documento_id a la vez            |
    | insertar dos permisos iguales (rol, modulo, accion, alcance todos)        |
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

Escenario: Menos intentos fallidos que el máximo no bloquean
  Dado el usuario "reg.ana" activo, sin intentos fallidos
  Cuando falla el inicio de sesión 4 veces seguidas
  Y luego inicia sesión con la contraseña correcta
  Entonces recibe una sesión válida
  Y usuario.bloqueado_hasta de "reg.ana" es nulo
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

### CA-RBAC-07 · Las reglas dependen de los permisos y no del nombre del rol

**Issue:** #16 · **Verifica:** BR-51, BR-60

```gherkin
Escenario: Un rol personalizado con los permisos adecuados puede registrar y anular
  Dado que "adm.carlos" crea el rol personalizado "VENTANILLA" con "REGISTRO · CREAR · ADMINISTRATIVO" y "TRAMITACION · ANULAR · ADMINISTRATIVO"
  Y asigna el rol "VENTANILLA" al usuario "pasante.leo" del área MESA, que no tiene otros roles
  Cuando "pasante.leo" registra un "MEMO" válido
  Entonces el documento queda REGISTRADO
  Cuando "pasante.leo" lo anula con el motivo "ERROR_REGISTRO" y el comentario "Duplicado en papel"
  Entonces el documento pasa a ANULADO
  Pero "pasante.leo" no puede registrar una "OC" (403), porque ningún permiso suyo tiene alcance VALOR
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

## 7. Catálogos de monedas, tipos de cambio, feriados, motivos y parámetros (#29)

### CA-CFG-01 · Catálogo de monedas

**Issue:** #29 · **Verifica:** BR-16, BR-50, BR-70

```gherkin
Escenario: El administrador agrega una moneda ISO 4217
  Cuando "adm.carlos" crea la moneda "PAB" (Balboa)
  Entonces la moneda queda activa con es_base = false
  Y se ofrece al registrar documentos de valor
  Y la bitácora tiene el evento de creación de la moneda

Esquema del escenario: Solo se aceptan códigos ISO 4217 nuevos
  Cuando "adm.carlos" intenta crear la moneda "<codigo>"
  Entonces la API responde 422 con el error "<error>"

  Ejemplos:
    | codigo | error                                  |
    | US     | El código debe tener 3 letras ISO 4217 |
    | usd1   | El código debe tener 3 letras ISO 4217 |
    | USD    | La moneda ya existe                    |

Escenario: Siempre hay una sola moneda base
  Dado "USD" como moneda base
  Cuando "adm.carlos" intenta marcar "EUR" con es_base = true sin cambiar el parámetro moneda_base
  Entonces la API responde 422
  Y "USD" sigue siendo la única moneda con es_base = true

Escenario: Una moneda se desactiva y no se borra
  Dado una "OC" registrada en "EUR"
  Cuando "adm.carlos" desactiva la moneda "EUR"
  Entonces la moneda sigue existiendo con activo = false
  Y ya no se ofrece al registrar documentos de valor nuevos
  Y la "OC" existente sigue mostrando su monto en "EUR"
```

### CA-CFG-02 · Tipos de cambio

**Issue:** #29 · **Verifica:** BR-70, BR-81

```gherkin
Escenario: El administrador registra un tipo de cambio y se respeta su sentido
  Cuando "adm.carlos" registra para "EUR" el tipo de cambio de fecha "2026-12-10" con valor 1.20
  Entonces existe un tipo_cambio (EUR, 2026-12-10) con valor 1.200000
  Y para un documento registrado el "2026-12-10", 100.00 EUR equivalen a 120.00 USD (100.00 × 1.20), y no a 83.33 USD
  Y la bitácora tiene el evento de creación del tipo de cambio

Esquema del escenario: Datos inválidos de un tipo de cambio
  Cuando "adm.carlos" registra para "<moneda>" el tipo de cambio de fecha "<fecha>" con valor <valor>
  Entonces la API responde 422 con el error "<error>"

  Ejemplos:
    | moneda | fecha      | valor | error                                         |
    | EUR    | 2026-12-11 | 0     | El valor debe ser mayor que 0                 |
    | EUR    | 2026-12-11 | -1.10 | El valor debe ser mayor que 0                 |
    | EUR    | 2026-01-01 | 1.15  | Ya existe un tipo de cambio para esa fecha    |
    | XYZ    | 2026-12-11 | 1.00  | Moneda no válida                              |
```

### CA-CFG-03 · Calendario de feriados

**Issue:** #29 · **Verifica:** BR-45, BR-50, BR-70

```gherkin
Escenario: Un feriado nuevo se excluye del plazo de las etapas que comienzan después
  Dado que "adm.carlos" agrega el feriado "2026-12-24" (Nochebuena)
  Cuando un "MEMO" entra en la etapa 1 "Revisión" (plazo 2 días hábiles) el miércoles "2026-12-23 09:00"
  Entonces la etapa vence al final del martes "2026-12-29"
  Y no se cuentan el jueves "2026-12-24", el viernes "2026-12-25" (feriado sembrado) ni el fin de semana
  Y la bitácora tiene el evento de creación del feriado

Escenario: No hay dos feriados en la misma fecha
  Cuando "adm.carlos" intenta crear otro feriado con fecha "2026-12-08"
  Entonces la API responde 422 con el error "Ya existe un feriado en esa fecha"

Escenario: Un feriado desactivado vuelve a contarse como día hábil
  Cuando "adm.carlos" desactiva el feriado "2026-12-08"
  Entonces el feriado sigue existiendo con activo = false
  Y una etapa de 4 días hábiles que comienza el viernes "2026-12-04" después del cambio vence al final del jueves "2026-12-10"
```

### CA-CFG-04 · Catálogo de motivos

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

### CA-CFG-05 · Parámetros con sus valores por defecto

**Issue:** #29 · **Verifica:** BR-90

```gherkin
Esquema del escenario: Una instalación nueva tiene los parámetros por defecto
  Dado una base de datos recién migrada con la semilla base
  Cuando "adm.carlos" consulta el parámetro "<clave>"
  Entonces su valor es "<valor>"

  Ejemplos:
    | clave                      | valor          |
    | zona_horaria               | America/Panama |
    | semaforo_porcentaje_aviso  | 75             |
    | pdf_max_mb                 | 20             |
    | job_plazos_minutos         | 15             |
    | login_max_intentos         | 5              |
    | login_bloqueo_minutos      | 15             |
    | moneda_base                | USD            |
```

### CA-CFG-06 · Solo quien tiene ADMINISTRACION · CONFIGURAR cambia los parámetros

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

Esquema del escenario: Un valor inválido se rechaza
  Cuando "adm.carlos" cambia el parámetro "<clave>" a "<valor>"
  Entonces la API responde 422
  Y el parámetro conserva su valor anterior

  Ejemplos:
    | clave                      | valor                     |
    | zona_horaria               | America/Ciudad_Inexistente |
    | moneda_base                | XYZ                       |
    | semaforo_porcentaje_aviso  | 0                         |
    | semaforo_porcentaje_aviso  | 101                       |
    | pdf_max_mb                 | -5                        |
```

### CA-CFG-07 · Los parámetros surten efecto sin cambiar código

**Issue:** #29 · **Verifica:** BR-02, BR-06, BR-46, BR-64, BR-90

```gherkin
Esquema del escenario: El sistema usa el valor vigente de cada parámetro
  Dado que "adm.carlos" cambió el parámetro "<clave>" a "<valor>"
  Cuando <situacion>
  Entonces <resultado>

  Ejemplos:
    | clave                     | valor | situacion                                                                         | resultado                                              |
    | pdf_max_mb                | 1     | "reg.ana" registra un "OFI" con un PDF de 2 MB                                     | la API responde 422 "El adjunto supera el tamaño máximo" |
    | semaforo_porcentaje_aviso | 50    | un documento con plazo de 4 días hábiles lleva 2 días hábiles en la etapa          | el job pone el semáforo en "por vencer"                 |
    | login_max_intentos        | 3     | "reg.ana" falla el inicio de sesión 3 veces seguidas                                | la cuenta queda bloqueada                              |
    | login_bloqueo_minutos     | 30    | "reg.ana" queda bloqueada y reintenta 20 minutos después con la contraseña correcta | el inicio de sesión es rechazado                       |
    | zona_horaria              | UTC   | se registra un documento cuando el reloj marca "2027-01-01 03:00 UTC"              | recibe un número "SGD-2027-…"                          |
    | job_plazos_minutos        | 5     | se reprograma el job de plazos                                                      | el job se ejecuta cada 5 minutos                       |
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
    | clave                 |
    | remitente             |
    | destinatario          |
    | asunto                |
    | monto                 |
    | moneda_codigo         |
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
    | tipo | campo        | situacion                                          |
    | CONT | fecha_fin    | con valores en documentos registrados              |
    | OFI  | numero_externo | recién creado y sin ningún documento que lo use  |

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
  Y el documento "SGD-2026-000011" de tipo "CONT" sin "fecha_fin" en estado REGISTRADO
  Cuando "adm.carlos" marca "fecha_fin" como obligatorio
  Entonces "SGD-2026-000011" sigue siendo válido y se puede consultar sin error
  Pero registrar un nuevo "CONT" sin "fecha_fin" responde 422
  Y editar "SGD-2026-000011" sin completar "fecha_fin" responde 422
```

### CA-TIP-11 · Tipo o subtipo desactivado

**Issue:** #18 · **Verifica:** BR-23, BR-32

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

Escenario: Un documento REGISTRADO de un tipo desactivado todavía se puede enviar a trámite
  Dado un "MEMO" en estado REGISTRADO
  Y "adm.carlos" desactiva el tipo "MEMO"
  Cuando "reg.ana" envía el documento a trámite
  Entonces el documento pasa a EN_TRAMITE en la etapa 1 del flujo vigente de "MEMO"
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

---

## 9. Registro de documento administrativo (#19)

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

**Issue:** #19 · **Verifica:** BR-06, BR-90

```gherkin
Esquema del escenario: Solo se aceptan PDF dentro del tamaño máximo
  Dado el parámetro pdf_max_mb = 20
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

**Issue:** #19 · **Verifica:** BR-01, BR-02, BR-90

```gherkin
Escenario: El correlativo se reinicia el 1 de enero
  Dado que el último número de 2026 es "SGD-2026-004512"
  Y el reloj del servidor marca "2027-01-01 00:00:05"
  Cuando "reg.ana" registra un documento administrativo
  Entonces recibe el número "SGD-2027-000001"
  Y el siguiente documento registrado recibe "SGD-2027-000002"
  Y los documentos de 2026 conservan sus números

Esquema del escenario: El año se determina con la zona horaria de la organización
  Dado que el último número de 2026 es "SGD-2026-004512" y no hay documentos de 2027
  Y el parámetro zona_horaria es "America/Panama"
  Y el reloj del servidor marca "<reloj_utc>" UTC, que en Panamá es "<hora_local>"
  Cuando "reg.ana" registra un documento administrativo
  Entonces recibe el número "<numero>"

  Ejemplos:
    | reloj_utc            | hora_local           | numero           |
    | 2027-01-01 04:30:00  | 2026-12-31 23:30:00  | SGD-2026-004513  |
    | 2027-01-01 05:00:05  | 2027-01-01 00:00:05  | SGD-2027-000001  |

Escenario: Los primeros registros del año, en paralelo, crean la secuencia sin errores
  Dado que no existe la fila de 2027 en secuencia_documento
  Y el reloj del servidor marca "2027-01-01 08:00"
  Cuando se registran en paralelo 10 documentos, cada uno en su propia conexión
  Entonces los 10 se registran sin errores de clave duplicada
  Y reciben los números "SGD-2027-000001" a "SGD-2027-000010", sin repetidos ni huecos
  Y existe una sola fila de 2027 en secuencia_documento, con ultimo = 10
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

Esquema del escenario: Solo hay advertencia si coinciden todas las condiciones
  Dado un "MEMO" registrado hace <dias> días de "Dirección General" con asunto "Revisión de contrato"
  Cuando "reg.ana" registra un "<tipo>" de "<de>" con asunto "<asunto>"
  Entonces <resultado>

  Ejemplos:
    | dias | tipo | de                 | asunto                 | resultado                                  |
    | 8    | MEMO | Dirección General  | Revisión de contrato   | no ve ninguna advertencia (fuera de los 7 días) |
    | 3    | OFI  | Dirección General  | Revisión de contrato   | no ve ninguna advertencia (otro tipo)      |
    | 3    | MEMO | Recursos Humanos   | Revisión de contrato   | no ve ninguna advertencia (otro remitente) |
    | 3    | MEMO | Dirección General  | Renovación de póliza   | no ve ninguna advertencia (otro asunto)    |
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

Esquema del escenario: Quién puede editar un documento REGISTRADO
  Dado un "MEMO" en estado REGISTRADO, registrado por "reg.ana" en el área MESA
  Y "<usuario>" <situacion>
  Cuando "<usuario>" cambia su descripción
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario  | situacion                                                        | resultado         |
    | reg.ana  | es el registrador                                                | aceptado          |
    | con.rosa | es del área MESA y tiene "REGISTRO · EDITAR · ADMINISTRATIVO"    | aceptado          |
    | con.rosa | es del área MESA pero no tiene "REGISTRO · EDITAR"               | rechazado (403)   |
    | rev.luis | tiene "REGISTRO · EDITAR · todos" pero es del área LEG           | rechazado (403)   |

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

### CA-RADM-15 · Marca de confidencial heredada del tipo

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
  Y "con.rosa", que no participa en su flujo ni tiene "EXPEDIENTES · VER_CONFIDENCIAL", no lo encuentra (404)

Escenario: Sin marca, un documento de un tipo no confidencial queda público para quien tiene VER
  Cuando "reg.ana" registra un "MEMO" válido sin indicar la marca
  Entonces el documento queda con confidencial = false
```

### CA-RADM-16 · Cambio de la marca de confidencial después del registro

**Issue:** #19 · **Verifica:** BR-08, BR-52, BR-70

```gherkin
Escenario: Quien puede editar el documento cambia la marca y queda en la bitácora
  Dado un "MEMO" en estado REGISTRADO, registrado por "reg.ana", con confidencial = false
  Cuando "reg.ana" lo marca como confidencial
  Entonces el documento queda con confidencial = true
  Y la bitácora tiene un evento con confidencial false en "antes" y true en "despues"

Esquema del escenario: Quien no puede editar el documento no cambia la marca
  Dado un "MEMO" registrado por "reg.ana" en estado <estado>, con confidencial = false
  Cuando "<usuario>" intenta marcarlo como confidencial
  Entonces la API responde <codigo>
  Y el documento sigue con confidencial = false

  Ejemplos:
    | estado     | usuario    | codigo |
    | REGISTRADO | rev.luis   | 403    |
    | EN_TRAMITE | reg.ana    | 409    |
```

---

## 10. Registro de documento de valor (#20)

### CA-RVAL-01 · Registro de una orden de compra

**Issue:** #20 · **Verifica:** BR-01, BR-02, BR-04, BR-14, BR-16, BR-17, BR-32

```gherkin
Escenario: Registrar una orden de compra
  Dado que el último número de 2026 es "SGD-2026-000081", asignado a un documento administrativo
  Cuando "reg.ana", desde el menú "De valor", registra una "OC" de subtipo "BIENES", monto 1500.00, moneda "USD", proveedor/acreedor "Papelera Central S.A.", descripción "Resmas de papel" y centro_costo "CC-10"
  Entonces el documento recibe el número "SGD-2026-000082"
  Y queda en estado REGISTRADO con categoría VALOR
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

### CA-RVAL-09 · Advertencia de posible duplicado en valor

**Issue:** #20 · **Verifica:** BR-07

```gherkin
Escenario: Misma orden de compra registrada dos veces en la semana
  Dado una "OC" registrada hace 2 días con proveedor/acreedor "Papelera Central S.A." y monto 1500.00 USD
  Cuando "reg.ana" registra otra "OC" con el mismo proveedor/acreedor y el mismo monto y moneda
  Entonces ve la advertencia "Posible duplicado" y puede confirmar el registro

Esquema del escenario: Sin coincidencia total no hay advertencia
  Dado una "OC" registrada hace 2 días con proveedor/acreedor "Papelera Central S.A." y monto 1500.00 USD
  Cuando "reg.ana" registra un "<tipo>" con proveedor/acreedor "<tercero>" y monto <monto> <moneda>
  Entonces no ve ninguna advertencia de duplicado

  Ejemplos:
    | tipo | tercero                    | monto   | moneda |
    | OC   | Papelera Central S.A.      | 1500.00 | EUR    |
    | OC   | Papelera Central S.A.      | 1500.01 | USD    |
    | OC   | Servicios Técnicos Ltda.   | 1500.00 | USD    |
    | CONT | Papelera Central S.A.      | 1500.00 | USD    |
```

### CA-RVAL-10 · Fecha de vencimiento opcional

**Issue:** #20 · **Verifica:** BR-13, BR-14

```gherkin
Escenario: Un contrato se registra con fecha de vencimiento
  Cuando "reg.ana" registra un "CONT" válido de subtipo "ARRENDAMIENTO" con fecha de vencimiento "2027-12-31"
  Entonces documento.fecha_vencimiento es "2027-12-31"

Escenario: Un documento de valor sin fecha de vencimiento es válido
  Cuando "reg.ana" registra un "CONT" válido sin fecha de vencimiento
  Entonces el documento queda REGISTRADO con fecha_vencimiento nula

Escenario: Un documento administrativo no admite fecha de vencimiento
  Cuando "reg.ana" envía a la API de registro administrativo un "MEMO" válido con fecha de vencimiento "2027-12-31"
  Entonces la API responde 422
```

---

## 11. Configuración de flujos (#21)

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
  Cuando "adm.carlos" configura en el flujo de "OC" un umbral de 10000.00 en moneda base con la etapa adicional "Aprobación de Gerencia" (GER, APROBADOR, 2 días hábiles) en la posición 3
  Entonces existe un umbral_monto con monto_desde 10000.00 asociado a una etapa con es_adicional = true y orden 3
  Y la etapa aplica a los documentos cuyo monto en moneda base sea mayor o igual a 10000.00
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

## 12. Motor de tramitación (#22)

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

**Issue:** #22 · **Verifica:** BR-35, BR-39, BR-47

```gherkin
Escenario: Devolver lleva el documento a una etapa anterior
  Dado un "MEMO" en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo devuelve a la etapa 1 con el motivo "FALTA_INFO" y el comentario "Falta el anexo B"
  Entonces el documento queda en la etapa 1 con estado DEVUELTO, a cargo de los responsables de la etapa 1
  Y existe un movimiento DEVOLVER con etapa_destino_id de la etapa 1, motivo_id de "FALTA_INFO" y el comentario "Falta el anexo B"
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
Escenario: El destino de la devolución debe ser una etapa anterior o el registrador
  Dado un documento de un flujo de 3 etapas en la etapa 2
  Cuando su responsable intenta devolverlo a la etapa 2 o a la etapa 3
  Entonces la API responde 422 con el error "Debe elegir una etapa anterior o el registrador"

Escenario: Desde la etapa 1 el único destino posible es el registrador
  Dado un "MEMO" en la etapa 1 "Revisión"
  Cuando "rev.luis" intenta devolverlo a la etapa 1 con motivo y comentario
  Entonces la API responde 422 con el error "Debe elegir una etapa anterior o el registrador"
  Y el formulario de devolución de la etapa 1 solo ofrece el destino «Registrador»
```

### CA-TRA-10 · Reenviar un documento devuelto a una etapa

**Issue:** #22 · **Verifica:** BR-35, BR-48, BR-52

```gherkin
Escenario: El responsable corrige, reenvía y el documento recorre de nuevo las etapas siguientes
  Dado un "MEMO" que "apr.marta" devolvió desde la etapa 2 a la etapa 1, en estado DEVUELTO a cargo de los responsables de la etapa 1
  Cuando "rev.luis" edita la descripción y lo reenvía
  Entonces el documento vuelve a EN_TRAMITE en la etapa 1, con el plazo de la etapa 1 reiniciado
  Y existe un movimiento REENVIAR
  Y la bitácora tiene la edición con la descripción antes y después
  Cuando "rev.luis" aprueba la etapa 1
  Entonces el documento entra de nuevo en la etapa 2 "Aprobación"
  Y solo pasa a FINALIZADO cuando "apr.marta" aprueba otra vez la etapa 2

Esquema del escenario: En DEVUELTO solo edita quien quedó a cargo
  Dado un "MEMO" registrado por "reg.ana" y devuelto a la etapa 1, a cargo de los responsables de la etapa 1
  Cuando "<usuario>" intenta cambiar su descripción
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario   | resultado                                            |
    | rev.luis  | aceptado (REVISOR de LEG, responsable de la etapa 1) |
    | reg.ana   | rechazado (403): el documento no está a su cargo     |
    | apr.marta | rechazado (403): la etapa 1 no es de su rol          |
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
    | rev.luis   | es REVISOR de LEG, pero en este ejemplo se revocó TRAMITACION · APROBAR · todos del rol REVISOR |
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
  Dado que "apr.jorge" también tiene "REGISTRO · CREAR · VALOR" y registró una "OC"
  Y la "OC" está en la etapa 2 "Aprobación"
  Cuando "apr.jorge" intenta aprobarla
  Entonces la API responde 403 con el error "Segregación de funciones: registró el documento"
```

### CA-TRA-14 · Umbral de monto que agrega una etapa

**Issue:** #22 · **Verifica:** BR-38, BR-81

```gherkin
Esquema del escenario: La etapa adicional se agrega según el monto en moneda base
  Dado una "OC" de <monto> <moneda> enviada a trámite
  Cuando "apr.jorge" aprueba la etapa 2 "Aprobación"
  Entonces el documento <resultado>

  Ejemplos:
    | monto    | moneda | resultado                                                              |
    | 15000.00 | USD    | pasa a la etapa 3 adicional "Aprobación de Gerencia" (GER)              |
    | 9999.99  | USD    | pasa a FINALIZADO y la etapa 3 se salta                                 |
    | 10000.00 | EUR    | pasa a la etapa 3, porque equivale a 11000.00 USD (10000.00 × 1.10)     |
    | 9000.00  | EUR    | pasa a FINALIZADO, porque equivale a 9900.00 USD (9000.00 × 1.10)       |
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
    | ANULADO    | enviar a trámite       |
    | EN_TRAMITE | archivar               |
```

### CA-TRA-18 · Devolver al registrador

**Issue:** #22 · **Verifica:** BR-35, BR-47, BR-48, BR-52

```gherkin
Escenario: El documento devuelto al registrador vuelve a recorrer todas las etapas
  Dado un "MEMO" registrado por "reg.ana", en la etapa 2 "Aprobación"
  Cuando "apr.marta" lo devuelve al registrador con el motivo "FALTA_INFO" y el comentario "Adjuntar el anexo B"
  Entonces el documento queda en estado DEVUELTO con responsable_usuario_id = "reg.ana"
  Y existe un movimiento DEVOLVER con etapa_destino_id nulo
  Y "reg.ana" recibe una notificación de tipo DEVUELTO y ve el documento en su bandeja
  Cuando "reg.ana" edita la descripción y lo reenvía
  Entonces el documento vuelve a EN_TRAMITE en la etapa 1 "Revisión", con el plazo de la etapa 1 reiniciado
  Y los usuarios con rol REVISOR del área LEG reciben una notificación ASIGNADO
  Y para llegar a FINALIZADO se deben aprobar otra vez la etapa 1 y la etapa 2

Escenario: Desde la etapa 1 se devuelve al registrador
  Dado un "MEMO" registrado por "reg.ana", en la etapa 1 "Revisión"
  Cuando "rev.luis" lo devuelve al registrador con el motivo "FALTA_INFO" y el comentario "Falta el asunto completo"
  Entonces el documento queda DEVUELTO a cargo de "reg.ana"
```

### CA-TRA-19 · Monto exactamente igual al umbral

**Issue:** #22 · **Verifica:** BR-38

```gherkin
Escenario: Un monto igual al umbral agrega la etapa adicional
  Dado una "OC" de 10000.00 USD enviada a trámite, con un umbral de 10000.00 en moneda base
  Cuando se aprueban la etapa 1 y la etapa 2
  Entonces el documento pasa a la etapa 3 "Aprobación de Gerencia", porque 10000.00 es mayor o igual al umbral
  Y solo pasa a FINALIZADO cuando "apr.sofia" aprueba la etapa 3
```

### CA-TRA-20 · El umbral se reevalúa al reenviar

**Issue:** #22 · **Verifica:** BR-35, BR-38, BR-52

```gherkin
Esquema del escenario: Un cambio de monto durante una devolución cambia las etapas que aplican
  Dado una "OC" registrada por "reg.ana" con monto <monto_inicial> USD, en la etapa 2 "Aprobación"
  Cuando "apr.jorge" la devuelve al registrador con el motivo "FALTA_INFO" y un comentario
  Y "reg.ana" cambia el monto a <monto_nuevo> USD y la reenvía
  Y se aprueban de nuevo la etapa 1 y la etapa 2
  Entonces el documento <resultado>

  Ejemplos:
    | monto_inicial | monto_nuevo | resultado                                              |
    | 9000.00       | 12000.00    | pasa a la etapa 3 "Aprobación de Gerencia"             |
    | 15000.00      | 8000.00     | pasa a FINALIZADO y la etapa 3 se salta                |
```

### CA-TRA-21 · Tipo de cambio para enviar a trámite

**Issue:** #22 · **Verifica:** BR-32, BR-38, BR-81

```gherkin
Escenario: Sin ningún tipo de cambio para la moneda no se envía a trámite
  Dado que "GBP" no tiene ningún tipo de cambio
  Y "reg.ana" registra una "OC" válida de 500.00 GBP, que queda REGISTRADO
  Cuando "reg.ana" intenta enviarla a trámite
  Entonces la API responde 422 con el error "No hay tipo de cambio para GBP"
  Y el documento sigue en REGISTRADO
  Y no existe ningún movimiento ENVIAR del documento
  Cuando "adm.carlos" registra para "GBP" un tipo de cambio de fecha anterior a la del registro, con valor 1.25
  Y "reg.ana" envía de nuevo la "OC" a trámite
  Entonces el documento pasa a EN_TRAMITE en la etapa 1

Esquema del escenario: Se usa el último tipo de cambio registrado en la fecha de registro o antes
  Dado los tipos de cambio de "EUR" del "2026-01-01" (1.10) y del "2026-12-10" (1.20)
  Y una "OC" de 8500.00 EUR registrada el "<fecha_registro>" y enviada a trámite
  Cuando se aprueban la etapa 1 y la etapa 2
  Entonces el monto en moneda base es <monto_base> USD
  Y el documento <resultado>

  Ejemplos:
    | fecha_registro | monto_base | resultado                    |
    | 2026-12-09     | 9350.00    | pasa a FINALIZADO            |
    | 2026-12-10     | 10200.00   | pasa a la etapa 3 adicional  |
```

### CA-TRA-22 · La segregación de funciones se evalúa por pasada

**Issue:** #22 · **Verifica:** BR-35, BR-37

```gherkin
Escenario: Una aprobación de una pasada anterior no bloquea la pasada nueva
  Dado una "OC" de 2000.00 USD registrada por "reg.ana"
  Y "multi.raul" aprobó la etapa 1 y "apr.jorge" la devolvió desde la etapa 2 a la etapa 1
  Y "rev.pedro" la reenvía y aprueba la etapa 1
  Cuando "multi.raul" aprueba la etapa 2
  Entonces la aprobación se acepta, porque en esta pasada la etapa 1 la aprobó "rev.pedro"

Escenario: Reenviar no cuenta como aprobación
  Dado una "OC" de 2000.00 USD devuelta a la etapa 1
  Y "multi.raul" la reenvía
  Y "rev.pedro" aprueba la etapa 1
  Cuando "multi.raul" aprueba la etapa 2
  Entonces la aprobación se acepta

Escenario: Dentro de la misma pasada sí aplica la segregación
  Dado una "OC" de 2000.00 USD devuelta a la etapa 1
  Y "multi.raul" la reenvía y aprueba la etapa 1
  Cuando "multi.raul" intenta aprobar la etapa 2
  Entonces la API responde 403 con el error "Segregación de funciones: aprobó la etapa anterior"
```

### CA-TRA-23 · Asignar y reasignar un documento

**Issue:** #22 · **Verifica:** BR-36, BR-39, BR-41, BR-47

```gherkin
Escenario: La jefatura asigna un documento a un usuario con el rol de la etapa
  Dado un "MEMO" que entró en la etapa 1 "Revisión" (LEG, REVISOR) el "2026-12-14 09:00" y vence al final del "2026-12-16"
  Cuando "apr.marta", jefa de LEG, lo asigna a "rev.tomas"
  Entonces documento.responsable_usuario_id es "rev.tomas"
  Y existe un movimiento REASIGNAR con usuario_destino_id "rev.tomas"
  Y el vencimiento de la etapa sigue siendo el final del "2026-12-16"
  Y "rev.tomas" recibe una notificación ASIGNADO
  Y el documento sale de la bandeja de "rev.luis"
  Cuando "rev.luis" intenta aprobarlo
  Entonces la API responde 403
  Pero "rev.tomas" sí puede aprobarlo

Escenario: La jefatura reasigna a otro usuario
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando "apr.marta" lo reasigna a "rev.luis"
  Entonces documento.responsable_usuario_id es "rev.luis"
  Y existe un segundo movimiento REASIGNAR, y el vencimiento de la etapa no cambia

Esquema del escenario: Reasignaciones no permitidas
  Dado un "MEMO" en la etapa 1 "Revisión" (LEG, REVISOR)
  Cuando "<actor>" intenta asignarlo a "<destino>"
  Entonces la API responde <codigo>
  Y documento.responsable_usuario_id no cambia

  Ejemplos:
    | actor      | destino    | codigo | motivo                                           |
    | rev.luis   | rev.tomas  | 403    | no es jefatura de LEG ni tiene REASIGNAR         |
    | multi.raul | rev.tomas  | 403    | tiene REASIGNAR, pero no es jefatura de LEG      |
    | apr.jorge  | rev.tomas  | 403    | es jefatura de FIN, no de LEG                    |
    | apr.marta  | con.rosa   | 422    | "con.rosa" no tiene el rol REVISOR de la etapa   |
```

### CA-TRA-24 · Reasignación cuando nadie queda habilitado

**Issue:** #22 · **Verifica:** BR-37, BR-41

```gherkin
Escenario: La jefatura reasigna si la segregación bloquea a todos los usuarios del área
  Dado una "OC" de 2000.00 USD registrada por "apr.jorge", que también tiene "REGISTRO · CREAR · VALOR"
  Y "multi.raul" aprobó la etapa 1, de modo que la etapa 2 (FIN, APROBADOR) no tiene ningún usuario habilitado
  Cuando "apr.jorge" o "multi.raul" intentan aprobar la etapa 2
  Entonces la API responde 403 en ambos casos
  Cuando "apr.jorge", jefe de FIN, la reasigna a "apr.sofia", que tiene el rol APROBADOR
  Entonces existe un movimiento REASIGNAR con usuario_destino_id "apr.sofia"
  Y "apr.sofia" puede aprobar la etapa 2 (supuesto del punto abierto I-08)
```

### CA-TRA-25 · Usuario asignado que se desactiva

**Issue:** #22 · **Verifica:** BR-41, BR-50

```gherkin
Escenario: Los documentos asignados vuelven a la bandeja del área
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando "adm.carlos" desactiva a "rev.tomas"
  Entonces documento.responsable_usuario_id queda nulo
  Y el documento aparece en la bandeja de los usuarios con rol REVISOR del área LEG
  Y "rev.luis" puede aprobarlo
  Y "rev.tomas" sigue existiendo con activo = false
```

### CA-TRA-26 · Durante el trámite solo se agregan adjuntos

**Issue:** #22 · **Verifica:** BR-06, BR-52

```gherkin
Escenario: El responsable de la etapa actual agrega una versión del PDF
  Dado un "MEMO" EN_TRAMITE en la etapa 1 con el adjunto versión 1
  Cuando "rev.luis" adjunta un nuevo PDF
  Entonces el documento tiene los adjuntos versión 1 y versión 2
  Y la bitácora registra el nuevo adjunto

Esquema del escenario: Fuera de esa excepción no se modifica un documento en trámite
  Dado un "MEMO" EN_TRAMITE en la etapa 1, registrado por "reg.ana"
  Cuando "<usuario>" intenta <accion>
  Entonces la API responde <codigo>

  Ejemplos:
    | usuario  | accion                      | codigo |
    | rev.luis | cambiar el asunto           | 409    |
    | reg.ana  | adjuntar un nuevo PDF       | 403    |
    | rev.pedro | adjuntar un nuevo PDF      | 403    |
```

---

## 13. Seguimiento y semáforo (#23)

### CA-SEG-01 · Ver el estado sin preguntar

**Issue:** #23 · **Verifica:** BR-45, BR-62

```gherkin
Escenario: Seguimiento de un documento en trámite
  Dado un "MEMO" que entró en la etapa 2 "Aprobación" (plazo 4 días hábiles) el martes "2026-12-01 09:00"
  Y el reloj del servidor marca "2026-12-03 09:00"
  Cuando "con.rosa", que tiene "SEGUIMIENTO · VER · todos", consulta el documento
  Entonces ve el estado EN_TRAMITE, la etapa "Aprobación", el área LEG y como responsables a los usuarios con rol APROBADOR de LEG
  Y ve que la etapa vence al final del lunes "2026-12-07"
  Y ve el semáforo "en tiempo"
```

### CA-SEG-02 · Plazo en días hábiles

**Issue:** #23 · **Verifica:** BR-45, BR-90

```gherkin
Escenario: El vencimiento excluye fines de semana y feriados
  Dado que un "MEMO" entra en la etapa 2 (plazo 4 días hábiles) el viernes "2026-12-04 10:00"
  Y "2026-12-08" es feriado
  Cuando se calcula el vencimiento de la etapa
  Entonces la etapa vence al final del viernes "2026-12-11"
  Y el sábado "2026-12-05", el domingo "2026-12-06" y el martes "2026-12-08" no se cuentan
  Y a las "2026-12-11 23:59" el semáforo todavía no es "vencido"
  Y a las "2026-12-12 00:01" el semáforo es "vencido"

Escenario: Los días se cuentan en la zona horaria de la organización y no en UTC
  Dado el parámetro zona_horaria = "America/Panama"
  Cuando un "MEMO" entra en la etapa 2 (plazo 4 días hábiles) el jueves "2026-12-03 22:30" de Panamá, que en UTC ya es el viernes "2026-12-04 03:30"
  Entonces el día de inicio es el jueves "2026-12-03"
  Y la etapa vence al final del jueves "2026-12-10" de Panamá, es decir, en el instante "2026-12-11 05:00" UTC
```

### CA-SEG-03 · Transición de en tiempo a por vencer

**Issue:** #23 · **Verifica:** BR-46, BR-47

```gherkin
Escenario: El semáforo pasa a por vencer al alcanzar el umbral de aviso y avisa al responsable
  Dado un "MEMO" que entró en la etapa 2 (plazo 4 días hábiles) el lunes "2026-12-14 09:00"
  Y el parámetro semaforo_porcentaje_aviso es 75, de modo que el umbral de aviso es floor(4 × 75 %) = 3 días hábiles
  Y la etapa vence al final del viernes "2026-12-18"
  Cuando el reloj marca "2026-12-16 18:00" y se ejecuta el job de plazos
  Entonces el semáforo es "en tiempo"
  Cuando el reloj marca "2026-12-18 09:00" y se ejecuta el job de plazos
  Entonces el semáforo es "por vencer"
  Y "apr.marta", con rol APROBADOR de LEG, recibe una notificación POR_VENCER
  Y una segunda ejecución del job no duplica la notificación
```

### CA-SEG-04 · Transición de por vencer a vencido

**Issue:** #23 · **Verifica:** BR-46, BR-47

```gherkin
Escenario: El semáforo pasa a vencido y avisa a la jefatura del área
  Dado el "MEMO" del escenario CA-SEG-03 con semáforo "por vencer"
  Cuando el reloj marca "2026-12-19 00:01" y se ejecuta el job de plazos
  Entonces el semáforo es "vencido"
  Y la jefatura del área LEG ("apr.marta") recibe una notificación VENCIDO
  Cuando "apr.marta" aprueba el lunes "2026-12-21 09:00"
  Entonces el movimiento APROBAR tiene vencido = true
```

### CA-SEG-05 · Umbral de aviso con floor y porcentaje configurable

**Issue:** #23 · **Verifica:** BR-46, BR-90

```gherkin
Esquema del escenario: El umbral de aviso es floor(N × porcentaje)
  Dado el parámetro semaforo_porcentaje_aviso = <porcentaje>
  Y una etapa con plazo de <plazo> días hábiles
  Cuando se calcula el umbral de aviso
  Entonces el umbral es <umbral> días hábiles transcurridos

  Ejemplos:
    | plazo | porcentaje | umbral |
    | 4     | 75         | 3      |
    | 3     | 75         | 2      |
    | 2     | 75         | 1      |
    | 1     | 75         | 0      |
    | 4     | 50         | 2      |

Escenario: Con un porcentaje del 50 % el aviso llega antes
  Dado el parámetro semaforo_porcentaje_aviso = 50
  Y un documento con 4 días hábiles de plazo que lleva 2 días hábiles en la etapa
  Cuando se ejecuta el job de plazos
  Entonces el semáforo es "por vencer"
```

### CA-SEG-06 · Aviso al entrar en la bandeja

**Issue:** #23 · **Verifica:** BR-47

```gherkin
Escenario: El responsable es avisado cuando le llega un documento
  Cuando un "MEMO" entra en la etapa 1 "Revisión"
  Entonces los usuarios con rol REVISOR del área LEG ("rev.luis" y "rev.tomas") reciben una notificación ASIGNADO
  Y el semáforo del documento es "en tiempo"

Escenario: Si la etapa tiene un usuario asignado, solo él recibe los avisos
  Dado un "MEMO" en la etapa 1 asignado a "rev.tomas"
  Cuando el documento pasa a "por vencer"
  Entonces "rev.tomas" recibe la notificación POR_VENCER
  Y "rev.luis" no la recibe
```

### CA-SEG-07 · La devolución reinicia el plazo

**Issue:** #23 · **Verifica:** BR-35, BR-48

```gherkin
Escenario: El plazo de la etapa de destino vuelve a empezar
  Dado un "MEMO" que estuvo en la etapa 1 con semáforo "vencido" y luego avanzó a la etapa 2
  Cuando "apr.marta" lo devuelve a la etapa 1 el lunes "2026-12-14 09:00"
  Entonces etapa_ingreso_en es "2026-12-14 09:00"
  Y la etapa vence al final del miércoles "2026-12-16" (2 días hábiles)
  Y el semáforo es "en tiempo"
```

### CA-SEG-08 · Aviso de vencido sin jefatura en el área

**Issue:** #23 · **Verifica:** BR-47

```gherkin
Escenario: Si el área no tiene jefe, se avisa a la jefatura del área padre
  Dado que en este escenario el área LEG no tiene jefe y su área padre es GER, cuya jefa es "apr.sofia"
  Y un "MEMO" en la etapa 2 con semáforo "por vencer"
  Cuando la etapa se vence y se ejecuta el job de plazos
  Entonces "apr.sofia" recibe una notificación VENCIDO
  Y los usuarios con rol APROBADOR de LEG también la reciben como responsables
```

### CA-SEG-09 · Avisos al registrador

**Issue:** #23 · **Verifica:** BR-47

```gherkin
Esquema del escenario: El registrador es avisado del cierre de su documento
  Dado un "MEMO" registrado por "reg.ana", en la etapa <etapa>
  Cuando "<usuario>" <accion>
  Entonces "reg.ana" recibe una notificación de tipo <tipo>

  Ejemplos:
    | etapa | usuario    | accion                                                                      | tipo       |
    | 2     | apr.marta  | lo aprueba con el comentario "Conforme"                                      | FINALIZADO |
    | 1     | rev.luis   | lo rechaza con el motivo "NO_CORRESPONDE" y un comentario                    | RECHAZADO  |
    | 1     | adm.carlos | lo anula con el motivo "ERROR_REGISTRO" y un comentario                      | ANULADO    |
    | 2     | apr.marta  | lo devuelve al registrador con el motivo "FALTA_INFO" y un comentario        | DEVUELTO   |
```

---

## 14. Consulta de expedientes (#24)

### CA-EXP-01 · Expediente completo en una sola búsqueda

**Issue:** #24 · **Verifica:** BR-39, BR-62

```gherkin
Escenario: Buscar por número muestra el expediente y la línea de tiempo
  Dado el expediente "EXP-2026-000007" con el documento principal "SGD-2026-000120" y la respuesta "SGD-2026-000131"
  Cuando "con.rosa" busca "SGD-2026-000120"
  Entonces ve el documento, su expediente "EXP-2026-000007" y el documento asociado "SGD-2026-000131" con su relación
  Y ve la línea de tiempo con todos los movimientos en orden cronológico, con usuario, acción, etapa y comentario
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
Esquema del escenario: Solo los participantes y quienes tienen VER_CONFIDENCIAL ven un documento confidencial
  Dado un "MEMO" confidencial registrado por "reg.ana", aprobado en la etapa 1 por "rev.luis" y que está en la etapa 2 "Aprobación" (LEG, APROBADOR)
  Y todos los usuarios del ejemplo tienen "EXPEDIENTES · VER · todos"
  Cuando "<usuario>" lo busca por su número
  Entonces el resultado es "<resultado>"

  Ejemplos:
    | usuario    | resultado                                                             |
    | reg.ana    | lo ve (registrador)                                                   |
    | rev.luis   | lo ve (responsable de una etapa recorrida)                            |
    | apr.marta  | lo ve (responsable de la etapa actual)                                |
    | aud.ines   | lo ve (tiene EXPEDIENTES · VER_CONFIDENCIAL)                          |
    | adm.carlos | lo ve (tiene EXPEDIENTES · VER_CONFIDENCIAL)                          |
    | con.rosa   | no lo ve: responde 404, como si no existiera                          |
    | ger.elena  | no lo ve: responde 404, como si no existiera                          |
    | rev.pedro  | no lo ve: responde 404 (REVISOR, pero de FIN, que no está en el flujo) |

Escenario: Un documento confidencial no aparece en los listados de quien no participa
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

## 15. Crear expedientes y asociar/desvincular documentos (#30)

### CA-GEX-01 · Crear un expediente

**Issue:** #30 · **Verifica:** BR-60, BR-70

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
```

### CA-GEX-02 · Asociar documentos a un expediente

**Issue:** #30 · **Verifica:** BR-62, BR-70

```gherkin
Escenario: Se asocian documentos con su relación
  Dado el expediente "EXP-2026-000007" sin documentos
  Cuando "reg.ana" asocia "SGD-2026-000120" con la relación PRINCIPAL y "SGD-2026-000131" con la relación RESPUESTA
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

### CA-GEX-03 · Desvincular sin borrar

**Issue:** #30 · **Verifica:** BR-50, BR-70

```gherkin
Escenario: Desvincular marca la relación como inactiva
  Dado el expediente "EXP-2026-000007" con "SGD-2026-000131" asociado como RESPUESTA
  Cuando "reg.ana" desvincula "SGD-2026-000131" del expediente
  Entonces la fila de documento_expediente sigue existiendo con activo = false
  Y la consulta del expediente ya no muestra "SGD-2026-000131"
  Y el documento "SGD-2026-000131" no cambia de estado
  Y la bitácora tiene un evento con activo true en "antes" y false en "despues"

Escenario: No existe borrado físico de expedientes ni de relaciones
  Cuando "adm.carlos" envía "DELETE" sobre un expediente o sobre una relación documento-expediente
  Entonces la API responde 404 o 405
  Y las filas siguen en la base de datos
```

### CA-GEX-04 · Visibilidad dentro del expediente

**Issue:** #30 · **Verifica:** BR-62

```gherkin
Escenario: No se puede asociar un documento que el usuario no puede ver
  Dado que en este escenario "reg.ana" solo tiene "EXPEDIENTES · VER · ADMINISTRATIVO" y "EXPEDIENTES · EDITAR · todos"
  Cuando intenta asociar una "OC" al expediente "EXP-2026-000007"
  Entonces la API responde 404, como si la "OC" no existiera
  Y no se crea ninguna fila en documento_expediente

Escenario: Un documento confidencial asociado no se muestra a quien no puede verlo
  Dado el expediente "EXP-2026-000007" con "SGD-2026-000120" (no confidencial) y un "MEMO" confidencial en el que "con.rosa" no participa
  Cuando "con.rosa" consulta el expediente
  Entonces ve "SGD-2026-000120"
  Y el "MEMO" confidencial no aparece ni se cuenta entre los documentos del expediente
```

### CA-GEX-05 · Permisos para gestionar expedientes

**Issue:** #30 · **Verifica:** BR-60, BR-61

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

## 16. Bitácora con verificación de integridad (#25)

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

**Issue:** #25 · **Verifica:** BR-70, BR-73

```gherkin
Escenario: El auditor verifica la bitácora sin alteraciones
  Dado una bitácora de 500 eventos sin alterar y PDF sin alterar
  Cuando "aud.ines", que tiene "AUDITORIA · VERIFICAR · todos", ejecuta la verificación de integridad
  Entonces el resultado es "Íntegra"
  Y informa la cantidad de eventos y de PDF verificados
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

### CA-BIT-08 · Sello diario de la bitácora

**Issue:** #25 · **Verifica:** BR-75

```gherkin
Escenario: Cada día se genera y se envía un sello con el último evento
  Dado una bitácora cuyo último evento tiene id 500 y hash "H500"
  Cuando el sistema genera el sello del día "2026-12-14"
  Entonces existe una fila en sello_bitacora con ultimo_bitacora_id 500, ultimo_hash "H500" y generado_en del "2026-12-14"
  Y el sello se envía a los usuarios auditores, entre ellos "aud.ines", y los destinatarios quedan en enviado_a
  Y "aud.ines" puede conservar el sello fuera del sistema (id 500 y hash "H500")
```

### CA-BIT-09 · El sello detecta un truncado de la bitácora

**Issue:** #25 · **Verifica:** BR-72, BR-73, BR-75

```gherkin
Escenario: Eliminar los últimos eventos se detecta con el sello
  Dado el sello del "2026-12-14" con id 500 y hash "H500", que "aud.ines" conservó fuera del sistema
  Y un superusuario de PostgreSQL desactiva el trigger de protección y elimina los eventos 451 a 500
  Cuando "aud.ines" ejecuta la verificación de integridad con ese sello
  Entonces la cadena de los eventos 1 a 450 es consistente
  Pero el resultado es "Alterada", porque el evento 500 del sello ya no existe en la cadena
```

### CA-BIT-10 · El sello detecta un recálculo completo de la cadena

**Issue:** #25 · **Verifica:** BR-72, BR-73, BR-75

```gherkin
Escenario: Alterar un evento y recalcular todos los hashes siguientes se detecta con el sello
  Dado el sello del "2026-12-14" con id 500 y hash "H500", que "aud.ines" conservó fuera del sistema
  Y un superusuario de PostgreSQL cambia el evento 237 y recalcula los hashes de los eventos 237 a 500
  Cuando "aud.ines" ejecuta la verificación de integridad con ese sello
  Entonces el resultado es "Alterada", porque el hash actual del evento 500 no coincide con "H500"
  Y la verificación sin sello no basta para detectarlo: la cadena es internamente consistente
```

---

## 17. Consulta y exportación CSV de la bitácora (#26)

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
    | usuario    | exportacion                                  | filtros                         |
    | aud.ines   | la bitácora a CSV                            | documento = SGD-2026-000082     |
    | ger.elena  | un indicador del tablero SIG                 | período = 2026-11, categoría = VALOR |
    | adm.carlos | el listado de documentos de una búsqueda     | tipo = MEMO, estado = DEVUELTO  |
```

---

## 18. Anulación (#27)

### CA-ANU-01 · Anular con motivo

**Issue:** #27 · **Verifica:** BR-03, BR-39, BR-51, BR-70

```gherkin
Escenario: Un documento anulado conserva su número y su historia
  Dado el "MEMO" "SGD-2026-000140" en estado REGISTRADO
  Y "reg.ana" tiene el permiso "TRAMITACION · ANULAR · ADMINISTRATIVO"
  Cuando "reg.ana" lo anula con el motivo "ERROR_REGISTRO" y el comentario "Se registró dos veces"
  Entonces el documento pasa a ANULADO y motivo_anulacion registra "Se registró dos veces"
  Y conserva el número "SGD-2026-000140"
  Y existe un movimiento ANULAR con motivo_id de "ERROR_REGISTRO" y el comentario "Se registró dos veces"
  Y la bitácora tiene un evento "documento.anular" con el estado antes y después
```

### CA-ANU-02 · Anulación sin motivo o sin comentario

**Issue:** #27 · **Verifica:** BR-51

```gherkin
Esquema del escenario: La anulación exige un motivo del catálogo y un comentario
  Dado un "MEMO" en estado REGISTRADO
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
  Y la fila del documento, sus adjuntos y sus movimientos siguen en la base de datos
```

### CA-ANU-07 · Estados en los que se puede anular

**Issue:** #27 · **Verifica:** BR-39, BR-40, BR-51

```gherkin
Esquema del escenario: Se anula en REGISTRADO, EN_TRAMITE o DEVUELTO
  Dado un "MEMO" en estado <estado>
  Cuando "adm.carlos" lo anula con el motivo "ERROR_REGISTRO" y un comentario
  Entonces el documento pasa a ANULADO
  Y existe un movimiento ANULAR con estado_anterior <estado> y estado_nuevo ANULADO

  Ejemplos:
    | estado     |
    | REGISTRADO |
    | EN_TRAMITE |
    | DEVUELTO   |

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

## 19. Tablero SIG (#28)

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

### CA-SIG-05 · Indicadores de valor por clase de valor

**Issue:** #28 · **Verifica:** BR-24, BR-80, BR-81

```gherkin
Escenario: Los documentos de valor se agrupan por la clase de su tipo
  Dado el conjunto sembrado del SIG, donde "OC" es de la clase ORDEN_COMPRA y "CONT" de la clase CONTRATO
  Cuando "ger.elena" agrupa los indicadores de valor del período "2026-11" por clase de valor
  Entonces ve:
    | clase de valor | documentos registrados | monto en trámite |
    | ORDEN_COMPRA   | 3                      | 4600.00 USD      |
    | CONTRATO       | 1                      | 0.00 USD         |
  Y las clases COBRO y OTRO aparecen con 0 documentos

Escenario: Un tipo nuevo se agrupa por su clase sin cambiar código
  Dado que "adm.carlos" crea el tipo "OC2" (Orden de compra menor) con la clase ORDEN_COMPRA
  Y se registra y envía a trámite un "OC2" de 300.00 USD en el período "2026-11"
  Cuando "ger.elena" agrupa los indicadores de valor del período "2026-11" por clase de valor
  Entonces la clase ORDEN_COMPRA muestra 4 documentos y 4900.00 USD en trámite
```

### CA-SIG-06 · Documentos confidenciales en el SIG

**Issue:** #28 · **Verifica:** BR-62, BR-80

```gherkin
Escenario: Los confidenciales se cuentan, pero sin mostrar su detalle
  Dado el conjunto sembrado del SIG, en el que A6 es confidencial
  Y "ger.elena" no participa en el flujo de A6 ni tiene "EXPEDIENTES · VER_CONFIDENCIAL"
  Cuando "ger.elena" abre el tablero SIG para el período "2026-11"
  Entonces "Documentos registrados" sigue mostrando 10 y "Documentos administrativos" 6
  Y el tiempo promedio de trámite sigue siendo 4 días hábiles
  Pero al abrir el detalle de los documentos finalizados no ve el número, el asunto ni el enlace de A6
```

---

## Puntos abiertos

Los puntos I-01 a I-06 de la versión 0.1 (zona horaria del año, reglas basadas en roles, umbral `>` o `≥`, tipo de cambio del umbral, estados anulables y permiso de archivar, y «montos en trámite») quedaron resueltos por [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.2, [04-modelo-de-datos.md](04-modelo-de-datos.md) v0.2 y [08-indicadores-sig.md](08-indicadores-sig.md), y sus escenarios se ajustaron.

Los puntos que siguen dependen de una decisión que las fuentes todavía no cierran. Se deben resolver con un PR sobre 03 o 04 antes de implementar el issue correspondiente. Donde un escenario depende del punto, se indica el supuesto usado; donde no, el escenario se escribió para que su resultado no dependa de la decisión.

| ID | Punto | Escenarios afectados | Supuesto usado aquí |
| --- | --- | --- | --- |
| I-07 | ~~Resuelto en BR-60 (módulo `TRAMITACION`).~~ Antes, 03 y 04 no fijaban el **módulo** de los permisos `ENVIAR`, `REENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REASIGNAR` y `ARCHIVAR` (BR-51 sí lo fija para `ANULAR`). | CA-TRA-01, CA-TRA-10, CA-TRA-11, CA-TRA-17, CA-TRA-23 | Módulo `TRAMITACION` |
| I-08 | BR-41 no dice si el usuario asignado debe pertenecer al área de la etapa, que BR-36 exige. Si lo exige, la reasignación que pide BR-37 cuando la segregación bloquea a todos los usuarios del área no tiene destino posible | CA-TRA-24 | Basta con el rol de la etapa: la asignación expresa reemplaza la condición de área |
| I-09 | BR-46 no precisa cómo se cuentan los «días hábiles transcurridos» durante un día hábil en curso (día completo o fracción) | CA-SEG-03, CA-SEG-05, CA-CFG-07 | Los instantes elegidos dan el mismo resultado con ambas lecturas; para la implementación se asume que solo cuentan los días hábiles completos posteriores a *D* |
| I-10 | BR-81 no dice qué pasa si para la moneda solo hay tipos de cambio con fecha **posterior** a la de registro. Además, [08-indicadores-sig.md](08-indicadores-sig.md) (IND-18) informa «documentos sin tipo de cambio» en trámite, algo que BR-81 ya impide | Ninguno (CA-TRA-21 usa un tipo de cambio de fecha anterior) | Se trata como «sin tipo de cambio»: no se puede enviar a trámite |
| I-11 | BR-08 no dice si, después del registro, quien edita el documento puede **quitar** la marca de confidencial cuando el tipo la exige por defecto | Ninguno (CA-RADM-16 usa un tipo no confidencial) | — |
| I-12 | BR-62 no precisa si «los responsables de las etapas recorridas» son solo quienes actuaron en ellas o todos los usuarios con el rol y el área de esas etapas | Ninguno (CA-EXP-03 solo usa a quienes actuaron o son responsables de la etapa actual) | — |
| I-13 | La moneda base está en dos lugares: `moneda.es_base` y el parámetro `moneda_base` (BR-90). No se define cuál prevalece ni si se puede cambiar la moneda base cuando ya hay documentos y tipos de cambio registrados | CA-CFG-01, CA-CFG-05, CA-CFG-06 | Ambos deben coincidir; solo se cambia mediante el parámetro |
| I-14 | BR-90 no define los **rangos válidos** de los parámetros | CA-CFG-06 | Zona horaria IANA válida; moneda base activa del catálogo; porcentaje entero entre 1 y 100; los demás, enteros positivos |
| I-15 | BR-75 no define el **canal** de envío del sello, sus destinatarios exactos, la hora del corte diario ni si la comparación con los sellos la hace el sistema o el auditor a mano | CA-BIT-08, CA-BIT-09, CA-BIT-10 | Se envía a los usuarios con `AUDITORIA · VERIFICAR`, y la verificación acepta un sello como dato de entrada opcional |
| I-16 | Expedientes (#30): no se define el **alcance** del permiso para crear un expediente (no tiene categoría ni tipo), si la secuencia `EXP-AAAA-NNNNNN` se reinicia cada año, ni cómo se **vuelve a vincular** un documento desvinculado, porque la PK `(expediente_id, documento_id)` impide una segunda fila | CA-GEX-01, CA-GEX-02, CA-GEX-05 | Crear exige `EXPEDIENTES · CREAR` con cualquier alcance; asociar exige `EXPEDIENTES · EDITAR` y poder ver el documento; la secuencia se reinicia como BR-02; volver a vincular reactiva la fila existente |
| I-17 | No se define si agregar o desactivar un **feriado** recalcula `etapa_vence_en` de las etapas en curso | Ninguno (CA-CFG-03 usa etapas que comienzan después del cambio) | — |
| I-18 | BR-64 no dice si el contador de intentos fallidos se reinicia con un inicio de sesión correcto o solo al vencer el bloqueo, ni qué mensaje ve una cuenta bloqueada | Ninguno (CA-AUT-07 parte siempre de cero intentos) | — |

## Matriz de trazabilidad BR → CA

Las 57 reglas de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) tienen al menos un escenario. Los escenarios de soporte técnico CA-INF-01, CA-INF-04 y CA-AUT-01 no verifican una regla concreta. La matriz se obtiene de la línea **Verifica** de cada escenario.

| BR | Regla | Escenarios | Total |
| --- | --- | --- | :-: |
| BR-01 | Número único SGD-AAAA-NNNNNN | CA-RADM-01, CA-RADM-08, CA-RADM-09, CA-RVAL-01 | 4 |
| BR-02 | Correlativo global, sin huecos, reinicio anual en la zona horaria de la organización | CA-INF-02, CA-CFG-07, CA-RADM-08, CA-RADM-09, CA-RADM-10, CA-RVAL-01, CA-ANU-05 | 7 |
| BR-03 | Número inmutable | CA-RADM-10, CA-RADM-11, CA-ANU-01, CA-ANU-05 | 4 |
| BR-04 | Datos de auditoría | CA-RADM-01, CA-RVAL-01 | 2 |
| BR-05 | Registro con PDF o manual | CA-RADM-01, CA-RADM-02, CA-RADM-04 | 3 |
| BR-06 | PDF, tamaño máximo, SHA-256, versiones | CA-INF-03, CA-CFG-07, CA-RADM-02, CA-RADM-03, CA-RADM-13, CA-TRA-26, CA-BIT-06 | 7 |
| BR-07 | Advertencia de posible duplicado | CA-RADM-12, CA-RVAL-09 | 2 |
| BR-08 | Confidencial heredado del tipo | CA-TIP-13, CA-RADM-15, CA-RADM-16 | 3 |
| BR-10 | Dos categorías en menús separados | CA-RBAC-02, CA-TIP-01, CA-TIP-02, CA-RADM-05, CA-RVAL-03, CA-TRA-15, CA-EXP-02 | 7 |
| BR-11 | Tipo en una sola categoría; catálogo abierto | CA-TIP-01, CA-TIP-02 | 2 |
| BR-12 | Categoría y tipo no cambian | CA-TIP-02, CA-RADM-14 | 2 |
| BR-13 | Campos base administrativos | CA-INF-02, CA-RADM-01, CA-RADM-04, CA-RADM-05, CA-RVAL-10 | 5 |
| BR-14 | Campos base de valor; fecha de vencimiento opcional | CA-INF-02, CA-RVAL-01, CA-RVAL-02, CA-RVAL-03, CA-RVAL-10 | 5 |
| BR-15 | Subtipos solo en VALOR y del tipo elegido | CA-TIP-03, CA-RVAL-04, CA-RVAL-05 | 3 |
| BR-16 | Monto > 0, 2 decimales, moneda ISO 4217 | CA-INF-02, CA-CFG-01, CA-RVAL-01, CA-RVAL-06, CA-RVAL-07 | 5 |
| BR-17 | Proveedor/acreedor del catálogo; crear con ADMINISTRACION · CREAR · VALOR | CA-CAT-03, CA-CAT-04, CA-RVAL-01, CA-RVAL-08 | 4 |
| BR-18 | Campos adicionales por tipo | CA-TIP-01, CA-TIP-04, CA-RADM-06, CA-RADM-07 | 4 |
| BR-19 | Tipos de dato permitidos | CA-TIP-04, CA-TIP-05, CA-RADM-07 | 3 |
| BR-20 | Clave única, inmutable, distinta de las columnas base | CA-TIP-06, CA-TIP-07, CA-TIP-08 | 3 |
| BR-21 | Los campos nunca se eliminan, solo se desactivan | CA-TIP-09 | 1 |
| BR-22 | Obligatoriedad nueva solo hacia adelante | CA-TIP-10 | 1 |
| BR-23 | Tipo o subtipo desactivado | CA-TIP-11, CA-RVAL-05 | 2 |
| BR-24 | Clase de valor de los tipos de valor | CA-TIP-12, CA-SIG-05 | 2 |
| BR-30 | Flujo vigente con etapas ordenadas | CA-FLU-01, CA-FLU-02, CA-FLU-03, CA-FLU-05 | 4 |
| BR-31 | Versionado del flujo | CA-FLU-03 | 1 |
| BR-32 | REGISTRADO → EN_TRAMITE | CA-TIP-11, CA-RADM-01, CA-RVAL-01, CA-FLU-05, CA-TRA-01, CA-TRA-21 | 6 |
| BR-33 | Aprobar con validaciones | CA-TRA-02, CA-TRA-03, CA-TRA-04 | 3 |
| BR-34 | Rechazar con motivo y comentario | CA-CFG-04, CA-TRA-05, CA-TRA-06 | 3 |
| BR-35 | Devolver a etapa anterior o al registrador; reenviar recorre de nuevo | CA-CFG-04, CA-TRA-07, CA-TRA-08, CA-TRA-09, CA-TRA-10, CA-TRA-18, CA-TRA-20, CA-TRA-22, CA-SEG-07 | 9 |
| BR-36 | Rol, área y permiso de la etapa; responsable asignado | CA-TRA-02, CA-TRA-11, CA-TRA-23 | 3 |
| BR-37 | Segregación de funciones por pasada | CA-TRA-12, CA-TRA-13, CA-TRA-22, CA-TRA-24 | 4 |
| BR-38 | Etapa adicional por monto (≥), reevaluada al reenviar | CA-FLU-04, CA-TRA-14, CA-TRA-19, CA-TRA-20, CA-TRA-21 | 5 |
| BR-39 | Movimientos inmutables | CA-RADM-01, CA-TRA-01, CA-TRA-02, CA-TRA-05, CA-TRA-07, CA-TRA-16, CA-TRA-23, CA-EXP-01, CA-ANU-01, CA-ANU-07 | 10 |
| BR-40 | Archivado y estados terminales | CA-TRA-05, CA-TRA-17, CA-ANU-07, CA-ANU-08 | 4 |
| BR-41 | Asignación y reasignación por la jefatura | CA-TRA-23, CA-TRA-24, CA-TRA-25 | 3 |
| BR-45 | Plazo en días hábiles (zona horaria de la organización) | CA-CFG-03, CA-SEG-01, CA-SEG-02 | 3 |
| BR-46 | Semáforo con floor y porcentaje configurable | CA-CFG-07, CA-SEG-03, CA-SEG-04, CA-SEG-05 | 4 |
| BR-47 | Avisos | CA-TRA-01, CA-TRA-07, CA-TRA-18, CA-TRA-23, CA-SEG-03, CA-SEG-04, CA-SEG-06, CA-SEG-08, CA-SEG-09 | 9 |
| BR-48 | Devolución y reenvío reinician el plazo | CA-TRA-10, CA-TRA-18, CA-SEG-07 | 3 |
| BR-50 | Sin borrado físico | CA-INF-03, CA-CAT-05, CA-CFG-01, CA-CFG-03, CA-CFG-04, CA-TIP-09, CA-RADM-13, CA-TRA-16, CA-TRA-25, CA-EXP-04, CA-GEX-03, CA-ANU-06 | 12 |
| BR-51 | Anulación: estados, permiso por alcance, motivo y comentario | CA-RBAC-07, CA-CFG-04, CA-EXP-04, CA-ANU-01, CA-ANU-02, CA-ANU-03, CA-ANU-04, CA-ANU-07, CA-ANU-08 | 9 |
| BR-52 | Edición según estado y quién está a cargo | CA-TIP-10, CA-RADM-14, CA-RADM-16, CA-TRA-10, CA-TRA-18, CA-TRA-20, CA-TRA-26 | 7 |
| BR-60 | Permiso módulo + acción + alcance, sin nombres de rol | CA-INF-02, CA-RBAC-01, CA-RBAC-02, CA-RBAC-03, CA-RBAC-04, CA-RBAC-07, CA-CAT-02, CA-CAT-03, CA-RVAL-08, CA-TRA-11, CA-GEX-01, CA-GEX-05, CA-BIT-07, CA-ANU-04 | 14 |
| BR-61 | Denegado por defecto | CA-AUT-02, CA-AUT-03, CA-AUT-04, CA-AUT-05, CA-AUT-06, CA-RBAC-02, CA-RBAC-05, CA-CFG-06, CA-RVAL-08, CA-TRA-11, CA-TRA-17, CA-GEX-05, CA-BIT-07, CA-AUD-03, CA-ANU-03, CA-SIG-04 | 16 |
| BR-62 | Visibilidad, confidencialidad y 404 | CA-RBAC-03, CA-RADM-15, CA-SEG-01, CA-EXP-01, CA-EXP-02, CA-EXP-03, CA-GEX-02, CA-GEX-04, CA-SIG-06 | 9 |
| BR-63 | Cambios de configuración y bloqueos en la bitácora | CA-AUT-07, CA-AUT-08, CA-RBAC-01, CA-RBAC-05, CA-RBAC-06, CA-CAT-02, CA-CFG-06, CA-TIP-01, CA-TIP-04, CA-TIP-09, CA-TIP-12, CA-TIP-13, CA-FLU-01, CA-FLU-04 | 14 |
| BR-64 | Sin registro público; bloqueo por intentos fallidos | CA-AUT-06, CA-AUT-07, CA-AUT-08, CA-CFG-07 | 4 |
| BR-70 | Bitácora en la misma transacción | CA-RBAC-01, CA-RBAC-06, CA-CAT-01, CA-CAT-05, CA-CFG-01, CA-CFG-02, CA-CFG-03, CA-CFG-06, CA-RADM-01, CA-RADM-12, CA-RADM-14, CA-RADM-16, CA-GEX-01, CA-GEX-02, CA-GEX-03, CA-BIT-01, CA-BIT-04, CA-AUD-02, CA-AUD-04, CA-ANU-01 | 20 |
| BR-71 | Bitácora de solo inserción | CA-INF-02, CA-BIT-02 | 2 |
| BR-72 | Cadena de hash | CA-BIT-03, CA-BIT-05, CA-BIT-09, CA-BIT-10 | 4 |
| BR-73 | Verificación de integridad (AUDITORIA · VERIFICAR) | CA-BIT-04, CA-BIT-05, CA-BIT-06, CA-BIT-07, CA-BIT-09, CA-BIT-10 | 6 |
| BR-74 | Consulta, exportación CSV y registro de toda exportación | CA-AUD-01, CA-AUD-02, CA-AUD-03, CA-AUD-04 | 4 |
| BR-75 | Sello diario como anclaje externo | CA-BIT-08, CA-BIT-09, CA-BIT-10 | 3 |
| BR-80 | Indicadores solo de datos registrados | CA-SIG-01, CA-SIG-03, CA-SIG-04, CA-SIG-05, CA-SIG-06 | 5 |
| BR-81 | Montos en moneda base; sentido y falta de tipo de cambio | CA-CFG-02, CA-TRA-14, CA-TRA-21, CA-SIG-01, CA-SIG-03, CA-SIG-05 | 6 |
| BR-82 | Anulados fuera de tiempos y cumplimiento | CA-SIG-02 | 1 |
| BR-90 | Parámetros configurables | CA-AUT-07, CA-CFG-05, CA-CFG-06, CA-CFG-07, CA-RADM-03, CA-RADM-09, CA-SEG-02, CA-SEG-05 | 8 |

---

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial: criterios de aceptación por módulo (issues #14 a #28) y matriz de trazabilidad |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: datos de prueba con parámetros, permisos por rol, motivos, clase de valor y moneda sin tipo de cambio; escenarios ajustados (zona horaria y `ON CONFLICT` en la numeración, duplicados, campos que nunca se eliminan, devolución con motivo y destino, umbral `≥`, vencimiento al final del día hábil con `floor`, anulación por alcance y solo en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`, confidencialidad sin nombres de rol); escenarios nuevos para BR-08, BR-24, BR-41, BR-64, BR-75 y BR-90, devolución al registrador, umbral exactamente igual, falta de tipo de cambio y anulación de un FINALIZADO; secciones nuevas para #29 (`CFG`) y #30 (`GEX`); matriz con las 57 reglas; puntos abiertos actualizados |
