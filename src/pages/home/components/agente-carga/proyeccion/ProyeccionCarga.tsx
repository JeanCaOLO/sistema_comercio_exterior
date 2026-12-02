import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatearEntero } from '@/lib/agenteCarga';
import { descargarExcel } from '@/lib/exportar';
import {
  cargarProyeccion,
  construirProyeccion,
  conteoPorRegion,
  crearSemana,
  filtrarDetalle,
  formatearFechaCorta,
  lunesDeSemana,
  opcionesSemana,
  semanaActual,
  semanaIsoDeFecha,
  semanasDesde,
  TRANSITO_POR_REGION,
  DIAS_PRODUCCION,
  type EtapaProyeccion,
  type MetaProyeccion,
  type PoProyeccion,
  type SemanaProyeccion,
} from '@/lib/proyeccionCarga';
import MultiSelectFiltro, { type OpcionMultiSelect } from '@/pages/home/components/MultiSelectFiltro';
import TarjetasProyeccion from './TarjetasProyeccion';
import TablaProyeccionSemanal from './TablaProyeccionSemanal';
import ModalCargarProyeccionExcel from './ModalCargarProyeccionExcel';
import ModalDetalleProyeccion from './ModalDetalleProyeccion';

interface ProyeccionCargaProps {
  usuario: string;
}

const COLUMNAS_REQUERIDAS = [
  'N° Orden de Compra (PO)',
  'Etapa',
  'Origen / Región',
  'Fecha Carga Lista Variable',
  'ETD Variable / ETD Inicial',
  'ETA Estimado',
];

const OPCIONES_SEMANAS = [4, 8, 12, 16, 20, 26];

const dosDigitos = (numero: number) => String(numero).padStart(2, '0');

