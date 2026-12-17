import { useCallback, useEffect, useState } from 'react';
import { formatearEntero } from '@/lib/agenteCarga';
import {
  cargarResumenGerencial,
  OPCIONES_PERIODO,
  rangoPeriodo,
  type ResumenGerencial,
} from '@/lib/gerencial';
import { configNivel, formatearDias, type NivelDesviacion } from '@/lib/desviacionFechas';

const NIVELES: Record<string, NivelDesviacion> = {
  verde: 'verde',
  'amarillo-claro': 'amarillo-claro',
  amarillo: 'amarillo',
  rojo: 'rojo',
};

export default function Gerencial() {
  const [periodo, setPeriodo] = useState('mes-actual');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [datos, setDatos] = useState<ResumenGerencial | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const { inicio, fin } = rangoPeriodo(periodo, desde, hasta);
      const resumen = await cargarResumenGerencial(inicio, fin);
      setDatos(resumen);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el panel gerencial.');
      setDatos(null);
    } finally {
      setCargando(false);
    }
  }, [periodo, desde, hasta]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const maxEstado = datos ? Math.max(1, ...datos.porEstado.map((e) => e.total)) : 1;
  const maxTendencia = datos ? Math.max(1, ...datos.tendencia.map((t) => t.total)) : 1;

  const kpis = datos
    ? [
        {
          id: 'expedientes',
          titulo: 'Expedientes del período',
          valor: formatearEntero(datos.expedientes.total),
          detalle: `${formatearEntero(datos.expedientes.dropship)} Dropship · ${formatearEntero(datos.expedientes.zf)} ZF`,
          icono: 'ri-file-list-3-line',
          clases: 'bg-teal-50 text-teal-700',
        },
        {
          id: 'entregados',
          titulo: 'Entregados',
          valor: `${datos.expedientes.porcentajeEntregado}%`,
          detalle: `${formatearEntero(datos.expedientes.entregados)} de ${formatearEntero(datos.expedientes.total)}`,
          icono: 'ri-checkbox-circle-line',
          clases: 'bg-emerald-50 text-emerald-700',
        },
        {
          id: 'proceso',
          titulo: 'En proceso',
          valor: formatearEntero(datos.expedientes.enProceso),
          detalle: 'Sin cerrar todavía',
          icono: 'ri-loader-3-line',
          clases: 'bg-sky-50 text-sky-700',
        },
        {
          id: 'sin-etd',
          titulo: 'Sin ETD',
          valor: formatearEntero(datos.expedientes.sinEtd),
          detalle: 'Expedientes sin fecha de embarque',
          icono: 'ri-calendar-close-line',
          clases: 'bg-amber-50 text-amber-700',
        },
        {
          id: 'etd-pendientes',
          titulo: 'Cambios de ETD pendientes',
          valor: formatearEntero(datos.etd.pendientes),
          detalle: `${formatearEntero(datos.etd.aprobadas)} aprobadas · ${formatearEntero(datos.etd.rechazadas)} rechazadas`,
          icono: 'ri-calendar-2-line',
          clases: 'bg-violet-50 text-violet-700',
        },
        {
          id: 'desviacion',
          titulo: 'Desviación de fechas',
          valor: `${datos.desviacion.promedio} d`,
          detalle: `${formatearEntero(datos.desviacion.posConCambios)} POs con cambios`,
          icono: 'ri-git-branch-line',
          clases: 'bg-red-50 text-red-700',
        },
      ]
    : [];

  return (
    <div className="p-6 lg:p-8 space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 flex items-center justify-center bg-gray-900 rounded-lg flex-shrink-0">
            <i className="ri-bar-chart-2-line text-white text-xl"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Panel Gerencial</h1>
            <p className="text-sm text-gray-500 mt-0.5 max-w-3xl">
              Vista consolidada de todas las áreas para la gerencia: expedientes, cambios de ETD,
              asignación de carga y desviación de fechas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2 flex-shrink-0">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
              Período
            </label>
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 cursor-pointer"
            >
              {OPCIONES_PERIODO.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>{opcion.etiqueta}</option>
              ))}
            </select>
          </div>
          {periodo === 'personalizado' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Desde
                </label>
                <input
                  type="date"
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                  className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Hasta
                </label>
                <input
                  type="date"
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                  className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
                />
              </div>
            </>
          )}
          <button
            onClick={cargar}
            className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-refresh-line mr-1.5"></i>Actualizar
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-2">
          <i className="ri-error-warning-line text-red-600 mt-0.5"></i>
          <div className="flex-1">
            <p className="text-sm text-red-700">{error}</p>
            <button onClick={cargar} className="mt-2 text-sm font-medium text-red-700 underline cursor-pointer">
              Reintentar
            </button>
          </div>
        </div>
      )}

      {cargando ? (
        <div className="bg-white rounded-xl border border-gray-200 py-20 text-center">
          <i className="ri-loader-4-line animate-spin text-3xl text-teal-600"></i>
          <p className="mt-3 text-sm text-gray-500">Consolidando la información del período...</p>
        </div>
      ) : !datos ? (
        <div className="bg-white rounded-xl border border-gray-200 px-6 py-14 text-center">
          <div className="w-16 h-16 mx-auto flex items-center justify-center rounded-full bg-gray-100 text-gray-500">
            <i className="ri-bar-chart-box-line text-3xl"></i>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mt-4">Sin información del período</h2>
          <p className="text-sm text-gray-500 mt-1 max-w-lg mx-auto">
            No se encontraron expedientes con fecha de asignado dentro del rango elegido. Probá con otro
            período.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {kpis.map((kpi) => (
              <div key={kpi.id} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                      {kpi.titulo}
                    </p>
                    <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{kpi.valor}</p>
                    <p className="text-[11px] text-gray-500 mt-1">{kpi.detalle}</p>
                  </div>
                  <span className={`w-10 h-10 flex items-center justify-center rounded-lg flex-shrink-0 ${kpi.clases}`}>
                    <i className={`${kpi.icono} text-lg`}></i>
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                    <i className="ri-list-check-2"></i>
                  </span>
                  <h2 className="text-sm font-semibold text-gray-900">Expedientes por estado</h2>
                </div>
                <span className="text-[11px] text-gray-400">{formatearEntero(datos.expedientes.total)} en total</span>
              </div>
              {datos.porEstado.length === 0 ? (
                <p className="text-xs text-gray-400">Sin expedientes en el período.</p>
              ) : (
                <ul className="space-y-3">
                  {datos.porEstado.slice(0, 8).map((item) => (
                    <li key={item.estado} className="flex items-center gap-3">
                      <span className="w-32 text-xs font-medium text-gray-700 truncate" title={item.estado}>
                        {item.estado}
                      </span>
                      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-500 rounded-full"
                          style={{ width: `${Math.round((item.total / maxEstado) * 100)}%` }}
                        ></div>
                      </div>
                      <span className="w-10 text-right text-xs font-semibold text-gray-900 tabular-nums">
                        {formatearEntero(item.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                  <i className="ri-focus-3-line"></i>
                </span>
                <h2 className="text-sm font-semibold text-gray-900">Carga y cambios</h2>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'POs asignadas', valor: formatearEntero(datos.carga.pos) },
                  { label: 'Proveedores', valor: formatearEntero(datos.carga.proveedores) },
                  { label: 'Sin proveedor', valor: formatearEntero(datos.carga.sinProveedor) },
                  { label: 'Solicitudes ETD', valor: formatearEntero(datos.etd.total) },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{item.label}</p>
                    <p className="text-lg font-bold text-gray-900 mt-0.5 tabular-nums">{item.valor}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-gray-100">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-2">
                  Desviación de fechas
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-1 rounded-full bg-gray-100 text-[11px] font-medium text-gray-700 whitespace-nowrap">
                    {formatearEntero(datos.desviacion.fotos)} fotos
                  </span>
                  <span className="px-2 py-1 rounded-full bg-emerald-50 text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                    {formatearEntero(datos.desviacion.posMonitoreadas - datos.desviacion.posConCambios)} sin cambios
                  </span>
                  <span className="px-2 py-1 rounded-full bg-amber-50 text-[11px] font-medium text-amber-800 whitespace-nowrap">
                    {formatearEntero(datos.desviacion.amarillos)} en advertencia
                  </span>
                  <span className="px-2 py-1 rounded-full bg-red-50 text-[11px] font-medium text-red-700 whitespace-nowrap">
                    {formatearEntero(datos.desviacion.rojos)} críticas
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-red-50 text-red-700">
                  <i className="ri-alarm-warning-line"></i>
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-gray-900">Mayores desviaciones</h2>
                  <p className="text-[11px] text-gray-500">POs con más días movidos entre fotos</p>
                </div>
              </div>
              {datos.topDesviaciones.length === 0 ? (
                <p className="text-xs text-gray-400">
                  Todavía no hay cambios registrados. Se necesitan al menos dos fotos diarias.
                </p>
              ) : (
                <ul className="space-y-2">
                  {datos.topDesviaciones.map((item) => {
                    const nivel = configNivel(NIVELES[item.nivel] || 'verde');
                    return (
                      <li
                        key={item.po}
                        className="flex items-center gap-2 rounded-lg border border-gray-100 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-gray-900 truncate">{item.po}</p>
                          <p className="text-[10px] text-gray-400 truncate">
                            {item.proveedor || 'Sin proveedor'} · {item.etapa || 'Sin etapa'}
                          </p>
                        </div>
                        <span className="text-[10px] text-gray-500 whitespace-nowrap">
                          {item.cambios} {item.cambios === 1 ? 'cambio' : 'cambios'}
                        </span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${nivel.chip}`}>
                          {formatearDias(item.dias)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                  <i className="ri-line-chart-line"></i>
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-gray-900">Tendencia mensual</h2>
                  <p className="text-[11px] text-gray-500">Expedientes solicitados por mes</p>
                </div>
              </div>
              {datos.tendencia.length === 0 ? (
                <p className="text-xs text-gray-400">Sin datos para graficar en el período.</p>
              ) : (
                <div className="flex items-end justify-between gap-2 h-40">
                  {datos.tendencia.map((item) => (
                    <div key={item.etiqueta} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-semibold text-gray-700 tabular-nums">{item.total}</span>
                      <div
                        className="w-full bg-teal-500/80 rounded-t-md"
                        style={{ height: `${Math.max(6, Math.round((item.total / maxTendencia) * 110))}px` }}
                      ></div>
                      <span className="text-[10px] text-gray-500 whitespace-nowrap">{item.etiqueta}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-3">
            <p className="text-[11px] text-gray-500 leading-relaxed">
              Período analizado: {datos.periodo.inicio} → {datos.periodo.fin}. Los expedientes se cuentan por su
              fecha de asignado; la desviación usa el histórico completo de fotos de fechas.
            </p>
          </div>
        </>
      )}
    </div>
  );
}