import { CLAVES_CAMPOS_BASE } from '@sgd/shared';
import { validarMonto } from '../../dominio/documentos/monto.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, JsonEstructurado, UnidadDeTrabajo } from '../bitacora/puertos.js';
import { ErrorDeValidacion, ErrorNoEncontrado, type DetalleError } from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type { RepositorioTipos } from '../tipos/puertos.js';
import type { EtapaConfig, FlujoConfig, RepositorioFlujos, UmbralConfig } from './puertos.js';

export type DependenciasFlujos = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioFlujos;
  tipos: Pick<RepositorioTipos, 'tipoPorId' | 'listarCampos'>;
  reloj: Reloj;
  nuevoId: () => string;
};

export type AdvertenciaFlujo = {
  codigo: 'ETAPA_SIN_USUARIOS' | 'OFICINA_INACTIVA';
  regla: 'BR-43';
  etapaOrden: number;
  mensaje: string;
};

const CAMPOS_FLUJO = ['etapas', 'umbrales'];
const CAMPOS_ETAPA = [
  'orden',
  'nombre',
  'areaId',
  'rolId',
  'requiereComentario',
  'camposRequeridos',
  'esAdicional',
];
const MAX_ETAPAS = 30;

const err = (campo: string, codigo: string, mensaje: string, regla?: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
  ...(regla ? { regla } : {}),
});
const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Una etapa ya validada, a la espera de que se compruebe que su oficina y su rol existen. */
type EtapaEntrada = Omit<EtapaConfig, 'id'>;

