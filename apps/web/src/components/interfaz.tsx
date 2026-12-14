import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type OpcionesConfirmacion = {
  titulo: string;
  mensaje?: ReactNode;
  /** Texto del botón que confirma: un verbo («Crear oficina»), nunca «Aceptar». */
  confirmar: string;
  cancelar?: string;
  /** Acción crítica o difícil de deshacer: el botón es rojo. */
  peligro?: boolean;
};

export type TipoAviso = 'exito' | 'info' | 'error';
type Aviso = { id: number; tipo: TipoAviso; texto: string };

type Interfaz = {
  /** Pide confirmación antes de actuar. Resuelve `true` si la persona confirma. */
  confirmar: (opciones: OpcionesConfirmacion) => Promise<boolean>;
  /** Informa el resultado de una acción, en el lugar fijo de los avisos. */
  avisar: (tipo: TipoAviso, texto: string) => void;
  limpiarAvisos: () => void;
  avisos: Aviso[];
  cerrarAviso: (id: number) => void;
};

const Contexto = createContext<Interfaz | null>(null);

export function useInterfaz(): Interfaz {
  const c = useContext(Contexto);
  if (!c) throw new Error('useInterfaz debe usarse dentro de InterfazProvider.');
  return c;
}

/** Guarda los avisos de resultado y muestra el diálogo de confirmación de las acciones. */
export function InterfazProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [pendiente, setPendiente] = useState<
    (OpcionesConfirmacion & { resolver: (ok: boolean) => void }) | null
  >(null);
  const contador = useRef(0);

  const avisar = useCallback((tipo: TipoAviso, texto: string) => {
    contador.current += 1;
    const id = contador.current;
    // Un aviso nuevo reemplaza a los anteriores del mismo tipo: no se apilan mensajes repetidos.
    setAvisos((a) => [...a.filter((x) => x.tipo !== tipo), { id, tipo, texto }].slice(-3));
  }, []);
  const limpiarAvisos = useCallback(() => setAvisos([]), []);
  const cerrarAviso = useCallback(
    (id: number) => setAvisos((a) => a.filter((x) => x.id !== id)),
    [],
  );
  const confirmar = useCallback(
    (opciones: OpcionesConfirmacion) =>
      new Promise<boolean>((resolver) => setPendiente({ ...opciones, resolver })),
    [],
  );

  const valor = useMemo(
    () => ({ confirmar, avisar, limpiarAvisos, avisos, cerrarAviso }),
    [confirmar, avisar, limpiarAvisos, avisos, cerrarAviso],
  );
  const cerrar = (ok: boolean) => {
    pendiente?.resolver(ok);
    setPendiente(null);
  };
  return (
    <Contexto.Provider value={valor}>
      {children}
      {pendiente && <DialogoConfirmacion {...pendiente} alResponder={cerrar} />}
    </Contexto.Provider>
  );
}

const FOCALIZABLES =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo modal de confirmación: título claro, qué va a pasar y dos botones con verbos.
 * Atrapa el foco, se cierra con Escape y devuelve el foco a quien lo abrió.
 */
function DialogoConfirmacion({
  titulo,
  mensaje,
  confirmar,
  cancelar = 'Cancelar',
  peligro,
  alResponder,
}: OpcionesConfirmacion & { alResponder: (ok: boolean) => void }) {
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    // En una acción crítica el foco empieza en «Cancelar»: confirmar exige un gesto deliberado.
    const botones = caja.current?.querySelectorAll<HTMLButtonElement>('button');
    (peligro ? botones?.[0] : botones?.[botones.length - 1])?.focus();
    return () => anterior?.focus?.();
  }, [peligro]);

  const teclado = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      alResponder(false);
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...(caja.current?.querySelectorAll<HTMLElement>(FOCALIZABLES) ?? [])];
    if (f.length === 0) return;
    const primero = f[0]!;
    const ultimo = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === primero) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1020]/45 p-4 backdrop-blur-[2px]"
      onKeyDown={teclado}
    >
      <div
        ref={caja}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialogo-titulo"
        aria-describedby={mensaje ? 'dialogo-mensaje' : undefined}
        className="bg-card entrar w-full max-w-md rounded-xl p-6 shadow-md"
      >
        {peligro && (
          <span
            aria-hidden="true"
            className="bg-destructive-suave text-destructive mb-4 grid size-11 place-items-center rounded-full"
          >
            <TriangleAlert className="size-5" />
          </span>
        )}
        <h2 id="dialogo-titulo" className="text-lg">
          {titulo}
        </h2>
        {mensaje && (
          <div id="dialogo-mensaje" className="text-muted-foreground mt-2 text-sm">
            {mensaje}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => alResponder(false)}>
            {cancelar}
          </Button>
          <Button variant={peligro ? 'warning' : 'primary'} onClick={() => alResponder(true)}>
            {confirmar}
          </Button>
        </div>
      </div>
    </div>
  );
}

const ESTILO_AVISO: Record<
  TipoAviso,
  { icono: typeof Info; color: string; titulo: string; rol: 'status' | 'alert' }
> = {
  exito: { icono: CircleCheck, color: 'text-success', titulo: 'Hecho', rol: 'status' },
  info: { icono: Info, color: 'text-primary', titulo: 'Información', rol: 'status' },
  error: {
    icono: CircleAlert,
    color: 'text-destructive',
    titulo: 'No se pudo completar',
    rol: 'alert',
  },
};

/** Los resultados de cada acción, como notas flotantes abajo a la derecha. */
export function ZonaAvisos() {
  const { avisos, cerrarAviso } = useInterfaz();
  if (avisos.length === 0) return null;
  return (
    <div className="fixed right-6 bottom-6 z-40 flex w-[24rem] max-w-[calc(100vw-3rem)] flex-col gap-3">
      {avisos.map((a) => {
        const e = ESTILO_AVISO[a.tipo];
        const Icono = e.icono;
        return (
          <div
            key={a.id}
            role={e.rol}
            className="tarjeta entrar flex items-start gap-3 p-4 shadow-md"
          >
            <Icono aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', e.color)} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{e.titulo}</p>
              <p className="text-muted-foreground text-sm">{a.texto}</p>
            </div>
            <button
              type="button"
              onClick={() => cerrarAviso(a.id)}
              aria-label={`Cerrar el aviso: ${a.texto}`}
              className="text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer rounded-md p-1"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
