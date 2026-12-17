import {
  NIVELES_DESVIACION,
  type DesviacionPo,
  type NivelDesviacion,
  type ResumenDesviacion,
} from '@/lib/desviacionFechas';

interface TarjetasDesviacionProps {
  resumen: ResumenDesviacion;
  filas: DesviacionPo[];
  nivelActivo: NivelDesviacion | 'todos';
  onNivel: (nivel: NivelDesviacion | 'todos') => void;
}

export default function TarjetasDesviacion({
  resumen,
  filas,
  nivelActivo,
  onNivel,
}: TarjetasDesviacionProps) {
  const criticas = filas.filter((f) => f.nivel === 'rojo');
  const mayor = criticas[0] || filas[0] || null;

  const tarjetas = [
    {
      id: 'fotos',
      titulo: 'Fotos cargadas',
      valor: String(resumen.fotos),
      detalle: 'Un corte por día',
      icono: 'ri-camera-line',
      clases: 'bg-teal-50 text-teal-700',
    },
    {
      id: 'monitoreadas',
      titulo: 'POs monitoreadas',
      valor: String(resumen.posMonitoreadas),
      detalle: `${resumen.posConCambios} con al menos un cambio`,
      icono: 'ri-file-list-3-line',
      clases: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'promedio',
      titulo: 'Desviación promedio',
      valor: `${resumen.desviacionPromedio} d`,
      detalle: `Máxima ${resumen.desviacionMaxima} días`,
      icono: 'ri-time-line',
      clases: 'bg-amber-50 text-amber-700',
    },
    {
      id: 'criticas',
      titulo: 'Alertas críticas',
      valor: String(resumen.porNivel.rojo),
      detalle: 'Más de 22 días de desviación',
      icono: 'ri-alarm-warning-line',
      clases: 'bg-red-50 text-red-700',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {tarjetas.map((tarjeta) => (
          <div key={tarjeta.id} className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  {tarjeta.titulo}
                </p>
                <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{tarjeta.valor}</p>
                <p className="text-[11px] text-gray-500 mt-1">{tarjeta.detalle}</p>
              </div>
              <span className={`w-10 h-10 flex items-center justify-center rounded-lg flex-shrink-0 ${tarjeta.clases}`}>
                <i className={`${tarjeta.icono} text-lg`}></i>
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 text-gray-600">
              <i className="ri-alert-line"></i>
            </span>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Semáforo de desviación</h3>
              <p className="text-[11px] text-gray-500">
                Días de diferencia entre la primera y la última fecha de cada PO
              </p>
            </div>
          </div>
          {nivelActivo !== 'todos' && (
            <button
              onClick={() => onNivel('todos')}
              className="text-[11px] font-medium text-teal-700 hover:text-teal-800 underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              Quitar filtro
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {NIVELES_DESVIACION.map((nivel) => {
            const total = resumen.porNivel[nivel.id];
            const activo = nivelActivo === nivel.id;
            const pct = resumen.posMonitoreadas > 0
              ? Math.round((total / resumen.posMonitoreadas) * 100)
              : 0;
            return (
              <button
                key={nivel.id}
                onClick={() => onNivel(activo ? 'todos' : nivel.id)}
                className={`text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                  activo ? 'border-teal-500 bg-teal-50/50' : 'border-gray-200 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${nivel.punto}`}></span>
                    <span className="text-[11px] font-semibold text-gray-700 truncate">{nivel.etiqueta}</span>
                  </span>
                  <span className="text-sm font-bold text-gray-900 tabular-nums">{total}</span>
                </div>
                <p className="text-[10px] text-gray-400 mt-0.5">{nivel.rango}</p>
                <div className="mt-2 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${nivel.barra}`} style={{ width: `${pct}%` }}></div>
                </div>
              </button>
            );
          })}
        </div>

        {mayor && (
          <div className="mt-3 rounded-lg bg-gray-50 border border-gray-100 px-3 py-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-gray-500">Mayor desviación:</span>
            <span className="text-xs font-semibold text-gray-900">{mayor.po}</span>
            <span className="text-[11px] text-gray-400">
              {mayor.proveedorServicio || 'Sin proveedor'} · {mayor.etapa || 'Sin etapa'}
            </span>
            <span className={`ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full border ${NIVELES_DESVIACION.find((n) => n.id === mayor.nivel)?.chip}`}>
              {mayor.desviacionDias > 0 ? '+' : ''}{mayor.desviacionDias} días
            </span>
          </div>
        )}
      </div>
    </div>
  );
}