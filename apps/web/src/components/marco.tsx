import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Migas, type Miga } from '@/components/ui/navegacion';

/** Logotipo: las siglas SGD en texto, sin imagen. */
export function Logotipo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('text-3xl leading-none font-bold tracking-[0.12em] text-white', className)}
    >
      SGD
    </span>
  );
}

/** Cabecera institucional: fondo negro y una franja azul debajo, como la del GOV.UK. */
export function Cabecera({ children }: { children?: ReactNode }) {
  return (
    <header className="bg-cabecera border-primary border-b-[10px] text-white">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-3">
        <a
          href="#/inicio"
          aria-label="Sistema de Gestión Documental, ir al inicio"
          className="flex items-center gap-4 text-white no-underline hover:text-white"
        >
          <Logotipo />
          <span className="border-l-2 border-white/40 pl-4 text-lg leading-tight font-bold">
            Sistema de Gestión Documental
          </span>
        </a>
        {children && <div className="flex flex-wrap items-center gap-x-5 gap-y-2">{children}</div>}
      </div>
    </header>
  );
}

export type Seccion = { id: string; etiqueta: string };

/** Navegación principal: enlaces a las secciones permitidas; la actual va en negrita con una línea azul. */
export function NavegacionPrincipal({
  secciones,
  activa,
}: {
  secciones: Seccion[];
  activa: string;
}) {
  if (secciones.length === 0) return null;
  return (
    <nav aria-label="Secciones" className="bg-muted border-border border-b">
      <ul className="mx-auto flex max-w-[1200px] flex-wrap px-5">
        {secciones.map((s) => {
          const actual = s.id === activa;
          return (
            <li key={s.id}>
              <a
                href={`#/${s.id}`}
                {...(actual && { 'aria-current': 'page' as const })}
                className={cn(
                  'block border-b-[5px] px-3 py-3 text-base no-underline',
                  actual
                    ? 'border-primary text-foreground font-bold'
                    : 'text-foreground border-transparent hover:border-border hover:text-foreground hover:underline',
                )}
              >
                {s.etiqueta}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Área de contenido de la página: ancho máximo, migas arriba y un solo `h1`. */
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
    <div className="flex flex-col gap-6">
      {migas && <Migas items={migas} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-[44rem] flex-col gap-2">
          <h1 className="text-4xl">{titulo}</h1>
          {descripcion && <p className="text-muted-foreground text-lg">{descripcion}</p>}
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
          <h2 id={id} className="text-2xl">
            {titulo}
          </h2>
          {descripcion && <p className="text-muted-foreground max-w-[44rem]">{descripcion}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </section>
  );
}

/** Marco de las pantallas sin sesión: cabecera sencilla y el contenido centrado. */
export function MarcoPublico({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <Cabecera />
      <main id="contenido" className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-10">
        {children}
      </main>
      <Pie />
    </div>
  );
}

export function Pie() {
  return (
    <footer className="border-border bg-muted text-muted-foreground border-t py-6 text-sm">
      <div className="mx-auto max-w-[1200px] px-5">
        SGD · Sistema de Gestión Documental · Uso interno. Cada acción deja constancia en la
        bitácora.
      </div>
    </footer>
  );
}
