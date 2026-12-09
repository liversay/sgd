import type { TituloDePrueba } from './titulos.ts';

export interface EntradaTrazabilidad {
  reglasMd: string;
  criteriosMd: string;
  titulosPruebas: TituloDePrueba[];
  exigidos: string[];
}

export interface ResultadoTrazabilidad {
  errores: string[];
  informe: string;
}

const ID_BR = /\bBR-\d+\b/g;
const ID_CA = /\bCA-[A-Z]+-\d+\b/g;

/** Solo las pruebas de integración y E2E demuestran un criterio de aceptación. */
const ES_INTEGRACION_O_E2E = /\.(?:int\.test\.ts|spec\.ts)$/;

interface Criterio {
  id: string;
  reglas: string[];
}

function extraerReglas(reglasMd: string): string[] {
  const ids: string[] = [];
  for (const linea of reglasMd.split('\n')) {
    const m = /^\|\s*(BR-\d+)\s*\|/.exec(linea);
    if (m?.[1]) ids.push(m[1]);
  }
  return ids;
}

function extraerCriterios(criteriosMd: string): Criterio[] {
  const criterios: Criterio[] = [];
  let actual: Criterio | undefined;
  for (const linea of criteriosMd.split('\n')) {
    const encabezado = /^### (CA-[A-Z]+-\d+) ·/.exec(linea);
    if (encabezado?.[1]) {
      actual = { id: encabezado[1], reglas: [] };
      criterios.push(actual);
      continue;
    }
    const verifica = /\*\*Verifica:\*\*(.*)$/.exec(linea);
    if (verifica && actual) {
      actual.reglas.push(...(verifica[1]?.match(ID_BR) ?? []));
    }
  }
  return criterios;
}

export function analizar(entrada: EntradaTrazabilidad): ResultadoTrazabilidad {
  const errores: string[] = [];
  const reglas = extraerReglas(entrada.reglasMd);
  const criterios = extraerCriterios(entrada.criteriosMd);
  const reglasConocidas = new Set(reglas);
  const criteriosConocidos = new Set(criterios.map((c) => c.id));

  if (reglas.length === 0) errores.push('No se reconoció ninguna BR en docs/03.');
  if (criterios.length === 0) errores.push('No se reconoció ningún CA en docs/09.');

  for (const criterio of criterios) {
    for (const br of criterio.reglas) {
      if (!reglasConocidas.has(br)) {
        errores.push(`${criterio.id}: la línea Verifica cita ${br}, que no existe en docs/03.`);
      }
    }
  }

  for (const { titulo } of entrada.titulosPruebas) {
    for (const br of titulo.match(ID_BR) ?? []) {
      if (!reglasConocidas.has(br)) errores.push(`Prueba "${titulo}": cita ${br}, que no existe.`);
    }
    for (const ca of titulo.match(ID_CA) ?? []) {
      if (!criteriosConocidos.has(ca)) {
        errores.push(`Prueba "${titulo}": cita ${ca}, que no existe.`);
      }
    }
  }

  const reglasConEscenario = new Set(criterios.flatMap((c) => c.reglas));
  for (const br of reglas) {
    if (!reglasConEscenario.has(br)) {
      errores.push(`${br}: ningún criterio de docs/09 la verifica (sin escenario).`);
    }
  }

  const titulosDemostrativos = entrada.titulosPruebas
    .filter((t) => ES_INTEGRACION_O_E2E.test(t.archivo))
    .map((t) => t.titulo);
  const titulosConjuntos = titulosDemostrativos.join('\n');
  for (const id of entrada.exigidos) {
    const criterio = criterios.find((c) => c.id === id);
    if (!criterio) {
      errores.push(`${id}: está en "exigidos" pero no existe en docs/09.`);
      continue;
    }
    if (!titulosDemostrativos.some((t) => t.startsWith(`${id}:`))) {
      errores.push(`${id}: es exigido y ninguna prueba de integración o E2E empieza por ${id}:.`);
    }
    for (const br of criterio.reglas) {
      if (!new RegExp(`\\b${br}\\b`).test(titulosConjuntos)) {
        errores.push(
          `${id}: es exigido y ${br} (de su línea Verifica) no aparece en ningún título de integración o E2E.`,
        );
      }
    }
  }

  const filas = criterios.map((c) => {
    const pruebas = entrada.titulosPruebas.filter((t) => t.titulo.startsWith(`${c.id}:`)).length;
    const exigido = entrada.exigidos.includes(c.id) ? 'sí' : 'no';
    return `| ${c.id} | ${c.reglas.join(', ') || '—'} | ${pruebas} | ${exigido} |`;
  });
  const informe = [
    '# Trazabilidad',
    '',
    `Reglas: ${reglas.length} · Criterios: ${criterios.length} · Pruebas: ${entrada.titulosPruebas.length} · Errores: ${errores.length}`,
    '',
    '| CA | BR que verifica | Pruebas | Exigido |',
    '| --- | --- | --- | --- |',
    ...filas,
    '',
    ...(errores.length > 0 ? ['## Errores', '', ...errores.map((e) => `- ${e}`), ''] : []),
  ].join('\n');

  return { errores, informe };
}
