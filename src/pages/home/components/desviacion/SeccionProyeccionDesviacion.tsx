import { useEffect, useState } from 'react';
import Paginacion from '@/components/feature/Paginacion';
import SeccionPlegable from '@/components/feature/SeccionPlegable';
import { configNivel, formatearDias, formatearFecha } from '@/lib/desviacionFechas';
import type {
  FilaProyeccion,
  ResumenProyeccion,
  TramoProyeccion,
} from '@/lib/desviacionProyeccion';

interface SeccionProyeccionDesviacionProps {
  filas: FilaProyeccion[];
  resumen: ResumenProyeccion;
  totalPos: number;
  onVerHistorial: (po: string) => void;
  onExportar: () => void;
}

function clasesDias(dias: number): string {
  if (dias > 0) return 'bg-amber-50 text-amber-700 border-amber-200';
  if (dias < 0) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-gray-50 text-gray-500 border-gray-200';
}

function CeldaTramo({ tramo }: { tramo: TramoProyeccion }) {
  if (tramo.dias === null) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-gray-300 whitespace-nowrap">
        <i className="ri-subtract-line"></i>sin fecha
      </span>
    );
  }

  const marca = tramo.dias > 0 ? '+' : tramo.dias < 0 ? '−' : '±';
  const cambios = tramo.cambios + tramo.cambiosFechas;

  return (
    <div className="flex flex-col gap-0.5 whitespace-nowrap">
      <div className="flex items-center gap-1">
        <span
          title={`${tramo.desdeTexto}: ${formatearFecha(tramo.desde)} → ${tramo.hastaTexto}: ${formatearFecha(tramo.hasta)}`}
          className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums ${clasesDias(tramo.dias)}`}
        >
          {marca}
          {Math.abs(tramo.dias)} d
        </span>
        {tramo.cambiado && (
          <span
            title={`${cambios} ${cambios === 1 ? 'cambio registrado' : 'cambios registrados'} en ${tramo.corto}`}
            className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-amber-600"
          >
            <i className="ri-refresh-line"></i>
            {cambios}
          </span>
        )}
      </div>
      {tramo.diasTransito !== null && (
        <>
          <span
            className={`text-[9px] font-semibold ${
              tramo.excedido ? 'text-red-600' : 'text-emerald-600'
            }`}
            title={
              tramo.excedido
                ? `Se pasó ${tramo.exceso} días del tránsito esperado: cuenta como desviación`
                : `Dentro de los ${tramo.diasTransito} días de tránsito esperados`
            }
          >
            {tramo.excedido ? (
              <>
                <i className="ri-alert-line mr-0.5"></i>exceso +{tramo.exceso} d
              </>
            ) : (
              <>
                <i className="ri-check-line mr-0.5"></i>en tránsito
              </>
            )}
          </span>
          <span className="text-[9px] text-gray-400">
            esp. {tramo.diasTransito} d · {tramo.regionTransito}
          </span>
        </>
      )}
    </div>
  );
}

export default function SeccionProyeccionDesviacion({
  filas,
  resumen,
  totalPos,
  onVerHistorial,
  onExportar,
}: SeccionProyeccionDesviacionProps) {
  const conTotal = filas.filter((fila) => fila.diasTotal !== null).length;

  const POR_PAGINA = 50;
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaActiva = Math.min(pagina, totalPaginas);
  const visibles = filas.slice((paginaActiva - 1) * POR_PAGINA, paginaActiva * POR_PAGINA);

  useEffect(() => {
    setPagina(1);
  }, [filas]);

  const kpis = [
    {
      titulo: 'POs evaluadas',
      valor: String(resumen.pos),
      detalle: `${resumen.completas} con los 3 tramos completos`,
      icono: 'ri-file-list-3-line',
      clases: 'bg-slate-100 text-slate-700',
    },
    {
      titulo: 'Desviación total promedio',
      valor: `${resumen.promedioTotal} d`,
      detalle: `Máxima ${resumen.maximaTotal} días`,
      icono: 'ri-time-line',
      clases: 'bg-amber-50 text-amber-700',
    },
    {
      titulo: 'POs con cambios',
      valor: String(resumen.conCambios),
      detalle: `${resumen.cambiosTotales} cambios registrados`,
      icono: 'ri-refresh-line',
      clases: 'bg-indigo-50 text-indigo-700',
    },
    {
      titulo: 'Atrasadas',
      valor: String(resumen.atrasadas),
      detalle: `${resumen.adelantadas} adelantadas · ${resumen.enFecha} en fecha`,
      icono: 'ri-arrow-up-line',
      clases: 'bg-red-50 text-red-700',
    },
    {
      titulo: 'Sobre el tránsito',
      valor: String(resumen.sobreTransito),
      detalle:
        resumen.conTransito === 0
          ? 'Sin puerto de embarque en las POs'
          : `${resumen.conTransito} con puerto · ${
              resumen.sobreTransito > 0
                ? `exceso medio ${resumen.excesoPromedio} d`
                : 'ninguna se pasó'
            }`,
      icono: 'ri-ship-2-line',
      clases: 'bg-orange-50 text-orange-700',
    },
  ];

  return (
    <section className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
            <i className="ri-line-chart-line text-lg"></i>
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900">Proyección de desviación</h2>
            <p className="text-xs text-gray-500 mt-0.5 max-w-3xl leading-relaxed">
              Suma encadenada de tres tramos: Carga Lista Teórica → Carga Lista Validada → ATD →
              ETA Variable. En ATD → ETA Variable se descuentan los días de tránsito del puerto de
              embarque: todo lo que los supera cuenta como desviación.
            </p>
          </div>
        </div>
        <button
          onClick={onExportar}
          disabled={filas.length === 0}
          className="self-start px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <i className="ri-download-2-line mr-1.5"></i>Exportar sección
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 px-5 py-4 bg-gray-50/50 border-y border-gray-100">
        {kpis.map((kpi) => (
          <div key={kpi.titulo} className="bg-white rounded-lg border border-gray-200 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                  {kpi.titulo}
                </p>
                <p className="text-xl font-bold text-gray-900 mt-0.5 tabular-nums">{kpi.valor}</p>
                <p className="text-[10px] text-gray-500 mt-0.5">{kpi.detalle}</p>
              </div>
              <span
                className={`w-9 h-9 flex items-center justify-center rounded-lg flex-shrink-0 ${kpi.clases}`}
              >
                <i className={`${kpi.icono} text-base`}></i>
              </span>
            </div>
          </div>
        ))}
      </div>

      <SeccionPlegable
        titulo="Comportamiento de cada tramo"
        descripcion="Promedio, máximo y cambios registrados por tramo"
        icono="ri-stack-line"
        iconoClases="bg-teal-50 text-teal-600"
        meta={
          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-semibold text-gray-500 tabular-nums">
            3 tramos
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-y border-gray-200">
                <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  Tramo
                </th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  POs con datos
                </th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  Promedio
                </th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  Máx.
                </th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  POs cambiadas
                </th>
                <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  Cambios
                </th>
                <th
                  className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap"
                  title="POs que se pasaron de los días de tránsito de su puerto de embarque"
                >
                  Sobre tránsito
                </th>
                <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                  Tendencia
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {resumen.porTramo.map((tramo) => (
                <tr key={tramo.id} className="hover:bg-gray-50/70 transition-colors">
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${tramo.chip}`}
                    >
                      {tramo.corto}
                    </span>
                    <p className="text-[10px] text-gray-400 mt-0.5 whitespace-nowrap">
                      {tramo.etiqueta}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                    {tramo.conDatos}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                      tramo.conDatos === 0
                        ? 'text-gray-300'
                        : tramo.promedio > 0
                          ? 'text-amber-600'
                          : tramo.promedio < 0
                            ? 'text-emerald-600'
                            : 'text-gray-500'
                    }`}
                  >
                    {tramo.conDatos === 0 ? '—' : formatearDias(tramo.promedio)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                    {tramo.maxima === 0 ? '—' : `${tramo.maxima} d`}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs tabular-nums whitespace-nowrap">
                    <span
                      className={
                        tramo.posCambiadas > 0 ? 'font-semibold text-gray-900' : 'text-gray-400'
                      }
                    >
                      {tramo.posCambiadas}
                    </span>
                    <span className="text-gray-300"> / {resumen.pos}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs font-semibold text-gray-700 tabular-nums whitespace-nowrap">
                    {tramo.cambios}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs tabular-nums whitespace-nowrap">
                    {tramo.conTransito === 0 ? (
                      <span className="text-gray-300">—</span>
                    ) : (
                      <span className={tramo.sobreTransito > 0 ? 'font-semibold text-red-600' : 'text-emerald-600'}>
                        {tramo.sobreTransito}
                        <span className="text-gray-300 font-normal"> / {tramo.conTransito}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[10px] whitespace-nowrap">
                    {tramo.conDatos === 0 ? (
                      <span className="text-gray-300">Sin datos</span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-0.5 text-amber-600 mr-2">
                          <i className="ri-arrow-up-line"></i>
                          {tramo.atrasan}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-emerald-600">
                          <i className="ri-arrow-down-line"></i>
                          {tramo.adelantan}
                        </span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-teal-50/40">
                <td className="px-3 py-2.5">
                  <span className="text-xs font-bold text-teal-800 whitespace-nowrap">
                    Desviación total (suma de los 3 tramos)
                  </span>
                  <p className="text-[10px] text-teal-700/70 mt-0.5">
                    Solo se suma cuando el tramo tiene sus dos fechas
                  </p>
                </td>
                <td className="px-3 py-2.5 text-right text-xs text-gray-700 tabular-nums whitespace-nowrap">
                  {conTotal}
                </td>
                <td className="px-3 py-2.5 text-right text-xs font-bold text-teal-800 tabular-nums whitespace-nowrap">
                  {conTotal === 0 ? '—' : formatearDias(resumen.promedioTotal)}
                </td>
                <td className="px-3 py-2.5 text-right text-xs text-gray-700 tabular-nums whitespace-nowrap">
                  {resumen.maximaTotal === 0 ? '—' : `${resumen.maximaTotal} d`}
                </td>
                <td className="px-3 py-2.5 text-right text-xs font-semibold text-gray-800 tabular-nums whitespace-nowrap">
                  {resumen.conCambios}
                  <span className="text-gray-400 font-normal"> / {resumen.pos}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-xs font-semibold text-gray-800 tabular-nums whitespace-nowrap">
                  {resumen.cambiosTotales}
                </td>
                <td className="px-3 py-2.5 text-right text-xs tabular-nums whitespace-nowrap">
                  {resumen.conTransito === 0 ? (
                    <span className="text-gray-300">—</span>
                  ) : (
                    <span className={resumen.sobreTransito > 0 ? 'font-semibold text-red-600' : 'text-emerald-600'}>
                      {resumen.sobreTransito}
                      <span className="text-gray-400/80 font-normal"> / {resumen.conTransito}</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-[10px] whitespace-nowrap">
                  <span className="inline-flex items-center gap-0.5 text-amber-600 mr-2">
                    <i className="ri-arrow-up-line"></i>
                    {resumen.atrasadas}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 mr-2">
                    <i className="ri-arrow-down-line"></i>
                    {resumen.adelantadas}
                  </span>
                  <span className="text-gray-400">= {resumen.enFecha}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SeccionPlegable>

      <SeccionPlegable
        titulo="Proyección por PO"
        descripcion="Los tres tramos de cada orden de compra"
        icono="ri-list-check-2"
        iconoClases="bg-slate-100 text-slate-600"
        meta={
          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-semibold text-gray-500 tabular-nums">
            {filas.length} de {totalPos}
          </span>
        }
      >
        <p className="text-[10px] text-gray-400 mb-2">
          + se fue más adelante · − se adelantó · el número junto al tramo son los cambios
          registrados. En ATD → ETA Variable se compara con el tránsito esperado del puerto de
          embarque.
        </p>

        {filas.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="w-14 h-14 mx-auto flex items-center justify-center rounded-full bg-gray-100 text-gray-400">
              <i className="ri-search-eye-line text-2xl"></i>
            </div>
            <p className="text-sm font-semibold text-gray-900 mt-3">No hay POs con ese criterio</p>
            <p className="text-xs text-gray-500 mt-1">
              Probá quitando el filtro de ruta, el de cambios o la búsqueda.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-y border-gray-200">
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Alerta
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    PO
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Etapa
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    CL Teórica → Validada
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Validada → ATD
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    ATD → ETA Var (tránsito)
                  </th>
                  <th className="text-right px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Desviación total
                  </th>
                  <th className="text-center px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Cambios
                  </th>
                  <th className="text-center px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Historial
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibles.map((fila) => {
                  const nivel = configNivel(fila.nivel);
                  return (
                    <tr key={fila.po} className="hover:bg-gray-50/70 transition-colors">
                      <td className="px-2.5 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${nivel.chip}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${nivel.punto}`}></span>
                          {nivel.etiqueta}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <span className="font-semibold text-gray-900 whitespace-nowrap">
                          {fila.po}
                        </span>
                        <p className="text-[10px] text-gray-400 whitespace-nowrap">
                          {fila.rutaLogistica || 'Sin ruta'} · {fila.paisDestino || 'Sin país'}
                        </p>
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-gray-600 whitespace-nowrap">
                        {fila.etapa || '—'}
                      </td>
                      {fila.tramos.map((tramo) => (
                        <td key={tramo.id} className="px-2.5 py-2.5">
                          <CeldaTramo tramo={tramo} />
                        </td>
                      ))}
                      <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                        {fila.diasTotal === null ? (
                          <span className="text-[11px] text-gray-300">Sin datos</span>
                        ) : (
                          <>
                            <span className={`text-xs font-bold tabular-nums ${nivel.texto}`}>
                              {formatearDias(fila.diasTotal)}
                            </span>
                            {!fila.completa && (
                              <p className="text-[9px] text-gray-400">
                                parcial · {fila.tramosMedidos} de 3
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                        {fila.cambiosTotales === 0 ? (
                          <span className="text-[10px] text-gray-400">—</span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-[10px] font-semibold text-amber-700">
                            <i className="ri-refresh-line"></i>
                            {fila.cambiosTotales}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-center">
                        <button
                          onClick={() => onVerHistorial(fila.po)}
                          title="Ver historial de fechas de la PO"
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
        {filas.length > 0 && (
          <Paginacion
            pagina={paginaActiva}
            totalPaginas={totalPaginas}
            onCambiar={setPagina}
            colorActivo="grafito"
            resumen={`Mostrando ${(paginaActiva - 1) * POR_PAGINA + 1}–${Math.min(
              paginaActiva * POR_PAGINA,
              filas.length
            )} de ${filas.length} POs`}
          />
        )}
      </SeccionPlegable>

      <div className="px-5 py-3 bg-gray-50 border-t border-gray-100">
        <p className="text-[10px] text-gray-500 leading-relaxed">
          <strong className="font-semibold text-gray-600">Cómo se lee:</strong> cada tramo muestra los
          días de diferencia entre sus dos fechas y, cuando corresponde, la cantidad de cambios
          registrados entre fotos. La desviación total suma los tres tramos de la PO. En ATD → ETA
          Variable el tránsito esperado sale del puerto de embarque —Asia 65 · Miami 15 · Colombia
          15 · Brasil 25 · Europa 30— y se marca como desviación cuando los días del tramo superan
          ese número.
        </p>
      </div>
    </section>
  );
}