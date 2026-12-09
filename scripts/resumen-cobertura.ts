interface Metrica {
  total: number;
  covered: number;
  pct: number;
}

type Resumen = {
  total?: Partial<Record<'lines' | 'statements' | 'functions' | 'branches', Metrica>>;
};

const FILAS = [
  ['Líneas', 'lines'],
  ['Sentencias', 'statements'],
  ['Funciones', 'functions'],
  ['Ramas', 'branches'],
] as const;

/** Convierte `coverage-summary.json` (reporter `json-summary`) en una tabla Markdown. */
export function resumirCobertura(resumen: Resumen, titulo: string): string {
  const total = resumen.total;
  if (!total) throw new Error('El resumen de cobertura no tiene la clave "total".');
  const filas = FILAS.flatMap(([nombre, clave]) => {
    const m = total[clave];
    return m ? [`| ${nombre} | ${m.covered} / ${m.total} | ${m.pct}% |`] : [];
  });
  return [
    `### ${titulo}`,
    '',
    '| Métrica | Cubierto | % |',
    '| --- | --- | --- |',
    ...filas,
    '',
  ].join('\n');
}
