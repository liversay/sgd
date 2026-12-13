import { createHash } from 'node:crypto';
import { getDocumentProxy } from 'unpdf';
import type { ExtractorPdf } from '../../aplicacion/extraccion/puertos.js';
import { MAX_TEXTO } from '../../dominio/extraccion/reglas.js';

/** Lee el texto del PDF en memoria con `unpdf`; nada se escribe en disco (BR-06). */
/** Páginas máximas que se leen: un PDF de miles de páginas no es un documento del SGD. */
export const MAX_PAGINAS = 200;

/** Lee el texto del PDF en memoria con `unpdf`; nada se escribe en disco (BR-06). */
export class ExtractorPdfUnpdf implements ExtractorPdf {
  async leerTexto(bytes: Uint8Array): Promise<string> {
    // `getDocumentProxy` toma posesión del buffer: se le pasa una copia.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PAGINAS) throw new Error('El PDF tiene demasiadas páginas.');
    // Página por página y sin pasar de MAX_TEXTO: un flujo comprimido que se expande mucho no
    // llega a acumularse en memoria (el tope de bytes es del archivo, no de su contenido).
    let texto = '';
    for (let i = 1; i <= pdf.numPages && texto.length < MAX_TEXTO; i++) {
      const pagina = await pdf.getPage(i);
      const contenido = await pagina.getTextContent();
      for (const item of contenido.items) {
        if ('str' in item) texto += item.str + (item.hasEOL ? '\n' : '');
      }
      texto += '\n';
    }
    return texto.slice(0, MAX_TEXTO);
  }

  sha256(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
  }
}
