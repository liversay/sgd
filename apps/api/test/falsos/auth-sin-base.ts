import { crearAuth } from '../../src/infraestructura/auth/crear-auth.js';
import { crearBitacoraPg } from '../../src/infraestructura/db/bitacora-pg.js';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/db/unidad-de-trabajo.js';
import { RelojSistema } from '../../src/infraestructura/reloj-sistema.js';
import { ParametrosEnMemoria } from './parametros-en-memoria.js';

/**
 * Better Auth configurado contra una base a la que nunca se conecta (el pool abre conexiones solo
 * al consultar). Sirve a las pruebas unitarias de la app que no tocan `/api/auth`.
 */
export function authSinBase() {
  const db = crearConexion('postgres://sgd_app:ficticia@127.0.0.1:1/sgd');
  const reloj = new RelojSistema();
  return crearAuth({
    db,
    parametros: new ParametrosEnMemoria(),
    reloj,
    unidadDeTrabajo: crearUnidadDeTrabajo(db.$client),
    bitacora: crearBitacoraPg(reloj),
    config: {
      secreto: 'ficticio-solo-para-pruebas-no-es-un-secreto-real',
      url: 'http://localhost:3000',
      origenesConfiables: ['http://localhost:3000'],
      limiteActivo: false,
    },
  });
}
