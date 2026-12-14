import { versionesPg } from '../../src/infraestructura/db/versiones-pg.js';
import { crearMonitorProcesos } from '../../src/aplicacion/procesos.js';
import { crearServicioDocumentos } from '../../src/aplicacion/documentos/servicio-documentos.js';
import { RepositorioDocumentosPg } from '../../src/infraestructura/db/documentos-pg.js';
import { crearServicioExtraccion } from '../../src/aplicacion/extraccion/servicio-extraccion.js';
import { RepositorioReglasPg } from '../../src/infraestructura/db/reglas-extraccion-pg.js';
import { ExtractorPdfUnpdf } from '../../src/infraestructura/pdf/extractor-unpdf.js';
import { FirmadorHmac, secretoDeFirma } from '../../src/infraestructura/pdf/firmador-hmac.js';
import { randomUUID } from 'node:crypto';
import type { Parametros, Reloj } from '../../src/aplicacion/autenticacion/puertos.js';
import { crearAuth, type Auth } from '../../src/infraestructura/auth/crear-auth.js';
import { crearServicioUsuarios } from '../../src/aplicacion/usuarios/servicio-usuarios.js';
import { RepositorioAdministracionUsuariosPg } from '../../src/infraestructura/db/usuarios-admin-pg.js';
import { credencialesBetterAuth } from '../../src/infraestructura/auth/credenciales.js';
import { crearServicioTipos } from '../../src/aplicacion/tipos/servicio-tipos.js';
import { RepositorioTiposPg } from '../../src/infraestructura/db/tipos-pg.js';
import { crearServicioConfiguracion } from '../../src/aplicacion/configuracion/servicio-configuracion.js';
import { RepositorioConfiguracionPg } from '../../src/infraestructura/db/configuracion-pg.js';
import { crearServicioCatalogos } from '../../src/aplicacion/catalogos/servicio-catalogos.js';
import { crearServicioNotificaciones } from '../../src/aplicacion/notificaciones/servicio-notificaciones.js';
import { crearServicioPlazos } from '../../src/aplicacion/tramitacion/servicio-plazos.js';
import { crearServicioAuditoria } from '../../src/aplicacion/auditoria/servicio-auditoria.js';
import { RepositorioAuditoriaPg } from '../../src/infraestructura/db/auditoria-pg.js';
import { crearServicioExpedientes } from '../../src/aplicacion/expedientes/servicio-expedientes.js';
import { RepositorioExpedientesPg } from '../../src/infraestructura/db/expedientes-pg.js';
import { crearServicioSig } from '../../src/aplicacion/sig/servicio-sig.js';
import { RepositorioSigPg } from '../../src/infraestructura/db/sig-pg.js';
import { crearServicioConsulta } from '../../src/aplicacion/tramitacion/servicio-consulta.js';
import { crearServicioSeguimiento } from '../../src/aplicacion/tramitacion/servicio-seguimiento.js';
import { RepositorioNotificacionesPg } from '../../src/infraestructura/db/notificaciones-pg.js';
import { crearServicioTramitacion } from '../../src/aplicacion/tramitacion/servicio-tramitacion.js';
import { crearAvisoDeEtapa } from '../../src/aplicacion/tramitacion/avisos.js';
import { RepositorioTramitacionPg } from '../../src/infraestructura/db/tramitacion-pg.js';
import { crearServicioFlujos } from '../../src/aplicacion/flujos/servicio-flujos.js';
import { RepositorioFlujosPg } from '../../src/infraestructura/db/flujos-pg.js';
import { RepositorioCatalogosPg } from '../../src/infraestructura/db/catalogos-pg.js';
import { crearServicioSeguridad } from '../../src/aplicacion/seguridad/servicio-seguridad.js';
import { RepositorioSeguridadPg } from '../../src/infraestructura/db/seguridad-pg.js';
import { uuidV7 } from '../../src/infraestructura/id/uuid-v7.js';
import { RepositorioPermisosPg } from '../../src/infraestructura/db/permisos-pg.js';
import { RepositorioUsuariosDrizzle } from '../../src/infraestructura/auth/repositorio-usuarios.js';
import { crearBitacoraPg } from '../../src/infraestructura/db/bitacora-pg.js';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/db/unidad-de-trabajo.js';
import { VerificadorBaseDatosPg } from '../../src/infraestructura/db/verificador-base-datos-pg.js';
import { RelojSistema } from '../../src/infraestructura/reloj-sistema.js';
import { crearApp } from '../../src/presentacion/app.js';
import { ParametrosEnMemoria } from '../falsos/parametros-en-memoria.js';
import type { LimitesApi } from '../../src/presentacion/middleware/limite-usuario.js';
import { consultar, entornoPrueba } from './entorno.js';

