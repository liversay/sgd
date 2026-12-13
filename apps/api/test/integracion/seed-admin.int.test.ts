import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sembrarAdministrador } from '../../src/infraestructura/auth/seed-admin.js';
import { crearBitacoraPg } from '../../src/infraestructura/db/bitacora-pg.js';
import { crearPool } from '../../src/infraestructura/db/conexion.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/db/unidad-de-trabajo.js';
import { RelojSistema } from '../../src/infraestructura/reloj-sistema.js';
import { cookieDe, correoNuevo, iniciarSesion, prepararApi } from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

const CONTRASENA_ADMIN = 'contraseña-del-administrador';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let pool: ReturnType<typeof crearPool>;
let deps: Parameters<typeof sembrarAdministrador>[0];

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  // El seed corre con la credencial del dueño (docs/06 §8.7).
  pool = crearPool(base.urlOwner);
  deps = {
    unidadDeTrabajo: crearUnidadDeTrabajo(pool),
    bitacora: crearBitacoraPg(new RelojSistema()),
  };
});

afterAll(async () => {
  await api?.cerrar();
  await pool?.end();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const datos = (cambios: Partial<{ email: string; nombre: string; password: string }> = {}) => ({
  email: correoNuevo(),
  nombre: 'Administradora Inicial',
  password: CONTRASENA_ADMIN,
  ...cambios,
});

async function filas() {
  const [fila] = await consultar(
    base.urlOwner,
    `SELECT (SELECT count(*) FROM "user")::int AS users,
            (SELECT count(*) FROM account)::int AS accounts,
            (SELECT count(*) FROM usuario)::int AS usuarios,
            (SELECT count(*) FROM bitacora)::int AS eventos`,
  );
  return fila;
}

const cuentaDe = (email: string) =>
  consultar(
    base.urlOwner,
    `SELECT u.name, u.email, a.provider_id, a.account_id = u.id::text AS misma_cuenta, a.password,
            p.nombre_completo, p.activo, p.area_id, p.intentos_fallidos
     FROM "user" u JOIN account a ON a.user_id = u.id JOIN usuario p ON p.id = u.id
     WHERE u.email = '${email}'`,
  );

/** Ejecuta `accion` con un trigger que hace fallar la última inserción del seed (`usuario`). */
async function conPerfilQueFalla(accion: () => Promise<unknown>) {
  await consultar(
    base.urlOwner,
    `CREATE FUNCTION fallar() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'fallo provocado'; END $$`,
    `CREATE TRIGGER fallar BEFORE INSERT ON usuario FOR EACH ROW EXECUTE FUNCTION fallar()`,
  );
  try {
    await accion();
  } finally {
    await consultar(base.urlOwner, 'DROP TRIGGER fallar ON usuario', 'DROP FUNCTION fallar');
  }
}

describe('seed del primer administrador', () => {
  const rolesDe = (email: string) =>
    consultar(
      base.urlOwner,
      `SELECT r.codigo, ur.activo FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
       JOIN "user" u ON u.id = ur.usuario_id WHERE u.email = '${email}'`,
    );
  const quitarTodosLosAdmins = () =>
    consultar(base.urlOwner, `UPDATE usuario_rol SET activo = false`);

  it('BR-63: al crear al administrador le asigna ADMIN y lo registra', async () => {
    const admin = datos();
    await sembrarAdministrador(deps, admin);

    expect(await rolesDe(admin.email)).toEqual([{ codigo: 'ADMIN', activo: true }]);
    const sesion = await api.app.request('/api/v1/roles', {
      headers: { Cookie: cookieDe(await iniciarSesion(api.app, admin.email, CONTRASENA_ADMIN)) },
    });
    expect(sesion.status).toBe(200);
    const [evento] = await consultar(
      base.urlOwner,
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'usuario_rol.asignar' ORDER BY id DESC LIMIT 1`,
    );
    expect(evento).toMatchObject({ usuario_id: null, despues: { codigo: 'ADMIN', activo: true } });
  });

  it('BR-63: si ningún usuario activo puede configurar la seguridad, el arranque devuelve ADMIN al administrador', async () => {
    const admin = datos();
    await sembrarAdministrador(deps, admin);
    await quitarTodosLosAdmins();

    await expect(sembrarAdministrador(deps, admin)).resolves.toBe('rol-restablecido');

    expect(await rolesDe(admin.email)).toEqual([{ codigo: 'ADMIN', activo: true }]);
    await expect(sembrarAdministrador(deps, admin)).resolves.toBe('ya-existe');
  });

  it('BR-63: si queda otro administrador no le vuelve a dar el rol a quien se lo quitó', async () => {
    const primero = datos();
    const segundo = datos();
    await sembrarAdministrador(deps, primero);
    await sembrarAdministrador(deps, segundo);
    await consultar(
      base.urlOwner,
      `UPDATE usuario_rol SET activo = false WHERE usuario_id = (SELECT id FROM "user" WHERE email = '${primero.email}')`,
    );

    await expect(sembrarAdministrador(deps, primero)).resolves.toBe('ya-existe');

    expect(await rolesDe(primero.email)).toEqual([{ codigo: 'ADMIN', activo: false }]);
  });

  it('BR-64: crea user, account con la contraseña cifrada y usuario activo sin oficina', async () => {
    const admin = datos();

    await expect(sembrarAdministrador(deps, admin)).resolves.toBe('creado');

    const [cuenta, ...otras] = await cuentaDe(admin.email);
    expect(otras).toEqual([]);
    expect(cuenta).toMatchObject({
      name: admin.nombre,
      provider_id: 'credential',
      misma_cuenta: true,
      nombre_completo: admin.nombre,
      activo: true,
      area_id: null,
      intentos_fallidos: 0,
    });
    expect(cuenta!.password).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    expect(cuenta!.password).not.toContain(CONTRASENA_ADMIN);
  });

  it('BR-61: el administrador inicia sesión, aunque el correo venga con espacios y mayúsculas', async () => {
    const email = correoNuevo();

    await sembrarAdministrador(deps, datos({ email: `  ${email.toUpperCase()} ` }));

    expect(await cuentaDe(email)).toHaveLength(1);
    const respuesta = await iniciarSesion(api.app, email, CONTRASENA_ADMIN);
    expect(respuesta.status).toBe(200);
    const sesion = await api.app.request('/api/v1/sesion', {
      headers: { Cookie: cookieDe(respuesta) },
    });
    expect(sesion.status).toBe(200);
  });

  it('TEC: una segunda ejecución no crea filas ni cambia la contraseña', async () => {
    const admin = datos();
    await sembrarAdministrador(deps, admin);
    const antes = { filas: await filas(), cuenta: await cuentaDe(admin.email) };

    await expect(
      sembrarAdministrador(deps, {
        ...admin,
        email: admin.email.toUpperCase(),
        password: 'otra-contraseña-distinta',
      }),
    ).resolves.toBe('ya-existe');

    expect({ filas: await filas(), cuenta: await cuentaDe(admin.email) }).toEqual(antes);
  });

  it('TEC: dos ejecuciones simultáneas crean un solo administrador', async () => {
    const admin = datos();

    const resultados = await Promise.all([
      sembrarAdministrador(deps, admin),
      sembrarAdministrador(deps, admin),
    ]);

    expect(resultados.sort()).toEqual(['creado', 'ya-existe']);
    expect(await cuentaDe(admin.email)).toHaveLength(1);
  });

  it('TEC: si falla el perfil no queda un user ni una account sin él', async () => {
    const antes = await filas();

    await conPerfilQueFalla(() => expect(sembrarAdministrador(deps, datos())).rejects.toThrow());

    expect(await filas()).toEqual(antes);
  });

  it.each([
    ['una contraseña de 11 caracteres', { password: 'corta-12345' }, 'ADMIN_PASSWORD'],
    ['una contraseña de 129 caracteres', { password: 'x'.repeat(129) }, 'ADMIN_PASSWORD'],
    ['un correo inválido', { email: 'no-es-un-correo' }, 'ADMIN_EMAIL'],
    ['un nombre en blanco', { nombre: '   ' }, 'ADMIN_NOMBRE'],
  ])('TEC: rechaza %s sin crear filas ni mostrar la contraseña', async (_, cambios, variable) => {
    const admin = datos(cambios);
    const antes = await filas();

    const error = await sembrarAdministrador(deps, admin).then(
      () => undefined,
      (causa: Error) => causa,
    );

    expect(error?.message).toContain(variable);
    expect(error?.message).not.toContain(admin.password);
    expect(await filas()).toEqual(antes);
  });

  it.each([12, 128])('TEC: acepta una contraseña de %i caracteres', async (largo) => {
    await expect(sembrarAdministrador(deps, datos({ password: 'a'.repeat(largo) }))).resolves.toBe(
      'creado',
    );
  });
});

const eventosDe = (email: string) =>
  consultar(
    base.urlOwner,
    `SELECT b.* FROM bitacora b JOIN "user" u ON b.entidad_id = u.id::text
     WHERE u.email = '${email}' AND b.entidad = 'usuario'`,
  );

describe('BR-63: el alta del administrador queda en la bitácora', () => {
  it('BR-63: deja un solo usuario.crear, del sistema y sin datos de la credencial', async () => {
    const admin = datos();

    await sembrarAdministrador(deps, admin);
    await sembrarAdministrador(deps, admin);

    const eventos = await eventosDe(admin.email);
    expect(eventos).toEqual([
      expect.objectContaining({
        usuario_id: null,
        accion: 'usuario.crear',
        entidad: 'usuario',
        antes: null,
        despues: { nombre_completo: admin.nombre, cargo: null, area_id: null, activo: true },
        ip: null,
        user_agent: null,
      }),
    ]);
    expect(JSON.stringify(eventos)).not.toContain(admin.email);
  });

  it('BR-63: con dos ejecuciones simultáneas hay un solo usuario.crear', async () => {
    const admin = datos();

    await Promise.all([sembrarAdministrador(deps, admin), sembrarAdministrador(deps, admin)]);

    expect(await eventosDe(admin.email)).toHaveLength(1);
  });

  it('BR-63: si el evento no se puede registrar, no se crea nada', async () => {
    const antes = await filas();
    await consultar(
      base.urlOwner,
      `CREATE FUNCTION fallar_evento() RETURNS trigger LANGUAGE plpgsql AS
         $$ BEGIN RAISE EXCEPTION 'evento rechazado'; END $$`,
      `CREATE TRIGGER fallar_evento BEFORE INSERT ON bitacora
       FOR EACH ROW EXECUTE FUNCTION fallar_evento()`,
    );

    try {
      await expect(sembrarAdministrador(deps, datos())).rejects.toThrow('bitácora');
    } finally {
      await consultar(
        base.urlOwner,
        'DROP TRIGGER fallar_evento ON bitacora',
        'DROP FUNCTION fallar_evento',
      );
    }

    expect(await filas()).toEqual(antes);
  });
});

describe('script de seed', () => {
  /** Ejecuta `seed-admin` en este proceso, con las variables dadas, y devuelve lo que escribió. */
  async function ejecutar(variables: Record<string, string>) {
    const escrito: string[] = [];
    const anotar = (...args: unknown[]) => void escrito.push(args.join(' '));
    vi.spyOn(console, 'log').mockImplementation(anotar);
    vi.spyOn(console, 'error').mockImplementation(anotar);
    const codigoPrevio = process.exitCode;
    vi.stubEnv('DATABASE_URL_MIGRACIONES', base.urlOwner);
    for (const [nombre, valor] of Object.entries(variables)) vi.stubEnv(nombre, valor);
    vi.resetModules();
    await import('../../src/seed-admin.js');
    const codigo = process.exitCode;
    process.exitCode = codigoPrevio;
    return { salida: escrito.join('\n'), codigo };
  }

  const variables = (email: string, password = CONTRASENA_ADMIN) => ({
    ADMIN_EMAIL: email,
    ADMIN_NOMBRE: 'Administradora Inicial',
    ADMIN_PASSWORD: password,
  });

  it('TEC: crea el administrador una vez y no imprime la contraseña', async () => {
    const email = correoNuevo();

    const primera = await ejecutar(variables(email));
    const segunda = await ejecutar(variables(email));

    expect(primera.salida).toContain('Administrador creado');
    expect(segunda.salida).toContain('ya existe');
    expect(primera.salida + segunda.salida).not.toContain(CONTRASENA_ADMIN);
    expect([primera.codigo, segunda.codigo]).toEqual([undefined, undefined]);
    expect(await cuentaDe(email)).toHaveLength(1);
  });

  it('TEC: sin las tres variables ADMIN_* no crea nada y avisa cuáles faltan', async () => {
    const antes = await filas();

    const { salida, codigo } = await ejecutar({ ...variables(correoNuevo()), ADMIN_NOMBRE: '' });

    expect(salida).toContain('omitido');
    expect(salida).toContain('ADMIN_NOMBRE');
    expect(codigo).toBeUndefined();
    expect(await filas()).toEqual(antes);
  });

  it('TEC: con datos no válidos termina con error y sin imprimir la contraseña', async () => {
    const { salida, codigo } = await ejecutar(variables(correoNuevo(), 'zzqqxx'));

    expect(salida).toContain('ADMIN_PASSWORD');
    expect(salida).not.toContain('zzqqxx');
    expect(codigo).toBe(1);
  });

  it('TEC: si la base falla, el registro no lleva el correo, la contraseña ni su hash', async () => {
    const email = correoNuevo();
    let resultado = { salida: '', codigo: undefined as typeof process.exitCode };

    await conPerfilQueFalla(async () => {
      resultado = await ejecutar(variables(email));
    });

    expect(resultado.codigo).toBe(1);
    expect(resultado.salida).toContain('No se pudo crear el administrador');
    expect(resultado.salida).toContain('fallo provocado');
    expect(resultado.salida).not.toContain(CONTRASENA_ADMIN);
    expect(resultado.salida).not.toContain(email);
    expect(resultado.salida).not.toMatch(/[0-9a-f]{32}:[0-9a-f]{32}/);
  });

  it('TEC: el script se conecta con los límites del servidor', async () => {
    await consultar(
      base.urlOwner,
      `CREATE FUNCTION avisar_limites() RETURNS trigger LANGUAGE plpgsql AS
         $$ BEGIN RAISE EXCEPTION 'limites=%/%/%', current_setting('statement_timeout'),
           current_setting('lock_timeout'),
           current_setting('idle_in_transaction_session_timeout'); END $$`,
      `CREATE TRIGGER avisar_limites BEFORE INSERT ON usuario
       FOR EACH ROW EXECUTE FUNCTION avisar_limites()`,
    );
    try {
      const { salida } = await ejecutar(variables(correoNuevo()));

      expect(salida).toContain('limites=2s/2s/3s');
    } finally {
      await consultar(
        base.urlOwner,
        'DROP TRIGGER avisar_limites ON usuario',
        'DROP FUNCTION avisar_limites',
      );
    }
  });
});
