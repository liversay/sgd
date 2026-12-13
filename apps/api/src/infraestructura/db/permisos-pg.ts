import { and, eq } from 'drizzle-orm';
import type { AccesoDeUsuario, RepositorioPermisos } from '../../aplicacion/seguridad/puertos.js';
import type { Conexion } from './conexion.js';
import { permiso, rol, usuarioRol } from './esquema.js';

export class RepositorioPermisosPg implements RepositorioPermisos {
  constructor(private readonly db: Conexion) {}

  async efectivosDe(usuarioId: string): Promise<AccesoDeUsuario> {
    const filas = await this.db
      .select({
        rolId: rol.id,
        codigo: rol.codigo,
        nombre: rol.nombre,
        modulo: permiso.modulo,
        accion: permiso.accion,
        categoria: permiso.categoria,
        tipoDocumentoId: permiso.tipoDocumentoId,
        alcanceOficina: permiso.alcanceOficina,
      })
      .from(usuarioRol)
      .innerJoin(rol, and(eq(rol.id, usuarioRol.rolId), eq(rol.activo, true)))
      .leftJoin(permiso, and(eq(permiso.rolId, rol.id), eq(permiso.activo, true)))
      .where(and(eq(usuarioRol.usuarioId, usuarioId), eq(usuarioRol.activo, true)));

    const roles = new Map<string, { id: string; codigo: string; nombre: string }>();
    const permisos = new Map<string, AccesoDeUsuario['permisos'][number]>();
    for (const f of filas) {
      roles.set(f.rolId, { id: f.rolId, codigo: f.codigo, nombre: f.nombre });
      if (f.modulo === null || f.accion === null || f.alcanceOficina === null) continue;
      const p = {
        modulo: f.modulo,
        accion: f.accion,
        categoria: f.categoria,
        tipoDocumentoId: f.tipoDocumentoId,
        alcanceOficina: f.alcanceOficina,
      };
      const clave = [p.modulo, p.accion, p.categoria, p.tipoDocumentoId].join('|');
      // Mismo permiso por dos roles: prevalece TODAS (docs/06 §3.4).
      const previo = permisos.get(clave);
      if (!previo || (previo.alcanceOficina === 'PROPIA' && p.alcanceOficina === 'TODAS')) {
        permisos.set(clave, p);
      }
    }
    return { roles: [...roles.values()], permisos: [...permisos.values()] };
  }
}