export const ORIGEN = entornoPrueba.TRUSTED_ORIGINS!;
export const CONTRASENA = 'contraseña-correcta-de-prueba';
export const MENSAJE_FALLO = 'Credenciales inválidas o cuenta bloqueada';

/** API completa (Better Auth incluido) sobre la base `urlApp`, con el limitador apagado por defecto. */
export function prepararApi({
  urlApp,
  secreto = entornoPrueba.BETTER_AUTH_SECRET!,
  reloj = new RelojSistema(),
  parametros = new ParametrosEnMemoria(),
  limiteActivo = false,
  confiarEnProxy = false,
  limites,
}: {
  urlApp: string;
  secreto?: string;
  reloj?: Reloj;
  parametros?: Parametros;
  limiteActivo?: boolean;
  confiarEnProxy?: boolean;
  /** Los límites por usuario de docs/06 §8.4 que la prueba necesita cambiar. */
  limites?: Partial<LimitesApi>;
}) {
  const db = crearConexion(urlApp);
  // docs/13 fase 4: las pruebas ejecutan los procesos a mano; el log se descarta.
  const procesos = crearMonitorProcesos({ reloj, nuevoId: uuidV7, escribir: () => {} });
  procesos.registrar('plazos', 15 * 60_000);
  procesos.registrar('sello', 60_000);
  const auditoria = {
    unidadDeTrabajo: crearUnidadDeTrabajo(db.$client),
    bitacora: crearBitacoraPg(reloj),
    // docs/05 §1: los servicios que editan comprueban `If-Match` con la fila bloqueada.
    versiones: versionesPg,
  };
  const auth = crearAuth({
    db,
    parametros,
    reloj,
    ...auditoria,
    config: {
      secreto,
      url: entornoPrueba.BETTER_AUTH_URL!,
      origenesConfiables: [ORIGEN],
      limiteActivo,
    },
  });
  const repositorioSeguridad = new RepositorioSeguridadPg(db);
  const configuracion = crearServicioConfiguracion({
    ...auditoria,
    repositorio: new RepositorioConfiguracionPg(db),
    nuevoId: uuidV7,
    // El job no corre solo: las pruebas lo ejecutan cuando lo necesitan (docs/09 CA-CFG-02).
    alCambiarPlazos: (motivo) => {
      recalculosPedidos.push(motivo);
    },
  });
  const recalculosPedidos: string[] = [];
  const repositorioTipos = new RepositorioTiposPg(db);
  const repositorioTramitacion = new RepositorioTramitacionPg(db);
  const repositorioConfiguracion = new RepositorioConfiguracionPg(db);
  const repositorioDocumentos = new RepositorioDocumentosPg(db);
  const firmador = new FirmadorHmac(secretoDeFirma({}, secreto));
  const documentos = crearServicioDocumentos({
    ...auditoria,
    documentos: repositorioDocumentos,
    avisarEtapaTx: crearAvisoDeEtapa(repositorioTramitacion, uuidV7),
    tipos: repositorioTipos,
    terceros: new RepositorioCatalogosPg(db),
    firmador,
    reglas: new RepositorioReglasPg(db),
    reloj,
    feriadosActivos: async () =>
      new Set((await configuracion.listarFeriados({ activo: true })).map((f) => f.fecha)),
    plazoOficinaDias: async () =>
      Number((await configuracion.parametroPorClave('plazo_oficina_dias')).valor),
    nuevoId: uuidV7,
  });
  const feriadosActivos = async () =>
    new Set((await configuracion.listarFeriados({ activo: true })).map((f) => f.fecha));
  const plazoOficinaDias = async () =>
    Number((await configuracion.parametroPorClave('plazo_oficina_dias')).valor);
  const porcentajeAviso = async () =>
    Number((await configuracion.parametroPorClave('semaforo_porcentaje_aviso')).valor);
  const plazos = crearServicioPlazos({
    ...auditoria,
    tramitacion: repositorioTramitacion,
    reloj,
    nuevoId: uuidV7,
    feriadosActivos,
    plazoOficinaDias,
    porcentajeAviso,
  });
  const seguimiento = crearServicioSeguimiento({
    documentos,
    tramitacion: repositorioTramitacion,
    reloj,
    feriadosActivos,
    plazoOficinaDias,
    porcentajeAviso,
  });
  const sig = crearServicioSig({
    ...auditoria,
    sig: new RepositorioSigPg(db),
    detalleVisible: documentos.detalle,
    reloj,
    feriadosActivos,
    metaATiempo: async () =>
      Number((await configuracion.parametroPorClave('sig_meta_a_tiempo')).valor),
  });
  const repositorioExpedientes = new RepositorioExpedientesPg(db);
  const expedientes = crearServicioExpedientes({
    ...auditoria,
    expedientes: repositorioExpedientes,
    documentos: repositorioDocumentos,
    movimientos: (id) => repositorioTramitacion.movimientosDelDocumento(id),
    detalleVisible: documentos.detalle,
    reloj,
    nuevoId: uuidV7,
  });
  const consulta = crearServicioConsulta({
    ...auditoria,
    tramitacion: repositorioTramitacion,
    detalleVisible: documentos.detalle,
    vinculos: (id, actor, permisos) => expedientes.eventosDeVinculo(id, actor, permisos),
  });
  const integridad = crearServicioAuditoria({
    ...auditoria,
    repositorio: new RepositorioAuditoriaPg(db),
    reloj,
    nuevoId: uuidV7,
  });
  const notificaciones = crearServicioNotificaciones({
    repositorio: new RepositorioNotificacionesPg(db),
    detalleVisible: documentos.detalle,
  });
  const tramitacion = crearServicioTramitacion({
    ...auditoria,
    documentos: repositorioDocumentos,
    tramitacion: repositorioTramitacion,
    motivos: repositorioConfiguracion,
    detalleVisible: documentos.detalle,
    reloj,
    feriadosActivos,
    plazoOficinaDias,
    nuevoId: uuidV7,
  });
  const flujos = crearServicioFlujos({
    ...auditoria,
    repositorio: new RepositorioFlujosPg(db),
    tipos: repositorioTipos,
    reloj,
    nuevoId: uuidV7,
  });
  const extraccion = crearServicioExtraccion({
    ...auditoria,
    reglas: new RepositorioReglasPg(db),
    tipos: repositorioTipos,
    terceros: new RepositorioCatalogosPg(db),
    extractor: new ExtractorPdfUnpdf(),
    firmador,
    reloj: reloj,
    advertenciasDePdf: (sha256, usuarioId) => documentos.advertenciasDePdf(sha256, usuarioId),
    pdfMaxMb: async () => Number((await configuracion.parametroPorClave('pdf_max_mb')).valor),
    nuevoId: uuidV7,
  });
  const app = crearApp({
    limites,
    flujos,
    tramitacion,
    seguimiento,
    consulta,
    sig,
    expedientes,
    integridad,
    procesos,
    notificaciones,
    verificadorBd: new VerificadorBaseDatosPg(db),
    auth,
    perfiles: new RepositorioUsuariosDrizzle(db),
    permisos: new RepositorioPermisosPg(db),
    catalogos: crearServicioCatalogos({
      ...auditoria,
      repositorio: new RepositorioCatalogosPg(db),
      nuevoId: uuidV7,
    }),
    configuracion,
    tipos: crearServicioTipos({
      ...auditoria,
      repositorio: repositorioTipos,
      nuevoId: uuidV7,
    }),
    extraccion,
    documentos,
    repositorioTipos,
    usuarios: crearServicioUsuarios({
      ...auditoria,
      usuarios: new RepositorioAdministracionUsuariosPg(db),
      seguridad: repositorioSeguridad,
      credenciales: credencialesBetterAuth,
      permisos: new RepositorioPermisosPg(db),
      acceso: { usuarios: new RepositorioUsuariosDrizzle(db), parametros: parametros },
      reloj,
      nuevoId: uuidV7,
      alDesactivar: (tx, usuarioId, actor) =>
        tramitacion.liberarDeUsuario(tx, usuarioId, actor.usuarioId, actor.contexto),
    }),
    seguridad: crearServicioSeguridad({
      ...auditoria,
      repositorio: repositorioSeguridad,
      nuevoId: uuidV7,
    }),
    auditoria,
    origenesConfiables: [ORIGEN],
    confiarEnProxy,
  });
  return {
    app,
    auth,
    plazos,
    integridad,
    procesos,
    recalculosPedidos,
    cerrar: () => db.$client.end(),
  };
}

