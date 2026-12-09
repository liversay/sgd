import { crearAuth } from '../../src/infraestructura/auth/crear-auth.js';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { RelojSistema } from '../../src/infraestructura/reloj-sistema.js';
import { ParametrosEnMemoria } from './parametros-en-memoria.js';

/**
 * Better Auth configurado contra una base a la que nunca se conecta (el pool abre conexiones solo
 * al consultar). Sirve a las pruebas unitarias de la app que no tocan `/api/auth`.
 */
export function authSinBase() {
  return crearAuth({
    db: crearConexion('postgres://sgd_app:ficticia@127.0.0.1:1/sgd'),
    parametros: new ParametrosEnMemoria(),
    reloj: new RelojSistema(),
    config: {
      secreto: 'ficticio-solo-para-pruebas-no-es-un-secreto-real',
      url: 'http://localhost:3000',
      origenesConfiables: ['http://localhost:3000'],
      limiteActivo: false,
    },
  });
}
