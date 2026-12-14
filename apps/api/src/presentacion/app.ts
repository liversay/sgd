import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { RespuestaError } from '@sgd/shared';
import { Hono } from 'hono';
import { requestId, type RequestIdVariables } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { DependenciasCierre } from '../aplicacion/autenticacion/cierre-sesion.js';
import type { RepositorioPerfiles } from '../aplicacion/autenticacion/puertos.js';
import type { RepositorioPermisos } from '../aplicacion/seguridad/puertos.js';
import type { ServicioCatalogos } from '../aplicacion/catalogos/servicio-catalogos.js';
import type { ServicioConfiguracion } from '../aplicacion/configuracion/servicio-configuracion.js';
import type { ServicioNotificaciones } from '../aplicacion/notificaciones/servicio-notificaciones.js';
import type { ServicioAuditoria } from '../aplicacion/auditoria/servicio-auditoria.js';
import type { ServicioExpedientes } from '../aplicacion/expedientes/servicio-expedientes.js';
import type { ServicioSig } from '../aplicacion/sig/servicio-sig.js';
import type { ServicioConsulta } from '../aplicacion/tramitacion/servicio-consulta.js';
import type { ServicioSeguimiento } from '../aplicacion/tramitacion/servicio-seguimiento.js';
import type { ServicioTramitacion } from '../aplicacion/tramitacion/servicio-tramitacion.js';
import type { ServicioFlujos } from '../aplicacion/flujos/servicio-flujos.js';
import type { ServicioDocumentos } from '../aplicacion/documentos/servicio-documentos.js';
import type { ServicioExtraccion } from '../aplicacion/extraccion/servicio-extraccion.js';
import type { RepositorioTipos } from '../aplicacion/tipos/puertos.js';
import type { ServicioTipos } from '../aplicacion/tipos/servicio-tipos.js';
import type { ServicioUsuarios } from '../aplicacion/usuarios/servicio-usuarios.js';
import type { ServicioSeguridad } from '../aplicacion/seguridad/servicio-seguridad.js';
import type { VerificadorBaseDatos } from '../aplicacion/salud/verificador-base-datos.js';
import type { Auth } from '../infraestructura/auth/crear-auth.js';
import { csrf } from './middleware/csrf.js';
import { ipCliente } from './middleware/ip-cliente.js';
import { limiteAuth } from './middleware/limite-auth.js';
import {
  LIMITES,
  crearLimitador,
  limitePorUsuario,
  type LimitesApi,
} from './middleware/limite-usuario.js';
import { crearRbac } from './middleware/rbac.js';
import { sesion } from './middleware/sesion.js';
import { crearRutasAuth } from './rutas/auth.js';
import { crearRutasSalud } from './rutas/salud.js';
import { crearRutasCatalogos } from './rutas/catalogos.js';
import { crearRutasConfiguracion } from './rutas/configuracion.js';
import { crearRutasDocumentos } from './rutas/documentos.js';
import { crearRutasAuditoria } from './rutas/auditoria.js';
import type { MonitorProcesos } from '../aplicacion/procesos.js';
import { crearRutasExpedientes } from './rutas/expedientes.js';
import { crearRutasSig } from './rutas/sig.js';
import { crearRutasConsulta } from './rutas/consulta.js';
import { crearRutasNotificaciones } from './rutas/notificaciones.js';
import { crearRutasTramitacion } from './rutas/tramitacion.js';
import { crearRutasFlujos } from './rutas/flujos.js';
import { crearRutasExtraccion } from './rutas/extraccion.js';
import { crearRutasTipos } from './rutas/tipos.js';
import { crearRutasUsuarios } from './rutas/usuarios.js';
import { crearRutasSeguridad } from './rutas/seguridad.js';
import { crearRutasSesion } from './rutas/sesion.js';
import { responderErrorDeAplicacion } from './errores-aplicacion.js';

declare module 'hono' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ContextVariableMap extends RequestIdVariables {}
}

