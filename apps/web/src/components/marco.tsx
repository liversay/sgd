import {
  ChartColumn,
  FilePlus2,
  FolderOpen,
  House,
  Inbox,
  Search,
  Settings,
  Shapes,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Migas, type Miga } from '@/components/ui/navegacion';
import { cn } from '@/lib/utils';

export const ICONOS: Record<string, LucideIcon> = {
  inicio: House,
  bandeja: Inbox,
  registro: FilePlus2,
  consulta: Search,
  expedientes: FolderOpen,
  indicadores: ChartColumn,
  auditoria: ShieldCheck,
  administracion: Settings,
  tipos: Shapes,
  seguridad: Users,
};

/** Logotipo: las siglas SGD en texto, dentro de una marca cuadrada. */
export function Logotipo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid h-10 w-12 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#5b6ef5] to-[#3141c4] text-sm font-bold tracking-wide text-white',
        className,
      )}
    >
      SGD
    </span>
  );
}

/** Barra superior: el nombre del sistema a la izquierda y, con sesión, los controles a la derecha. */
export function Cabecera({ children }: { children?: ReactNode }) {
  return (
    <header className="bg-card/90 border-border sticky top-0 z-30 border-b backdrop-blur">
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-2">
        <p className="text-muted-foreground text-sm font-medium">Sistema de Gestión Documental</p>
        {children && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>}
      </div>
    </header>
  );
}

export type Seccion = { id: string; etiqueta: string };

/** Navegación principal en la barra lateral: solo las secciones permitidas, con la actual resaltada. */
export function NavegacionPrincipal({
  secciones,
  activa,
}: {
  secciones: Seccion[];
  activa: string;
}) {
  if (secciones.length === 0) return null;
  return (
    <nav aria-label="Secciones">
      <ul className="flex flex-wrap gap-1 lg:flex-col">
        {secciones.map((s) => {
          const actual = s.id === activa;
          const Icono = ICONOS[s.id] ?? House;
          return (
            <li key={s.id}>
              <a
                href={`#/${s.id}`}
                {...(actual && { 'aria-current': 'page' as const })}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium no-underline transition-colors',
                  actual
                    ? 'bg-white/12 text-white hover:text-white'
                    : 'text-lateral-texto hover:bg-white/6 hover:text-white',
                )}
              >
                <Icono
                  aria-hidden="true"
                  className={cn('size-[1.125rem]', actual && 'text-[#9aa8ff]')}
                />
                {s.etiqueta}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** La barra lateral: marca y navegación. En pantallas angostas pasa arriba. */
export function Lateral({ children }: { children: ReactNode }) {
  return (
    <aside className="bg-lateral shrink-0 lg:w-60">
      <div className="flex flex-col gap-6 p-4 lg:sticky lg:top-0 lg:h-svh lg:overflow-y-auto">
        <a
          href="#/inicio"
          className="flex items-center gap-3 px-1 text-white no-underline hover:text-white"
        >
          <Logotipo />
          {/* El nombre accesible empieza por el texto visible (WCAG 2.5.3). */}
          <span className="text-sm leading-tight font-semibold">
            Gestión <br />
            Documental<span className="sr-only">, ir al inicio</span>
          </span>
        </a>
        {children}
        <p className="text-lateral-texto mt-auto hidden px-3 text-xs leading-relaxed lg:block">
          Uso interno. Cada acción deja constancia en la bitácora.
        </p>
      </div>
    </aside>
  );
}

/** Área de contenido de la página: migas, un solo `h1` y la descripción. */
export function Pagina({
  titulo,
  migas,
  descripcion,
  acciones,
  children,
}: {
  titulo: string;
  migas?: Miga[];
  descripcion?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="entrar flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-[44rem] flex-col gap-1.5">
          {migas && migas.length > 2 && <Migas items={migas} />}
          <h1 className="text-[1.75rem] leading-tight">{titulo}</h1>
          {descripcion && <p className="text-muted-foreground">{descripcion}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </div>
  );
}

/** Bloque de una pantalla con su propio subtítulo. */
export function Seccion2({
  id,
  titulo,
  descripcion,
  acciones,
  children,
}: {
  id: string;
  titulo: string;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={id} className="text-lg">
            {titulo}
          </h2>
          {descripcion && (
            <p className="text-muted-foreground max-w-[44rem] text-sm">{descripcion}</p>
          )}
        </div>
        {acciones}
      </div>
      {children}
    </section>
  );
}

/** Marco de las pantallas sin sesión: la marca a un lado y el formulario al otro. */
export function MarcoPublico({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <header className="bg-lateral relative flex flex-col justify-between gap-10 overflow-hidden p-8 text-white lg:p-12">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-32 size-[30rem] rounded-full bg-[#3b4fe0]/35 blur-3xl"
        />
        <Logotipo className="h-12 w-16 text-base" />
        <div className="relative flex max-w-md flex-col gap-3">
          <p className="text-3xl leading-tight font-semibold tracking-tight">
            Sistema de Gestión Documental
          </p>
          <p className="text-lateral-texto">
            Del alta al archivo: trámite, plazos, consulta y auditoría en un solo lugar.
          </p>
        </div>
        <p className="text-lateral-texto relative text-xs">
          Uso interno. Cada acción deja constancia en la bitácora.
        </p>
      </header>
      <main id="contenido" className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
