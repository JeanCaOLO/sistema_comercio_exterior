import { useCallback, useEffect, useMemo, useState } from 'react';
import { descargarExcel } from '@/lib/exportar';
import {
  calcularDesviaciones,
  cargarHistoricoFechas,
  formatearFecha,
  resumenDesviacion,
  type DesviacionPo,
  type FilaFotoSupabase,
  type FotoFechas,
  type NivelDesviacion,
} from '@/lib/desviacionFechas';
import TarjetasDesviacion from './TarjetasDesviacion';
import TablaDesviacion from './TablaDesviacion';
import PanelDesviacionPorFecha from './PanelDesviacionPorFecha';
import ModalCargarFotoExcel from './ModalCargarFotoExcel';
import ModalHistorialDesviacion from './ModalHistorialDesviacion';

interface DesviacionFechasProps {
  usuario: string;
}

export default function DesviacionFechas({ usuario }: DesviacionFechasProps) {
  const [fotos, setFotos] = useState<FotoFechas[]>([]);
  const [filas, setFilas] = useState<FilaFotoSupabase[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [nivelFiltro, setNivelFiltro] = useState<NivelDesviacion | 'todos'>('todos');
  const [rutaFiltro, setRutaFiltro] = useState('');
  const [soloCambios, setSoloCambios] = useState(false);
  const [modalCarga, setModalCarga] = useState(false);
  const [historial, setHistorial] = useState<DesviacionPo | null>(null);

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

  const rutas = useMemo(() => {
    const set = new Set<string>();
    desviaciones.forEach((fila) => {
      const ruta = fila.rutaLogistica.trim();
      if (ruta) set.add(ruta);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [desviaciones]);

  /** Base según el filtro de ruta: alimenta tarjetas y los demás filtros. */
  const base = useMemo(
    () =>
      rutaFiltro
        ? desviaciones.filter((fila) => fila.rutaLogistica.trim() === rutaFiltro)
        : desviaciones,
    [desviaciones, rutaFiltro]
  );

  const resumen = useMemo(() => resumenDesviacion(base, fotos.length), [base, fotos.length]);

  const filtradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return base.filter((fila) => {
      if (nivelFiltro !== 'todos' && fila.nivel !== nivelFiltro) return false;
      if (soloCambios && fila.totalCambios === 0) return false;
      if (!texto) return true;
      return (
        fila.po.toLowerCase().includes(texto) ||
        fila.proveedorServicio.toLowerCase().includes(texto) ||
        fila.etapa.toLowerCase().includes(texto) ||
        fila.rutaLogistica.toLowerCase().includes(texto)
      );
    });
  }, [base, nivelFiltro, soloCambios, busqueda]);

  const ultimaFoto = fotos.length > 0 ? fotos[fotos.length - 1] : null;

  const exportar = () => {
    const datos = filtradas.map((fila) => {
      const base: Record<string, string | number> = {
        PO: fila.po,
        Etapa: fila.etapa,
        'Proveedor de Servicio': fila.proveedorServicio,
        'Ruta Logística': fila.rutaLogistica,
        'País Destino': fila.paisDestino,
        Fotos: fila.fotos,
      };
      fila.campos.forEach((campo) => {
        base[`${campo.etiqueta} — Primera`] = formatearFecha(campo.inicial);
        base[`${campo.etiqueta} — Última`] = formatearFecha(campo.final);
        base[`${campo.etiqueta} — Cambios`] = campo.cambios;
        base[`${campo.etiqueta} — Días`] = campo.dias;
      });
      base['Cambios totales'] = fila.totalCambios;
      base['Desviación (días)'] = fila.desviacionDias;
      base['Alerta'] = fila.nivel;
      return base;
    });
    descargarExcel(`desviacion-fechas-${new Date().toISOString().slice(0, 10)}.xlsx`, datos);
  };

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
              Cada carga del Excel de POs Activas guarda una foto del día. Acá ves cuántas veces cambió la
              fecha de cada PO, cuántos días se movió y en qué semáforo cae.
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
            onClick={exportar}
            disabled={filtradas.length === 0}
            className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <i className="ri-download-2-line mr-1.5"></i>Excel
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
            diaria empieza a calcularse la desviación de fechas.
          </p>
          <button
            onClick={() => setModalCarga(true)}
            className="mt-5 px-5 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            <i className="ri-upload-2-line mr-1.5"></i>Guardar primera foto
          </button>

          <div className="mt-8 max-w-2xl mx-auto text-left bg-gray-50/70 border border-gray-100 rounded-xl p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
              Cómo funciona el semáforo
            </p>
            <ul className="space-y-1.5">
              <li className="flex items-center gap-2 text-xs text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                0 a 7 días de desviación
              </li>
              <li className="flex items-center gap-2 text-xs text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-lime-400"></span>
                8 a 14 días
              </li>
              <li className="flex items-center gap-2 text-xs text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
                15 a 22 días
              </li>
              <li className="flex items-center gap-2 text-xs text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
                más de 22 días
              </li>
            </ul>
            <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
              También se guarda la foto automáticamente cuando cargás el Excel en Proyección de Carga o en
              Asignación de Agentes de Carga.
            </p>
          </div>
        </div>
      ) : (
        <>
          <TarjetasDesviacion
            resumen={resumen}
            filas={base}
            nivelActivo={nivelFiltro}
            onNivel={setNivelFiltro}
          />

          <TablaDesviacion
            filas={filtradas}
            total={base.length}
            busqueda={busqueda}
            soloCambios={soloCambios}
            rutas={rutas}
            rutaFiltro={rutaFiltro}
            onBuscar={setBusqueda}
            onSoloCambios={setSoloCambios}
            onRuta={setRutaFiltro}
            onVerHistorial={setHistorial}
          />

          <PanelDesviacionPorFecha filas={filtradas} />

          <div className="bg-gray-50 border border-gray-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-[11px] text-gray-500 leading-relaxed">
              {fotos.length} fotos registradas
              {ultimaFoto && <> · última el <span className="font-medium text-gray-700">{formatearFecha(ultimaFoto.fechaCorte)}</span> ({ultimaFoto.archivo})</>}
              {' '}· La desviación se mide contra la primera foto de cada PO.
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

      {historial && (
        <ModalHistorialDesviacion fila={historial} onClose={() => setHistorial(null)} />
      )}
    </div>
  );
}