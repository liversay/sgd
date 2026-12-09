import { randomBytes } from 'node:crypto';

let ultimaMarca = 0;
let contador = 0;

/**
 * UUID v7 (RFC 9562): 48 bits de milisegundos, versión 7, variante RFC 4122. Los ids creados en el
 * mismo milisegundo se ordenan con un contador de 12 bits en `rand_a`, así que son monótonos.
 */
export function uuidV7(): string {
  let marca = Date.now();
  if (marca <= ultimaMarca) {
    // Mismo milisegundo (o reloj atrasado): se sigue con el contador.
    marca = ultimaMarca;
    contador += 1;
    if (contador > 0xfff) {
      marca += 1;
      contador = 0;
    }
  } else {
    contador = randomBytes(2).readUInt16BE() & 0x3ff;
  }
  ultimaMarca = marca;

  const bytes = randomBytes(16);
  bytes.writeUIntBE(marca, 0, 6);
  bytes[6] = 0x70 | (contador >> 8);
  bytes[7] = contador & 0xff;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
