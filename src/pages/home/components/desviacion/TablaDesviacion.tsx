import {
  CAMPOS_DESVIACION,
  configNivel,
  formatearDias,
  formatearFecha,
  type DesviacionPo,
} from '@/lib/desviacionFechas';

interface TablaDesviacionProps {
  filas: DesviacionPo[];
  total: number;
  busqueda: string;
  soloCambios: boolean;
  rutas: string[];
  rutaFiltro: string;
  onBuscar: (valor: string) => void;
  onSoloCambios: (valor: boolean) => void;
  onRuta: (valor: string) => void;
  onVerHistorial: (fila: DesviacionPo) => void;
}

const CAMPOS_CON_CAMBIO = CAMPOS_DESVIACION;

export default function TablaDesviacion({
  filas,
  total,
  busqueda,
  soloCambios,
  rutas,
  rutaFiltro,
  onBuscar,
  onSoloCambios,
  onRuta,
  onVerHistorial,
}: TablaDesviacionProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 py-3 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600">
            <i className="ri-table-line"></i>
          </span>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Detalle por PO</h3>
            <p className="text-[11px] text-gray-500">
              {filas.length} de {total} POs · ETD Inicial/Variable, ATD, ETA Inicial/Variable, ATA y Carga Lista
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative min-w-0">
            <i className="ri-route-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
            <select
              value={rutaFiltro}
              onChange={(e) => onRuta(e.target.value)}
              className={`w-full sm:w-52 pl-8 pr-7 py-2 text-sm border rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 bg-white cursor-pointer ${
                rutaFiltro ? 'border-teal-500 text-teal-800 font-medium' : 'border-gray-300 text-gray-700'
              }`}
            >
              <option value="">Todas las rutas</option>
              {rutas.map((ruta) => (
                <option key={ruta} value={ruta}>
                  {ruta}
                </option>
              ))}
            </select>
          </div>
          {rutaFiltro && (
            <button
              onClick={() => onRuta('')}
              title="Quitar filtro de ruta"
              className="px-2 py-2 rounded-lg text-xs font-medium text-gray-500 border border-gray-300 hover:bg-gray-50 whitespace-nowrap transition-colors cursor-pointer"
            >
              <i className="ri-close-line mr-1"></i>Ruta
            </button>
          )}
          <div className="relative">
            <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
            <input
              type="text"
              value={busqueda}
              onChange={(e) => onBuscar(e.target.value)}
              placeholder="Buscar PO o proveedor"
              className="w-full sm:w-64 pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
            />
          </div>
          <button
            onClick={() => onSoloCambios(!soloCambios)}
            className={`px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
              soloCambios
                ? 'bg-teal-600 text-white border-teal-600'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <i className={`${soloCambios ? 'ri-filter-fill' : 'ri-filter-line'} mr-1.5`}></i>
            Solo con cambios
          </button>
        </div>
      </div>

      {filas.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <div className="w-14 h-14 mx-auto flex items-center justify-center rounded-full bg-gray-100 text-gray-500">
            <i className="ri-search-eye-line text-2xl"></i>
          </div>
          <p className="text-sm font-semibold text-gray-900 mt-3">No hay POs con ese criterio</p>
          <p className="text-xs text-gray-500 mt-1">
            Probá quitando el filtro de alerta, el de cambios o la búsqueda.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Alerta</th>
                <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">PO</th>
                <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Etapa</th>
                <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Proveedor de servicio</th>
                <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Fotos</th>
                <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Fechas que cambiaron</th>
                <th className="text-right px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Desviación</th>
                <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Historial</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filas.map((fila) => {
                const nivel = configNivel(fila.nivel);
                const conCambio = fila.campos.filter((campo) =>
                  CAMPOS_CON_CAMBIO.some((c) => c.id === campo.id && campo.cambios > 0)
                );
                return (
                  <tr key={fila.po} className="hover:bg-gray-50/70 transition-colors">
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${nivel.chip}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${nivel.punto}`}></span>
                        {nivel.etiqueta}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-gray-900 whitespace-nowrap">{fila.po}</span>
                      <p className="text-[10px] text-gray-400 whitespace-nowrap">
                        {fila.paisDestino || 'Sin país'} · {fila.rutaLogistica || 'Sin ruta'}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-gray-600 whitespace-nowrap">{fila.etapa || '—'}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-600">
                      <span className="block max-w-[170px] truncate" title={fila.proveedorServicio}>
                        {fila.proveedorServicio || 'Sin proveedor'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs text-gray-600 tabular-nums">{fila.fotos}</td>
                    <td className="px-3 py-2.5">
                      {conCambio.length === 0 ? (
                        <span className="text-[11px] text-gray-400">Sin cambios</span>
                      ) : (
                        <div className="flex flex-wrap gap-1 max-w-[300px]">
                          {conCambio.map((campo) => (
                            <span
                              key={campo.id}
                              title={`${campo.etiqueta}: ${formatearFecha(campo.inicial)} → ${formatearFecha(campo.final)}`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap ${campo.chip}`}
                            >
                              {campo.corto}
                              <span className="font-bold tabular-nums">
                                {campo.dias === 0 ? '±0' : `${campo.dias > 0 ? '+' : '−'}${Math.abs(campo.dias)}`}
                              </span>
                              {campo.cambios > 1 && (
                                <span className="text-[9px] opacity-70">×{campo.cambios}</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={`px-3 py-2.5 text-right text-xs font-bold whitespace-nowrap tabular-nums ${nivel.texto}`}>
                      {formatearDias(fila.desviacionDias)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        onClick={() => onVerHistorial(fila)}
                        title="Ver historial de fechas"
                        className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-gray-400 hover:bg-teal-50 hover:text-teal-700 transition-colors cursor-pointer"
                      >
                        <i className="ri-history-line text-base"></i>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}