import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import { validarMonto } from '../../dominio/documentos/monto.js';
import { validarTercero } from '../catalogos/servicio-catalogos.js';
import type { TerceroFila } from '../catalogos/puertos.js';
import { ErrorSinPermiso, type DetalleError } from '../errores.js';
import { detalle, esObjeto } from './comun.js';
import type { DependenciasDocumentos } from './servicio-documentos.js';

/** Validación de los datos propios del documento de valor (BR-14 a BR-17). */
export function crearDatosValor(
  deps: Pick<DependenciasDocumentos, 'tipos' | 'terceros' | 'nuevoId'>,
) {
  const { tipos, nuevoId } = deps;

  type DatosValor = {
    subtipoDocumentoId?: string;
    monto?: string;
    terceroId?: string;
    terceroNuevo?: TerceroFila;
    fechaVencimiento?: string | null;
  };

  /**
   * Valida los datos propios del documento de valor (BR-14 a BR-17). En una edición (`parcial`)
   * solo se miran los campos que llegan.
   */
  async function datosValor(
    entrada: Record<string, unknown>,
    tipoId: string,
    errores: DetalleError[],
    permisos: PermisosEfectivos | undefined,
    parcial: boolean,
  ): Promise<DatosValor> {
    const salida: DatosValor = {};
    if (!parcial || entrada.subtipoDocumentoId !== undefined) {
      const id = entrada.subtipoDocumentoId;
      if (typeof id !== 'string' || !id) {
        errores.push(
          detalle('subtipoDocumentoId', 'requerido', 'El subtipo es obligatorio.', 'BR-14'),
        );
      } else {
        const subtipo = (await tipos.listarSubtipos(tipoId)).find((x) => x.id === id);
        if (!subtipo) {
          errores.push(
            detalle(
              'subtipoDocumentoId',
              'no_pertenece',
              'El subtipo no pertenece al tipo',
              'BR-15',
            ),
          );
        } else if (!subtipo.activo) {
          errores.push(
            detalle('subtipoDocumentoId', 'inactivo', 'El subtipo no está activo', 'BR-23'),
          );
        } else {
          salida.subtipoDocumentoId = id;
        }
      }
    }
    if (!parcial || entrada.monto !== undefined) {
      if (entrada.monto === undefined || entrada.monto === null || entrada.monto === '') {
        errores.push(detalle('monto', 'requerido', 'El monto es obligatorio.', 'BR-14'));
      } else {
        const m = validarMonto(entrada.monto);
        if (m.ok) salida.monto = m.valor;
        else errores.push(detalle('monto', 'invalido', m.mensaje, 'BR-16'));
      }
    }
    const nuevo = entrada.tercero;
    if (entrada.terceroId !== undefined && nuevo !== undefined) {
      errores.push(detalle('tercero', 'ambos', 'Envíe terceroId o tercero, no ambos.', 'BR-17'));
    } else if (nuevo !== undefined) {
      const alcance = { clase: 'documento', categoria: 'VALOR', esDeLaOficina: true } as const;
      if (!permisos?.permite('ADMINISTRACION', 'CREAR', alcance)) {
        throw new ErrorSinPermiso('No tiene permiso para crear terceros de documentos de valor.');
      }
      const t = esObjeto(nuevo) ? nuevo : {};
      const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      const fila: TerceroFila = {
        id: nuevoId(),
        tipoIdentificacion: texto(t.tipoIdentificacion).toUpperCase(),
        identificacion: texto(t.identificacion).toUpperCase(),
        razonSocial: texto(t.razonSocial),
        correo: texto(t.correo) || null,
        telefono: texto(t.telefono) || null,
        activo: true,
      };
      validarTercero(fila);
      salida.terceroNuevo = fila;
    } else if (entrada.terceroId !== undefined || !parcial) {
      const id = entrada.terceroId;
      if (typeof id !== 'string' || !id) {
        errores.push(
          detalle('terceroId', 'requerido', 'El proveedor/acreedor es obligatorio.', 'BR-14'),
        );
      } else {
        const t = await deps.terceros.terceroPorId(id).catch(() => null);
        if (!t) errores.push(detalle('terceroId', 'no_existe', 'El tercero no existe.', 'BR-17'));
        else if (!t.activo) {
          errores.push(detalle('terceroId', 'inactivo', 'El tercero no está activo.', 'BR-17'));
        } else salida.terceroId = id;
      }
    }
    if (entrada.fechaVencimiento !== undefined) {
      const f = entrada.fechaVencimiento;
      if (f === null) salida.fechaVencimiento = null;
      else if (
        typeof f === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(f) &&
        new Date(`${f}T00:00:00Z`).toISOString().startsWith(f)
      ) {
        salida.fechaVencimiento = f;
      } else {
        errores.push(
          detalle('fechaVencimiento', 'formato', 'La fecha de vencimiento es AAAA-MM-DD.', 'BR-14'),
        );
      }
    }
    return salida;
  }

  return datosValor;
}
