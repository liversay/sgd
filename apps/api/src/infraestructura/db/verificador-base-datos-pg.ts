import { sql } from 'drizzle-orm';
import type { VerificadorBaseDatos } from '../../aplicacion/salud/verificador-base-datos.js';
import type { Conexion } from './conexion.js';

export class VerificadorBaseDatosPg implements VerificadorBaseDatos {
  constructor(private readonly conexion: Conexion) {}

  async verificar(): Promise<void> {
    await this.conexion.execute(sql`select 1`);
  }
}
