import { createHash } from 'node:crypto';
import { extractText, getDocumentProxy } from 'unpdf';
import type { ExtractorPdf } from '../../aplicacion/extraccion/puertos.js';

/** Lee el texto del PDF en memoria con `unpdf`; nada se escribe en disco (BR-06). */
export class ExtractorPdfUnpdf implements ExtractorPdf {
  async leerTexto(bytes: Uint8Array): Promise<string> {
    // `getDocumentProxy` toma posesión del buffer: se le pasa una copia.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }

  sha256(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
  }
}
