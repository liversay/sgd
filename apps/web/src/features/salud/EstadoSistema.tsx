import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { consultarSalud } from '@/lib/api';

export function EstadoSistema({ tiempoMaximoMs }: { tiempoMaximoMs?: number }) {
  const { isPending, isError } = useQuery({
    queryKey: ['salud'],
    queryFn: () => consultarSalud(tiempoMaximoMs),
    // Cada reintento sumaría otro tiempo máximo antes de avisar.
    retry: false,
    // El servidor puede estar en la red local: sin esto, el navegador sin internet pausa la consulta.
    networkMode: 'always',
  });

  const { texto, variante } = isPending
    ? ({ texto: 'comprobando…', variante: 'secondary' } as const)
    : isError
      ? ({ texto: 'sin conexión', variante: 'destructive' } as const)
      : ({ texto: 'conectada', variante: 'success' } as const);

  return <Badge role="status" variant={variante}>{`Base de datos: ${texto}`}</Badge>;
}
