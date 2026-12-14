import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { archivosIniciales, revisarPresupuesto } from './presupuesto-bundle.ts';

const dist = fileURLToPath(new URL('../apps/web/dist', import.meta.url));
const assets = join(dist, 'assets');

const archivos = readdirSync(assets)
  .filter((n) => n.endsWith('.js') || n.endsWith('.css'))
  .map((nombre) => ({
    nombre,
    bytesGzip: gzipSync(readFileSync(join(assets, nombre)), { level: 9 }).length,
  }));
const { errores, resumen } = revisarPresupuesto(
  archivos,
  archivosIniciales(readFileSync(join(dist, 'index.html'), 'utf8')),
);

console.log(`Presupuesto de la SPA: ${resumen}`);
for (const e of errores) console.error(`  ✗ ${e}`);
if (errores.length) process.exit(1);