export function crearApp({
  verificadorBd,
  auth,
  perfiles,
  permisos,
  seguridad,
  catalogos,
  tipos,
  extraccion,
  documentos,
  flujos,
  tramitacion,
  seguimiento,
  consulta,
  sig,
  expedientes,
  integridad,
  procesos,
  notificaciones,
  repositorioTipos,
  configuracion,
  usuarios,
  auditoria,
  origenesConfiables,
  confiarEnProxy = false,
  tiempoMaximoSaludMs = 2000,
  dirEstaticos,
  limites,
}: {
  verificadorBd: VerificadorBaseDatos;
  /** Para pruebas: cambia alguno de los límites de peticiones de docs/06 §8.4. */
  limites?: Partial<LimitesApi>;
  auth: Auth;
  perfiles: RepositorioPerfiles;
  /** Roles y permisos efectivos de quien hace la petición (docs/06 §6.1). */
  permisos: RepositorioPermisos;
  /** Casos de uso de roles, permisos y asignaciones (docs/05 §5.13). */
  seguridad: ServicioSeguridad;
  /** Oficinas y terceros (docs/05 §5.14 y §5.15). */
  catalogos: ServicioCatalogos;
  /** Tipos, subtipos y campos adicionales (docs/05 §5.10). */
  tipos: ServicioTipos;
  /** Reglas de extracción y lectura de PDF (docs/05 §5.5, §5.10). */
  extraccion: ServicioExtraccion;
  /** Registro, detalle y edición de documentos (docs/05 §5.2). */
  documentos: ServicioDocumentos;
  flujos: ServicioFlujos;
  /** Acciones de trámite y bandejas (docs/05 §5.6 y §5.7). */
  tramitacion: ServicioTramitacion;
  seguimiento: ServicioSeguimiento;
  consulta: ServicioConsulta;
  sig: ServicioSig;
  expedientes: ServicioExpedientes;
  integridad: ServicioAuditoria;
  /** Estado del job de plazos y del sello (docs/13 fase 4); sin él, la lista va vacía. */
  procesos?: Pick<MonitorProcesos, 'estado'>;
  notificaciones: ServicioNotificaciones;
  repositorioTipos: Pick<RepositorioTipos, 'tipoPorId'>;
  /** Feriados, motivos y parámetros (docs/05 §5.14). */
  configuracion: ServicioConfiguracion;
  /** Alta, edición y contraseñas de usuarios (docs/05 §5.13). */
  usuarios: ServicioUsuarios;
  /** Para registrar el cierre de sesión (BR-70). */
  auditoria: DependenciasCierre;
  /** TRUSTED_ORIGINS: de dónde puede venir una petición que cambia estado. */
  origenesConfiables: string[];
  /** TRUST_PROXY: la IP del cliente sale de X-Forwarded-For y no del socket. */
  confiarEnProxy?: boolean;
  tiempoMaximoSaludMs?: number;
  dirEstaticos?: string;
}): Hono {
  const app = new Hono();
  const rbac = crearRbac(permisos);

  // El identificador lo genera siempre el servidor (irá a la auditoría): con longitud máxima 0,
  // el middleware descarta cualquier X-Request-Id que envíe el cliente.
  app.use(requestId({ limitLength: 0 }));

  // Cabeceras de docs/06-seguridad-rbac.md §8.5.
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
      xFrameOptions: 'DENY',
      referrerPolicy: 'strict-origin-when-cross-origin',
      permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
      // Solo con HTTPS: lo agrega el middleware siguiente.
      strictTransportSecurity: false,
    }),
  );

  // En producción, el proxy inverso termina el TLS (docs/02-arquitectura.md).
  app.use(async (c, next) => {
    await next();
    const conHttps =
      new URL(c.req.url).protocol === 'https:' || c.req.header('X-Forwarded-Proto') === 'https';
    if (conHttps) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  // Antes que todo lo demás: un origen ajeno no llega a Better Auth ni a la sesión.
  app.use('/api/auth/*', csrf(origenesConfiables));
  app.use('/api/v1/*', csrf(origenesConfiables));

  app.use('/api/auth/*', ipCliente({ confiarEnProxy }));
  app.use('/api/v1/*', ipCliente({ confiarEnProxy }));
  app.use('/api/auth/*', limiteAuth());
  app.route('/api/auth', crearRutasAuth(auth, auditoria));

  // `salud` es pública: se registra antes de exigir sesión y responde sin llegar a ese middleware.
  app.route('/api/v1/salud', crearRutasSalud(verificadorBd, tiempoMaximoSaludMs));
  app.use('/api/v1/*', sesion({ auth, perfiles }));
  // Límites por usuario (docs/06 §8.4), en memoria: valen para una sola instancia de la API.
  const limite = { ...LIMITES, ...limites };
  app.use('/api/v1/*', limitePorUsuario(crearLimitador(limite.general)));
  const contrasena = limitePorUsuario(crearLimitador(limite.contrasena));
  const exportaciones = limitePorUsuario(crearLimitador(limite.exportaciones));
  app.use('/api/v1/*', (c, next) => {
    if (c.req.method === 'POST' && c.req.path === '/api/v1/sesion/contrasena') {
      return contrasena(c, next);
    }
    if (c.req.method === 'GET' && c.req.path.endsWith('/exportar')) return exportaciones(c, next);
    return next();
  });
  app.route('/api/v1/sesion', crearRutasSesion(rbac, usuarios, configuracion));
  app.route('/api/v1', crearRutasUsuarios(rbac, usuarios));
  app.route('/api/v1', crearRutasSeguridad(rbac, seguridad));
  app.route('/api/v1', crearRutasCatalogos(rbac, catalogos, flujos));
  app.route('/api/v1', crearRutasTipos(rbac, tipos));
  app.route(
    '/api/v1',
    crearRutasExtraccion(rbac, extraccion, repositorioTipos, crearLimitador(limite.extraccion)),
  );
  // La consulta va antes: `/exportar` no puede caer en `/:id`.
  app.route('/api/v1', crearRutasConsulta(rbac, consulta));
  app.route('/api/v1', crearRutasSig(rbac, sig));
  app.route('/api/v1', crearRutasExpedientes(rbac, expedientes));
  app.route(
    '/api/v1',
    crearRutasDocumentos(rbac, documentos, repositorioTipos, tramitacion, expedientes),
  );
  app.route('/api/v1', crearRutasTramitacion(rbac, tramitacion, seguimiento));
  app.route('/api/v1', crearRutasAuditoria(rbac, integridad, procesos));
  app.route('/api/v1', crearRutasNotificaciones(rbac, notificaciones));
  app.route('/api/v1', crearRutasFlujos(rbac, flujos, repositorioTipos));
  app.route('/api/v1', crearRutasConfiguracion(rbac, configuracion));

  if (dirEstaticos) {
    // Leído al crear la app: si la carpeta está mal, la API no arranca.
    const indice = readFileSync(join(dirEstaticos, 'index.html'), 'utf8');
    app.all('/api/*', (c) => c.notFound());
    app.get('*', serveStatic({ root: dirEstaticos }));
    // Un asset que falta es un 404, no la página (el navegador la cargaría como script o estilo).
    app.get('/assets/*', (c) => c.notFound());
    // Cualquier otra ruta la resuelve la SPA en el navegador.
    app.get('*', (c) => c.html(indice));
  }

  app.notFound((c) => {
    const cuerpo: RespuestaError = {
      error: {
        codigo: 'NO_ENCONTRADO',
        mensaje: 'El recurso solicitado no existe.',
        traceId: c.get('requestId'),
      },
    };
    return c.json(cuerpo, 404);
  });

  app.onError((error, c) => {
    const conocido = responderErrorDeAplicacion(c, error);
    if (conocido) return conocido;
    const traceId = c.get('requestId');
    console.error(`[${traceId}] Error no controlado`, error);
    const cuerpo: RespuestaError = {
      error: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.', traceId },
    };
    return c.json(cuerpo, 500);
  });

  return app;
}
