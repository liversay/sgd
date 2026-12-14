---
name: SGD
description: Interfaz de oficina moderna para un sistema de gestión documental institucional.
colors:
  canvas: "#f5f6fa"
  surface: "#ffffff"
  surface-muted: "#f2f4f7"
  ink: "#101828"
  ink-muted: "#5b6475"
  border: "#e4e7ee"
  border-input: "#cfd4de"
  action: "#3b4fe0"
  action-hover: "#2f3fc0"
  action-soft: "#eef0fe"
  sidebar: "#111833"
  sidebar-text: "#b9c0d8"
  danger: "#c9281a"
  danger-hover: "#a61f13"
  danger-soft: "#fef3f2"
  success: "#067647"
  success-soft: "#ecfdf3"
  warning-soft: "#fffaeb"
  warning-ink: "#93370d"
typography:
  body:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  headline:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.25
  label:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
  compact:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
  button-warning:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  input:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "8px 12px"
---

# Design System: SGD

## Overview

**Creative North Star: "La oficina bien ordenada"**

Una aplicación de oficina que se lee de un vistazo: lienzo gris casi blanco, superficies blancas con borde fino, una barra lateral azul marino para ubicarse y un solo color de acción. Se usa todos los días, con prisa, en escritorio y laptop; por eso manda la claridad sobre la expresión y cada pantalla dice dónde está la persona, qué puede hacer y qué pasó.

Es moderna sin ser decorativa: tarjetas y radios suaves, sombras apenas perceptibles, iconos de línea (lucide) y Inter como única familia. El estilo GOV.UK (bordes planos, foco amarillo, cabecera negra) fue probado y descartado por anticuado.

**Key Characteristics:**
- Un solo color de acción; el rojo se reserva para lo crítico.
- Superficies blancas con borde de 1 px sobre un lienzo gris muy claro.
- Lo urgente va primero y en color solo cuando hay algo que atender.
- El color nunca es la única señal: los estados llevan texto.

## Colors

Paleta contenida: neutros fríos, un índigo de acción y semánticos (rojo, verde, ámbar) usados solo con significado.