export function crearServicioFlujos(deps: DependenciasFlujos) {
  const { unidadDeTrabajo, repositorio: repo, tipos, nuevoId } = deps;

  async function tipoOFalla(id: string) {
    const tipo = await tipos.tipoPorId(id).catch(() => null);
    if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
    return tipo;
  }

  /** Advertencias de BR-43 de un flujo: no bloquean, se devuelven al configurar y al consultar. */
  async function advertenciasDe(flujo: Pick<FlujoConfig, 'etapas'>): Promise<AdvertenciaFlujo[]> {
    const oficinas = await repo.oficinasPorId(flujo.etapas.map((e) => e.areaId));
    const roles = await repo.rolesPorId(flujo.etapas.map((e) => e.rolId));
    const advertencias: AdvertenciaFlujo[] = [];
    for (const e of flujo.etapas) {
      const oficina = oficinas.find((o) => o.id === e.areaId);
      const rol = roles.find((r) => r.id === e.rolId);
      if (!oficina || !rol) continue;
      if (!oficina.activo) {
        advertencias.push({
          codigo: 'OFICINA_INACTIVA',
          regla: 'BR-43',
          etapaOrden: e.orden,
          mensaje: `La oficina ${oficina.codigo} de la etapa ${e.orden} está desactivada.`,
        });
      } else if ((await repo.contarUsuariosActivos(e.areaId, e.rolId)) === 0) {
        advertencias.push({
          codigo: 'ETAPA_SIN_USUARIOS',
          regla: 'BR-43',
          etapaOrden: e.orden,
          mensaje: `La etapa ${e.orden} no tiene usuarios activos con el rol ${rol.codigo} en ${oficina.codigo}`,
        });
      }
    }
    return advertencias;
  }

  return {
    async listarVersiones(tipoId: string) {
      await tipoOFalla(tipoId);
      return repo.listarVersiones(tipoId);
    },

    /** La versión vigente con sus etapas y umbrales, y las advertencias de hoy (BR-43). */
    async vigente(tipoId: string) {
      await tipoOFalla(tipoId);
      const flujo = await repo.vigente(tipoId);
      if (!flujo) throw new ErrorNoEncontrado('El tipo no tiene un flujo vigente.');
      return { flujo, advertencias: await advertenciasDe(flujo) };
    },

    async flujoPorId(id: string) {
      const flujo = await repo.flujoPorId(id);
      if (!flujo) throw new ErrorNoEncontrado('El flujo no existe.');
      return flujo;
    },

    /** Oficina que usa un flujo vigente: aviso al desactivarla (BR-43). */
    async advertenciasDeOficina(areaId: string): Promise<AdvertenciaFlujo[]> {
      const codigos = await repo.tiposQueUsanOficina(areaId);
      const [oficina] = await repo.oficinasPorId([areaId]);
      return codigos.map((tipo) => ({
        codigo: 'OFICINA_INACTIVA' as const,
        regla: 'BR-43' as const,
        etapaOrden: 0,
        mensaje: `La oficina ${oficina?.codigo ?? ''} la usa el flujo vigente de ${tipo}`,
      }));
    },

    /**
     * Publica una versión nueva y la hace vigente (BR-31). Los documentos en trámite siguen con la
     * versión con la que empezaron. Las etapas no tienen plazo propio (BR-30, BR-45).
     */
    async publicar(tipoId: string, entrada: unknown, actor: Actor) {
      const tipo = await tipoOFalla(tipoId);
      const errores: DetalleError[] = [];
      const cuerpo = esObjeto(entrada) ? entrada : {};
      for (const clave of Object.keys(cuerpo)) {
        if (!CAMPOS_FLUJO.includes(clave)) {
          errores.push(err(clave, 'no_permitido', 'El campo no se acepta en un flujo.', 'BR-30'));
        }
      }
      const bruto = Array.isArray(cuerpo.etapas) ? cuerpo.etapas : [];
      if (!bruto.length || bruto.length > MAX_ETAPAS) {
        errores.push(
          err('etapas', 'requerido', `El flujo tiene entre 1 y ${MAX_ETAPAS} etapas.`, 'BR-30'),
        );
      }
      const camposAdicionales = new Set(
        (await tipos.listarCampos(tipo.id, false)).filter((c) => c.activo).map((c) => c.clave),
      );
      const etapas: EtapaEntrada[] = [];
      bruto.forEach((e, i) => {
        const p = `etapas.${i}`;
        if (!esObjeto(e)) {
          errores.push(err(p, 'tipo', 'La etapa es un objeto.', 'BR-30'));
          return;
        }
        for (const clave of Object.keys(e)) {
          if (!CAMPOS_ETAPA.includes(clave)) {
            errores.push(
              err(
                `${p}.${clave}`,
                'no_permitido',
                clave.toLowerCase().includes('plazo')
                  ? 'Las etapas no tienen plazo propio: todas usan plazo_oficina_dias.'
                  : 'El campo no se acepta en una etapa.',
                'BR-45',
              ),
            );
          }
        }
        const nombre = typeof e.nombre === 'string' ? e.nombre.trim() : '';
        if (!nombre || nombre.length > 120) {
          errores.push(err(`${p}.nombre`, 'requerido', 'El nombre es obligatorio (hasta 120).'));
        }
        if (typeof e.areaId !== 'string' || !e.areaId) {
          errores.push(err(`${p}.areaId`, 'requerido', 'La etapa indica su oficina.', 'BR-30'));
        }
        if (typeof e.rolId !== 'string' || !e.rolId) {
          errores.push(
            err(`${p}.rolId`, 'requerido', 'La etapa indica su rol responsable.', 'BR-30'),
          );
        }
        if (!Number.isInteger(e.orden)) {
          errores.push(err(`${p}.orden`, 'tipo', 'El orden es un entero.', 'BR-30'));
        }
        for (const booleano of ['requiereComentario', 'esAdicional'] as const) {
          if (e[booleano] !== undefined && typeof e[booleano] !== 'boolean') {
            errores.push(err(`${p}.${booleano}`, 'tipo', `${booleano} es verdadero o falso.`));
          }
        }
        const requeridos = e.camposRequeridos ?? [];
        if (!Array.isArray(requeridos) || requeridos.some((c) => typeof c !== 'string')) {
          errores.push(err(`${p}.camposRequeridos`, 'tipo', 'camposRequeridos es una lista.'));
        } else {
          for (const c of requeridos as string[]) {
            if (
              !(CLAVES_CAMPOS_BASE as readonly string[]).includes(c) &&
              !camposAdicionales.has(c)
            ) {
              errores.push(
                err(`${p}.camposRequeridos`, 'no_existe', `El campo ${c} no existe en el tipo.`),
              );
            }
          }
        }
        etapas.push({
          orden: e.orden as number,
          nombre,
          areaId: String(e.areaId ?? ''),
          rolId: String(e.rolId ?? ''),
          requiereComentario: e.requiereComentario === true,
          camposRequeridos: Array.isArray(requeridos) ? (requeridos as string[]) : [],
          esAdicional: e.esAdicional === true,
        });
      });
      if (etapas.length && !errores.length) {
        const ordenes = etapas.map((e) => e.orden).sort((a, b) => a - b);
        if (ordenes.some((o, i) => o !== i + 1)) {
          errores.push(
            err('etapas', 'orden', 'El orden de las etapas es consecutivo desde 1.', 'BR-30'),
          );
        }
        if (etapas.every((e) => e.esAdicional)) {
          errores.push(
            err('etapas', 'sin_etapa_base', 'Al menos una etapa no es adicional.', 'BR-38'),
          );
        }
        if (tipo.categoria !== 'VALOR' && etapas.some((e) => e.esAdicional)) {
          errores.push(
            err(
              'etapas',
              'adicional_en_administrativo',
              'Solo los tipos de valor tienen etapas adicionales por monto.',
              'BR-38',
            ),
          );
        }
      }

      const brutoUmbrales = cuerpo.umbrales ?? [];
      const umbrales: { montoDesde: string; etapaOrden: number }[] = [];
      if (!Array.isArray(brutoUmbrales)) {
        errores.push(err('umbrales', 'tipo', 'umbrales es una lista.', 'BR-38'));
      } else {
        if (brutoUmbrales.length && tipo.categoria !== 'VALOR') {
          errores.push(
            err('umbrales', 'no_permitido', 'Solo los tipos de valor tienen umbrales.', 'BR-38'),
          );
        }
        brutoUmbrales.forEach((u, i) => {
          const p = `umbrales.${i}`;
          const m = esObjeto(u) ? validarMonto(u.montoDesde) : null;
          if (!m || !m.ok) {
            errores.push(
              err(
                `${p}.montoDesde`,
                'invalido',
                m && !m.ok ? m.mensaje : 'El umbral es un objeto.',
                'BR-16',
              ),
            );
            return;
          }
          const etapa = etapas.find((e) => e.orden === (u as Record<string, unknown>).etapaOrden);
          if (!etapa?.esAdicional) {
            errores.push(
              err(
                `${p}.etapaOrden`,
                'no_adicional',
                'El umbral apunta a una etapa adicional.',
                'BR-38',
              ),
            );
            return;
          }
          umbrales.push({ montoDesde: m.valor, etapaOrden: etapa.orden });
        });
        for (const e of etapas.filter((x) => x.esAdicional)) {
          const propios = umbrales.filter((u) => u.etapaOrden === e.orden).length;
          if (propios !== 1) {
            errores.push(
              err(
                'umbrales',
                'sin_umbral',
                `La etapa adicional ${e.orden} tiene un solo umbral.`,
                'BR-38',
              ),
            );
          }
        }
      }
      if (errores.length) throw new ErrorDeValidacion(errores);

      const oficinas = await repo.oficinasPorId(etapas.map((e) => e.areaId));
      const roles = await repo.rolesPorId(etapas.map((e) => e.rolId));
      etapas.forEach((e, i) => {
        if (!oficinas.some((o) => o.id === e.areaId)) {
          errores.push(err(`etapas.${i}.areaId`, 'no_existe', 'La oficina no existe.', 'BR-30'));
        }
        if (!roles.some((r) => r.id === e.rolId)) {
          errores.push(err(`etapas.${i}.rolId`, 'no_existe', 'El rol no existe.', 'BR-30'));
        }
      });
      if (errores.length) throw new ErrorDeValidacion(errores);

      const ahora = deps.reloj.ahora();
      const completas: EtapaConfig[] = etapas
        .sort((a, b) => a.orden - b.orden)
        .map((e) => ({ id: nuevoId(), ...e }));
      const nuevos: UmbralConfig[] = umbrales.map((u) => ({
        id: nuevoId(),
        etapaId: completas.find((e) => e.orden === u.etapaOrden)!.id,
        montoDesde: u.montoDesde,
      }));

      const flujo = await unidadDeTrabajo.ejecutar(async (tx) => {
        const version = (await repo.ultimaVersionTx(tx, tipo.id)) + 1;
        await repo.retirarVigenteTx(tx, tipo.id);
        const f: FlujoConfig = {
          id: nuevoId(),
          tipoDocumentoId: tipo.id,
          version,
          vigente: true,
          creadoEn: ahora,
          creadoPor: actor.usuarioId,
          etapas: completas,
          umbrales: nuevos,
        };
        await repo.crearTx(tx, f, actor.usuarioId);
        await deps.bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'flujo.configurar',
            entidad: 'flujo',
            entidadId: f.id,
            antes: version > 1 ? ({ version: version - 1 } as JsonEstructurado) : null,
            despues: {
              tipoDocumentoId: tipo.id,
              version,
              etapas: completas.map((e) => ({
                orden: e.orden,
                nombre: e.nombre,
                areaId: e.areaId,
                rolId: e.rolId,
                esAdicional: e.esAdicional,
              })),
              umbrales: umbrales.map((u) => ({ ...u })),
            } as JsonEstructurado,
          },
          actor.contexto,
        );
        return f;
      });
      return { flujo, advertencias: await advertenciasDe(flujo) };
    },
  };
}

export type ServicioFlujos = ReturnType<typeof crearServicioFlujos>;
