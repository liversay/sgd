import { versionesPg } from './infraestructura/db/versiones-pg.js';
import { crearMonitorProcesos } from './aplicacion/procesos.js';
import { crearRegistroJson } from './infraestructura/registro-json.js';
import { crearServicioNotificaciones } from './aplicacion/notificaciones/servicio-notificaciones.js';
import { crearServicioPlazos } from './aplicacion/tramitacion/servicio-plazos.js';
import { crearServicioAuditoria } from './aplicacion/auditoria/servicio-auditoria.js';
import { RepositorioAuditoriaPg } from './infraestructura/db/auditoria-pg.js';
import { crearServicioExpedientes } from './aplicacion/expedientes/servicio-expedientes.js';
import { RepositorioExpedientesPg } from './infraestructura/db/expedientes-pg.js';
import { crearServicioSig } from './aplicacion/sig/servicio-sig.js';
import { RepositorioSigPg } from './infraestructura/db/sig-pg.js';
import { crearServicioConsulta } from './aplicacion/tramitacion/servicio-consulta.js';
import { crearServicioSeguimiento } from './aplicacion/tramitacion/servicio-seguimiento.js';
import { RepositorioNotificacionesPg } from './infraestructura/db/notificaciones-pg.js';
import { crearServicioTramitacion } from './aplicacion/tramitacion/servicio-tramitacion.js';
import { crearAvisoDeEtapa } from './aplicacion/tramitacion/avisos.js';
import { RepositorioTramitacionPg } from './infraestructura/db/tramitacion-pg.js';
import { crearServicioFlujos } from './aplicacion/flujos/servicio-flujos.js';
import { RepositorioFlujosPg } from './infraestructura/db/flujos-pg.js';
import { crearServicioDocumentos } from './aplicacion/documentos/servicio-documentos.js';
import { RepositorioDocumentosPg } from './infraestructura/db/documentos-pg.js';
import { crearServicioExtraccion } from './aplicacion/extraccion/servicio-extraccion.js';
import { RepositorioReglasPg } from './infraestructura/db/reglas-extraccion-pg.js';
import { ExtractorPdfUnpdf } from './infraestructura/pdf/extractor-unpdf.js';
import { FirmadorHmac, secretoDeFirma } from './infraestructura/pdf/firmador-hmac.js';
import { serve } from '@hono/node-server';
import { crearAuth } from './infraestructura/auth/crear-auth.js';
import { RepositorioUsuariosDrizzle } from './infraestructura/auth/repositorio-usuarios.js';
import { leerConfig } from './infraestructura/config.js';
import { crearServicioUsuarios } from './aplicacion/usuarios/servicio-usuarios.js';
import { RepositorioAdministracionUsuariosPg } from './infraestructura/db/usuarios-admin-pg.js';
import { credencialesBetterAuth } from './infraestructura/auth/credenciales.js';
import { crearServicioTipos } from './aplicacion/tipos/servicio-tipos.js';
import { crearServicioConfiguracion } from './aplicacion/configuracion/servicio-configuracion.js';
import { ParametrosPg, RepositorioConfiguracionPg } from './infraestructura/db/configuracion-pg.js';
import { crearServicioCatalogos } from './aplicacion/catalogos/servicio-catalogos.js';
import { RepositorioTiposPg } from './infraestructura/db/tipos-pg.js';
import { RepositorioCatalogosPg } from './infraestructura/db/catalogos-pg.js';
import { crearServicioSeguridad } from './aplicacion/seguridad/servicio-seguridad.js';
import { RepositorioSeguridadPg } from './infraestructura/db/seguridad-pg.js';
import { uuidV7 } from './infraestructura/id/uuid-v7.js';
import { RepositorioPermisosPg } from './infraestructura/db/permisos-pg.js';
import { crearBitacoraPg } from './infraestructura/db/bitacora-pg.js';
import { crearConexion } from './infraestructura/db/conexion.js';
import { crearUnidadDeTrabajo } from './infraestructura/db/unidad-de-trabajo.js';
import { VerificadorBaseDatosPg } from './infraestructura/db/verificador-base-datos-pg.js';
import { RelojSistema } from './infraestructura/reloj-sistema.js';
import { crearApp } from './presentacion/app.js';

