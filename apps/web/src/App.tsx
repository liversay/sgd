import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { InterfazProvider, useInterfaz } from '@/components/interfaz';
import { NavegacionPrincipal } from '@/components/marco';
import { EstadoCarga, SinPermiso } from '@/components/ui/estados';
import { GuardiaSesion } from '@/features/autenticacion/GuardiaSesion';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { PantallaInicio } from '@/features/inicio/PantallaInicio';
import { SECCIONES } from '@/features/inicio/secciones';

// Cada sección se descarga al abrirla por primera vez: la carga inicial solo trae el marco y el inicio.
const PantallaBandeja = lazy(() =>
  import('@/features/tramitacion/PantallaBandeja').then((m) => ({ default: m.PantallaBandeja })),
);
const SeccionRegistro = lazy(() =>
  import('@/features/documentos/SeccionRegistro').then((m) => ({ default: m.SeccionRegistro })),
);
const PantallaConsulta = lazy(() =>
  import('@/features/consulta/PantallaConsulta').then((m) => ({ default: m.PantallaConsulta })),
);
const PantallaExpedientes = lazy(() =>
  import('@/features/expedientes/PantallaExpedientes').then((m) => ({
    default: m.PantallaExpedientes,
  })),
);
const PantallaSig = lazy(() =>
  import('@/features/sig/PantallaSig').then((m) => ({ default: m.PantallaSig })),
);
const PantallaAuditoria = lazy(() =>
  import('@/features/auditoria/PantallaAuditoria').then((m) => ({ default: m.PantallaAuditoria })),
);
const PantallaAdministracion = lazy(() =>
  import('@/features/administracion/PantallaAdministracion').then((m) => ({
    default: m.PantallaAdministracion,
  })),
);
const PantallaTipos = lazy(() =>
  import('@/features/tipos/PantallaTipos').then((m) => ({ default: m.PantallaTipos })),
);
const PantallaSeguridad = lazy(() =>
  import('@/features/seguridad/PantallaSeguridad').then((m) => ({ default: m.PantallaSeguridad })),
);

/** La sección actual sale del hash de la URL (`#/bandeja`): el botón «atrás» y los enlaces funcionan. */
function useSeccionActual(): string {
  const leer = () => window.location.hash.replace(/^#\/?/, '').split('/')[0] || 'inicio';
  const [seccion, setSeccion] = useState(leer);
  useEffect(() => {
    const alCambiar = () => setSeccion(leer());
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  return seccion;
}

export function App() {
  return (
    <InterfazProvider>
      <Sistema />
    </InterfazProvider>
  );
}

function Sistema() {
  const puede = usePermiso();
  const actual = useSeccionActual();
  const { limpiarAvisos } = useInterfaz();
  const primera = useRef(true);

  const visibles: Record<string, boolean> = {
    // Quien corrige documentos devueltos también necesita la bandeja (BR-52).
    bandeja:
      puede('TRAMITACION', 'VER') || (puede('REGISTRO', 'VER') && puede('REGISTRO', 'EDITAR')),
    registro: puede('REGISTRO', 'CREAR', 'ADMINISTRATIVO') || puede('REGISTRO', 'CREAR', 'VALOR'),
    consulta: puede('SEGUIMIENTO', 'VER'),
    expedientes: puede('EXPEDIENTES', 'VER'),
    indicadores: puede('SIG', 'VER'),
    auditoria: puede('AUDITORIA', 'VER'),
    administracion: puede('ADMINISTRACION', 'VER') || puede('SEGURIDAD', 'VER'),
    tipos: puede('TIPOS_CAMPOS', 'VER'),
    seguridad: puede('SEGURIDAD', 'VER'),
  };
  const secciones = SECCIONES.filter((s) => visibles[s.id]);

  // El título de la pestaña nombra la sección: distingue las pestañas y el historial.
  useEffect(() => {
    const nombre =
      actual === 'inicio' ? 'Inicio' : (SECCIONES.find((s) => s.id === actual)?.etiqueta ?? null);
    document.title = nombre ? `${nombre} · SGD` : 'Sistema de Gestión Documental';
  }, [actual]);

  // Al cambiar de sección: los avisos del resultado anterior ya no aplican y el foco va al contenido.
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    limpiarAvisos();
    document.getElementById('contenido')?.focus();
  }, [actual, limpiarAvisos]);

  const navegacion = (
    <NavegacionPrincipal
      secciones={[{ id: 'inicio', etiqueta: 'Inicio' }, ...secciones]}
      activa={actual}
    />
  );

  return (
    <GuardiaSesion navegacion={navegacion}>
      <Suspense fallback={<EstadoCarga texto="Cargando la sección…" />}>
        {actual === 'inicio' ? (
          <PantallaInicio secciones={secciones} verBandeja={visibles.bandeja!} />
        ) : !secciones.some((s) => s.id === actual) ? (
          <SinPermiso texto="Esta sección no existe o su usuario no tiene permiso para verla." />
        ) : actual === 'bandeja' ? (
          <PantallaBandeja />
        ) : actual === 'registro' ? (
          <SeccionRegistro />
        ) : actual === 'consulta' ? (
          <PantallaConsulta />
        ) : actual === 'expedientes' ? (
          <PantallaExpedientes />
        ) : actual === 'indicadores' ? (
          <PantallaSig />
        ) : actual === 'auditoria' ? (
          <PantallaAuditoria />
        ) : actual === 'administracion' ? (
          <PantallaAdministracion />
        ) : actual === 'tipos' ? (
          <PantallaTipos />
        ) : (
          <PantallaSeguridad />
        )}
      </Suspense>
    </GuardiaSesion>
  );
}
