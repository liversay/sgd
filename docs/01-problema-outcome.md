---
title: "Sistema de Gestión Documental — Problema / Outcome"
author: "Simon Espino"
date: 2026-12-08
version: "0.3"
---

# Sistema de Gestión Documental (SGD)

## Problema / Outcome

> **Pregunta guía:** ¿Qué resultado queremos conseguir para el usuario?

---

## 1. Resumen

Las organizaciones reciben y generan documentos de dos clases:

- **Administrativos:** por ejemplo notas, memorandos, solicitudes, informes, resoluciones, oficios y circulares.
- **De valor:** por ejemplo gestiones de cobro, órdenes de compra, contratos y facturas. Comprometen dinero o crean obligaciones.

Los tipos nombrados son **solo ejemplos**: el catálogo de tipos es abierto y lo mantiene el administrador.

Cada documento debe registrarse, pasar por las áreas que deben revisarlo y quedar con un historial verificable de lo que ocurrió. El SGD centraliza ese ciclo: **registro → tramitación → seguimiento → consulta → auditoría → información gerencial**. Los flujos se configuran por tipo de documento y el acceso se controla por roles. Los documentos administrativos y los de valor se manejan en **menús separados**, cada uno con sus propios campos.

---

## 2. Problema

**Enunciado:** las personas que registran, revisan y aprueban documentos no cuentan con un lugar único y controlado para hacerlo. Como resultado, los documentos se pierden o se atrasan, nadie sabe con certeza dónde están y no queda un rastro confiable de quién hizo qué y cuándo. Tampoco existen datos con los cuales construir un **Sistema de Información Gerencial (SIG)**.

| Situación actual | Consecuencia para el usuario |
| --- | --- |
| El registro se hace en hojas de cálculo, correos o libros, sin numeración única | Hay documentos duplicados o sin identificar, y es difícil referenciarlos |
| El recorrido del documento depende de correos, mensajes y entregas físicas | No hay reglas claras de quién revisa, en qué orden ni qué se valida en cada paso |
| No existe un estado visible del trámite | Para saber dónde está un documento hay que preguntar área por área |
| Los plazos no se controlan | Los vencimientos se detectan tarde o no se detectan |
| Los documentos de valor siguen el mismo camino informal que cualquier nota | Quedan cobros sin gestionar, compras detenidas y contratos que vencen sin aviso. El resultado son pérdidas económicas y riesgo de fraude |
| Cada tipo de documento necesita datos distintos, pero se registran en formatos fijos | Faltan datos clave (monto, proveedor, asunto) o se anotan de forma inconsistente |
| Los documentos relacionados están dispersos | Reconstruir un expediente y su historial toma tiempo y es propenso a errores |
| Los permisos son amplios o compartidos | Personas sin autorización pueden ver o modificar documentos sensibles |
| No hay bitácora de acciones, o lo anotado se puede alterar | No se puede demostrar ante una auditoría quién aprobó, rechazó o devolvió un documento |
| Cambiar un procedimiento requiere rehacer formatos o desarrollo | Los flujos quedan desactualizados respecto a la operación real |
| La información está dispersa y no es comparable | La dirección no sabe cuántos documentos entran, cuánto tardan, dónde se atascan ni cuánto dinero está en trámite, y decide sin datos |

---

## 3. Usuarios y necesidades

| Rol | Qué necesita lograr |
| --- | --- |
| **Registrador** (recepción / mesa de entrada) | Registrar un documento rápido en el menú de su categoría, a mano o cargando un PDF del que el sistema extrae los datos, y obtener su número de registro |
| **Revisor** (analista de área) | Ver su bandeja de pendientes, revisar y aprobar, rechazar o devolver con observaciones |
| **Aprobador** (jefe de oficina) | Aprobar en su etapa, autorizar los documentos de valor, reasignar y supervisar la carga y los plazos de su oficina. **Solo ve los datos de su oficina** |
| **Usuario de consulta** | Saber el estado y la ubicación de un documento y ver su expediente |
| **Gerencia / Dirección** | Ver indicadores de volumen, tiempos, cumplimiento y montos en trámite para tomar decisiones |
| **Administrador** | Mantener catálogos (incluidos los tipos, subtipos y campos de cada tipo), configurar flujos y gestionar usuarios, roles y permisos |
| **Auditor** | Consultar la bitácora de acciones, comprobar que no fue alterada y generar reportes de auditoría |

---

## 4. Outcome (resultado esperado)

**Enunciado:** cada documento que entra a la organización o se genera en ella queda registrado con un número único, en su categoría y con los datos que su tipo exige, y recorre el flujo definido para ese tipo. En cualquier momento, un usuario autorizado puede saber **dónde está, quién lo tiene, qué falta y qué pasó con él**, sin depender de preguntar a otras personas. Con lo registrado, la dirección obtiene **información confiable para gestionar**.

### 4.1 Categorías de documento y sus datos

| Dato | Administrativo | De valor |
| --- | :---: | :---: |
| Tipo de documento | ✔ | ✔ |
| Subtipo | — | ✔ |
| De (remitente) | ✔ | — |
| Para (destinatario) | ✔ | — |
| Asunto | ✔ | — |
| Monto (en balboas, B/.) | — | ✔ |
| Fecha de vencimiento (opcional) | — | ✔ |
| Proveedor / acreedor | — | ✔ |
| Descripción | ✔ | ✔ |
| Campos adicionales definidos para el tipo | ✔ | ✔ |
| Datos extraídos de un PDF (opcional; el PDF **no se guarda**, solo su huella) | ✔ | ✔ |
| **Datos de auditoría:** id, número de registro, fecha y usuario de creación, fecha y usuario de última modificación | ✔ | ✔ |