export default function ProyeccionCarga({ usuario }: ProyeccionCargaProps) {
  const [pos, setPos] = useState<PoProyeccion[]>([]);
  const [meta, setMeta] = useState<MetaProyeccion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [modalCarga, setModalCarga] = useState(false);
  const [semanaClave, setSemanaClave] = useState(() => {
    const actual = semanaActual();
    return crearSemana(actual.anio, actual.numero).clave;
  });
  const [cantidad, setCantidad] = useState(12);
  const [aplicado, setAplicado] = useState<{ anio: number; numero: number; cantidad: number }>(() => ({
    ...semanaActual(),
    cantidad: 12,
  }));
  const [detalle, setDetalle] = useState<{ etapa: EtapaProyeccion; semana: SemanaProyeccion } | null>(null);
  const [rutasSeleccionadas, setRutasSeleccionadas] = useState<string[]>([]);

  const opciones = useMemo(() => opcionesSemana(52, 104), []);

  const cargar = useCallback(async (inicial = false) => {
    setCargando(true);
    setError('');
    try {
      const resultado = await cargarProyeccion();
      setPos(resultado.pos);
      setMeta(resultado.meta);

      if (inicial) {
        const fechas = resultado.pos
          .map((p) => p.fechaProyectada)
          .filter((f): f is string => Boolean(f))
          .sort();
        const actual = semanaActual();
        const lunesActual = lunesDeSemana(actual.anio, actual.numero);
        if (fechas.length > 0) {
          const primera = semanaIsoDeFecha(fechas[0]);
          if (primera) {
            const inicio = crearSemana(primera.anio, primera.numero);
            if (inicio.lunes > lunesActual) {
              setSemanaClave(inicio.clave);
              setAplicado({ anio: primera.anio, numero: primera.numero, cantidad: 12 });
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la proyección guardada.');
      setPos([]);
      setMeta(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar(true);
  }, [cargar]);

  const semanas = useMemo(
    () => semanasDesde(aplicado.anio, aplicado.numero, aplicado.cantidad),
    [aplicado]
  );

  // ---- Filtro por Ruta Logística ----
  const opcionesRutas = useMemo<OpcionMultiSelect[]>(() => {
    const mapa = new Map<string, number>();
    pos.forEach((p) => {
      const valor = (p.rutaLogistica || '').trim();
      mapa.set(valor, (mapa.get(valor) || 0) + 1);
    });
    return Array.from(mapa.entries())
      .sort((a, b) => {
        if (a[0] === '') return 1;
        if (b[0] === '') return -1;
        return a[0].localeCompare(b[0], 'es');
      })
      .map(([valor, total]) => ({
        value: valor,
        label: `${valor || 'Sin ruta logística'} · ${formatearEntero(total)}`,
      }));
  }, [pos]);

  const posFiltradas = useMemo(() => {
    if (rutasSeleccionadas.length === 0) return pos;
    return pos.filter((p) => rutasSeleccionadas.includes((p.rutaLogistica || '').trim()));
  }, [pos, rutasSeleccionadas]);

  const proyeccion = useMemo(() => construirProyeccion(posFiltradas, semanas), [posFiltradas, semanas]);

  const sinFecha = useMemo(
    () => posFiltradas.filter((p) => p.etapaProyeccion && !p.fechaProyectada).length,
    [posFiltradas]
  );

  const regiones = useMemo(() => conteoPorRegion(posFiltradas), [posFiltradas]);

  const rangoTexto = semanas.length > 0
    ? `${semanas[0].corta} → ${semanas[semanas.length - 1].corta}`
    : 'Sin rango';

  const aplicar = () => {
    const elegida = opciones.find((o) => o.clave === semanaClave);
    if (!elegida) return;
    setAplicado({ anio: elegida.anio, numero: elegida.numero, cantidad });
  };

  const exportarMatriz = () => {
    const filas = proyeccion.filas.map((fila) => {
      const registro: Record<string, unknown> = { Etapa: fila.nombre };
      semanas.forEach((s) => {
        registro[`S${dosDigitos(s.numero)} ${s.anio}`] = fila.porSemana[s.clave] || 0;
      });
      registro.Total = fila.total;
      return registro;
    });

    const totales: Record<string, unknown> = { Etapa: 'Total por semana' };
    semanas.forEach((s) => {
      totales[`S${dosDigitos(s.numero)} ${s.anio}`] = proyeccion.totalPorSemana[s.clave] || 0;
    });
    totales.Total = proyeccion.total;

    descargarExcel(
      `proyeccion-llegadas-${aplicado.anio}-S${dosDigitos(aplicado.numero)}.xlsx`,
      [...filas, totales]
    );
  };

  const detallePos = useMemo(
    () => (detalle ? filtrarDetalle(posFiltradas, detalle.etapa, detalle.semana) : []),
    [detalle, posFiltradas]
  );

  const primera = semanas[0];
  const ultima = semanas[semanas.length - 1];

  return (
    <div className="p-6 lg:p-8 space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 flex items-center justify-center bg-teal-600 rounded-lg flex-shrink-0">
            <i className="ri-line-chart-line text-white text-xl"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Proyección de Llegadas</h1>
            <p className="text-sm text-gray-500 mt-0.5 max-w-3xl">
              Estima en qué semana del año van a llegar las cargas según la etapa de cada PO. Se calcula desde el
              Excel de POs Activas y queda guardado en la base.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            onClick={() => cargar(false)}
            className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-refresh-line mr-1.5"></i>Actualizar
          </button>
          <button
            onClick={exportarMatriz}
            disabled={proyeccion.total === 0}
            className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <i className="ri-download-2-line mr-1.5"></i>Excel
          </button>
          <button
            onClick={() => setModalCarga(true)}
            className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-upload-2-line mr-1.5"></i>Cargar Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-2">
          <i className="ri-error-warning-line text-red-600 mt-0.5"></i>
          <div className="flex-1">
            <p className="text-sm text-red-700">{error}</p>
            <button
              onClick={() => cargar(false)}
              className="mt-2 text-sm font-medium text-red-700 underline cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}

      {cargando ? (
        <div className="bg-white rounded-xl border border-gray-200 py-20 text-center">
          <i className="ri-loader-4-line animate-spin text-3xl text-teal-600"></i>
          <p className="mt-3 text-sm text-gray-500">Cargando la proyección guardada...</p>
        </div>
      ) : pos.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 px-6 py-14 text-center">
          <div className="w-16 h-16 mx-auto flex items-center justify-center rounded-full bg-teal-50 text-teal-600">
            <i className="ri-file-excel-2-line text-3xl"></i>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mt-4">Todavía no hay una proyección cargada</h2>
          <p className="text-sm text-gray-500 mt-1 max-w-lg mx-auto">
            Sube el Excel de POs Activas y el sistema calculará en qué semana llega cada carga, separando
            Producción, Booking y Tránsito.
          </p>
          <button
            onClick={() => setModalCarga(true)}
            className="mt-5 px-5 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-upload-2-line mr-1.5"></i>Subir Excel
          </button>

          <div className="mt-8 max-w-2xl mx-auto text-left bg-gray-50/70 border border-gray-100 rounded-xl p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
              Columnas que se usan del archivo
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COLUMNAS_REQUERIDAS.map((columna) => (
                <li key={columna} className="flex items-center gap-2 text-xs text-gray-600">
                  <i className="ri-check-line text-teal-600"></i>
                  {columna}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
              Es el mismo archivo que ya usas en Asignación de Agentes de Carga. Solo se proyectan las POs en
              Producción, Booking y En Tránsito; las demás etapas no entran en el cálculo.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1.5">
                  Semana desde
                </label>
                <select
                  value={semanaClave}
                  onChange={(e) => setSemanaClave(e.target.value)}
                  className="w-full sm:w-56 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 cursor-pointer"
                >
                  {opciones.map((o) => (
                    <option key={o.clave} value={o.clave}>{o.etiqueta}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1.5">
                  Semanas a proyectar
                </label>
                <select
                  value={cantidad}
                  onChange={(e) => setCantidad(Number(e.target.value))}
                  className="w-full sm:w-40 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 cursor-pointer"
                >
                  {OPCIONES_SEMANAS.map((n) => (
                    <option key={n} value={n}>{n} semanas</option>
                  ))}
                </select>
              </div>
              <button
                onClick={aplicar}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <i className="ri-play-line mr-1.5"></i>Aplicar
              </button>
              <div className="min-w-0 w-full sm:w-64">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1.5">
                  Ruta logística
                </label>
                <MultiSelectFiltro
                  opciones={opcionesRutas}
                  seleccionados={rutasSeleccionadas}
                  onChange={setRutasSeleccionadas}
                  placeholder="Todas las rutas"
                  icono="ri-route-line"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-teal-50 text-teal-700 text-xs font-medium whitespace-nowrap">
                <i className="ri-calendar-check-line"></i>
                {primera?.etiqueta} → {ultima?.etiqueta}
              </span>
              {rutasSeleccionadas.map((ruta) => (
                <span
                  key={ruta || 'sin-ruta'}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-teal-600 text-white text-xs font-medium whitespace-nowrap"
                >
                  <i className="ri-route-line text-[11px]"></i>
                  {ruta || 'Sin ruta logística'}
                  <button
                    onClick={() => setRutasSeleccionadas((prev) => prev.filter((r) => r !== ruta))}
                    className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-white/20 transition-colors cursor-pointer"
                    aria-label={`Quitar ${ruta || 'Sin ruta logística'}`}
                  >
                    <i className="ri-close-line text-[11px]"></i>
                  </button>
                </span>
              ))}
              {rutasSeleccionadas.length > 1 && (
                <button
                  onClick={() => setRutasSeleccionadas([])}
                  className="text-[11px] font-medium text-gray-500 hover:text-red-600 underline whitespace-nowrap cursor-pointer"
                >
                  Quitar todas
                </button>
              )}
              {rutasSeleccionadas.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-amber-50 text-amber-800 text-xs font-medium whitespace-nowrap">
                  <i className="ri-filter-3-line"></i>
                  {formatearEntero(posFiltradas.length)} de {formatearEntero(pos.length)} POs
                </span>
              )}
              {meta && (
                <span className="text-[11px] text-gray-400">
                  {meta.archivo} · {formatearEntero(meta.totalPos)} POs ·{' '}
                  {new Date(meta.cargadoAt).toLocaleDateString('es-CR')}
                </span>
              )}
            </div>
          </div>

          <TarjetasProyeccion proyeccion={proyeccion} semanas={semanas} sinFecha={sinFecha} />

          <TablaProyeccionSemanal
            proyeccion={proyeccion}
            semanas={semanas}
            onVerDetalle={(etapa, semana) => setDetalle({ etapa, semana })}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                  <i className="ri-list-check"></i>
                </span>
                <h3 className="text-sm font-semibold text-gray-900">Reglas de la proyección</h3>
              </div>
              <ul className="space-y-2.5">
                <li className="flex items-start gap-2">
                  <span className="w-9 h-9 flex items-center justify-center rounded-md bg-violet-50 text-violet-700 text-[10px] font-bold flex-shrink-0">
                    +{DIAS_PRODUCCION}
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-gray-800">Producción</p>
                    <p className="text-[11px] text-gray-500">Fecha Carga Lista Variable + {DIAS_PRODUCCION} días + tránsito del origen.</p>
                    <p className="text-[10px] text-gray-400">Si la variable viene vacía, usa la Teórica.</p>
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-9 h-9 flex items-center justify-center rounded-md bg-emerald-50 text-emerald-700 flex-shrink-0">
                    <i className="ri-ship-line"></i>
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-gray-800">Booking</p>
                    <p className="text-[11px] text-gray-500">ETD Variable + días de tránsito del origen.</p>
                    <p className="text-[10px] text-gray-400">Si la variable viene vacía, usa el ETD Inicial.</p>
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-9 h-9 flex items-center justify-center rounded-md bg-teal-50 text-teal-700 flex-shrink-0">
                    <i className="ri-anchor-line"></i>
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-gray-800">En Tránsito</p>
                    <p className="text-[11px] text-gray-500">ETA Estimado o ETA Variable, el que esté cargado.</p>
                  </div>
                </li>
              </ul>
              <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
                Se considera una sola fecha por orden y etapa para evitar doble conteo. Las etapas Ingresada,
                Puerto, Recibiendo CDI y Consolidador no se proyectan.
              </p>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                  <i className="ri-earth-line"></i>
                </span>
                <h3 className="text-sm font-semibold text-gray-900">Tránsito aplicado por origen</h3>
              </div>
              <ul className="space-y-2">
                {regiones.map((r) => {
                  const pct = posFiltradas.length > 0 ? Math.round((r.total / posFiltradas.length) * 100) : 0;
                  return (
                    <li key={r.region} className="flex items-center gap-3">
                      <span className="w-20 text-xs font-medium text-gray-700 whitespace-nowrap">{r.region}</span>
                      <span className="w-16 text-[11px] text-gray-500 whitespace-nowrap">
                        {TRANSITO_POR_REGION[r.region]} días
                      </span>
                      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-teal-500 rounded-full" style={{ width: `${pct}%` }}></div>
                      </div>
                      <span className="w-10 text-right text-xs font-semibold text-gray-700 tabular-nums">
                        {formatearEntero(r.total)}
                      </span>
                    </li>
                  );
                })}
                {regiones.length === 0 && (
                  <li className="text-xs text-gray-400">Sin POs proyectadas.</li>
                )}
              </ul>
              {sinFecha > 0 && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mt-3 leading-relaxed">
                  {formatearEntero(sinFecha)} POs están sin fecha proyectada porque les falta la fecha base de su
                  etapa.
                </p>
              )}
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-[11px] text-gray-500 leading-relaxed">
              Las semanas son ISO (lunes a domingo). La fecha de cada semana es {primera ? formatearFechaCorta(primera.lunes) : '—'} y
              el rango completo va de {primera ? formatearFechaCorta(primera.lunes) : '—'} a {ultima ? formatearFechaCorta(ultima.domingo) : '—'}.
            </p>
            <button
              onClick={() => setModalCarga(true)}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              <i className="ri-upload-2-line mr-1"></i>Actualizar con un Excel nuevo
            </button>
          </div>
        </>
      )}

      {modalCarga && (
        <ModalCargarProyeccionExcel
          usuario={usuario}
          metaActual={meta}
          onClose={() => setModalCarga(false)}
          onGuardado={() => {
            setModalCarga(false);
            setRutasSeleccionadas([]);
            cargar(true);
          }}
        />
      )}

      {detalle && (
        <ModalDetalleProyeccion
          etapa={detalle.etapa}
          semana={detalle.semana}
          pos={detallePos}
          onClose={() => setDetalle(null)}
        />
      )}
    </div>
  );
}