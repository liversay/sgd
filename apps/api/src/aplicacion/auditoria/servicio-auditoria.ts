import { VerificadorDeCadena } from '../../dominio/bitacora/verificacion.js';
import { fechaEnPanama } from '../../dominio/documentos/plazo.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, ContextoAuditoria, UnidadDeTrabajo } from '../bitacora/puertos.js';
import { ErrorDeValidacion, ErrorNoEncontrado } from '../errores.js';
import type { FiltroSellos, RepositorioAuditoria, SelloFila } from './puertos.js';

export type DependenciasAuditoria = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioAuditoria;
  reloj: Reloj;
  nuevoId: () => string;
};

type Actor = { usuarioId: string; contexto: ContextoAuditoria };

/** Eventos que se leen por consulta: la cadena completa no cabe en memoria (BR-73). */
const LOTE = 1000;
const MINUTO_MS = 60_000;
const DIA_MS = 24 * 60 * MINUTO_MS;
/** El sello del día se genera a las 23:59 de Panamá (BR-75). */
const MINUTO_DEL_SELLO = 23 * 60 + 59;
const DESFASE_PANAMA_MS = 5 * 60 * MINUTO_MS;

const aviso = (campo: string, mensaje: string) =>
  new ErrorDeValidacion([{ campo, codigo: 'formato', mensaje }]);

/** El sello que el auditor guardó fuera del sistema (docs/05 §6.8). */
function sello(entrada: unknown): { ultimoBitacoraId: number; ultimoHash: string } | null {
  if (entrada === undefined || entrada === null) return null;
  const s = entrada as Record<string, unknown>;
  if (
    typeof s.ultimoBitacoraId !== 'number' ||
    !Number.isSafeInteger(s.ultimoBitacoraId) ||
    s.ultimoBitacoraId < 1
  )
    throw aviso('sello.ultimoBitacoraId', 'El id del último evento es un entero positivo.');
  if (typeof s.ultimoHash !== 'string' || !/^[0-9a-f]{64}$/.test(s.ultimoHash))
    throw aviso('sello.ultimoHash', 'El hash son 64 caracteres hexadecimales en minúscula.');
  return { ultimoBitacoraId: s.ultimoBitacoraId, ultimoHash: s.ultimoHash };
}

/** docs/05 §6.8 y §5.14: verificación de la cadena y sello diario (BR-72, BR-73, BR-75). */
export function crearServicioAuditoria({
  unidadDeTrabajo,
  bitacora,
  repositorio,
  reloj,
  nuevoId,
}: DependenciasAuditoria) {
  return {
    /**
     * Recalcula la cadena desde el primer evento y, si llega un sello, comprueba que su evento
     * exista con ese hash. Deja el resultado en la bitácora (BR-73).
     */
    async verificar(entrada: { sello?: unknown }, actor: Actor) {
      const esperado = sello(entrada.sello);
      const inicio = Date.now();
      const verificador = new VerificadorDeCadena();
      let ultimo = 0;
      for (let seguir = true; seguir;) {
        const lote = await repositorio.leerLote(ultimo, LOTE);
        for (const e of lote) {
          ultimo = e.id;
          if (!verificador.agregar(e)) {
            seguir = false;
            break;
          }
        }
        if (lote.length < LOTE) seguir = false;
      }

      let selloResultado: { ultimoBitacoraId: number; coincide: boolean } | null = null;
      if (esperado) {
        const evento = await repositorio.eventoPorId(esperado.ultimoBitacoraId);
        selloResultado = {
          ultimoBitacoraId: esperado.ultimoBitacoraId,
          coincide: evento !== null && evento.hash === esperado.ultimoHash,
        };
      }
      const integra = verificador.primerInvalido === null && (selloResultado?.coincide ?? true);
      const verificadoEn = reloj.ahora();
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'bitacora.verificar',
            entidad: 'bitacora',
            entidadId: 'cadena',
            despues: {
              resultado: integra ? 'ÍNTEGRA' : 'ALTERADA',
              eventosVerificados: verificador.verificados,
              primerEventoInvalido: verificador.primerInvalido?.id ?? null,
              sello: selloResultado,
            },
          },
          actor.contexto,
        );
      });
      return {
        integra,
        eventosVerificados: verificador.verificados,
        ultimoEventoId: verificador.ultimoId,
        primerEventoInvalido: verificador.primerInvalido,
        sello: selloResultado,
        duracionMs: Date.now() - inicio,
        verificadoEn,
      };
    },

    /**
     * Genera el sello del día si ya son las 23:59 de Panamá y todavía no hay uno de hoy; avisa a
     * quienes pueden verificar (BR-75). Repetirlo el mismo día no hace nada.
     */
    async sellarSiCorresponde(): Promise<SelloFila | null> {
      const ahora = reloj.ahora();
      const hoy = Date.parse(`${fechaEnPanama(ahora)}T00:00:00Z`) + DESFASE_PANAMA_MS;
      if (ahora.getTime() < hoy + MINUTO_DEL_SELLO * MINUTO_MS) return null;
      return unidadDeTrabajo.ejecutar(async (tx) => {
        // Con el candado, el último evento no cambia hasta confirmar el sello.
        await repositorio.bloquearBitacoraTx(tx);
        if (await repositorio.selloEntreTx(tx, new Date(hoy), new Date(hoy + DIA_MS - 1)))
          return null;
        const ultimo = await repositorio.ultimoEventoTx(tx);
        if (!ultimo) return null;
        const usuarios = await repositorio.usuariosQueVerificanTx(tx);
        const fila = {
          generadoEn: ahora,
          ultimoBitacoraId: ultimo.id,
          ultimoHash: ultimo.hash,
          notificados: usuarios,
        };
        const id = await repositorio.insertarSelloTx(tx, fila);
        await repositorio.avisarSelloTx(
          tx,
          usuarios.map((usuarioId) => ({ id: nuevoId(), usuarioId, selloId: id, creadaEn: ahora })),
        );
        return { id, ...fila };
      });
    },

    listarSellos: (filtro: FiltroSellos) => repositorio.listarSellos(filtro),
    async sello(id: number): Promise<SelloFila> {
      const s = await repositorio.selloPorId(id);
      if (!s) throw new ErrorNoEncontrado('El sello no existe.');
      return s;
    },
  };
}
export type ServicioAuditoria = ReturnType<typeof crearServicioAuditoria>;
