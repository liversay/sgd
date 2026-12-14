import type { ServicioFlujos } from '../aplicacion/flujos/servicio-flujos.js';
import type { ServicioNotificaciones } from '../aplicacion/notificaciones/servicio-notificaciones.js';
import type { ServicioAuditoria } from '../aplicacion/auditoria/servicio-auditoria.js';
import type { ServicioExpedientes } from '../aplicacion/expedientes/servicio-expedientes.js';
import type { ServicioSig } from '../aplicacion/sig/servicio-sig.js';
import type { ServicioConsulta } from '../aplicacion/tramitacion/servicio-consulta.js';
import type { ServicioSeguimiento } from '../aplicacion/tramitacion/servicio-seguimiento.js';
import type { ServicioTramitacion } from '../aplicacion/tramitacion/servicio-tramitacion.js';
import type { ServicioDocumentos } from '../aplicacion/documentos/servicio-documentos.js';
import type { ServicioExtraccion } from '../aplicacion/extraccion/servicio-extraccion.js';
import type { ServicioUsuarios } from '../aplicacion/usuarios/servicio-usuarios.js';
import type { ServicioCatalogos } from '../aplicacion/catalogos/servicio-catalogos.js';
import type { ServicioConfiguracion } from '../aplicacion/configuracion/servicio-configuracion.js';
import type { ServicioTipos } from '../aplicacion/tipos/servicio-tipos.js';
import type { ServicioSeguridad } from '../aplicacion/seguridad/servicio-seguridad.js';
import { describe, expect, it } from 'vitest';
import { authSinBase } from '../../test/falsos/auth-sin-base.js';
import { BitacoraEnMemoria } from '../../test/falsos/bitacora-en-memoria.js';
import { RepositorioPerfilesEnMemoria } from '../../test/falsos/repositorio-perfiles-en-memoria.js';
import { RepositorioPermisosEnMemoria } from '../../test/falsos/repositorio-permisos-en-memoria.js';
import { VerificadorBaseDatosFalso } from '../../test/falsos/verificador-base-datos-falso.js';
import { crearApp } from './app.js';
import { MARCA_RBAC } from './middleware/rbac.js';

describe('cobertura de autorización (docs/06 §6.1)', () => {
  it('BR-61: toda ruta de /api/v1 declara requierePermiso, soloSesion o publica', () => {
    const bitacora = new BitacoraEnMemoria();
    const app = crearApp({
      auth: authSinBase(),
      auditoria: { unidadDeTrabajo: bitacora, bitacora },
      perfiles: new RepositorioPerfilesEnMemoria(),
      permisos: new RepositorioPermisosEnMemoria(),
      seguridad: {} as ServicioSeguridad,
      catalogos: {} as ServicioCatalogos,
      tipos: {} as ServicioTipos,
      extraccion: {} as ServicioExtraccion,
      documentos: {} as ServicioDocumentos,
      flujos: {} as ServicioFlujos,
      tramitacion: {} as ServicioTramitacion,
      seguimiento: {} as ServicioSeguimiento,
      consulta: {} as ServicioConsulta,
      sig: {} as ServicioSig,
      expedientes: {} as ServicioExpedientes,
      integridad: {} as ServicioAuditoria,
      notificaciones: {} as ServicioNotificaciones,
      repositorioTipos: { tipoPorId: async () => null },
      configuracion: {} as ServicioConfiguracion,
      usuarios: {} as ServicioUsuarios,
      origenesConfiables: [],
      verificadorBd: VerificadorBaseDatosFalso.disponible(),
    });
    const rutas = app.routes.filter((r) => r.path.startsWith('/api/v1') && r.method !== 'ALL');
    expect(rutas.length).toBeGreaterThan(0);

    const sinDeclarar = rutas.filter((ruta) => {
      const mismas = app.routes.filter(
        (r) => r.path === ruta.path && (r.method === ruta.method || r.method === 'ALL'),
      );
      return !mismas.some((r) => (r.handler as unknown as Record<symbol, unknown>)[MARCA_RBAC]);
    });
    expect(sinDeclarar.map((r) => `${r.method} ${r.path}`)).toEqual([]);
  });
});
