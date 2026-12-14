import { useEffect, useRef } from 'react';

export type Errores = Record<string, string>;

/**
 * Resumen de errores al inicio del formulario (GOV.UK): recibe el foco al aparecer y
 * enlaza cada error con su campo. Las claves de `errores` son los `id` de los campos.
 */
export function ResumenErrores({
  errores,
  titulo,
  version,
}: {
  errores: Errores;
  titulo?: string;
  /** Cambia en cada intento de envío, para que el foco vuelva al resumen aunque el error sea el mismo. */
  version?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const claves = Object.keys(errores);
  useEffect(() => {
    if (claves.length > 0) ref.current?.focus();
    // Solo cuando aparece un resumen nuevo.
  }, [version, claves.join('|')]);
  if (claves.length === 0) return null;

  const ir = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus();
  };
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      aria-labelledby="resumen-errores-titulo"
      className="border-destructive/25 bg-destructive-suave entrar rounded-lg border p-4 outline-none"
    >
      <h2 id="resumen-errores-titulo" className="text-destructive text-base">
        {titulo ?? (claves.length === 1 ? 'Hay un problema' : `Hay ${claves.length} problemas`)}
      </h2>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
        {claves.map((id) => (
          <li key={id}>
            <a href={`#${id}`} onClick={ir(id)} className="text-destructive">
              {errores[id]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
