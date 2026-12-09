import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analizar } from './trazabilidad.ts';
import { extraerTitulos } from './titulos.ts';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const IGNORADOS = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.git',
  '.worktrees',
  '.superpowers',
]);
const EXCLUIDOS = new Set(['scripts/trazabilidad.test.ts', 'scripts/titulos.test.ts']);
const ES_PRUEBA = /\.(?:test\.tsx?|spec\.ts)$/;

function archivosDePrueba(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORADOS.has(entrada.name)) continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) salida.push(...archivosDePrueba(ruta));
    else if (ES_PRUEBA.test(entrada.name)) salida.push(ruta);
  }
  return salida;
}

const titulosPruebas = archivosDePrueba(raiz)
  .filter((ruta) => !EXCLUIDOS.has(relative(raiz, ruta).split(sep).join('/')))
  .flatMap((ruta) =>
    extraerTitulos(readFileSync(ruta, 'utf8'), relative(raiz, ruta).split(sep).join('/')),
  );

const config = JSON.parse(readFileSync(join(raiz, 'trazabilidad.config.json'), 'utf8')) as {
  exigidos: string[];
};

const { errores, informe } = analizar({
  reglasMd: readFileSync(join(raiz, 'docs/03-reglas-de-negocio.md'), 'utf8'),
  criteriosMd: readFileSync(join(raiz, 'docs/09-criterios-de-aceptacion.md'), 'utf8'),
  titulosPruebas,
  exigidos: config.exigidos,
});

writeFileSync(join(raiz, 'trazabilidad.md'), informe);

if (errores.length > 0) {
  console.error(`Trazabilidad: ${errores.length} error(es)`);
  for (const error of errores) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `Trazabilidad: 0 errores (${titulosPruebas.length} títulos de prueba). Informe en trazabilidad.md`,
);