### Primary
- **Índigo de acción** (#3b4fe0, hover #2f3fc0): botón primario, enlaces, selección, pestaña activa y foco. Su tinte suave (#eef0fe) rellena iconos y avisos informativos.

### Neutral
- **Lienzo** (#f5f6fa) y **superficie** (#ffffff): fondo de la app y de toda tarjeta, tabla o formulario.
- **Tinta** (#101828) y **tinta secundaria** (#5b6475): texto principal y de apoyo.
- **Bordes** (#e4e7ee) y **borde de campo** (#cfd4de).
- **Azul marino lateral** (#111833, texto #b9c0d8): marca y navegación; la sección actual se resalta con blanco translúcido.

### Semantic
- **Rojo** (#c9281a, fondo suave #fef3f2): errores y acciones críticas, nada más.
- **Verde** (#067647, fondo suave #ecfdf3): resultado correcto y «en tiempo».
- **Ámbar** (#93370d sobre #fffaeb): por vencer y devuelto.

### Named Rules
**The One Voice Rule.** El índigo es el único color de acción; si dos cosas lo usan, una sobra.
**The Earned Color Rule.** Ámbar y rojo en una tarjeta de resumen solo aparecen si el valor es mayor que cero.

## Typography

**Font:** Inter (variable, autoalojada) con respaldo de sistema, para títulos, etiquetas, texto y datos.

**Character:** Neutra y legible; la jerarquía sale del peso (600 en títulos) y el tamaño, no de una segunda familia.

### Hierarchy
- **Headline** (600, 1.75rem, 1.25): título de página, uno por pantalla.
- **Title** (600, 1.125rem): subtítulo de sección.
- **Body** (400, 0.9375rem, 1.55): texto y tablas; descripciones hasta 44rem.
- **Label** (500, 0.875rem): etiquetas de campo y botones; encabezados de tabla en 0.75rem, peso 600.
- **Compact** (600, 0.8125rem): botones compactos, ayudas de campo y migas. Nada por debajo de 0.75rem.

### Named Rules
**The Tabular Rule.** Tablas y cifras llevan numerales tabulares, y los números de documento no se parten en dos líneas.

## Layout

Barra lateral fija de 15 rem a la izquierda; a la derecha, barra superior con avisos, usuario y cierre de sesión, y debajo el contenido a ancho completo con 1.5 rem de margen. En pantallas angostas la barra lateral pasa arriba. Cada página: un `h1` (las migas solo aparecen a partir del tercer nivel), descripción breve y contenido; los bloques se separan con 1.5 rem y los grupos internos con 0.75 a 1 rem. Los formularios se leen en una sola columna de hasta unos 42 rem; las tablas usan todo el ancho.

## Elevation & Depth

Capas tonales con sombra mínima. Las tarjetas llevan un borde de 1 px y una sombra casi imperceptible; la elevación solo aparece como respuesta (hover de tarjetas enlazadas) o en lo flotante (avisos, diálogo, panel de detalle abierto).

### Shadow Vocabulary
- **Reposo** (`0 1px 2px rgb(16 24 40 / 0.06)`): tarjetas y controles.
- **Suave** (`0 1px 3px rgb(16 24 40 / 0.08), 0 1px 2px rgb(16 24 40 / 0.04)`): superficies destacadas.
- **Flotante** (`0 8px 24px -6px rgb(16 24 40 / 0.14), 0 2px 6px -2px rgb(16 24 40 / 0.08)`): avisos, diálogos, hover de tarjetas enlazadas.

### Named Rules
**The Quiet Surface Rule.** Una superficie en reposo casi no proyecta sombra; la sombra marca que algo flota o responde.

## Shapes

Esquinas suaves y consistentes: 8 px en controles y botones, 12 px en tarjetas y tablas, 16 px en diálogos, píldora completa en etiquetas de estado. Bordes de 1 px; el foco añade un halo de 4 px del color de acción al 15 %.

## Components

### Buttons
- **Shape:** 40 px de alto, radio de 8 px, peso 600; tamaño compacto de 32 px para filas de tabla.
- **Primary:** índigo sólido con texto blanco; hover más oscuro.
- **Secondary:** blanco con borde de campo; **Warning:** rojo suave que se llena de rojo al pasar, solo para acciones críticas; **Link:** texto índigo subrayado al pasar.
- Todos se hunden un 2 % al pulsar y bajan al 50 % de opacidad si están deshabilitados.

### Cards / Containers
La clase `.tarjeta`: fondo blanco, borde de 1 px, radio de 12 px y sombra de reposo. Las **tarjetas de resumen** muestran etiqueta, icono tintado, cifra grande y, si procede, un enlace que cubre toda la tarjeta.

### Inputs / Fields
Alto de 40 px, borde de campo, radio de 8 px; el foco cambia el borde a índigo y añade el halo. En error, borde y halo rojos y el mensaje junto al campo, resumido arriba del formulario con enlaces a cada campo.

### Navigation
Barra lateral con icono y etiqueta por sección; la actual va sobre blanco translúcido. Migas encima del título. **Pestañas** subrayadas para categorías (Administrativos, De valor) y **Segmentos** en una barra tintada para elegir una vista entre pocas (Pendientes, Mi oficina; indicadores).

### Tables
En tarjeta con encabezado suave, filas con resalte al pasar y encabezados ordenables. Las filas vencidas se tiñen de rojo suave y la fila abierta, de índigo suave.

### Status Badges
Píldora tintada con un punto y siempre con texto: En trámite (índigo), Devuelto y Por vencer (ámbar), En tiempo y Finalizado (verde), Rechazado y Anulado (rojo), Archivado (gris).

## Do's and Don'ts

### Do:
- **Do** confirmar antes y avisar después en toda acción que cambia datos; el botón del diálogo nombra la acción, nunca «Aceptar».
- **Do** validar en el cliente, con resumen de errores arriba y error junto al campo; la API sigue siendo la autoridad.
- **Do** resolver en cada consulta carga, error, vacío y sin permiso.
- **Do** poner primero lo urgente: la bandeja se ordena por vencimiento y las acciones del documento van antes de sus datos.
- **Do** ocultar lo que el usuario no puede usar; los permisos los decide el servidor.

### Don't:
- **Don't** volver al estilo GOV.UK: bordes planos, cabecera negra o foco amarillo.
- **Don't** usar el rojo para algo que no sea un error o una acción crítica.
- **Don't** indicar un estado solo con color.
- **Don't** repetir en tarjetas lo que ya está en la navegación sin aportar un dato nuevo.