### 4.2 Resultado por módulo

| Módulo | Resultado para el usuario | Criterio de éxito |
| --- | --- | --- |
| **Registro de documentos administrativos** | Desde el menú *Administrativos*, ingresa un documento a mano o **cargando un PDF del que el sistema extrae** tipo, de, para, asunto, descripción y los campos adicionales del tipo, para que el usuario los revise y confirme. El sistema le asigna un número de registro único (p. ej. `SGD-2026-000123`) y el trámite **empieza en ese momento** | Ningún documento queda sin número y no hay números repetidos |
| **Registro de documentos de valor** | Desde el menú *De valor*, ingresa un documento, a mano o extrayendo los datos de un PDF, con tipo, subtipo, monto en B/., proveedor/acreedor, descripción y los campos adicionales del tipo. El sistema le asigna un número único y el trámite empieza | Ningún documento de valor queda sin monto ni proveedor/acreedor; no hay números repetidos |
| **Mantenimiento de tipos y campos** | Crea tipos de documento dentro de una categoría, sus subtipos (en los de valor) y los **campos adicionales** de cada tipo (nombre, etiqueta, tipo de dato, obligatorio, orden, opciones y si está activo) y las **reglas de extracción** que indican dónde está cada campo en el PDF | Agregar un tipo o un campo no requiere cambios de código, y los formularios de registro lo muestran de inmediato |
| **Tramitación (workflows)** | El documento sigue el flujo de su tipo, con etapas en orden. En cada etapa, el responsable puede **aprobar** (pasa a la siguiente etapa o finaliza), **rechazar** (cierra el trámite con motivo) o **devolver** (regresa a una etapa anterior o a la oficina de origen, con motivo y observación). Los documentos de valor que alcanzan un monto definido requieren una aprobación adicional. El jefe de la oficina puede reasignar un documento a otro usuario. Las bandejas están separadas por categoría | Ningún documento avanza sin cumplir las validaciones de su etapa (campos obligatorios, comentario, rol autorizado) |
| **Seguimiento** | Consulta el estado, la etapa, la oficina y el responsable actual, y el tiempo que lleva el documento en la oficina. Ve un semáforo con un plazo de **30 días hábiles por oficina**: **en tiempo**, **por vencer** y **vencido** | El estado se conoce sin preguntar a nadie, y el aviso de *por vencer* aparece antes del vencimiento |
| **Consulta de expedientes** | Busca por número, tipo, área, estado, fechas, remitente, proveedor/acreedor o asunto. Ve el expediente con sus documentos asociados y la línea de tiempo del trámite | Un expediente completo y su historial se encuentran en una sola búsqueda |
| **Administración** | Mantiene los catálogos (oficinas con su jefe, terceros, **días feriados**, motivos de rechazo/devolución/anulación, parámetros, etc.), configura los flujos de cada tipo (etapas en orden, oficina y rol responsable, validaciones y umbrales de monto) y gestiona usuarios, roles y los permisos de cada rol | Cambiar un flujo o un catálogo no requiere cambios de código |
| **Seguridad (RBAC)** | Cada usuario ve y hace solo lo que su rol permite. El administrador define los permisos de cada rol desde una pantalla, combinando **módulo + acción + categoría/tipo de documento + oficina** (p. ej. *Tramitación · Aprobar · Memorando · su oficina*). Los jefes solo ven los datos de su oficina | Cero accesos o acciones fuera de los permisos del rol |
| **Auditoría y trazabilidad** | Toda acción sobre un documento queda registrada (**quién, qué, cuándo**, sobre qué documento y los valores antes y después) en una bitácora que no se puede editar ni borrar. Ningún documento se elimina: un documento anulado queda marcado con su motivo. El auditor puede **verificar que la bitácora no fue alterada**, consultarla con filtros y exportarla a CSV | El 100 % de las acciones queda en la bitácora, se puede consultar y exportar, y cualquier alteración se detecta |
| **Información gerencial (SIG)** | Ve indicadores por período, área, categoría y tipo: volumen, tiempos por trámite y por área, cumplimiento de plazos, cuellos de botella, carga de trabajo, tasa de devoluciones y rechazos, y montos en trámite (en B/.) de los documentos de valor. Cada jefe ve los indicadores de su oficina y Gerencia ve los de todas | Los indicadores salen directamente de lo registrado, sin recopilar datos a mano |

### 4.3 Ciclo de vida del documento

```
Registro = inicio del trámite → En trámite (oficina 1 … n) → Finalizado → Archivado
Desvíos:   Devuelto (vuelve a una oficina anterior o a la de origen)
           Rechazado (cierra con motivo)
           Anulado (con motivo; no se borra)
Semáforo:  30 días hábiles por oficina → en tiempo · por vencer · vencido
```

---

## 5. Alcance

- **Dentro:** registro, tramitación, seguimiento, expedientes, mantenimiento de tipos y campos, administración de flujos y permisos, bitácora verificable e información gerencial, tanto para documentos administrativos como de valor.
- **Fuera:** contabilizar o ejecutar pagos (el SGD tramita la orden de compra o el cobro, pero no lo paga), redactar el contenido de los documentos y dar validez legal a una firma electrónica.

---

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-02 | Versión inicial |
| 0.2 | 2026-12-06 | Catálogo de tipos abierto; categorías administrativo y de valor con menús y campos propios; mantenimiento de campos por tipo; rol Gerencia y módulo SIG; anulación y bitácora verificable |
| 0.3 | 2026-12-08 | El trámite empieza al registrar; plazo de 30 días hábiles por oficina; montos en B/.; el PDF sirve para extraer datos y no se guarda; los jefes solo ven su oficina; mantenimiento de feriados |
