import { formatearEntero } from '@/lib/agenteCarga';
import type { ProyeccionSemanal, SemanaProyeccion } from '@/lib/proyeccionCarga';

interface TarjetasProyeccionProps {
  proyeccion: ProyeccionSemanal;
  semanas: SemanaProyeccion[];
  sinFecha: number;
}

export default function TarjetasProyeccion({ proyeccion, semanas, sinFecha }: TarjetasProyeccionProps) {
  const primera = semanas[0];
  const ultima = semanas[semanas.length - 1];

  const tarjetas = [
    {
      titulo: 'Llegadas proyectadas',
      valor: formatearEntero(proyeccion.total),
      detalle: primera && ultima ? `${semanas.length} semanas · ${primera.corta} a ${ultima.corta}` : 'Sin semanas',
      icono: 'ri-route-line',
      barra: 'bg-teal-600',
      valorColor: 'text-teal-700',
    },
    {
      titulo: 'En producción',
      valor: formatearEntero(proyeccion.porEtapa.produccion),
      detalle: 'CL variable + 15 días + tránsito',
      icono: 'ri-tools-line',
      barra: 'bg-violet-500',
      valorColor: 'text-violet-700',
    },
    {
      titulo: 'En booking',
      valor: formatearEntero(proyeccion.porEtapa.booking),
      detalle: 'ETD variable o inicial + tránsito',
      icono: 'ri-ship-line',
      barra: 'bg-emerald-500',
      valorColor: 'text-emerald-700',
    },
    {
      titulo: 'En tránsito',
      valor: formatearEntero(proyeccion.porEtapa.transito),
      detalle: 'ETA estimado / variable',
      icono: 'ri-anchor-line',
      barra: 'bg-amber-500',
      valorColor: 'text-amber-700',
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {tarjetas.map((t) => (
          <div
            key={t.titulo}
            className="relative bg-white rounded-xl border border-gray-200 pl-5 pr-4 py-4 overflow-hidden"
          >
            <span className={`absolute left-0 top-0 bottom-0 w-1 ${t.barra}`}></span>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t.titulo}</p>
                <p className={`text-3xl font-bold mt-1.5 ${t.valorColor}`}>{t.valor}</p>
                <p className="text-[11px] text-gray-500 mt-1 leading-snug">{t.detalle}</p>
              </div>
              <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-gray-50 text-gray-400 flex-shrink-0">
                <i className={`${t.icono} text-lg`}></i>
              </span>
            </div>
          </div>
        ))}
      </div>

      {sinFecha > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 flex items-start gap-2">
          <i className="ri-error-warning-line text-amber-600 mt-0.5"></i>
          <p className="text-xs text-amber-800 leading-relaxed">
            <strong>{formatearEntero(sinFecha)} POs</strong> están en Producción, Booking o Tránsito pero les falta la
            fecha base de su etapa (CL variable/teórica, ETD o ETA), así que todavía no caen en ninguna semana.
          </p>
        </div>
      )}
    </div>
  );
}