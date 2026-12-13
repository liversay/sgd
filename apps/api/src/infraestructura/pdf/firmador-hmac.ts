import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DatosPdfOrigen, FirmadorPdfOrigen } from '../../aplicacion/extraccion/puertos.js';

export const VIGENCIA_FIRMA_MS = 2 * 60 * 60 * 1000;

/** HMAC-SHA256 con un secreto del servidor; formato `v1.<segundos de emisión>.<hex>` (API-10). */
export class FirmadorHmac implements FirmadorPdfOrigen {
  constructor(private readonly secreto: string) {}

  private mac(d: DatosPdfOrigen, emision: number): Buffer {
    return createHmac('sha256', this.secreto)
      .update(JSON.stringify([d.nombre, d.sha256, d.usuarioId, emision]))
      .digest();
  }

  firmar(datos: DatosPdfOrigen, emitidoEn: Date): string {
    const emision = Math.floor(emitidoEn.getTime() / 1000);
    return `v1.${emision}.${this.mac(datos, emision).toString('hex')}`;
  }

  verificar(datos: DatosPdfOrigen, firma: string, ahora: Date): boolean {
    const m = /^v1\.(\d{1,12})\.([0-9a-f]{64})$/.exec(firma);
    if (!m) return false;
    const emision = Number(m[1]);
    const edad = ahora.getTime() - emision * 1000;
    if (edad < 0 || edad > VIGENCIA_FIRMA_MS) return false;
    return timingSafeEqual(this.mac(datos, emision), Buffer.from(m[2]!, 'hex'));
  }
}

/** Sin `PDF_FIRMA_SECRET`, la clave se deriva del secreto de sesión, con otro propósito. */
export function secretoDeFirma(env: NodeJS.ProcessEnv, secretoSesion: string): string {
  return (
    env.PDF_FIRMA_SECRET ||
    createHmac('sha256', secretoSesion).update('sgd-pdf-origen-v1').digest('hex')
  );
}
