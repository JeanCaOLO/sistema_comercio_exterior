import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { formatearEntero } from '@/lib/agenteCarga';
import {
  ejecutarCargaUnificada,
  modulosConError,
  textoBotonCarga,
  type EstadoModulo,
} from '@/lib/cargaUnificada';
import ResumenCargaModulos from '@/pages/home/components/carga-comun/ResumenCargaModulos';
import {
  conteoPorRegion,
  DIAS_PRODUCCION,
  parsearExcelProyeccion,
  TRANSITO_POR_REGION,
  type MetaProyeccion,
  type ResultadoProyeccion,
} from '@/lib/proyeccionCarga';

interface ModalCargarProyeccionExcelProps {
  usuario: string;
  metaActual: MetaProyeccion | null;
  onClose: () => void;
  onGuardado: () => void;
}

export default function ModalCargarProyeccionExcel({
  usuario,
  metaActual,
  onClose,
  onGuardado,
}: ModalCargarProyeccionExcelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [progreso, setProgreso] = useState(0);
  const [error, setError] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lectura, setLectura] = useState<ResultadoProyeccion | null>(null);
  const [estados, setEstados] = useState<EstadoModulo[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !guardando) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, guardando]);

  const procesarArchivo = async (file: File) => {
    setError('');
    setLectura(null);
    setArchivo(file);
    setLeyendo(true);
    try {
      const resultado = await parsearExcelProyeccion(file);
      setLectura(resultado);
    } catch (err) {
      setArchivo(null);
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo.');
    } finally {
      setLeyendo(false);
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) procesarArchivo(file);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setArrastrando(false);
    const file = event.dataTransfer.files?.[0];
    if (file) procesarArchivo(file);
  };

  const confirmar = async () => {
    if (!archivo || !lectura) return;
    setGuardando(true);
    setProgreso(0);
    setError('');
    setEstados([]);
    try {
      const resultado = await ejecutarCargaUnificada(archivo, usuario, {
        onEstado: setEstados,
        onProgreso: setProgreso,
      });
      setEstados(resultado);
      const fallidos = modulosConError(resultado);
      if (fallidos.length > 0) {
        setError(
          `No se pudo guardar en: ${fallidos.map((f) => f.nombre).join(', ')}. El resto de los módulos sí quedó actualizado.`
        );
        setGuardando(false);
        return;
      }
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la proyección.');
      setGuardando(false);
    }
  };

  const conteo = lectura
    ? {
        produccion: lectura.pos.filter((p) => p.etapaProyeccion === 'produccion').length,
        booking: lectura.pos.filter((p) => p.etapaProyeccion === 'booking').length,
        transito: lectura.pos.filter((p) => p.etapaProyeccion === 'transito').length,
      }
    : { produccion: 0, booking: 0, transito: 0 };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-xl border border-gray-200 my-8">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
              <i className="ri-file-excel-2-line text-lg"></i>
            </span>
            <div>
              <h2 className="text-base font-semibold text-gray-900">Cargar Excel de proyección</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Usa el mismo archivo de POs Activas. La proyección anterior se reemplaza completa.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={guardando}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors cursor-pointer disabled:opacity-40"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {metaActual && (
            <div className="rounded-lg border border-gray-200 px-4 py-3 flex items-start gap-2.5">
              <i className="ri-history-line text-gray-400 mt-0.5"></i>
              <p className="text-xs text-gray-600 leading-relaxed">
                Última proyección: <span className="font-medium text-gray-800">{metaActual.archivo}</span> ·{' '}
                {formatearEntero(metaActual.totalPos)} POs ·{' '}
                {new Date(metaActual.cargadoAt).toLocaleString('es-CR')}
              </p>
            </div>
          )}

          {!lectura && (
            <div
              onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                arrastrando ? 'border-teal-500 bg-teal-50/60' : 'border-gray-200 bg-gray-50/60'
              }`}
            >
              <i className="ri-upload-cloud-2-line text-4xl text-teal-600"></i>
              <p className="mt-3 text-sm font-medium text-gray-800">Arrastra el archivo acá o selecciónalo</p>
              <p className="text-xs text-gray-500 mt-1">
                Formato .xlsx, .xls o .csv · se leen Etapa, Puerto de Embarque, Puerto de Arribo, CL Variable/Teórica, ETD Variable/Inicial y ETA
              </p>
              <button
                onClick={() => inputRef.current?.click()}
                disabled={leyendo}
                className="mt-4 px-4 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <i className="ri-folder-open-line mr-1.5"></i>
                {leyendo ? 'Leyendo archivo...' : 'Seleccionar archivo'}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFile}
                className="hidden"
              />
            </div>
          )}

          {lectura && archivo && (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <i className="ri-file-excel-2-line text-emerald-600 text-lg flex-shrink-0"></i>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{archivo.name}</p>
                    <p className="text-xs text-gray-500">
                      {formatearEntero(lectura.filasLeidas)} filas leídas
                      {lectura.duplicadas > 0 ? ` · ${formatearEntero(lectura.duplicadas)} duplicadas omitidas` : ''}
                      {lectura.excluidas > 0 ? ` · ${formatearEntero(lectura.excluidas)} en otras etapas` : ''}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => { setLectura(null); setArchivo(null); setError(''); }}
                  disabled={guardando}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  Cambiar archivo
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'POs proyectadas', valor: formatearEntero(lectura.pos.length), color: 'text-gray-900' },
                  { label: 'Producción', valor: formatearEntero(conteo.produccion), color: 'text-violet-700' },
                  { label: 'Booking', valor: formatearEntero(conteo.booking), color: 'text-emerald-700' },
                  { label: 'Tránsito', valor: formatearEntero(conteo.transito), color: 'text-teal-700' },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{item.label}</p>
                    <p className={`text-lg font-bold mt-0.5 ${item.color}`}>{item.valor}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-gray-200 px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                  Origen detectado desde el Puerto de Embarque
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {conteoPorRegion(lectura.pos).map((item) => (
                    <span
                      key={item.region}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                        item.region === 'Otros'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-teal-50 border-teal-100 text-teal-800'
                      }`}
                    >
                      {item.region}
                      <span className="font-semibold">{formatearEntero(item.total)}</span>
                      <span className="opacity-70">{TRANSITO_POR_REGION[item.region]}d</span>
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-gray-500 mt-2">
                  Los días de tránsito se aplican sobre la CL variable (Producción) y sobre el ETD (Booking). En Booking manda el
                  ETD Variable y, si viene vacío, se usa el ETD Inicial.
                </p>
              </div>

              {lectura.advertencias.length > 0 && (                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                  <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                    <i className="ri-alert-line"></i>Revisa esto antes de guardar
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {lectura.advertencias.map((a) => (
                      <li key={a} className="text-xs text-amber-800">· {a}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rounded-lg bg-teal-50 border border-teal-100 px-4 py-3 space-y-1.5">
                <p className="text-xs font-semibold text-teal-900 flex items-center gap-1.5">
                  <i className="ri-information-line"></i>Reglas que se están aplicando
                </p>
                <p className="text-xs text-teal-800 leading-relaxed">
                  Producción = <strong>CL variable + {DIAS_PRODUCCION} días + tránsito según el origen</strong>. Booking ={' '}
                  <strong>ETD variable (o ETD inicial si la variable viene vacía) + tránsito según el puerto de embarque</strong>. Tránsito = <strong>ETA estimado o variable</strong>.
                  El puerto de arribo define el país destino. Se toma una sola fecha por orden y etapa.
                </p>
                <p className="text-[11px] text-teal-800 font-medium">
                  Al guardar se actualizan los 3 módulos: Asignación de Carga, Proyección de Carga y Desviación de
                  Fechas. No hace falta volver a cargar el archivo.
                </p>
                <p className="text-[11px] text-teal-700">
                  Si el archivo no trae Puerto de Embarque, se usa la columna Origen/Región y, si tampoco alcanza, se busca un puerto reconocible en la fila. Asia {TRANSITO_POR_REGION.Asia} · Miami {TRANSITO_POR_REGION.Miami} · Colombia{' '}
                  {TRANSITO_POR_REGION.Colombia} · Brasil {TRANSITO_POR_REGION.Brasil} · Europa{' '}
                  {TRANSITO_POR_REGION.Europa} días.
                </p>
              </div>
            </>
          )}

          <ResumenCargaModulos estados={estados} />

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2">
              <i className="ri-error-warning-line text-red-600 mt-0.5"></i>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          {guardando && (
            <div>
              <div className="flex items-center justify-between text-xs text-gray-600 mb-1.5">
                <span>Guardando en los módulos...</span>
                <span className="font-semibold text-teal-700">{progreso}%</span>
              </div>
              <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-teal-600 rounded-full transition-all duration-300" style={{ width: `${progreso}%` }}></div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 bg-gray-50/60 rounded-b-xl">
          <button
            onClick={onClose}
            disabled={guardando}
            className="px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={!lectura || guardando}
            className="px-4 py-2.5 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <i className="ri-save-3-line mr-1.5"></i>
            {textoBotonCarga(estados, guardando)}
          </button>
        </div>
      </div>
    </div>
  );
}