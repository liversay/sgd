import { consultar } from './entorno.js';

const UUID = '[0-9a-f-]{36}';

/** Ruta de un `PATCH` o `PUT` → tabla y clave del recurso cuya versión exige (docs/05 §1). */
const RECURSOS: [RegExp, string, string][] = [
  [new RegExp(`^/documentos/(?:administrativos|valor)/(${UUID})$`), 'documento', 'id'],
  [new RegExp(`^/areas/(${UUID})$`), 'area', 'id'],
  [new RegExp(`^/terceros/(${UUID})$`), 'tercero', 'id'],
  [new RegExp(`^/usuarios/(${UUID})(?:/roles)?$`), 'usuario', 'id'],
  [new RegExp(`^/roles/(${UUID})(?:/permisos)?$`), 'rol', 'id'],
  [new RegExp(`^/feriados/(${UUID})$`), 'feriado', 'id'],
  [new RegExp(`^/motivos/(${UUID})$`), 'motivo', 'id'],
  [/^\/parametros\/([a-z_]+)$/, 'parametro', 'clave'],
  [new RegExp(`^/tipos-documento/(${UUID})(?:/campos/orden)?$`), 'tipo_documento', 'id'],
  [new RegExp(`^/tipos-documento/${UUID}/subtipos/(${UUID})$`), 'subtipo_documento', 'id'],
  [new RegExp(`^/tipos-documento/${UUID}/campos/(${UUID})$`), 'campo_definicion', 'id'],
  [new RegExp(`^/tipos-documento/${UUID}/reglas-extraccion/(${UUID})$`), 'regla_extraccion', 'id'],
  [new RegExp(`^/expedientes/(${UUID})(?:/documentos/${UUID})?$`), 'expediente', 'id'],
];

/** `ETag` débil de una versión, igual que el de la API. */
export const etagDe = (actualizadoEn: Date) => `W/"${actualizadoEn.getTime()}"`;

/**
 * Cabecera `If-Match` con la versión vigente del recurso que edita `ruta`, para que las pruebas
 * que no tratan de la concurrencia actúen como la SPA, que siempre la envía. Si el recurso no
 * existe manda una versión cualquiera: la API responde `404`, como sin control de versión.
 */
export async function ifMatch(
  urlApp: string,
  metodo: string,
  ruta: string,
): Promise<Record<string, string>> {
  if (metodo !== 'PATCH' && metodo !== 'PUT') return {};
  const sinConsulta = ruta.split('?')[0]!;
  for (const [patron, tabla, clave] of RECURSOS) {
    const m = patron.exec(sinConsulta);
    if (!m) continue;
    const [fila] = await consultar(
      urlApp,
      `SELECT actualizado_en FROM ${tabla} WHERE ${clave} = '${m[1]}'`,
    );
    return { 'If-Match': etagDe((fila?.actualizado_en as Date | undefined) ?? new Date(0)) };
  }
  return {};
}