/** Correo único: las pruebas de un archivo comparten la base del worker. */
export const correoNuevo = () => `ana.${randomUUID()}@sgd.test`;

/** Crea `user` y `account` con Better Auth y, si se pide, el perfil `usuario`. */
export async function crearCuenta(
  auth: Auth,
  urlApp: string,
  {
    email,
    password = CONTRASENA,
    perfil = true,
    activo = true,
  }: { email: string; password?: string; perfil?: boolean; activo?: boolean },
): Promise<string> {
  const contexto = await auth.$context;
  const user = await contexto.internalAdapter.createUser(
    { email, name: 'Ana Pérez' },
    { method: 'admin' },
  );
  await contexto.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: await contexto.password.hash(password),
  });
  if (perfil) {
    await consultar(
      urlApp,
      `INSERT INTO usuario (id, nombre_completo, activo) VALUES ('${user.id}', 'Ana Pérez', ${activo})`,
    );
  }
  return user.id;
}

export function iniciarSesion(
  app: { request: (ruta: string, init: RequestInit) => Response | Promise<Response> },
  email: unknown,
  password: unknown,
  extra: Record<string, unknown> = {},
) {
  return app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGEN },
    body: JSON.stringify({ email, password, ...extra }),
  });
}

/** Las cookies de `Set-Cookie` como cabecera `Cookie`. */
export function cookieDe(respuesta: Response): string {
  return respuesta.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

export async function sesionesDe(urlApp: string, usuarioId: string): Promise<number> {
  const filas = await consultar(
    urlApp,
    `SELECT count(*)::int AS n FROM session WHERE user_id = '${usuarioId}'`,
  );
  return filas[0]!.n as number;
}

export async function estadoDe(urlApp: string, usuarioId: string) {
  const filas = await consultar(
    urlApp,
    `SELECT intentos_fallidos, bloqueado_hasta FROM usuario WHERE id = '${usuarioId}'`,
  );
  return filas[0] as { intentos_fallidos: number; bloqueado_hasta: Date | null };
}

/** Estado, cuerpo sin `traceId` y cabeceras que importan: lo que distingue una respuesta de otra. */
export async function huella(respuesta: Response) {
  const cuerpo = (await respuesta.json()) as { error?: { traceId?: string } };
  if (cuerpo.error) delete cuerpo.error.traceId;
  return {
    estado: respuesta.status,
    cuerpo,
    cookies: respuesta.headers.getSetCookie(),
    tipo: respuesta.headers.get('Content-Type'),
  };
}
