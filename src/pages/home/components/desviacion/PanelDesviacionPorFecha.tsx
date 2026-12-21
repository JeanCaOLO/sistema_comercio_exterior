import { useMemo } from 'react';
import {
  desvioEntreFechas,
  evolucionFechasVariables,
  formatearDias,
  movimientoPorCampo,
  type DesviacionPo,
  type DesvioEntreFechas,
} from '@/lib/desviacionFechas';

interface PanelDesviacionPorFechaProps {
  filas: DesviacionPo[];
}

function colorDesvio(dias: number): string {
  if (dias > 0) return 'text-amber-600';
  if (dias < 0) return 'text-emerald-600';
  return 'text-gray-400';
}

interface TablaComparacionProps {
  filas: DesvioEntreFechas[];
  vacio: string;
}

function TablaComparacionFechas({ filas, vacio }: TablaComparacionProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Comparación</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">POs</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Promedio</th>
            <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Máx.</th>
            <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Detalle</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {filas.map((par) => (
            <tr key={par.id} className="hover:bg-gray-50/70 transition-colors">
              <td className="px-3 py-2.5">
                <p className="text-xs font-semibold text-gray-900 whitespace-nowrap">{par.etiqueta}</p>
                <p className="text-[10px] text-gray-400 mt-0.5 whitespace-nowrap">
                  {par.hastaTexto} − {par.desdeTexto}
                </p>
              </td>
              <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                {par.conDatos}
              </td>
              <td className={`px-3 py-2.5 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${colorDesvio(par.promedio)}`}>
                {par.conDatos === 0 ? '—' : formatearDias(par.promedio)}
              </td>
              <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                {par.maxima === 0 ? '—' : `${par.maxima} d`}
              </td>
              <td className="px-3 py-2.5 text-[10px] text-gray-500 whitespace-nowrap">
                {par.conDatos === 0 ? (
                  <span className="text-gray-300">Sin datos</span>
                ) : (
                  <>
                    <span className="text-amber-600 inline-flex items-center gap-0.5 mr-2">
                      <i className="ri-arrow-up-line"></i>
                      {par.atrasan}
                    </span>
                    <span className="text-emerald-600 inline-flex items-center gap-0.5 mr-2">
                      <i className="ri-arrow-down-line"></i>
                      {par.adelantan}
                    </span>
                    <span className="text-gray-400">= {par.enFecha}</span>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {filas.length === 0 && (
        <p className="text-xs text-gray-400 text-center py-6">{vacio}</p>
      )}
    </div>
  );
}

export default function PanelDesviacionPorFecha({ filas }: PanelDesviacionPorFechaProps) {
  const campos = useMemo(
    () =>
      [...movimientoPorCampo(filas)].sort(
        (a, b) => b.posConCambio - a.posConCambio || b.cambios - a.cambios
      ),
    [filas]
  );

  const pares = useMemo(() => desvioEntreFechas(filas), [filas]);
  const evolucion = useMemo(() => evolucionFechasVariables(filas), [filas]);

  const totalCambios = useMemo(
    () => campos.reduce((acc, campo) => acc + campo.cambios, 0),
    [campos]
  );

  const conCambios = campos.filter((campo) => campo.posConCambio > 0);
  const sinCambios = campos.filter((campo) => campo.posConCambio === 0);

  if (filas.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 px-6 py-12 text-center">
        <div className="w-14 h-14 mx-auto flex items-center justify-center rounded-full bg-gray-100 text-gray-500">
          <i className="ri-calendar-line text-2xl"></i>
        </div>
        <p className="text-sm font-semibold text-gray-900 mt-3">Sin POs para analizar por fecha</p>
        <p className="text-xs text-gray-500 mt-1">
          Cambiá el filtro de ruta, alerta o la búsqueda para ver el detalle.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="flex items-start gap-2 px-4 py-3 border-b border-gray-100">
          <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
            <i className="ri-calendar-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">Movimiento de cada fecha</h3>
            <p className="text-[11px] text-gray-500">
              Primera foto → última foto · {totalCambios} cambios en {filas.length} POs
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Fecha</th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">POs con cambio</th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Cambios</th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Promedio</th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Máx.</th>
                <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">Tendencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[...conCambios, ...sinCambios].map((campo) => (
                <tr key={campo.id} className="hover:bg-gray-50/70 transition-colors">
                  <td className="px-3 py-2.5">
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${campo.chip}`}>
                      {campo.corto}
                    </span>
                    <p className="text-[10px] text-gray-400 mt-0.5 whitespace-nowrap">{campo.etiqueta}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs tabular-nums whitespace-nowrap">
                    <span className={campo.posConCambio > 0 ? 'font-semibold text-gray-900' : 'text-gray-400'}>
                      {campo.posConCambio}
                    </span>
                    <span className="text-gray-300"> / {filas.length}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs font-semibold text-gray-700 tabular-nums whitespace-nowrap">
                    {campo.cambios}
                  </td>
                  <td className={`px-3 py-2.5 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${colorDesvio(campo.promedio)}`}>
                    {campo.posConCambio === 0 ? '—' : formatearDias(campo.promedio)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                    {campo.maxima === 0 ? '—' : `${campo.maxima} d`}
                  </td>
                  <td className="px-3 py-2.5 text-[10px] text-gray-500 whitespace-nowrap">
                    {campo.posConCambio === 0 ? (
                      <span className="text-gray-300">Sin movimiento</span>
                    ) : (
                      <>
                        {campo.atrasan > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 mr-2">
                            <i className="ri-arrow-up-line"></i>
                            {campo.atrasan}
                          </span>
                        )}
                        {campo.adelantan > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600">
                            <i className="ri-arrow-down-line"></i>
                            {campo.adelantan}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="flex items-start gap-2 px-4 py-3 border-b border-gray-100">
          <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-100 text-slate-600 flex-shrink-0">
            <i className="ri-exchange-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">Variable vs inicial</h3>
            <p className="text-[11px] text-gray-500">
              Diferencia en días en la última foto de cada PO
            </p>
          </div>
        </div>

        <TablaComparacionFechas filas={pares} vacio="Sin comparaciones disponibles." />

        <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100">
          <p className="text-[10px] text-gray-400 leading-relaxed">
            <i className="ri-arrow-up-line text-amber-500"></i> la fecha se fue más adelante (atraso) ·{' '}
            <i className="ri-arrow-down-line text-emerald-500"></i> se adelantó.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden xl:col-span-2">
        <div className="flex items-start gap-2 px-4 py-3 border-b border-gray-100">
          <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 flex-shrink-0">
            <i className="ri-history-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">Evolución de cada fecha variable</h3>
            <p className="text-[11px] text-gray-500">
              Cuánto se movió cada fecha contra sí misma · primera foto → última foto de cada PO
            </p>
          </div>
        </div>

        <TablaComparacionFechas
          filas={evolucion}
          vacio="Todavía no hay dos fotos con estas fechas para comparar."
        />

        <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100">
          <p className="text-[10px] text-gray-400 leading-relaxed">
            Compara la primera fecha registrada contra la última de la misma PO: es la desviación
            acumulada de esa fecha variable (ETD, ETA, Carga Lista Validada, ATD y ATA).
          </p>
        </div>
      </div>
    </div>
  );
}