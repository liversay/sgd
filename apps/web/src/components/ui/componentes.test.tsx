import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { InterfazProvider, ZonaAvisos, useInterfaz } from '../interfaz';
import { Campo } from './campo';
import { Input, InputMonto } from './input';
import { Pestanas, Paginacion } from './navegacion';
import { ResumenErrores } from './resumen-errores';
import { Tabla, Td, ThOrdenable, useOrden } from './tabla';
import {
  correo,
  entero,
  fechaIso,
  maximo,
  monto,
  patron,
  requerido,
  validar,
} from '@/lib/validacion';

function Prueba({ peligro = false }: { peligro?: boolean }) {
  const { confirmar, avisar } = useInterfaz();
  const [resultado, setResultado] = useState('');
  return (
    <>
      <ZonaAvisos />
      <button
        onClick={async () => {
          const ok = await confirmar({
            titulo: '¿Borrar?',
            mensaje: 'No se puede deshacer',
            confirmar: 'Borrar',
            peligro,
          });
          setResultado(ok ? 'sí' : 'no');
          if (ok) avisar('exito', 'Borrado');
        }}
      >
        Abrir
      </button>
      <p>resultado: {resultado}</p>
    </>
  );
}

const montar = (peligro = false) =>
  render(
    <InterfazProvider>
      <Prueba peligro={peligro} />
    </InterfazProvider>,
  );

