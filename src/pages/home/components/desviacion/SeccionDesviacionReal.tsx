import { Fragment, useEffect, useState } from 'react';
import Paginacion from '@/components/feature/Paginacion';
import SeccionPlegable from '@/components/feature/SeccionPlegable';
import { configNivel, formatearDias, formatearFecha } from '@/lib/desviacionFechas';
import type {
  FilaDesviacionReal,
  ResumenProveedorReal,
  ResumenReal,
} from '@/lib/desviacionProyeccion';

interface SeccionDesviacionRealProps {
  filas: FilaDesviacionReal[];
  resumen: ResumenReal;
  porProveedor: ResumenProveedorReal[];
  totalPos: number;
  rutaActiva: string;
  onVerHistorial: (po: string) => void;
  onExportar: () => void;
}

export default function SeccionDesviacionReal({
  filas,
  resumen,
  porProveedor,
  totalPos,
  rutaActiva,
  onVerHistorial,
  onExportar,
}: SeccionDesviacionRealProps) {
  const POR_PAGINA = 50;
  const [pagina, setPagina] = useState(1);
  const [proveedoresAbiertos, setProveedoresAbiertos] = useState<string[]>([]);

  const alternarProveedor = (proveedor: string) => {
    setProveedoresAbiertos((prev) =>
      prev.includes(proveedor)
        ? prev.filter((item) => item !== proveedor)
        : [...prev, proveedor]
    );
  };
  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaActiva = Math.min(pagina, totalPaginas);
  const visibles = filas.slice((paginaActiva - 1) * POR_PAGINA, paginaActiva * POR_PAGINA);

  useEffect(() => {
    setPagina(1);
  }, [filas]);

  const kpis = [
    {
      titulo: 'POs con ATA',
      valor: String(resumen.conAta),
      detalle: `${resumen.pos} POs en el reporte`,
      icono: 'ri-anchor-line',
      clases: 'bg-teal-50 text-teal-700',
    },
    {
      titulo: 'En tránsito',
      valor: String(resumen.pendientes),
      detalle: 'Todavía sin ATA registrada',
      icono: 'ri-ship-line',
      clases: 'bg-slate-100 text-slate-700',
    },
    {
      titulo: 'Desviación real promedio',
      valor: `${resumen.promedio} d`,
      detalle: `Máxima ${resumen.maxima} días`,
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
  ];

  return (
    <section className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-amber-50 text-amber-600 flex-shrink-0">
            <i className="ri-flag-line text-lg"></i>
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900">Desviación real</h2>
            <p className="text-xs text-gray-500 mt-0.5 max-w-3xl leading-relaxed">
              Carga Lista Teórica vs ATA: los días que realmente pasaron desde que la carga quedó
              lista hasta que llegó. El detalle por proveedor y por PO se puede plegar.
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

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 px-5 py-4 bg-gray-50/50 border-y border-gray-100">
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
        titulo="Desviación real por proveedor"
        descripcion="Desplegá un proveedor para ver sus rutas logísticas"
        icono="ri-truck-line"
        iconoClases="bg-indigo-50 text-indigo-600"
        meta={
          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-semibold text-gray-500 tabular-nums">
            {porProveedor.length}
          </span>
        }
      >
        {porProveedor.length === 0 ? (
          <p className="text-xs text-gray-400 py-4">
            Sin proveedores de servicio en las POs filtradas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-y border-gray-200">
                  <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Proveedor
                  </th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    POs
                  </th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Con ATA
                  </th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Promedio
                  </th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Máx.
                  </th>
                  <th className="text-left px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Tendencia
                  </th>
                  <th className="text-right px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Con cambios
                  </th>
                  <th className="text-center px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Rutas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {porProveedor.map((proveedor) => {
                  const abierto = proveedoresAbiertos.includes(proveedor.proveedor);
                  return (
                    <Fragment key={proveedor.proveedor}>
                      <tr
                        onClick={() => alternarProveedor(proveedor.proveedor)}
                        className={`cursor-pointer transition-colors ${
                          abierto ? 'bg-indigo-50/40' : 'hover:bg-gray-50/70'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <span className="flex items-center gap-1.5">
                            <i
                              className={`ri-arrow-right-s-line text-gray-400 transition-transform ${
                                abierto ? 'rotate-90' : ''
                              }`}
                            ></i>
                            <span className="text-xs font-semibold text-gray-900 whitespace-nowrap">
                              {proveedor.proveedor}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                          {proveedor.pos}
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                          {proveedor.conAta}
                          {proveedor.pendientes > 0 && (
                            <span className="block text-[10px] text-gray-400">
                              {proveedor.pendientes} en tránsito
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                            proveedor.conAta === 0
                              ? 'text-gray-300'
                              : proveedor.promedio > 0
                                ? 'text-amber-600'
                                : proveedor.promedio < 0
                                  ? 'text-emerald-600'
                                  : 'text-gray-500'
                          }`}
                        >
                          {proveedor.conAta === 0 ? '—' : formatearDias(proveedor.promedio)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                          {proveedor.maxima === 0 ? '—' : `${proveedor.maxima} d`}
                        </td>
                        <td className="px-3 py-2.5 text-[10px] whitespace-nowrap">
                          <span className="inline-flex items-center gap-0.5 text-amber-600 mr-2">
                            <i className="ri-arrow-up-line"></i>
                            {proveedor.atrasadas}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-emerald-600">
                            <i className="ri-arrow-down-line"></i>
                            {proveedor.adelantadas}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs font-semibold text-gray-700 tabular-nums whitespace-nowrap">
                          {proveedor.conCambios}
                          {proveedor.cambiosTotales > 0 && (
                            <span className="block text-[10px] font-normal text-gray-400">
                              {proveedor.cambiosTotales} cambios
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-semibold text-gray-600 tabular-nums">
                            {proveedor.rutas.length}
                          </span>
                        </td>
                      </tr>
                      {abierto && (
                        <tr key={`${proveedor.proveedor}-rutas`} className="bg-gray-50/60">
                          <td colSpan={8} className="px-3 py-3">
                            {proveedor.rutas.length === 0 ? (
                              <p className="text-[11px] text-gray-400">
                                Este proveedor no tiene ruta logística cargada.
                              </p>
                            ) : (
                              <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="bg-gray-50 border-b border-gray-200">
                                      <th className="text-left px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Ruta logística
                                      </th>
                                      <th className="text-right px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        POs
                                      </th>
                                      <th className="text-right px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Con ATA
                                      </th>
                                      <th className="text-right px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Promedio
                                      </th>
                                      <th className="text-right px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Máx.
                                      </th>
                                      <th className="text-left px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Tendencia
                                      </th>
                                      <th className="text-right px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                                        Con cambios
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100">
                                    {proveedor.rutas.map((ruta) => (
                                      <tr key={ruta.ruta} className="hover:bg-gray-50/70">
                                        <td className="px-3 py-2 text-xs text-gray-700 whitespace-nowrap">
                                          {ruta.ruta}
                                        </td>
                                        <td className="px-3 py-2 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                                          {ruta.pos}
                                        </td>
                                        <td className="px-3 py-2 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                                          {ruta.conAta}
                                        </td>
                                        <td
                                          className={`px-3 py-2 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                                            ruta.conAta === 0
                                              ? 'text-gray-300'
                                              : ruta.promedio > 0
                                                ? 'text-amber-600'
                                                : ruta.promedio < 0
                                                  ? 'text-emerald-600'
                                                  : 'text-gray-500'
                                          }`}
                                        >
                                          {ruta.conAta === 0 ? '—' : formatearDias(ruta.promedio)}
                                        </td>
                                        <td className="px-3 py-2 text-right text-xs text-gray-600 tabular-nums whitespace-nowrap">
                                          {ruta.maxima === 0 ? '—' : `${ruta.maxima} d`}
                                        </td>
                                        <td className="px-3 py-2 text-[10px] whitespace-nowrap">
                                          <span className="inline-flex items-center gap-0.5 text-amber-600 mr-2">
                                            <i className="ri-arrow-up-line"></i>
                                            {ruta.atrasadas}
                                          </span>
                                          <span className="inline-flex items-center gap-0.5 text-emerald-600">
                                            <i className="ri-arrow-down-line"></i>
                                            {ruta.adelantadas}
                                          </span>
                                        </td>
                                        <td className="px-3 py-2 text-right text-xs font-semibold text-gray-700 tabular-nums whitespace-nowrap">
                                          {ruta.conCambios}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SeccionPlegable>

      <SeccionPlegable
        titulo="Desviación real por PO"
        descripcion="Una fila por cada orden de compra"
        icono="ri-list-check-2"
        iconoClases="bg-slate-100 text-slate-600"
        meta={
          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-semibold text-gray-500 tabular-nums">
            {filas.length} de {totalPos}
          </span>
        }
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-[10px] text-gray-400">
            + se fue más adelante · − se adelantó
            {rutaActiva && (
              <span className="ml-1 text-teal-700 font-medium">· ruta: {rutaActiva}</span>
            )}
          </p>
        </div>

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
                    Ruta logística
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    CL Teórica
                  </th>
                  <th className="text-left px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    ATA
                  </th>
                  <th className="text-right px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
                    Diferencia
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
                        {fila.pendiente ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap bg-slate-50 text-slate-600 border-slate-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                            En tránsito
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${nivel.chip}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${nivel.punto}`}></span>
                            {nivel.etiqueta}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <span className="font-semibold text-gray-900 whitespace-nowrap">
                          {fila.po}
                        </span>
                        <p className="text-[10px] text-gray-400 whitespace-nowrap">
                          {fila.proveedorServicio || 'Sin proveedor'} · {fila.paisDestino || 'Sin país'}
                        </p>
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-gray-600 whitespace-nowrap">
                        {fila.etapa || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-gray-600 whitespace-nowrap">
                        {fila.rutaLogistica || 'Sin ruta'}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs text-gray-700 tabular-nums whitespace-nowrap">
                        {formatearFecha(fila.cargaListaTeorica)}
                      </td>
                      <td className="px-2.5 py-2.5 text-xs tabular-nums whitespace-nowrap">
                        {fila.ata ? (
                          <span className="text-gray-700">{formatearFecha(fila.ata)}</span>
                        ) : (
                          <span className="text-gray-300">Pendiente</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                        {fila.dias === null ? (
                          <span className="text-[11px] text-gray-300">—</span>
                        ) : (
                          <span className={`text-xs font-bold tabular-nums ${nivel.texto}`}>
                            {formatearDias(fila.dias)}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                        {fila.cambios + fila.cambiosFechas === 0 ? (
                          <span className="text-[10px] text-gray-400">—</span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-[10px] font-semibold text-amber-700">
                            <i className="ri-refresh-line"></i>
                            {fila.cambios + fila.cambiosFechas}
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
          <strong className="font-semibold text-gray-600">Cómo se lee:</strong> la diferencia es ATA
          menos Carga Lista Teórica. Las POs sin ATA figuran como en tránsito y no entran en el
          promedio. Los cambios indican cuántas veces se movió esa diferencia o alguna de las dos
          fechas entre fotos.
        </p>
      </div>
    </section>
  );
}