# Sistema de diseño del SGD

Interfaz de oficina moderna para escritorio y laptop: lienzo gris muy claro, superficies blancas y una barra lateral azul marino.

## Fundamentos
| Token | Valor | Uso |
| --- | --- | --- |
| Lienzo / superficie | `#f5f6fa` / `#ffffff` | Fondo de la app y tarjetas |
| Texto | `#101828`, secundario `#5b6475` | |
| Color de acción | `#3b4fe0` (hover `#2f3fc0`) | Enlaces, botón primario, selección y foco |
| Barra lateral | `#111833` | Marca y navegación |
| Rojo | `#c9281a` | Errores y acciones críticas, nada más |
| Verde | `#067647` | Resultado correcto |
| Bordes y radios | 1 px; 8 px en controles, 12 px en tarjetas | Sombra suave |
| Tipografía | Inter (autoalojada), 15 px, títulos en peso 600 | |

Los tokens viven en `src/index.css`; la clase `.tarjeta` es la superficie base. Iconos: `lucide-react`. El logotipo son las siglas «SGD» en texto.

## Componentes (`src/components`)
- `ui/button`: `primary`, `secondary`, `warning` y `link`; tamaños `normal` y `compacto` (para filas de tabla).
- `ui/campo`: `Campo` (etiqueta, ayuda y error junto al control), `Grupo`, `Casilla`, `OpcionUnica`. `ui/input`: `Input`, `Textarea`, `Select`.
- `ui/resumen-errores`: resumen al inicio del formulario, con enlaces a los campos.
- `ui/tabla` (orden con `useOrden`), `ui/navegacion` (migas, pestañas, `Segmentos` para elegir una vista entre pocas, paginación), `ui/paneles` (`TarjetaResumen` con `tono` —aviso o crítico solo si hay algo que atender— y `enlace` que vuelve clicable la tarjeta; detalle, lista, nota), `ui/badge` (estados), `ui/estados` (carga, vacío, error, sin permiso).
- `marco`: barra lateral, barra superior y `Pagina`/`Seccion2`.
- `interfaz` y `acciones`: confirmación, avisos, `useAccion` y `useFormulario`.

## Reglas
1. Toda acción que cambia datos pasa por `useAccion`: se confirma antes y se informa después. El botón del diálogo nombra la acción; nunca «Aceptar».
2. Todo formulario valida en el cliente, muestra el resumen de errores y el error junto al campo. La API sigue siendo la autoridad.
3. Cada consulta resuelve carga, error, vacío y sin permiso.
4. La interfaz solo oculta lo que el usuario no puede usar; los permisos los decide el servidor.
5. La etiqueta de estado siempre lleva texto: el color no es la única señal.
6. Una pantalla de trabajo pone primero lo urgente: la bandeja se ordena por vencimiento, resalta lo vencido y muestra las acciones del documento antes de sus datos.