describe('diálogo de confirmación y avisos', () => {
  it('TEC: confirmar resuelve que sí y se informa el resultado', async () => {
    montar();
    fireEvent.click(screen.getByText('Abrir'));
    const dialogo = await screen.findByRole('alertdialog', { name: '¿Borrar?' });
    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    await screen.findByText('resultado: sí');
    expect(screen.getByRole('status').textContent).toContain('Borrado');
    fireEvent.click(screen.getByRole('button', { name: /Cerrar el aviso/ }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('TEC: cancelar y Escape responden que no, y el foco vuelve al botón', async () => {
    montar();
    const abrir = screen.getByText('Abrir');
    abrir.focus();
    fireEvent.click(abrir);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await screen.findByText('resultado: no');
    expect(document.activeElement).toBe(abrir);
    fireEvent.click(abrir);
    fireEvent.keyDown(await screen.findByRole('alertdialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('TEC: una acción crítica empieza con el foco en «Cancelar» y atrapa el tabulador', async () => {
    montar(true);
    fireEvent.click(screen.getByText('Abrir'));
    const cancelar = await screen.findByRole('button', { name: 'Cancelar' });
    expect(document.activeElement).toBe(cancelar);
    const borrar = screen.getByRole('button', { name: 'Borrar' });
    borrar.focus();
    fireEvent.keyDown(borrar, { key: 'Tab' });
    expect(document.activeElement).toBe(cancelar);
    fireEvent.keyDown(cancelar, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(borrar);
  });
});

describe('campos y errores', () => {
  it('TEC: el campo enlaza etiqueta, ayuda y error con el control', () => {
    render(
      <Campo id="x" etiqueta="Nombre" ayuda="Como en la cédula" error="Escriba el nombre" opcional>
        {(p) => <Input {...p} />}
      </Campo>,
    );
    const campo = screen.getByLabelText(/Nombre/);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.getAttribute('aria-describedby')).toBe('x-ayuda x-error');
    expect(screen.getByText('Escriba el nombre').textContent).toContain('Error:');
  });

  it('TEC: el resumen de errores enlaza cada error con su campo y lleva allí el foco', () => {
    render(
      <>
        <ResumenErrores errores={{ nombre: 'Escriba el nombre' }} />
        <input id="nombre" />
      </>,
    );
    expect(document.activeElement).toBe(screen.getByRole('alert'));
    fireEvent.click(screen.getByRole('link', { name: 'Escriba el nombre' }));
    expect(document.activeElement).toBe(document.getElementById('nombre'));
  });

  it('TEC: sin errores el resumen no se muestra', () => {
    render(<ResumenErrores errores={{}} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('tabla, pestañas y paginación', () => {
  function TablaPrueba() {
    const { orden, alternar, filas } = useOrden(
      [
        { n: 'Beta', v: 2 },
        { n: 'alfa', v: 10 },
        { n: 'Gamma', v: 1 },
      ],
      (f, k) => f[k as 'n' | 'v'],
    );
    return (
      <Tabla titulo="Prueba">
        <thead>
          <tr>
            <ThOrdenable clave="n" orden={orden} alOrdenar={alternar}>
              Nombre
            </ThOrdenable>
            <ThOrdenable clave="v" orden={orden} alOrdenar={alternar}>
              Valor
            </ThOrdenable>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.n}>
              <Td>{f.n}</Td>
              <Td>{f.v}</Td>
            </tr>
          ))}
        </tbody>
      </Tabla>
    );
  }
  const nombres = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.firstChild?.textContent);

  it('TEC: ordena ascendente, descendente y vuelve al orden original, con aria-sort', () => {
    render(<TablaPrueba />);
    const [col] = screen.getAllByRole('columnheader');
    fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(nombres()).toEqual(['alfa', 'Beta', 'Gamma']);
    expect(col!.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(nombres()).toEqual(['Gamma', 'Beta', 'alfa']);
    fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(nombres()).toEqual(['Beta', 'alfa', 'Gamma']);
    fireEvent.click(screen.getByRole('button', { name: /Valor/ }));
    expect(nombres()).toEqual(['Gamma', 'Beta', 'alfa']);
  });

  it('TEC: las pestañas se mueven con las flechas, Inicio y Fin', () => {
    function P() {
      const [a, setA] = useState('uno');
      return (
        <Pestanas
          etiqueta="Prueba"
          activa={a}
          alCambiar={setA}
          pestanas={[
            { id: 'uno', etiqueta: 'Uno' },
            { id: 'dos', etiqueta: 'Dos' },
            { id: 'tres', etiqueta: 'Tres' },
          ]}
        >
          <p>contenido {a}</p>
        </Pestanas>
      );
    }
    render(<P />);
    const uno = screen.getByRole('tab', { name: 'Uno' });
    fireEvent.keyDown(uno, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Dos' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('contenido dos');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Dos' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Tres' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Tres' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Uno' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Uno' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Tres' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Tres' }), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Uno' }).getAttribute('aria-selected')).toBe('true');
  });

  it('TEC: la paginación no aparece con una sola página y deshabilita los extremos', () => {
    const { rerender } = render(<Paginacion pagina={1} totalPaginas={1} alCambiar={() => {}} />);
    expect(screen.queryByRole('navigation')).toBeNull();
    const cambios: number[] = [];
    rerender(<Paginacion pagina={1} totalPaginas={3} alCambiar={(n) => cambios.push(n)} />);
    expect(screen.getByRole('button', { name: 'Anterior' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(cambios).toEqual([2]);
    expect(screen.getByText('Página 1 de 3')).toBeTruthy();
  });
});

describe('validación', () => {
  it('TEC: cada regla devuelve su mensaje y el primer error de un campo es el que se muestra', () => {
    expect(requerido('m')('  ')).toBe('m');
    expect(requerido('m')('a')).toBeUndefined();
    expect(maximo(3, 'm')('abcd')).toBe('m');
    expect(correo('m')('a@b.co')).toBeUndefined();
    expect(correo('m')('a@b')).toBe('m');
    expect(correo('m')('')).toBeUndefined();
    expect(fechaIso('m')('2026-02-30')).toBe('m');
    expect(fechaIso('m')('2026-02-28')).toBeUndefined();
    expect(fechaIso('m')('28/02/2026')).toBe('m');
    expect(monto('m')('10.5')).toBeUndefined();
    expect(monto('m')('10.555')).toBe('m');
    expect(entero('m', 1, 5)('6')).toBe('m');
    expect(entero('m', 1, 5)('3')).toBeUndefined();
    expect(patron(/^[A-Z]+$/, 'm')('ab')).toBe('m');
    expect(
      validar(
        { a: '', b: 'x' },
        { a: [requerido('falta a'), maximo(1, 'larga')], b: [requerido('falta b')] },
      ),
    ).toEqual({ a: 'falta a' });
  });
});

describe('InputMonto', () => {
  function Monto() {
    const [valor, setValor] = useState('');
    return (
      <>
        <label htmlFor="m">Monto</label>
        <InputMonto id="m" value={valor} onChange={setValor} />
        <output aria-label="crudo">{valor}</output>
      </>
    );
  }

  it('muestra comas y dos decimales, y guarda el valor sin comas', () => {
    render(<Monto />);
    const campo = screen.getByLabelText('Monto') as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '100000' } });
    expect(campo.value).toBe('100,000');
    fireEvent.blur(campo);
    expect(campo.value).toBe('100,000.00');
    expect(screen.getByLabelText('crudo').textContent).toBe('100000.00');
    fireEvent.change(campo, { target: { value: '1,234.567' } });
    expect(screen.getByLabelText('crudo').textContent).toBe('1234.56');
  });
});
