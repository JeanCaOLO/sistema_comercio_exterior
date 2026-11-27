import { formatearEntero } from '@/lib/agenteCarga';
import {
  formatearFechaCorta,
  infoEtapa,
  type EtapaProyeccion,
  type ProyeccionSemanal,
  type SemanaProyeccion,
} from '@/lib/proyeccionCarga';

interface TablaProyeccionSemanalProps {
  proyeccion: ProyeccionSemanal;
  semanas: SemanaProyeccion[];
  onVerDetalle: (etapa: EtapaProyeccion, semana: SemanaProyeccion) => void;
}

export default function TablaProyeccionSemanal({
  proyeccion,
  semanas,
  onVerDetalle,
}: TablaProyeccionSemanalProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Proyección de llegadas futuras por semana</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Haz clic en cualquier número para ver las POs de esa etapa y semana.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500 whitespace-nowrap">
          <i className="ri-calendar-line"></i>
          Semanas ISO de lunes a domingo
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[880px]">
          <thead>
            <tr className="bg-gray-50/80">
              <th className="sticky left-0 z-20 bg-gray-50 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 min-w-[180px]">
                Etapa
              </th>
              {semanas.map((s) => (
                <th key={s.clave} className="px-2 py-2.5 text-center border-l border-gray-100 min-w-[64px]">
                  <p className="text-[11px] font-semibold text-gray-700 whitespace-nowrap">S{String(s.numero).padStart(2, '0')}</p>
                  <p className="text-[10px] text-gray-400 whitespace-nowrap">{s.anio}</p>
                </th>
              ))}
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-500 border-l border-gray-200 bg-white min-w-[70px]">
                Total
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {proyeccion.filas.map((fila) => {
              const info = infoEtapa(fila.etapa);
              return (
                <tr key={fila.etapa} className="hover:bg-gray-50/40 transition-colors">
                  <td className="sticky left-0 z-10 bg-white px-4 py-3">
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${info.chip}`}>
                      {fila.nombre}
                    </span>
                    <p className="text-[10px] text-gray-400 mt-1 leading-tight">{fila.detalle}</p>
                  </td>
                  {semanas.map((s) => {
                    const cantidad = fila.porSemana[s.clave] || 0;
                    return (
                      <td key={s.clave} className="px-1 py-1 text-center border-l border-gray-100">
                        {cantidad > 0 ? (
                          <button
                            onClick={() => onVerDetalle(fila.etapa, s)}
                            title={`${fila.nombre} · ${s.etiqueta} · ${cantidad} POs`}
                            className={`w-full px-2 py-2 rounded-md font-semibold tabular-nums transition-colors cursor-pointer hover:bg-gray-100 ${info.texto}`}
                          >
                            {cantidad}
                          </button>
                        ) : (
                          <span className="block px-2 py-2 text-gray-300 tabular-nums">0</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={`px-4 py-2 text-right font-bold tabular-nums border-l border-gray-200 bg-white ${info.texto}`}>
                    {formatearEntero(fila.total)}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="bg-gray-50 border-t-2 border-gray-200">
              <td className="sticky left-0 z-10 bg-gray-50 px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-600">
                Total por semana
              </td>
              {semanas.map((s) => {
                const total = proyeccion.totalPorSemana[s.clave] || 0;
                return (
                  <td key={s.clave} className="px-2 py-3 text-center border-l border-gray-100">
                    <span className={`text-sm font-bold tabular-nums ${total > 0 ? 'text-amber-600' : 'text-gray-300'}`}>
                      {total}
                    </span>
                  </td>
                );
              })}
              <td className="px-4 py-3 text-right border-l border-gray-200 bg-white">
                <span className="text-base font-bold text-teal-700 tabular-nums">{formatearEntero(proyeccion.total)}</span>
              </td>
            </tr>
            <tr className="bg-white">
              <td className="sticky left-0 z-10 bg-white px-4 py-2 text-[10px] text-gray-400">Rango de la semana</td>
              {semanas.map((s) => (
                <td key={s.clave} className="px-1 py-2 text-center border-l border-gray-100">
                  <span className="text-[9px] text-gray-400 whitespace-nowrap">{formatearFechaCorta(s.lunes)}</span>
                </td>
              ))}
              <td className="border-l border-gray-200 bg-white"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}