import { describe, expect, it } from 'vitest';
import { crearPdf } from '../../../test/pdf/crear-pdf.js';
import { ExtractorPdfUnpdf, MAX_PAGINAS } from './extractor-unpdf.js';
import { FirmadorHmac, VIGENCIA_FIRMA_MS, secretoDeFirma } from './firmador-hmac.js';

describe('extractor de PDF (BR-06)', () => {
  const extractor = new ExtractorPdfUnpdf();

  it('CA-EXT-02: lee el texto en memoria, con acentos', async () => {
    const texto = await extractor.leerTexto(
      crearPdf(['De: Dirección General', 'Asunto: Revisión']),
    );
    expect(texto).toContain('De: Dirección General');
    expect(texto).toContain('Asunto: Revisión');
  });

  it('CA-EXT-04: un PDF sin texto devuelve texto vacío', async () => {
    expect((await extractor.leerTexto(crearPdf([]))).trim()).toBe('');
  });

  it('CA-EXT-05: un PDF con demasiadas páginas se rechaza', async () => {
    const una = new TextDecoder('latin1').decode(crearPdf(['x']));
    const muchas = una
      .replace(
        '/Kids [3 0 R] /Count 1',
        `/Kids [${'3 0 R '.repeat(MAX_PAGINAS + 1)}] /Count ${MAX_PAGINAS + 1}`,
      )
      .replace(/xref[\s\S]*$/, '');
    await expect(
      extractor.leerTexto(new Uint8Array(Buffer.from(muchas, 'latin1'))),
    ).rejects.toThrow();
  });

  it('CA-EXT-05: unos bytes que no son un PDF legible fallan', async () => {
    await expect(extractor.leerTexto(new TextEncoder().encode('%PDF-1.4 roto'))).rejects.toThrow();
  });

  it('CA-EXT-02: el SHA-256 es el de los bytes', () => {
    expect(extractor.sha256(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('firma del PDF de origen (API-10, BR-06)', () => {
  const firmador = new FirmadorHmac('secreto-de-prueba');
  const datos = { nombre: 'memo.pdf', sha256: 'a'.repeat(64), usuarioId: 'ana' };
  const t0 = new Date('2026-12-13T10:00:00Z');
  const firma = firmador.firmar(datos, t0);

  it('CA-EXT-07: verifica una firma vigente', () => {
    expect(firma).toMatch(/^v1\.\d+\.[0-9a-f]{64}$/);
    expect(firmador.verificar(datos, firma, new Date(t0.getTime() + 60_000))).toBe(true);
  });

  it('CA-EXT-07: rechaza la firma vencida, de otro dato, de otro secreto o mal formada', () => {
    const tarde = new Date(t0.getTime() + VIGENCIA_FIRMA_MS + 1000);
    expect(firmador.verificar(datos, firma, tarde)).toBe(false);
    expect(firmador.verificar(datos, firma, new Date(t0.getTime() - 5000))).toBe(false);
    for (const otro of [
      { ...datos, nombre: 'otro.pdf' },
      { ...datos, sha256: 'b'.repeat(64) },
      { ...datos, usuarioId: 'luis' },
    ])
      expect(firmador.verificar(otro, firma, t0)).toBe(false);
    expect(new FirmadorHmac('otro').verificar(datos, firma, t0)).toBe(false);
    expect(firmador.verificar(datos, 'v1.1.zz', t0)).toBe(false);
    expect(firmador.verificar(datos, '', t0)).toBe(false);
  });

  it('CA-EXT-07: sin PDF_FIRMA_SECRET la clave se deriva del secreto de sesión', () => {
    expect(secretoDeFirma({ PDF_FIRMA_SECRET: 'fijo' }, 's')).toBe('fijo');
    const derivado = secretoDeFirma({}, 'sesion-uno');
    expect(derivado).toHaveLength(64);
    expect(derivado).not.toBe('sesion-uno');
    expect(secretoDeFirma({}, 'sesion-dos')).not.toBe(derivado);
  });
});
