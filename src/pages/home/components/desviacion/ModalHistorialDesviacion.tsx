import { useEffect } from 'react';
import {
  CAMPOS_DESVIACION,
  configNivel,
  formatearDias,
  formatearFecha,
  type DesviacionCampo,
  type DesviacionPo,
} from '@/lib/desviacionFechas';

interface ModalHistorialDesviacionProps {
  fila: DesviacionPo;
  onClose: () => void;
}

export default function ModalHistorialDesviacion({ fila, onClose }: ModalHistorialDesviacionProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const nivel = configNivel(fila.nivel);
  const historial = [...fila.historial].sort((a, b) => a.fechaCorte.localeCompare(b.fechaCorte));

  const camposConValor = fila.campos.filter((campo) => campo.inicial || campo.final);

  const valorCampo = (punto: (typeof historial)[number], campo: DesviacionCampo): string | null => {
    return punto[campo.id] || null;
  };

  const cambioEnFila = (index: number, campo: DesviacionCampo): boolean => {
    if (index === 0) return false;
    const actual = valorCampo(historial[index], campo);
    const anterior = valorCampo(historial[index - 1], campo);
    return Boolean(actual && anterior && actual !== anterior);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-5xl rounded-xl border border-gray-200 my-8">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-gray-100">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
              <i className="ri-history-line text-lg"></i>
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-gray-900 truncate">Historial de fechas · {fila.po}</h2>
              <p className="text-xs text-gray-500 mt-0.5 truncate">
                {fila.etapa || 'Sin etapa'} · {fila.proveedorServicio || 'Sin proveedor'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors cursor-pointer flex-shrink-0"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Fotos', valor: String(fila.fotos), clase: 'text-gray-900' },
              { label: 'Cambios totales', valor: String(fila.totalCambios), clase: 'text-gray-900' },
              { label: 'Desviación máx.', valor: formatearDias(fila.desviacionDias), clase: nivel.texto },
              { label: 'Fechas movidas', valor: `${fila.camposConCambio} de ${camposConValor.length}`, clase: 'text-gray-900' },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{item.label}</p>
                <p className={`text-sm font-bold mt-0.5 ${item.clase}`}>{item.valor}</p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-gray-200 px-4 py-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-gray-500">Alerta actual:</span>
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${nivel.chip}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${nivel.punto}`}></span>
              {nivel.etiqueta} · {nivel.rango}
            </span>
            <span className="ml-auto text-[11px] text-gray-400">
              {historial.length} fotos · {formatearFecha(historial[0]?.fechaCorte || null)} →{' '}
              {formatearFecha(historial[historial.length - 1]?.fechaCorte || null)}
            </span>
          </div>

          {/* Resumen por fecha monitoreada */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-3">
              Desviación por fecha
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {fila.campos.map((campo) => {
                const sinDatos = !campo.inicial && !campo.final;
                const nivelCampo = configNivel(filaNivel(campo.dias));
                return (
                  <div
                    key={campo.id}
                    className={`rounded-lg border px-3 py-2 ${sinDatos ? 'border-dashed border-gray-200 bg-gray-50/60' : 'border-gray-200 bg-white'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-gray-700 truncate">{campo.etiqueta}</span>
                      {!sinDatos && (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap ${nivelCampo.chip}`}>
                          {formatearDias(campo.dias)}
                        </span>
                      )}
                    </div>
                    {sinDatos ? (
                      <p className="text-[10px] text-gray-400 mt-1">Sin dato en las fotos</p>
                    ) : (
                      <>
                        <p className="text-[10px] text-gray-500 mt-1 tabular-nums">
                          {formatearFecha(campo.inicial)} → <span className="font-medium text-gray-700">{formatearFecha(campo.final)}</span>
                        </p>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {campo.cambios} {campo.cambios === 1 ? 'cambio' : 'cambios'}
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Matriz de todas las fotos */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-2">
              Línea de tiempo de todas las fechas
            </p>
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-2.5 py-2 font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Foto</th>
                    {CAMPOS_DESVIACION.map((campo) => (
                      <th key={campo.id} className="text-center px-2.5 py-2 font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                        {campo.corto}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {historial.map((punto, index) => (
                    <tr key={`${punto.fechaCorte}-${index}`} className="hover:bg-gray-50/60">
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span className="font-semibold text-gray-900 tabular-nums">{formatearFecha(punto.fechaCorte)}</span>
                        {punto.etapa && <p className="text-[9px] text-gray-400">{punto.etapa}</p>}
                      </td>
                      {CAMPOS_DESVIACION.map((campo) => {
                        const valor = valorCampo(punto, campo);
                        const cambio = cambioEnFila(index, campo);
                        return (
                          <td key={campo.id} className="px-2.5 py-2 text-center whitespace-nowrap">
                            {valor ? (
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded tabular-nums ${
                                  cambio ? 'bg-amber-100 text-amber-800 font-semibold' : 'text-gray-600'
                                }`}
                              >
                                {formatearFecha(valor)}
                              </span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-gray-400 mt-2">
              Las celdas resaltadas indican que la fecha cambió respecto a la foto anterior.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end px-6 py-4 border-t border-gray-100 bg-gray-50/60 rounded-b-xl">
          <button
            onClick={onClose}
            className="px-4 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Nivel de alerta a partir de los días de un campo (valor absoluto). */
function filaNivel(dias: number): 'verde' | 'amarillo-claro' | 'amarillo' | 'rojo' {
  const valor = Math.abs(Math.round(dias || 0));
  if (valor <= 7) return 'verde';
  if (valor <= 14) return 'amarillo-claro';
  if (valor <= 22) return 'amarillo';
  return 'rojo';
}