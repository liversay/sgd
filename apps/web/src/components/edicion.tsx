import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { Input, Select, Textarea } from '@/components/ui/input';
import { PanelDetalle } from '@/components/ui/paneles';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { correo, maximo, requerido, type Regla } from '@/lib/validacion';
import { useAccion, useFormulario } from './acciones';

export type CampoEdicion = {
  clave: string;
  etiqueta: string;
  tipo?: 'texto' | 'texto_largo' | 'correo' | 'lista';
  opciones?: { valor: string; etiqueta: string }[];
  obligatorio?: boolean;
  maximo?: number;
  ayuda?: string;
};

/**
 * Corrige un registro de un catálogo: valida, confirma, guarda solo lo que cambió y avisa.
 * Un campo opcional que se vacía se envía como `null`.
 */
export function EdicionDeRegistro({
  nombre,
  campos,
  inicial,
  guardar,
  alGuardar,
  alCerrar,
}: {
  /** Cómo se llama el registro que se edita: «la oficina LEG». */
  nombre: string;
  campos: CampoEdicion[];
  inicial: Record<string, string>;
  guardar: (cambios: Record<string, string | null>) => Promise<unknown>;
  alGuardar: () => unknown;
  alCerrar: () => void;
}) {
  const [valores, setValores] = useState(inicial);
  const formulario = useFormulario();
  const accion = useAccion({
    fn: guardar,
    confirmacion: () => ({
      titulo: `¿Guardar los cambios de ${nombre}?`,
      mensaje: 'El cambio queda registrado en la bitácora.',
      confirmar: 'Guardar cambios',
    }),
    exito: () => `Se guardaron los cambios de ${nombre}.`,
    alExito: async () => {
      await alGuardar();
      alCerrar();
    },
  });
  const id = (clave: string) => `editar-${clave}`;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const actuales: Record<string, string> = {};
    const reglas: Record<string, Regla[]> = {};
    for (const c of campos) {
      actuales[id(c.clave)] = valores[c.clave] ?? '';
      reglas[id(c.clave)] = [
        ...(c.obligatorio ? [requerido(`Complete «${c.etiqueta}»`)] : []),
        ...(c.maximo
          ? [maximo(c.maximo, `«${c.etiqueta}» no puede pasar de ${c.maximo} caracteres`)]
          : []),
        ...(c.tipo === 'correo' ? [correo('Escriba el correo con el formato nombre@dominio')] : []),
      ];
    }
    if (!formulario.revisar(actuales, reglas)) return;
    const cambios: Record<string, string | null> = {};
    for (const c of campos) {
      const nuevo = (valores[c.clave] ?? '').trim();
      if (nuevo !== (inicial[c.clave] ?? '')) cambios[c.clave] = nuevo === '' ? null : nuevo;
    }
    if (Object.keys(cambios).length === 0) {
      alCerrar();
      return;
    }
    void accion.pedir(cambios);
  }

  return (
    <PanelDetalle
      titulo={`Editar ${nombre}`}
      aria-label={`Editar ${nombre}`}
      alCerrar={alCerrar}
      etiquetaCerrar="Cancelar"
    >
      <ResumenErrores errores={formulario.errores} version={formulario.intento} />
      <form onSubmit={enviar} noValidate className="flex max-w-xl flex-col gap-4">
        {campos.map((c) => (
          <Campo
            key={c.clave}
            id={id(c.clave)}
            etiqueta={c.etiqueta}
            opcional={!c.obligatorio}
            ayuda={c.ayuda}
            error={formulario.errores[id(c.clave)]}
          >
            {(p) => {
              const props = {
                ...p,
                value: valores[c.clave] ?? '',
                onChange: (e: { target: { value: string } }) =>
                  setValores((v) => ({ ...v, [c.clave]: e.target.value })),
              };
              if (c.tipo === 'texto_largo') return <Textarea {...props} rows={3} />;
              if (c.tipo === 'lista') {
                return (
                  <Select {...props}>
                    {!c.obligatorio && <option value="">Ninguno</option>}
                    {c.opciones?.map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.etiqueta}
                      </option>
                    ))}
                  </Select>
                );
              }
              return <Input {...props} type={c.tipo === 'correo' ? 'email' : 'text'} />;
            }}
          </Campo>
        ))}
        <Button type="submit" className="self-start" disabled={accion.pendiente}>
          Guardar cambios
        </Button>
      </form>
    </PanelDetalle>
  );
}
