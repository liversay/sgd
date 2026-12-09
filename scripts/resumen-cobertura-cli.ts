// Uso: node --experimental-strip-types scripts/resumen-cobertura-cli.ts "<título>" >> "$GITHUB_STEP_SUMMARY"
import { readFileSync } from 'node:fs';
import { resumirCobertura } from './resumen-cobertura.ts';

const titulo = process.argv[2] ?? 'Cobertura';
const ruta = process.env.RESUMEN_COBERTURA ?? 'coverage/coverage-summary.json';
process.stdout.write(resumirCobertura(JSON.parse(readFileSync(ruta, 'utf8')), titulo));
