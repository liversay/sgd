# Sistema de diseño del SGD

Interfaz de oficina para escritorio y laptop, inspirada en el GOV.UK Design System: sobria, clara y confiable.

## Fundamentos
| Token | Valor | Uso |
| --- | --- | --- |
| Fondo / texto | `#ffffff` / `#0b0c0c` | Todo el contenido |
| Texto secundario | `#505a5f` | Ayudas y descripciones |
| Azul de acción | `#1d70b8` (hover `#003078`) | Enlaces y botón primario. Es el único color de acción |
| Gris | `#f3f2f1` | Botón secundario, navegación y bandas de filtros |
| Rojo | `#d4351c` | Errores y acciones críticas, nada más |
| Verde | `#00703c` | Resultado correcto |
| Foco | `#ffdd00` con línea negra | Todo elemento enfocable |
| Bordes | 2 px, radio 0, sin sombras difusas | |
| Tipografía | Helvetica / Arial, 17 px, títulos en negrita | |

Los tokens viven en `src/index.css`. El logotipo son las siglas «SGD» en texto.

## Componentes (`src/components`)
- `ui/button`: `primary`, `secondary`, `warning` y `link`; tamaños `normal` y `compacto` (para filas de tabla).
- `ui/campo`: `Campo` (etiqueta, ayuda y error junto al control), `Grupo`, `Casilla`, `OpcionUnica`. `ui/input`: `Input`, `Textarea`, `Select`.
- `ui/resumen-errores`: resumen al inicio del formulario, con enlaces a los campos.
- `ui/tabla` (orden con `useOrden`), `ui/navegacion` (migas, pestañas, paginación), `ui/paneles` (resumen, detalle, lista, nota), `ui/badge` (estados), `ui/estados` (carga, vacío, error, sin permiso).
- `marco`: cabecera, navegación principal y `Pagina`/`Seccion2`.
- `interfaz` y `acciones`: confirmación, avisos, `useAccion` y `useFormulario`.

## Reglas
1. Toda acción que cambia datos pasa por `useAccion`: se confirma antes y se informa después. El botón del diálogo nombra la acción; nunca «Aceptar».
2. Todo formulario valida en el cliente, muestra el resumen de errores y el error junto al campo. La API sigue siendo la autoridad.
3. Cada consulta resuelve carga, error, vacío y sin permiso.
4. La interfaz solo oculta lo que el usuario no puede usar; los permisos los decide el servidor.
5. La etiqueta de estado siempre lleva texto: el color no es la única señal.
