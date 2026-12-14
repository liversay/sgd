import { useState } from 'react';
import { Puede } from '@/features/autorizacion/Puede';
import { GuardiaSesion } from '@/features/autenticacion/GuardiaSesion';
import { EstadoSistema } from '@/features/salud/EstadoSistema';
import { PantallaAdministracion } from '@/features/administracion/PantallaAdministracion';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { PantallaTipos } from '@/features/tipos/PantallaTipos';
import { PantallaBandeja } from '@/features/tramitacion/PantallaBandeja';
import { PantallaRegistro } from '@/features/documentos/PantallaRegistro';
import { PantallaConsulta } from '@/features/consulta/PantallaConsulta';
import { CampanaNotificaciones } from '@/features/notificaciones/CampanaNotificaciones';
import { PantallaAuditoria } from '@/features/auditoria/PantallaAuditoria';
import { PantallaExpedientes } from '@/features/expedientes/PantallaExpedientes';
import { PantallaSig } from '@/features/sig/PantallaSig';
import { PantallaSeguridad } from '@/features/seguridad/PantallaSeguridad';
import { Button } from '@/components/ui/button';

type Vista =
  | 'inicio'
  | 'bandeja'
  | 'consulta'
  | 'auditoria'
  | 'sig'
  | 'expedientes'
  | 'administrativos'
  | 'valor'
  | 'administracion'
  | 'tipos'
  | 'seguridad';

export function App() {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold text-balance">Sistema de Gestión Documental</h1>
      <GuardiaSesion>
        <Vistas />
      </GuardiaSesion>
    </main>
  );
}

function Vistas() {
  const [vista, setVista] = useState<Vista>('inicio');
  const puede = usePermiso();
  const hayNavegacion =
    puede('SEGURIDAD', 'VER') ||
    puede('ADMINISTRACION', 'VER') ||
    puede('TIPOS_CAMPOS', 'VER') ||
    puede('TRAMITACION', 'VER') ||
    puede('SEGUIMIENTO', 'VER') ||
    puede('AUDITORIA', 'VER') ||
    puede('SIG', 'VER') ||
    puede('EXPEDIENTES', 'VER') ||
    puede('REGISTRO', 'CREAR', 'ADMINISTRATIVO');
  return (
    <>
      {hayNavegacion && (
        <nav aria-label="Secciones" className="flex gap-2">
          <Button
            variant={vista === 'inicio' ? 'default' : 'outline'}
            onClick={() => setVista('inicio')}
          >
            Inicio
          </Button>
          <Puede modulo="TRAMITACION" accion="VER">
            <Button
              variant={vista === 'bandeja' ? 'default' : 'outline'}
              onClick={() => setVista('bandeja')}
            >
              Bandeja
            </Button>
          </Puede>
          <Puede modulo="SEGUIMIENTO" accion="VER">
            <Button
              variant={vista === 'consulta' ? 'default' : 'outline'}
              onClick={() => setVista('consulta')}
            >
              Consulta
            </Button>
          </Puede>
          <Puede modulo="REGISTRO" accion="CREAR" categoria="ADMINISTRATIVO">
            <Button
              variant={vista === 'administrativos' ? 'default' : 'outline'}
              onClick={() => setVista('administrativos')}
            >
              Administrativos
            </Button>
          </Puede>
          <Puede modulo="REGISTRO" accion="CREAR" categoria="VALOR">
            <Button
              variant={vista === 'valor' ? 'default' : 'outline'}
              onClick={() => setVista('valor')}
            >
              De valor
            </Button>
          </Puede>
          <Button
            variant={vista === 'administracion' ? 'default' : 'outline'}
            onClick={() => setVista('administracion')}
          >
            Administración
          </Button>
          <Puede modulo="TIPOS_CAMPOS" accion="VER">
            <Button
              variant={vista === 'tipos' ? 'default' : 'outline'}
              onClick={() => setVista('tipos')}
            >
              Tipos y campos
            </Button>
          </Puede>
          <Puede modulo="EXPEDIENTES" accion="VER">
            <Button
              variant={vista === 'expedientes' ? 'default' : 'outline'}
              onClick={() => setVista('expedientes')}
            >
              Expedientes
            </Button>
          </Puede>
          <Puede modulo="SIG" accion="VER">
            <Button
              variant={vista === 'sig' ? 'default' : 'outline'}
              onClick={() => setVista('sig')}
            >
              Indicadores
            </Button>
          </Puede>
          <Puede modulo="AUDITORIA" accion="VER">
            <Button
              variant={vista === 'auditoria' ? 'default' : 'outline'}
              onClick={() => setVista('auditoria')}
            >
              Auditoría
            </Button>
          </Puede>
          <Puede modulo="SEGURIDAD" accion="VER">
            <Button
              variant={vista === 'seguridad' ? 'default' : 'outline'}
              onClick={() => setVista('seguridad')}
            >
              Seguridad
            </Button>
          </Puede>
        </nav>
      )}
      <CampanaNotificaciones />
      {vista === 'bandeja' ? (
        <PantallaBandeja />
      ) : vista === 'expedientes' ? (
        <PantallaExpedientes />
      ) : vista === 'sig' ? (
        <PantallaSig />
      ) : vista === 'auditoria' ? (
        <PantallaAuditoria />
      ) : vista === 'consulta' ? (
        <PantallaConsulta />
      ) : vista === 'administrativos' ? (
        <PantallaRegistro categoria="ADMINISTRATIVO" />
      ) : vista === 'valor' ? (
        <PantallaRegistro categoria="VALOR" />
      ) : vista === 'seguridad' ? (
        <PantallaSeguridad />
      ) : vista === 'tipos' ? (
        <PantallaTipos />
      ) : vista === 'administracion' ? (
        <PantallaAdministracion />
      ) : (
        <EstadoSistema />
      )}
    </>
  );
}
