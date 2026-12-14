/**
 * Datos de prueba para una instalación LOCAL: da al administrador todos los permisos y crea
 * oficinas, usuarios, tipos con flujo, terceros y documentos en distintos estados, usando la API.
 * Solo el reparto de fechas hacia atrás se hace con SQL (la API siempre registra «ahora»).
 *
 *   node --env-file=.env scripts/datos-demo.mjs
 *
 * Se ejecuta una vez sobre una base recién creada.
 */
/* global process, URL, fetch, console */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const BASE = process.env.SGD_URL ?? 'http://localhost:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) {
  throw new Error('Este script solo se ejecuta contra una instalación local.');
}
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Faltan ADMIN_EMAIL y ADMIN_PASSWORD.');

// Aleatorio pero repetible: la misma base de datos de prueba en cada ejecución.
let semilla = 2026;
const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647;
const uno = (lista) => lista[Math.floor(azar() * lista.length)];
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));

async function sesion(email, password) {
  let galleta = '';
  // `version`: el `actualizadoEn` del registro que se edita; los PATCH y PUT lo exigen (If-Match).
  const llamar = async (metodo, ruta, cuerpo, version) => {
    const r = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: {
        Origin: BASE,
        ...(galleta && { Cookie: galleta }),
        ...(cuerpo !== undefined && { 'Content-Type': 'application/json' }),
        ...(version && { 'If-Match': `W/"${new Date(version).getTime()}"` }),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const nuevas = r.headers.getSetCookie().map((c) => c.split(';')[0]);
    if (nuevas.length) galleta = nuevas.join('; ');
    const texto = await r.text();
    if (!r.ok) throw new Error(`${metodo} ${ruta} → ${r.status} ${texto.slice(0, 300)}`);
    return texto ? JSON.parse(texto) : undefined;
  };
  await llamar('POST', '/api/auth/sign-in/email', { email, password });
  return async (metodo, ruta, cuerpo, version) =>
    (await llamar(metodo, `/api/v1${ruta}`, cuerpo, version))?.datos;
}

const admin = await sesion(ADMIN_EMAIL, ADMIN_PASSWORD);
const yo = await admin('GET', '/sesion');

// 1. Todos los permisos para el administrador.
const { combinaciones } = await admin('GET', '/permisos/catalogo');
const todos = combinaciones.flatMap((c) =>
  c.acciones.flatMap((accion) => {
    const base = { modulo: c.modulo, accion, alcanceOficina: 'TODAS' };
    return c.alcances.includes('todos')
      ? [base]
      : (c.categorias ?? ['ADMINISTRATIVO', 'VALOR']).map((categoria) => ({ ...base, categoria }));
  }),
);
const rolesPrevios = await admin('GET', '/roles');
const versionDeRol = async (id) =>
  (await admin('GET', '/roles')).find((r) => r.id === id).actualizadoEn;
const versionDeUsuario = async (id) => (await admin('GET', `/usuarios/${id}`)).actualizadoEn;
async function rol(codigo, nombre, permisos) {
  const existente = rolesPrevios.find((r) => r.codigo === codigo);
  const r = existente ?? (await admin('POST', '/roles', { codigo, nombre }));
  await admin('PUT', `/roles/${r.id}/permisos`, { permisos }, await versionDeRol(r.id));
  return r.id;
}
const rolTotal = await rol('ADMIN_TOTAL', 'Administrador con todos los permisos', todos);
await admin(
  'PUT',
  `/usuarios/${yo.id}/roles`,
  { rolIds: [...new Set([...yo.roles.map((r) => r.id), rolTotal])] },
  await versionDeUsuario(yo.id),
);
console.log(`Administrador: ${todos.length} permisos.`);

if ((await admin('GET', '/areas')).length > 0) {
  console.log('Ya hay oficinas: se asume que los datos de prueba existen. No se crea nada más.');
  process.exit(0);
}

const permisosDe = (pares) =>
  pares.map(([modulo, accion]) => ({ modulo, accion, alcanceOficina: 'TODAS' }));
const rolAprobador = await rol(
  'APROBADOR',
  'Aprobador',
  permisosDe([
    ['TRAMITACION', 'VER'],
    ['TRAMITACION', 'APROBAR'],
    ['TRAMITACION', 'RECHAZAR'],
    ['TRAMITACION', 'DEVOLVER'],
    ['SEGUIMIENTO', 'VER'],
    ['EXPEDIENTES', 'VER'],
    ['SIG', 'VER'],
  ]),
);
const rolRegistrador = await rol(
  'REGISTRADOR',
  'Registrador',
  permisosDe([
    ['REGISTRO', 'VER'],
    ['REGISTRO', 'CREAR'],
    ['REGISTRO', 'EDITAR'],
    ['TRAMITACION', 'VER'],
    ['TRAMITACION', 'REENVIAR'],
    ['SEGUIMIENTO', 'VER'],
  ]),
);
await rol('CONSULTOR', 'Consultor', permisosDe([['SEGUIMIENTO', 'VER']]));
await rol(
  'AUDITOR',
  'Auditor',
  permisosDe([
    ['AUDITORIA', 'VER'],
    ['AUDITORIA', 'VERIFICAR'],
    ['AUDITORIA', 'EXPORTAR'],
  ]),
);

// 2. Oficinas y usuarios.
const oficinas = {};
for (const [codigo, nombre] of [
  ['DIR', 'Dirección General'],
  ['LEG', 'Asesoría Legal'],
  ['FIN', 'Finanzas'],
  ['COM', 'Compras'],
  ['RRHH', 'Recursos Humanos'],
  ['ARC', 'Archivo'],
]) {
  oficinas[codigo] = (await admin('POST', '/areas', { codigo, nombre, jefeUsuarioId: yo.id })).id;
}

const claves = [];
async function usuario(correo, nombreCompleto, cargo, oficina, rolIds) {
  const r = await admin('POST', '/usuarios', {
    correo,
    nombreCompleto,
    cargo,
    areaId: oficinas[oficina],
    rolIds,
  });
  return { id: r.usuario.id, correo, temporal: r.contrasenaTemporal };
}
async function activar(u) {
  const clave = `Demo-${randomBytes(9).toString('base64url')}`;
  const s = await sesion(u.correo, u.temporal);
  await s('POST', '/sesion/contrasena', { actual: u.temporal, nueva: clave });
  claves.push(`${u.correo}  ${clave}`);
  return sesion(u.correo, clave);
}
const reg = await usuario('registro@sgd.local', 'Rosa Quintero', 'Registradora', 'COM', [
  rolRegistrador,
]);
const apr = await usuario('aprobador@sgd.local', 'Tomás Herrera', 'Jefe de revisión', 'LEG', [
  rolAprobador,
]);
for (const [correo, nombre, cargo, oficina] of [
  ['marta.rios@sgd.local', 'Marta Ríos', 'Abogada', 'LEG'],
  ['luis.gomez@sgd.local', 'Luis Gómez', 'Analista financiero', 'FIN'],
  ['carla.mendez@sgd.local', 'Carla Méndez', 'Analista de compras', 'COM'],
  ['jorge.duarte@sgd.local', 'Jorge Duarte', 'Especialista de personal', 'RRHH'],
  ['ines.vargas@sgd.local', 'Inés Vargas', 'Archivista', 'ARC'],
  ['pablo.cedeno@sgd.local', 'Pablo Cedeño', 'Asesor', 'DIR'],
]) {
  await usuario(correo, nombre, cargo, oficina, [rolAprobador]);
}

// 3. Terceros, motivos y feriados.
const terceros = [];
for (const [identificacion, razonSocial] of [
  ['155-100-2020', 'Papelería del Istmo, S.A.'],
  ['155-200-2019', 'Tecnología Canal, S.A.'],
  ['155-300-2021', 'Servicios de Limpieza Balboa'],
  ['155-400-2018', 'Constructora Ancón'],
  ['155-500-2022', 'Transporte Chagres'],
  ['155-600-2017', 'Imprenta La Prensa del Pacífico'],
  ['155-700-2023', 'Seguridad Corozal, S.A.'],
  ['155-800-2016', 'Muebles Gatún'],
  ['155-900-2020', 'Consultores Darién'],
  ['155-950-2021', 'Distribuidora Veraguas'],
  ['155-960-2022', 'Energía Bayano'],
  ['155-970-2019', 'Catering Taboga'],
]) {
  terceros.push(
    (await admin('POST', '/terceros', { tipoIdentificacion: 'RUC', identificacion, razonSocial }))
      .id,
  );
}
const motivos = { RECHAZO: [], DEVOLUCION: [], ANULACION: [] };
for (const [tipo, codigo, descripcion] of [
  ['DEVOLUCION', 'FALTA_ANEXO', 'Falta un anexo'],
  ['DEVOLUCION', 'DATOS_ERRONEOS', 'Los datos tienen errores'],
  ['DEVOLUCION', 'SIN_FIRMA', 'Falta una firma'],
  ['RECHAZO', 'SIN_PRESUPUESTO', 'No hay presupuesto'],
  ['RECHAZO', 'NO_PROCEDE', 'La solicitud no procede'],
  ['ANULACION', 'DUPLICADO', 'Documento duplicado'],
  ['ANULACION', 'ERROR_REGISTRO', 'Error al registrar'],
]) {
  motivos[tipo].push((await admin('POST', '/motivos', { tipo, codigo, descripcion })).id);
}
for (const [fecha, descripcion] of [
  ['2026-11-03', 'Separación de Panamá de Colombia'],
  ['2026-11-28', 'Independencia de Panamá de España'],
  ['2026-12-08', 'Día de las Madres'],
  ['2027-01-01', 'Año Nuevo'],
]) {
  await admin('POST', '/feriados', { fecha, descripcion });
}

// 4. Tipos, subtipos, campos y flujos.
const tipos = [];
async function tipo(categoria, codigo, nombre, ruta, extra = {}) {
  const t = await admin('POST', '/tipos-documento', {
    categoria,
    codigo,
    nombre,
    confidencialPorDefecto: false,
    ...(extra.claseValor && { claseValor: extra.claseValor }),
  });
  const subtipos = [];
  for (const [c, n] of extra.subtipos ?? []) {
    subtipos.push(
      (await admin('POST', `/tipos-documento/${t.id}/subtipos`, { codigo: c, nombre: n })).id,
    );
  }
  await admin('POST', `/tipos-documento/${t.id}/campos`, {
    clave: 'prioridad',
    etiqueta: 'Prioridad',
    tipoDato: 'lista',
    obligatorio: false,
    opciones: [
      { valor: 'alta', etiqueta: 'Alta' },
      { valor: 'normal', etiqueta: 'Normal' },
    ],
  });
  const nombres = ['Revisión', 'Aprobación', 'Autorización'];
  await admin('POST', `/tipos-documento/${t.id}/flujos`, {
    etapas: ruta.map((oficina, i) => ({
      orden: i + 1,
      nombre: `${nombres[i]} en ${oficina}`,
      areaId: oficinas[oficina],
      // El administrador y el aprobador se alternan: nadie aprueba dos etapas seguidas (BR-37).
      rolId: i % 2 === 0 ? rolTotal : rolAprobador,
      requiereComentario: false,
      camposRequeridos: [],
      esAdicional: false,
    })),
    umbrales: [],
  });
  tipos.push({ id: t.id, categoria, codigo, ruta, subtipos, clase: extra.claseValor });
}
await tipo('ADMINISTRATIVO', 'MEMO', 'Memorando', ['LEG', 'DIR']);
await tipo('ADMINISTRATIVO', 'OFICIO', 'Oficio', ['DIR', 'LEG', 'ARC']);
await tipo('ADMINISTRATIVO', 'INFORME', 'Informe', ['FIN', 'DIR']);
await tipo('ADMINISTRATIVO', 'SOLICITUD', 'Solicitud interna', ['RRHH', 'FIN']);
await tipo('VALOR', 'OC', 'Orden de compra', ['COM', 'FIN', 'DIR'], {
  claseValor: 'ORDEN_COMPRA',
  subtipos: [
    ['BIENES', 'Bienes'],
    ['SERVICIOS', 'Servicios'],
  ],
});
await tipo('VALOR', 'CONTRATO', 'Contrato', ['LEG', 'DIR'], {
  claseValor: 'CONTRATO',
  subtipos: [
    ['SUMINISTRO', 'Suministro'],
    ['ARRENDAMIENTO', 'Arrendamiento'],
  ],
});
await tipo('VALOR', 'COBRO', 'Cuenta por cobrar', ['FIN', 'DIR'], {
  claseValor: 'COBRO',
  subtipos: [
    ['FACTURA', 'Factura'],
    ['NOTA', 'Nota de cobro'],
  ],
});

// 5. Documentos y su recorrido.
const registrador = await activar(reg);
const aprobador = await activar(apr);
const actores = { admin: { s: admin, id: yo.id }, apr: { s: aprobador, id: apr.id } };
const oficinaDe = {};
async function mover(id, oficina) {
  if (oficinaDe[id] === oficina) return;
  await admin(
    'PATCH',
    `/usuarios/${id}`,
    { areaId: oficinas[oficina] },
    await versionDeUsuario(id),
  );
  oficinaDe[id] = oficina;
}

const asuntos = [
  'Solicitud de revisión de contrato',
  'Informe trimestral de compras',
  'Autorización de viáticos',
  'Respuesta a consulta ciudadana',
  'Plan de capacitación anual',
  'Inventario de equipos',
  'Actualización del manual de procedimientos',
  'Convocatoria a comité directivo',
  'Reporte de mantenimiento de la flota',
  'Solicitud de vacaciones colectivas',
];
const documentos = [];
for (let i = 0; i < 110; i++) {
  const t = uno(tipos);
  const valor = t.categoria === 'VALOR';
  const segmento = valor ? 'valor' : 'administrativos';
  const autor = valor || azar() < 0.4 ? registrador : admin;
  await mover(yo.id, autor === admin ? 'DIR' : (oficinaDe[yo.id] ?? 'DIR'));
  const vence = new Date(Date.UTC(2026, 11, 13 + entre(-40, 100))).toISOString().slice(0, 10);
  const doc = await autor('POST', `/documentos/${segmento}`, {
    tipoDocumentoId: t.id,
    descripcion: `Documento de prueba n.º ${i + 1}. ${uno(asuntos)}.`,
    datosExtra: { prioridad: uno(['alta', 'normal', 'normal']) },
    confidencial: azar() < 0.05,
    ...(valor
      ? {
          subtipoDocumentoId: uno(t.subtipos),
          terceroId: uno(terceros),
          monto: (entre(150, 48000) + azar()).toFixed(2),
          ...(t.clase !== 'ORDEN_COMPRA' && { fechaVencimiento: vence }),
        }
      : {
          remitente: uno(['Dirección General', 'Municipio de Panamá', 'Contraloría', 'Compras']),
          destinatario: uno(['Asesoría Legal', 'Finanzas', 'Recursos Humanos', 'Archivo']),
          asunto: uno(asuntos),
        }),
  });
  const info = { id: doc.id ?? doc.documento.id, segmento, autor, t, final: null };
  documentos.push(info);

  // Destino del documento: cuántas etapas avanza y en qué termina.
  const suerte = azar();
  const meta =
    suerte < 0.42
      ? 'finalizar'
      : suerte < 0.72
        ? 'en-tramite'
        : suerte < 0.82
          ? 'devolver'
          : suerte < 0.9
            ? 'rechazar'
            : suerte < 0.95
              ? 'anular'
              : 'archivar';
  const pasos =
    meta === 'finalizar' || meta === 'archivar' ? t.ruta.length : entre(0, t.ruta.length - 1);
  const actuar = async (indice, accion, cuerpo = {}) => {
    const quien = indice % 2 === 0 ? actores.admin : actores.apr;
    await mover(quien.id, t.ruta[indice]);
    return quien.s('POST', `/documentos/${segmento}/${info.id}/acciones/${accion}`, cuerpo);
  };
  for (let p = 0; p < pasos; p++)
    await actuar(p, 'aprobar', { comentario: 'Conforme con el trámite realizado' });
  if (meta === 'devolver') {
    await actuar(pasos, 'devolver', {
      motivoId: uno(motivos.DEVOLUCION),
      comentario: 'Revisar el documento y volver a enviarlo',
      etapaDestinoId: null,
    });
  } else if (meta === 'rechazar') {
    await actuar(pasos, 'rechazar', {
      motivoId: uno(motivos.RECHAZO),
      comentario: 'No se puede atender esta solicitud',
    });
  } else if (meta === 'anular') {
    await admin('POST', `/documentos/${segmento}/${info.id}/acciones/anular`, {
      motivoId: uno(motivos.ANULACION),
      comentario: 'Se anula el registro por error de captura',
    });
  } else if (meta === 'archivar') {
    await admin('POST', `/documentos/${segmento}/${info.id}/acciones/archivar`, {
      comentario: 'Se archiva el documento finalizado',
    });
  }
  info.final = meta;
}
console.log(`${documentos.length} documentos.`);

// 6. Expedientes.
const titulos = [
  'Adquisición de equipos 2026',
  'Contratación de limpieza',
  'Plan anual de capacitación',
  'Consulta ciudadana sobre permisos',
  'Remodelación del archivo central',
  'Auditoría interna del tercer trimestre',
  'Renovación de flota',
  'Convenio con el municipio',
  'Presupuesto 2027',
  'Expediente de personal nuevo',
];
await mover(yo.id, 'LEG');
for (const titulo of titulos) {
  const e = await admin('POST', '/expedientes', {
    titulo,
    descripcion: `Agrupa los documentos de «${titulo}».`,
  });
  const elegidos = new Set();
  for (let k = 0, n = entre(2, 6); k < n; k++) elegidos.add(uno(documentos).id);
  let primero = true;
  for (const documentoId of elegidos) {
    await admin('POST', `/expedientes/${e.id}/documentos`, {
      documentoId,
      relacion: primero ? 'PRINCIPAL' : uno(['ANEXO', 'RESPUESTA', 'REFERENCIA']),
    });
    primero = false;
  }
}
await mover(yo.id, 'LEG');
await mover(apr.id, 'LEG');

// 7. Repartir las fechas en los últimos meses, para que plazos e indicadores tengan historia.
const sql = documentos
  .map((d) => {
    const dias = d.final === 'en-tramite' || d.final === 'devolver' ? entre(1, 75) : entre(15, 170);
    // Cada movimiento queda un poco después del anterior, sin pasar de hoy.
    const paso = (dias * 0.6 * azar() + 0.5).toFixed(2);
    return `
UPDATE documento SET creado_en = creado_en - interval '${dias} days' WHERE id = '${d.id}';
WITH m AS (SELECT id, row_number() OVER (ORDER BY id) AS n, count(*) OVER () AS total
           FROM movimiento WHERE documento_id = '${d.id}')
UPDATE movimiento x SET
  ocurrido_en = x.ocurrido_en - interval '${dias} days' + (m.n - 1) * (${paso}::numeric / m.total) * interval '1 day',
  duracion_oficina_seg = CASE WHEN x.duracion_oficina_seg IS NULL THEN NULL
    ELSE ((${paso}::numeric / m.total) * 86400)::int + 3600 END,
  vencido = (${dias} > 45 AND m.n % 2 = 0)
FROM m WHERE x.id = m.id;
UPDATE documento SET
  oficina_ingreso_en = (SELECT max(ocurrido_en) FROM movimiento WHERE documento_id = '${d.id}'),
  oficina_vence_en = (SELECT max(ocurrido_en) FROM movimiento WHERE documento_id = '${d.id}') + interval '42 days',
  semaforo = 'EN_TIEMPO'
WHERE id = '${d.id}' AND oficina_ingreso_en IS NOT NULL;`;
  })
  .join('\n');
execFileSync(
  'docker',
  [
    'compose',
    'exec',
    '-T',
    'db',
    'sh',
    '-c',
    'psql -q -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-sgd}"',
  ],
  {
    input: `BEGIN;${sql}\nCOMMIT;`,
    stdio: ['pipe', 'inherit', 'inherit'],
  },
);
// Al arrancar, el job de plazos recalcula los semáforos con las fechas nuevas.
execFileSync('docker', ['compose', 'restart', 'api'], { stdio: 'inherit' });

const salida = process.env.SGD_CLAVES ?? 'datos-demo-claves.txt';
writeFileSync(salida, `${claves.join('\n')}\n`, { mode: 0o600 });
console.log(`Listo. Contraseñas de los usuarios de prueba en ${salida}.`);
