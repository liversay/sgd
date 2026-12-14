import type { CategoriaDocumento } from '@sgd/shared';
import {
  anulados,
  cargaDeTrabajo,
  cuellosDeBotella,
  cumplimiento,
  devolucionesYRechazos,
  montosEnTramite,
  resumen,
  tiempos,
  vencimientos,
  volumen,
  type Agrupacion,
  type ContextoSig,
  type DocSig,
  type Fila,
  type MovSig,
  type Resultado,
} from '../../dominio/sig/indicadores.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, UnidadDeTrabajo } from '../bitacora/puertos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { FiltroLecturaSig, RepositorioSig } from './puertos.js';

/** Tope de documentos que se leen para calcular un indicador (docs/05 §1.7). */
export const TOPE_SIG = 20_000;

export const INDICADORES = [
  'resumen',
  'volumen',
  'tiempos',
  'cumplimiento',
  'cuellos-botella',
  'carga-trabajo',
  'devoluciones-rechazos',
  'montos-en-tramite',
  'vencimientos',
  'anulados',
] as const;
export type Indicador = (typeof INDICADORES)[number];

/** Los indicadores que solo hablan de documentos de valor (`SIG · VER · VALOR`). */
const SOLO_VALOR: readonly Indicador[] = ['montos-en-tramite', 'vencimientos'];

/** Los indicadores que muestran documentos, usuarios, terceros o subtipos concretos. */
const CON_DETALLE: readonly Indicador[] = ['carga-trabajo', 'montos-en-tramite'];

export type FiltroSig = FiltroLecturaSig & { areaId?: string; agrupacion: Agrupacion };

export type DependenciasSig = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  sig: RepositorioSig;
  detalleVisible: ServicioDocumentos['detalle'];
  reloj: Reloj;
  feriadosActivos: () => Promise<Set<string>>;
  metaATiempo: () => Promise<number>;
};

/** Una celda de CSV: siempre entre comillas y sin fórmulas ejecutables (BR-74). */
function celda(valor: unknown): string {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  let t = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replaceAll('"', '""')}"`;
}

const BOM = String.fromCharCode(0xfeff);

function aCsv(filas: Fila[]): string {
  const columnas = [...new Set(filas.flatMap((f) => Object.keys(f)))];
  const lineas = [columnas.map(celda).join(',')];
  for (const f of filas) lineas.push(columnas.map((k) => celda(f[k])).join(','));
  return `${BOM}${lineas.join('\r\n')}\r\n`;
}

/** docs/05 §5.16: indicadores a partir de lo registrado (BR-80), con el alcance de BR-65 y BR-62. */
export function crearServicioSig(deps: DependenciasSig) {
  const { unidadDeTrabajo, bitacora, sig, detalleVisible, reloj } = deps;

  /** Los documentos que el usuario puede ver en el SIG, filtrados por oficina. */
  function visibles(
    docs: DocSig[],
    filtro: FiltroSig,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR',
  ): DocSig[] {
    return docs.filter((d) => {
      const pasoPorSuOficina =
        actor.areaId !== null &&
        (actor.areaId === d.areaOrigenId ||
          actor.areaId === d.areaActualId ||
          d.areasPorLasQuePaso.includes(actor.areaId));
      const permitido = permisos.permite('SIG', accion, {
        clase: 'documento',
        categoria: d.categoria,
        tipoDocumentoId: d.tipoDocumentoId,
        esDeLaOficina: pasoPorSuOficina,
      });
      if (!permitido) return false;
      // Pedir otra oficina no revela nada: se intersecta con lo que ya puede ver (BR-65).
      return (
        filtro.areaId === undefined ||
        d.areaOrigenId === filtro.areaId ||
        d.areaActualId === filtro.areaId ||
        d.areasPorLasQuePaso.includes(filtro.areaId)
      );
    });
  }

  async function calcular(
    indicador: Indicador,
    filtro: FiltroSig,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR',
  ): Promise<Resultado<unknown>> {
    const lectura: FiltroLecturaSig = {
      ...filtro,
      ...(SOLO_VALOR.includes(indicador) && { categoria: 'VALOR' as CategoriaDocumento }),
    };
    const { docs: todos, movs } = await sig.leer(lectura, TOPE_SIG);
    const docs = visibles(todos, filtro, actor, permisos, accion);
    const ids = new Set(docs.map((d) => d.id));
    const movimientos: MovSig[] = movs.filter((m) => ids.has(m.documentoId));

    const ocultos = new Set<string>();
    // Todo indicador con detalle (usuario, tercero, subtipo, documento) omite lo que no puede abrir.
    if (CON_DETALLE.includes(indicador)) {
      for (const d of docs.filter((x) => x.confidencial)) {
        try {
          await detalleVisible(d.id, d.categoria, actor, permisos);
        } catch (error) {
          if (!(error instanceof ErrorNoEncontrado)) throw error;
          ocultos.add(d.id);
        }
      }
    }
    const areas = new Map((await sig.areas()).map((a) => [a.id, a]));
    const contexto: ContextoSig = {
      ahora: reloj.ahora(),
      feriados: await deps.feriadosActivos(),
      metaATiempo: await deps.metaATiempo(),
      areas,
      ocultos,
    };
    switch (indicador) {
      case 'resumen':
        return resumen(docs, movimientos, contexto);
      case 'volumen':
        return volumen(docs, filtro.agrupacion);
      case 'tiempos':
        return tiempos(docs, movimientos, contexto);
      case 'cumplimiento':
        return cumplimiento(docs, movimientos, contexto);
      case 'cuellos-botella':
        return cuellosDeBotella(docs, contexto);
      case 'carga-trabajo':
        return cargaDeTrabajo(docs, contexto, movs);
      case 'devoluciones-rechazos':
        return devolucionesYRechazos(docs, movimientos);
      case 'montos-en-tramite':
        return montosEnTramite(docs, ocultos);
      case 'vencimientos':
        return vencimientos(docs, contexto);
      case 'anulados':
        return anulados(docs, movimientos);
    }
  }

  return {
    async indicador(
      indicador: Indicador,
      filtro: FiltroSig,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      return (await calcular(indicador, filtro, actor, permisos, 'VER')).datos;
    },

    /** Las oficinas que el usuario puede pedir: la suya con `PROPIA` y todas con `TODAS` (BR-65). */
    async oficinasDisponibles(actor: ActorDocumento, permisos: PermisosEfectivos) {
      const todas = (await sig.areas()).filter((a) => a.activo);
      const veTodas = permisos.de('SIG', 'VER').some((p) => p.alcanceOficina === 'TODAS');
      return veTodas ? todas : todas.filter((a) => a.id === actor.areaId);
    },

    /** CSV de un indicador con el mismo alcance; deja el evento `sig.exportar` (BR-74). */
    async exportar(
      indicador: Indicador,
      filtro: FiltroSig,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ): Promise<string> {
      const { filas } = await calcular(indicador, filtro, actor, permisos, 'EXPORTAR');
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'sig.exportar',
            entidad: 'sig',
            entidadId: indicador,
            despues: JSON.parse(
              JSON.stringify({ indicador, filtros: filtro, filas: filas.length }),
            ),
          },
          actor.contexto,
        );
      });
      return aCsv(filas);
    },
  };
}

export type ServicioSig = ReturnType<typeof crearServicioSig>;
