import { useCallback, useEffect, useMemo, useState } from 'react';
import { descargarExcelHojas } from '@/lib/exportar';
import {
  calcularDesviaciones,
  cargarHistoricoFechas,
  formatearFecha,
  type DesviacionPo,
  type FilaFotoSupabase,
  type FotoFechas,
} from '@/lib/desviacionFechas';
import {
  calcularDesviacionReal,
  calcularProyeccion,
  listarProveedores,
  listarRutas,
  resumenProyeccion,
  resumenReal,
  resumenRealPorProveedor,
} from '@/lib/desviacionProyeccion';
import SeccionProyeccionDesviacion from './SeccionProyeccionDesviacion';
import SeccionDesviacionReal from './SeccionDesviacionReal';
import ModalCargarFotoExcel from './ModalCargarFotoExcel';
import ModalHistorialDesviacion from './ModalHistorialDesviacion';
import RangoFechas from './RangoFechas';

interface DesviacionFechasProps {
  usuario: string;
}

interface FiltroFila {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  cargaListaTeorica: string | null;
  emisionPo: string | null;
  cambiado: boolean;
}

/** Clave normalizada de la PO para cruzar proyección y desviación real. */
function clavePo(po: string): string {
  return String(po ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
}

/** true si la fecha cae dentro del rango (los extremos vacíos no filtran). */
function dentroDeRango(fecha: string | null, desde: string, hasta: string): boolean {
  if (!desde && !hasta) return true;
  if (!fecha) return false;
  const valor = String(fecha).slice(0, 10);
  if (desde && valor < desde) return false;
  if (hasta && valor > hasta) return false;
  return true;
}

export default function DesviacionFechas({ usuario }: DesviacionFechasProps) {
  const [fotos, setFotos] = useState<FotoFechas[]>([]);
  const [filas, setFilas] = useState<FilaFotoSupabase[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [rutaFiltro, setRutaFiltro] = useState('');
  const [proveedorFiltro, setProveedorFiltro] = useState('');
  const [soloCambios, setSoloCambios] = useState(false);
  const [soloSobreTransito, setSoloSobreTransito] = useState(false);
  const [clDesde, setClDesde] = useState('');
  const [clHasta, setClHasta] = useState('');
  const [emisionDesde, setEmisionDesde] = useState('');
  const [emisionHasta, setEmisionHasta] = useState('');
  const [modalCarga, setModalCarga] = useState(false);
  const [historial, setHistorial] = useState<DesviacionPo | null>(null);
  const [seccion, setSeccion] = useState<'proyeccion' | 'real'>('proyeccion');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const resultado = await cargarHistoricoFechas();
      setFotos(resultado.fotos);
      setFilas(resultado.filas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el histórico de fechas.');
      setFotos([]);
      setFilas([]);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const desviaciones = useMemo(() => calcularDesviaciones(filas), [filas]);
  const proyeccion = useMemo(() => calcularProyeccion(filas), [filas]);
  const real = useMemo(() => calcularDesviacionReal(filas), [filas]);
  const rutas = useMemo(() => listarRutas(proyeccion, real), [proyeccion, real]);
  const proveedores = useMemo(
    () => listarProveedores(proyeccion, real),
    [proyeccion, real]
  );
  const hayClTeorica = useMemo(
    () => proyeccion.some((fila) => Boolean(fila.cargaListaTeorica)),
    [proyeccion]
  );
  const hayEmisionPo = useMemo(
    () => proyeccion.some((fila) => Boolean(fila.emisionPo)),
    [proyeccion]
  );

  /** POs cuyo tramo ATD → ETA Variable se pasó del tránsito de su puerto. */
  const posSobreTransito = useMemo(() => {
    const set = new Set<string>();
    proyeccion.forEach((fila) => {
      if (fila.excedidoTransito) set.add(clavePo(fila.po));
    });
    return set;
  }, [proyeccion]);

  const totalSobreTransito = useMemo(
    () => proyeccion.filter((fila) => fila.excedidoTransito).length,
    [proyeccion]
  );

  const coincide = useCallback(
    (fila: FiltroFila, sobreTransito: boolean, ignorarRuta = false) => {
      if (!ignorarRuta && rutaFiltro && fila.rutaLogistica.trim() !== rutaFiltro) return false;
      if (proveedorFiltro && fila.proveedorServicio.trim() !== proveedorFiltro) return false;
      if (soloCambios && !fila.cambiado) return false;
      if (soloSobreTransito && !sobreTransito) return false;
      if (!dentroDeRango(fila.cargaListaTeorica, clDesde, clHasta)) return false;
      if (!dentroDeRango(fila.emisionPo, emisionDesde, emisionHasta)) return false;
      const texto = busqueda.trim().toLowerCase();
      if (!texto) return true;
      return [fila.po, fila.etapa, fila.proveedorServicio, fila.rutaLogistica].some((valor) =>
        String(valor || '').toLowerCase().includes(texto)
      );
    },
    [
      busqueda,
      rutaFiltro,
      proveedorFiltro,
      soloCambios,
      soloSobreTransito,
      clDesde,
      clHasta,
      emisionDesde,
      emisionHasta,
    ]
  );

  const proyeccionFiltrada = useMemo(
    () => proyeccion.filter((fila) => coincide(fila, fila.excedidoTransito)),
    [proyeccion, coincide]
  );

  const realFiltrada = useMemo(
    () => real.filter((fila) => coincide(fila, posSobreTransito.has(clavePo(fila.po)))),
    [real, coincide, posSobreTransito]
  );

  const resumenProy = useMemo(() => resumenProyeccion(proyeccionFiltrada), [proyeccionFiltrada]);
  const resumenRe = useMemo(() => resumenReal(realFiltrada), [realFiltrada]);
  const proveedoresReales = useMemo(
    () => resumenRealPorProveedor(realFiltrada),
    [realFiltrada]
  );

  const abrirHistorial = (po: string) => {
    const clave = String(po).trim().toUpperCase();
    const fila = desviaciones.find(
      (item) => String(item.po).trim().toUpperCase() === clave
    );
    if (fila) setHistorial(fila);
  };

  const exportarProyeccion = () => {
    const datos = proyeccionFiltrada.map((fila) => {
      const base: Record<string, unknown> = {
        PO: fila.po,
        Etapa: fila.etapa,
        'Ruta Logística': fila.rutaLogistica,
        'País Destino': fila.paisDestino,
        'Puerto Embarque': fila.puertoEmbarque,
        'Emisión PO': formatearFecha(fila.emisionPo),
        Fotos: fila.fotos,
      };
      fila.tramos.forEach((tramo) => {
        base[`${tramo.desdeTexto} → ${tramo.hastaTexto} (días)`] = tramo.dias ?? '';
        base[`${tramo.desdeTexto} → ${tramo.hastaTexto} (cambios)`] =
          tramo.cambios + tramo.cambiosFechas;
      });
      base['Tránsito esperado (días)'] = fila.diasTransito ?? '';
      base['Exceso sobre tránsito (días)'] = fila.excesoTransito ?? '';
      base['Sobre tránsito'] = fila.excedidoTransito ? 'Sí' : 'No';
      base['Desviación total (días)'] = fila.diasTotal ?? '';
      base['Tramos medidos'] = `${fila.tramosMedidos} de 3`;
      base['Cambios totales'] = fila.cambiosTotales;
      base['Primera foto'] = formatearFecha(fila.ultimaFoto);
      return base;
    });
    descargarExcelHojas(`proyeccion-desviacion-${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { nombre: 'Proyección', filas: datos },
    ]);
  };

  const exportarReal = () => {
    const datos = realFiltrada.map((fila) => ({
      PO: fila.po,
      Etapa: fila.etapa,
      'Ruta Logística': fila.rutaLogistica,
      'País Destino': fila.paisDestino,
      'Emisión PO': formatearFecha(fila.emisionPo),
      'CL Teórica': formatearFecha(fila.cargaListaTeorica),
      ATA: fila.ata ? formatearFecha(fila.ata) : 'Pendiente',
      'Diferencia (días)': fila.dias ?? '',
      'Cambios de la diferencia': fila.cambios,
      'Cambios de fechas': fila.cambiosFechas,
      Estado: fila.pendiente ? 'En tránsito' : fila.nivel,
    }));
    descargarExcelHojas(`desviacion-real-${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { nombre: 'Desviación real', filas: datos },
    ]);
  };

  const ultimaFoto = fotos.length > 0 ? fotos[fotos.length - 1] : null;
  const filtrosActivos = Boolean(
    busqueda.trim() ||
      rutaFiltro ||
      proveedorFiltro ||
      soloCambios ||
      soloSobreTransito ||
      clDesde ||
      clHasta ||
      emisionDesde ||
      emisionHasta
  );

  return (
    <div className="p-6 lg:p-8 space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 flex items-center justify-center bg-teal-600 rounded-lg flex-shrink-0">
            <i className="ri-git-branch-line text-white text-xl"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Desviación de Fechas</h1>
            <p className="text-sm text-gray-500 mt-0.5 max-w-3xl">
              Dos lecturas del mismo histórico de fotos: la <strong className="font-semibold text-gray-700">proyección</strong>{' '}
              (Carga Lista Teórica → Validada → ATD → ETA Variable) y la{' '}
              <strong className="font-semibold text-gray-700">desviación real</strong> (Carga Lista
              Teórica vs ATA).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            onClick={cargar}
            className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-refresh-line mr-1.5"></i>Actualizar
          </button>
          <button
            onClick={() => setModalCarga(true)}
            className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-camera-line mr-1.5"></i>Guardar foto de hoy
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
          <p className="mt-3 text-sm text-gray-500">Cargando el histórico de fechas...</p>
        </div>
      ) : fotos.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 px-6 py-14 text-center">
          <div className="w-16 h-16 mx-auto flex items-center justify-center rounded-full bg-teal-50 text-teal-600">
            <i className="ri-camera-line text-3xl"></i>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mt-4">Todavía no hay fotos guardadas</h2>
          <p className="text-sm text-gray-500 mt-1 max-w-lg mx-auto">
            Cargá el Excel de POs Activas para guardar la primera foto. A partir de la segunda carga
            se empiezan a registrar los días de diferencia y los cambios de cada tramo.
          </p>
          <button
            onClick={() => setModalCarga(true)}
            className="mt-5 px-5 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-upload-2-line mr-1.5"></i>Guardar primera foto
          </button>

          <div className="mt-8 max-w-2xl mx-auto text-left bg-gray-50/70 border border-gray-100 rounded-xl p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
              Qué se mide
            </p>
            <ul className="space-y-1.5">
              <li className="flex items-start gap-2 text-xs text-gray-600">
                <i className="ri-time-line text-teal-600 mt-0.5"></i>
                Proyección: CL Teórica → CL Validada, CL Validada → ATD y ATD → ETA Variable. La suma
                de los tres tramos es la desviación total proyectada.
              </li>
              <li className="flex items-start gap-2 text-xs text-gray-600">
                <i className="ri-flag-line text-amber-600 mt-0.5"></i>
                Real: CL Teórica → ATA, con detalle por PO y por proveedor.
              </li>
            </ul>
            <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
              La foto también se guarda automáticamente al cargar el Excel en Proyección de Carga o en
              Asignación de Agentes de Carga.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-gray-200 px-4 py-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 text-gray-600 flex-shrink-0">
                  <i className="ri-filter-3-line"></i>
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 whitespace-nowrap">
                    Filtros del reporte
                  </p>
                  <p className="text-[11px] text-gray-500 max-w-[260px] leading-snug">
                    Aplican a las dos subpestañas · {proyeccionFiltrada.length} POs en proyección ·{' '}
                    {realFiltrada.length} en desviación real
                  </p>
                </div>
              </div>

              <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0 xl:justify-end">
                <div className="relative w-40 sm:w-44 shrink min-w-0">
                  <i className="ri-route-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
                  <select
                    value={rutaFiltro}
                    onChange={(e) => setRutaFiltro(e.target.value)}
                    className={`w-full pl-8 pr-7 py-2 text-sm border rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 bg-white cursor-pointer ${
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
                <div className="relative w-44 shrink min-w-0">
                  <i className="ri-truck-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
                  <select
                    value={proveedorFiltro}
                    onChange={(e) => setProveedorFiltro(e.target.value)}
                    className={`w-full pl-8 pr-7 py-2 text-sm border rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500 bg-white cursor-pointer ${
                      proveedorFiltro
                        ? 'border-teal-500 text-teal-800 font-medium'
                        : 'border-gray-300 text-gray-700'
                    }`}
                  >
                    <option value="">Todos los proveedores</option>
                    {proveedores.map((proveedor) => (
                      <option key={proveedor} value={proveedor}>
                        {proveedor}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="relative w-52 basis-52 grow sm:grow-0 min-w-0">
                  <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar PO, proveedor o etapa"
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
                  />
                </div>
                <button
                  onClick={() => setSoloCambios(!soloCambios)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                    soloCambios
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <i className={`${soloCambios ? 'ri-filter-fill' : 'ri-filter-line'} mr-1.5`}></i>
                  Solo con cambios
                </button>
                <button
                  onClick={() => setSoloSobreTransito(!soloSobreTransito)}
                  title="POs cuyo tramo ATD → ETA Variable superó los días de tránsito de su puerto de embarque"
                  className={`px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                    soloSobreTransito
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <i
                    className={`${
                      soloSobreTransito ? 'ri-alarm-warning-fill' : 'ri-alarm-warning-line'
                    } mr-1.5`}
                  ></i>
                  Sobre tránsito
                  <span
                    className={`ml-1.5 tabular-nums font-semibold ${
                      soloSobreTransito ? 'text-amber-100' : 'text-amber-600'
                    }`}
                  >
                    {totalSobreTransito}
                  </span>
                </button>
                {filtrosActivos && (
                  <button
                    onClick={() => {
                      setBusqueda('');
                      setRutaFiltro('');
                      setProveedorFiltro('');
                      setSoloCambios(false);
                      setSoloSobreTransito(false);
                      setClDesde('');
                      setClHasta('');
                      setEmisionDesde('');
                      setEmisionHasta('');
                    }}
                    className="px-2 py-2 rounded-lg text-xs font-medium text-gray-500 border border-gray-300 hover:bg-gray-50 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <i className="ri-close-line mr-1"></i>Limpiar
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              <RangoFechas
                etiqueta="Carga lista teórica"
                ayuda="Filtra por la Fecha Carga Lista Teórica de la PO"
                icono="ri-calendar-check-line"
                desde={clDesde}
                hasta={clHasta}
                aviso={
                  hayClTeorica
                    ? undefined
                    : 'Las fotos guardadas todavía no traen esta fecha.'
                }
                onCambiar={(desde, hasta) => {
                  setClDesde(desde);
                  setClHasta(hasta);
                }}
              />
              <RangoFechas
                etiqueta="Emisión PO"
                ayuda="Filtra por la Fecha Emisión PO (creación de la orden)"
                icono="ri-file-add-line"
                desde={emisionDesde}
                hasta={emisionHasta}
                aviso={
                  hayEmisionPo
                    ? undefined
                    : 'Se completa al guardar la próxima foto del Excel de POs Activas.'
                }
                onCambiar={(desde, hasta) => {
                  setEmisionDesde(desde);
                  setEmisionHasta(hasta);
                }}
              />
              <p className="text-[10px] text-gray-400 leading-relaxed self-center sm:col-span-2 xl:col-span-1">
                Las dos fechas se pueden combinar con la ruta, el proveedor, la búsqueda, el filtro de
                cambios y el de tránsito. Si una PO no tiene la fecha cargada, queda fuera al usar ese rango. El
                filtro de tránsito solo cuenta POs con puerto de embarque y ATD → ETA Variable
                medidos.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {[
                {
                  id: 'proyeccion' as const,
                  etiqueta: 'Proyección de desviación',
                  icono: 'ri-line-chart-line',
                  detalle: `${proyeccionFiltrada.length} POs · ${resumenProy.promedioTotal} d promedio`,
                },
                {
                  id: 'real' as const,
                  etiqueta: 'Desviación real',
                  icono: 'ri-flag-line',
                  detalle: `${resumenRe.conAta} con ATA · ${resumenRe.promedio} d promedio`,
                },
              ].map((opcion) => {
                const activa = seccion === opcion.id;
                return (
                  <button
                    key={opcion.id}
                    type="button"
                    onClick={() => setSeccion(opcion.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                      activa
                        ? 'bg-teal-600 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0 ${
                        activa ? 'bg-white/15 text-white' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      <i className={`${opcion.icono} text-base`}></i>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold whitespace-nowrap">
                        {opcion.etiqueta}
                      </span>
                      <span
                        className={`block text-[10px] tabular-nums whitespace-nowrap ${
                          activa ? 'text-teal-50/90' : 'text-gray-400'
                        }`}
                      >
                        {opcion.detalle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {seccion === 'proyeccion' ? (
            <SeccionProyeccionDesviacion
              filas={proyeccionFiltrada}
              resumen={resumenProy}
              totalPos={proyeccion.length}
              onVerHistorial={abrirHistorial}
              onExportar={exportarProyeccion}
            />
          ) : (
            <SeccionDesviacionReal
              filas={realFiltrada}
              resumen={resumenRe}
              porProveedor={proveedoresReales}
              totalPos={real.length}
              rutaActiva={rutaFiltro}
              onVerHistorial={abrirHistorial}
              onExportar={exportarReal}
            />
          )}

          <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-[11px] text-gray-500 leading-relaxed">
              {fotos.length} fotos registradas
              {ultimaFoto && (
                <>
                  {' '}· última el{' '}
                  <span className="font-medium text-gray-700">{formatearFecha(ultimaFoto.fechaCorte)}</span>{' '}
                  ({ultimaFoto.archivo})
                </>
              )}
              {' '}· cada PO se mide con su fecha más reciente registrada.
            </p>
            <button
              onClick={() => setModalCarga(true)}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              <i className="ri-camera-line mr-1"></i>Guardar foto de hoy
            </button>
          </div>
        </>
      )}

      {modalCarga && (
        <ModalCargarFotoExcel
          usuario={usuario}
          ultimaFoto={ultimaFoto?.fechaCorte || null}
          onClose={() => setModalCarga(false)}
          onGuardado={() => {
            setModalCarga(false);
            cargar();
          }}
        />
      )}

      {historial && <ModalHistorialDesviacion fila={historial} onClose={() => setHistorial(null)} />}
    </div>
  );
}