try {
  const {
    puerto,
    databaseUrl,
    dirEstaticos,
    auth: configAuth,
    confiarEnProxy,
  } = leerConfig(process.env);
  const conexion = crearConexion(databaseUrl);
  const verificadorBd = new VerificadorBaseDatosPg(conexion);
  const reloj = new RelojSistema();
  // docs/13 fase 4: estado y log estructurado de los procesos automáticos.
  const procesos = crearMonitorProcesos({ reloj, nuevoId: uuidV7, escribir: crearRegistroJson() });
  procesos.registrar('plazos', 15 * 60_000);
  procesos.registrar('sello', 60_000);
  const correrPlazos = (motivo?: Parameters<typeof plazos.ejecutar>[0]) =>
    void procesos.ejecutar(
      'plazos',
      () => plazos.ejecutar(motivo),
      (r) => (r.ejecutado ? { motivo: motivo ?? 'periodico', ...r } : null),
    );
  const auditoria = {
    unidadDeTrabajo: crearUnidadDeTrabajo(conexion.$client),
    bitacora: crearBitacoraPg(reloj),
    // docs/05 §1: los servicios que editan comprueban `If-Match` con la fila bloqueada.
    versiones: versionesPg,
  };
  // Hasta #29 los parámetros de BR-90 son los valores por defecto.
  const auth = crearAuth({
    db: conexion,
    parametros: new ParametrosPg(conexion),
    reloj,
    ...auditoria,
    config: configAuth,
  });
  const repositorioSeguridad = new RepositorioSeguridadPg(conexion);
  const configuracion = crearServicioConfiguracion({
    ...auditoria,
    repositorio: new RepositorioConfiguracionPg(conexion),
    nuevoId: uuidV7,
    // BR-46, BR-90: un cambio de feriados o de plazo recalcula los documentos en curso.
    alCambiarPlazos: (motivo) => correrPlazos(motivo),
  });
  const repositorioTipos = new RepositorioTiposPg(conexion);
  const repositorioTramitacion = new RepositorioTramitacionPg(conexion);
  const repositorioConfiguracion = new RepositorioConfiguracionPg(conexion);
  const repositorioDocumentos = new RepositorioDocumentosPg(conexion);
  const firmador = new FirmadorHmac(secretoDeFirma(process.env, configAuth.secreto));
  const documentos = crearServicioDocumentos({
    ...auditoria,
    documentos: repositorioDocumentos,
    avisarEtapaTx: crearAvisoDeEtapa(repositorioTramitacion, uuidV7),
    tipos: repositorioTipos,
    terceros: new RepositorioCatalogosPg(conexion),
    firmador,
    reglas: new RepositorioReglasPg(conexion),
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
  const seguimiento = crearServicioSeguimiento({
    documentos,
    tramitacion: repositorioTramitacion,
    reloj,
    feriadosActivos,
    plazoOficinaDias,
    porcentajeAviso,
  });
  const repositorioExpedientes = new RepositorioExpedientesPg(conexion);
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
  const sig = crearServicioSig({
    ...auditoria,
    sig: new RepositorioSigPg(conexion),
    detalleVisible: documentos.detalle,
    reloj,
    feriadosActivos,
    metaATiempo: async () =>
      Number((await configuracion.parametroPorClave('sig_meta_a_tiempo')).valor),
  });
  const integridad = crearServicioAuditoria({
    ...auditoria,
    repositorio: new RepositorioAuditoriaPg(conexion),
    reloj,
    nuevoId: uuidV7,
  });
  const notificaciones = crearServicioNotificaciones({
    repositorio: new RepositorioNotificacionesPg(conexion),
    detalleVisible: documentos.detalle,
  });
  const flujos = crearServicioFlujos({
    ...auditoria,
    repositorio: new RepositorioFlujosPg(conexion),
    tipos: repositorioTipos,
    reloj,
    nuevoId: uuidV7,
  });
  const extraccion = crearServicioExtraccion({
    ...auditoria,
    reglas: new RepositorioReglasPg(conexion),
    tipos: repositorioTipos,
    terceros: new RepositorioCatalogosPg(conexion),
    extractor: new ExtractorPdfUnpdf(),
    firmador,
    reloj: reloj,
    advertenciasDePdf: (sha256, usuarioId) => documentos.advertenciasDePdf(sha256, usuarioId),
    pdfMaxMb: async () => Number((await configuracion.parametroPorClave('pdf_max_mb')).valor),
    nuevoId: uuidV7,
  });
  const app = crearApp({
    procesos,
    flujos,
    tramitacion,
    seguimiento,
    consulta,
    sig,
    expedientes,
    integridad,
    notificaciones,
    verificadorBd,
    auth,
    perfiles: new RepositorioUsuariosDrizzle(conexion),
    permisos: new RepositorioPermisosPg(conexion),
    catalogos: crearServicioCatalogos({
      ...auditoria,
      repositorio: new RepositorioCatalogosPg(conexion),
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
      usuarios: new RepositorioAdministracionUsuariosPg(conexion),
      seguridad: repositorioSeguridad,
      credenciales: credencialesBetterAuth,
      permisos: new RepositorioPermisosPg(conexion),
      acceso: {
        usuarios: new RepositorioUsuariosDrizzle(conexion),
        parametros: new ParametrosPg(conexion),
      },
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
    origenesConfiables: configAuth.origenesConfiables,
    confiarEnProxy,
    dirEstaticos,
  });
  // No se atienden peticiones si al arrancar no hay base de datos.
  await verificadorBd.verificar().catch(async (error: unknown) => {
    await conexion.$client.end();
    throw error;
  });
  // docs/07 §8.4: el job de plazos corre cada `job_plazos_minutos` y una vez al arrancar.
  const minutos = Number((await configuracion.parametroPorClave('job_plazos_minutos')).valor);
  procesos.registrar('plazos', minutos * 60_000);
  const temporizador = setInterval(() => correrPlazos(), minutos * 60_000);
  temporizador.unref();
  correrPlazos();
  // BR-75: cada minuto se mira si ya son las 23:59 de Panamá y falta el sello del día.
  const sellador = setInterval(
    () =>
      void procesos.ejecutar(
        'sello',
        () => integridad.sellarSiCorresponde(),
        (sello) => (sello ? { selloId: sello.id, ultimoBitacoraId: sello.ultimoBitacoraId } : null),
      ),
    60_000,
  );
  sellador.unref();
  const servidor = serve({ fetch: app.fetch, port: puerto }, ({ port }) =>
    console.log(`API escuchando en el puerto ${port}.`),
  );

  // En el contenedor, node es el PID 1: sin manejador ignora la señal y Docker lo mata a los 10 s.
  const detener = () => {
    clearInterval(temporizador);
    clearInterval(sellador);
    servidor.close(() => {
      void conexion.$client.end().then(() => console.log('API detenida.'));
    });
    // `close` espera a las peticiones en curso; un cliente que no termina la suya no la retiene.
    setTimeout(() => {
      if ('closeAllConnections' in servidor) servidor.closeAllConnections();
    }, 5000).unref();
  };
  process.once('SIGTERM', detener);
  process.once('SIGINT', detener);
} catch (error) {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
}
