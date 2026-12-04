import { useCallback, useEffect, useMemo, useState } from 'react';
import { ACCIONES_LOG_RAGA, MODULOS_LOG_RAGA, etiquetaAccion, etiquetaModulo, listarLogsRaga, type LogRaga } from '@/lib/ragaLogs';

function fechaHora(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = fecha.getFullYear();
  const hh = String(fecha.getHours()).padStart(2, '0');
  const min = String(fecha.getMinutes()).padStart(2, '0');
  const ss = String(fecha.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}`;
}

function bonito(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'string') {
    const texto = valor.trim();
    if (!texto) return '—';
    try {
      return JSON.stringify(JSON.parse(texto), null, 2);
    } catch (_e) {
      return texto;
    }
  }
  try {
    return JSON.stringify(valor, null, 2);
  } catch (_e) {
    return String(valor);
  }
}

function resumenRespuesta(texto: string | null): string {
  if (!texto) return 'Sin cuerpo en la respuesta';
  const limpio = texto.replace(/\s+/g, ' ').trim();
  if (limpio.length <= 130) return limpio;
  return `${limpio.slice(0, 130)}...`;
}

function colorEstado(log: LogRaga): string {
  if (log.ok) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (log.status_http === null) return 'bg-gray-100 text-gray-700 border-gray-200';
  return 'bg-red-100 text-red-800 border-red-200';
}

interface FilaDetalleProps {
  titulo: string;
  contenido: string;
  mono?: boolean;
}

function BloqueDetalle({ titulo, contenido, mono = true }: FilaDetalleProps) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">{titulo}</p>
      <pre
        className={`max-h-56 overflow-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 whitespace-pre-wrap break-words ${
          mono ? 'font-mono' : ''
        }`}
      >
        {contenido}
      </pre>
    </div>
  );
}

export default function LogsRaga() {
  const [logs, setLogs] = useState<LogRaga[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [logModulo, setLogModulo] = useState('');
  const [accion, setAccion] = useState('');
  const [soloErrores, setSoloErrores] = useState(false);
  const [apiEnv, setApiEnv] = useState('');
  const [po, setPo] = useState('');
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const lista = await listarLogsRaga({
        limite: 200,
        accion: accion || undefined,
        soloErrores,
        apiEnv: apiEnv || undefined,
        orderNumber: po,
        modulo: logModulo || undefined,
      });
      setLogs(lista);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el historial de llamadas.');
      setLogs([]);
    } finally {
      setCargando(false);
    }
  }, [accion, soloErrores, apiEnv, po, logModulo]);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      cargar();
    }, 250);
    return () => clearTimeout(temporizador);
  }, [cargar]);

  const errores = useMemo(() => logs.filter((l) => !l.ok).length, [logs]);

  const alternar = (id: string) => {
    setAbiertos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copiar = async (log: LogRaga) => {
    const detalle = [
      `${log.metodo || 'POST'} ${log.url || ''}`,
      `Acción: ${log.accion}`,
      `Entorno: ${log.api_env || '—'}`,
      `PO: ${log.order_number || '—'}`,
      `Estado HTTP: ${log.status_http === null ? 'sin respuesta' : log.status_http}`,
      `Duración: ${log.duracion_ms === null ? '—' : `${log.duracion_ms} ms`}`,
      '',
      'Parámetros:',
      bonito(log.parametros),
      '',
      'Cabeceras:',
      bonito(log.cabeceras),
      '',
      'Cuerpo enviado:',
      bonito(log.cuerpo),
      '',
      'Respuesta:',
      bonito(log.respuesta),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(detalle);
    } catch (_e) {
      // Si el navegador bloquea el portapapeles, no se interrumpe la pantalla.
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 flex items-center justify-center rounded-lg bg-sky-50 text-sky-600 flex-shrink-0">
              <i className="ri-code-s-slash-line text-lg"></i>
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-gray-900">Log de llamadas a Raga</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Todas las llamadas del sistema a Raga (ETD, Carga Lista, Incoterm, etapa, BL, sincronizaciones) con la petición enviada y la respuesta de la API.
              </p>
            </div>
          </div>
          <button
            onClick={cargar}
            disabled={cargando}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 self-start lg:self-auto"
          >
            <i className={`${cargando ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'} mr-2`}></i>
            Actualizar
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Buscar PO</label>
            <div className="relative">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
              <input
                value={po}
                onChange={(e) => setPo(e.target.value)}
                placeholder="Ej: 562856"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
            </div>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Módulo</label>
            <select
              value={logModulo}
              onChange={(e) => setLogModulo(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm cursor-pointer focus:ring-2 focus:ring-teal-500 focus:border-transparent"
            >
              <option value="">Todos</option>
              {Object.keys(MODULOS_LOG_RAGA).map((clave) => (
                <option key={clave} value={clave}>{MODULOS_LOG_RAGA[clave]}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Acción</label>
            <select
              value={accion}
              onChange={(e) => setAccion(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm cursor-pointer focus:ring-2 focus:ring-teal-500 focus:border-transparent"
            >
              <option value="">Todas</option>
              {Object.keys(ACCIONES_LOG_RAGA).map((clave) => (
                <option key={clave} value={clave}>{ACCIONES_LOG_RAGA[clave]}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Entorno</label>
            <select
              value={apiEnv}
              onChange={(e) => setApiEnv(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm cursor-pointer focus:ring-2 focus:ring-teal-500 focus:border-transparent"
            >
              <option value="">Todos</option>
              <option value="production">Producción</option>
              <option value="qa">QA</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={() => setSoloErrores((v) => !v)}
              className={`w-full px-3 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                soloErrores
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <i className={`${soloErrores ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'} mr-2`}></i>
              Solo errores
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-medium">
            {logs.length} llamada(s) en pantalla
          </span>
          <span className={`px-2.5 py-1 rounded-full font-medium ${errores > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {errores} con error
          </span>
          <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 font-medium">
            Últimas 200 llamadas
          </span>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <i className="ri-error-warning-line text-red-600 text-lg mt-0.5"></i>
          <div className="min-w-0">
            <p className="text-sm font-medium text-red-800">No se pudo cargar el historial</p>
            <p className="text-sm text-red-700 mt-0.5 break-words">{error}</p>
            <button
              onClick={cargar}
              className="mt-3 px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}

      {cargando && logs.length === 0 && !error && (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
          <i className="ri-loader-4-line animate-spin text-2xl text-teal-600"></i>
          <p className="text-sm text-gray-500 mt-3">Cargando llamadas...</p>
        </div>
      )}

      {!cargando && !error && logs.length === 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
          <i className="ri-inbox-line text-4xl text-gray-300 mb-3"></i>
          <h3 className="text-base font-semibold text-gray-800 mb-1">Todavía no hay llamadas registradas</h3>
          <p className="text-sm text-gray-500 max-w-lg mx-auto">
            Buscá una PO, aprobá una solicitud o esperá una sincronización y la llamada aparecerá acá con la petición y la respuesta de Raga.
          </p>
        </div>
      )}

      <div className="space-y-3">
        {logs.map((log) => {
          const abierto = Boolean(abiertos[log.id]);
          return (
            <div key={log.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <button
                onClick={() => alternar(log.id)}
                className="w-full text-left px-4 py-3 sm:px-5 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${colorEstado(log)}`}>
                      {log.status_http === null ? 'SIN RESP.' : log.status_http}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-gray-900">{etiquetaAccion(log.accion)}</span>
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          {etiquetaModulo(log.modulo)}
                        </span>
                        {log.order_number && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                            PO {log.order_number}
                          </span>
                        )}
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            log.api_env === 'production' ? 'bg-red-100 text-red-700' : 'bg-teal-100 text-teal-700'
                          }`}
                        >
                          {log.api_env === 'production' ? 'Producción' : log.api_env === 'qa' ? 'QA' : '—'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 mt-1 break-all">
                        <span className="font-mono font-semibold text-gray-700">{log.metodo || 'POST'}</span>{' '}
                        {log.url}
                      </p>
                      <p className="text-xs text-gray-500 mt-1 break-words">{resumenRespuesta(log.respuesta)}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-gray-500">
                        <span><i className="ri-user-line mr-1"></i>{log.usuario_nombre || log.usuario_email || 'Sin usuario'}</span>
                        <span><i className="ri-time-line mr-1"></i>{fechaHora(log.created_at)}</span>
                        {log.duracion_ms !== null && <span><i className="ri-speed-line mr-1"></i>{log.duracion_ms} ms</span>}
                        {log.origen && <span><i className="ri-flow-chart mr-1"></i>{log.origen}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-start lg:self-auto flex-shrink-0">
                    <span className="text-xs text-gray-500 whitespace-nowrap">{abierto ? 'Ocultar detalle' : 'Ver detalle'}</span>
                    <i className={`${abierto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} text-lg text-gray-400`}></i>
                  </div>
                </div>
              </button>

              {abierto && (
                <div className="border-t border-gray-100 px-4 py-4 sm:px-5 bg-white">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <BloqueDetalle titulo="Método y URL" contenido={`${log.metodo || 'POST'} ${log.url || ''}`} />
                    <BloqueDetalle titulo="Parámetros de la consulta" contenido={bonito(log.parametros)} />
                    <BloqueDetalle titulo="Cabeceras (credenciales ocultas)" contenido={bonito(log.cabeceras)} />
                    <BloqueDetalle titulo="Cuerpo enviado" contenido={bonito(log.cuerpo)} />
                    <div className="lg:col-span-2">
                      <BloqueDetalle titulo={`Respuesta de Raga (HTTP ${log.status_http === null ? '—' : log.status_http})`} contenido={bonito(log.respuesta)} />
                    </div>
                  </div>

                  {log.error_mensaje && (
                    <div className="mt-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      <p className="text-xs font-semibold text-red-800 uppercase tracking-wide">Error interpretado</p>
                      <p className="text-sm text-red-700 mt-1 break-words">{log.error_mensaje}</p>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                      <span>Registro {log.id.slice(0, 8)}</span>
                      {log.solicitud_id && <span>Solicitud {log.solicitud_id.slice(0, 8)}</span>}
                      {log.etiqueta && <span>{log.etiqueta}</span>}
                    </div>
                    <button
                      onClick={() => copiar(log)}
                      className="px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <i className="ri-file-copy-line mr-1"></i>
                      Copiar detalle
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}