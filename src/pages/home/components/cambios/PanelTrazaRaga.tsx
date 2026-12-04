import { useState } from 'react';
import type { PasoTrazaRaga } from '@/lib/ragaApi';

interface PanelTrazaRagaProps {
  traza: PasoTrazaRaga[];
  error?: string;
  orderNumber?: string;
  apiEnvLabel?: string;
  // Permite abrir el historial completo (solo administradores).
  onVerHistorial?: () => void;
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

function estadoPaso(paso: PasoTrazaRaga): { clase: string; texto: string } {
  if (paso.status === null) return { clase: 'bg-red-100 text-red-800 border-red-200', texto: 'SIN RESP.' };
  if (paso.status >= 200 && paso.status < 300) {
    return { clase: 'bg-emerald-100 text-emerald-800 border-emerald-200', texto: String(paso.status) };
  }
  return { clase: 'bg-red-100 text-red-800 border-red-200', texto: String(paso.status) };
}

export default function PanelTrazaRaga({
  traza,
  error,
  orderNumber,
  apiEnvLabel,
  onVerHistorial,
}: PanelTrazaRagaProps) {
  const [abierto, setAbierto] = useState(true);
  const [pasoAbierto, setPasoAbierto] = useState<number | null>(0);

  if (traza.length === 0 && !error) return null;

  const conError = traza.filter((p) => p.status === null || p.status >= 300).length;

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <button
        onClick={() => setAbierto(!abierto)}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 hover:bg-gray-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-sky-50 text-sky-600 flex-shrink-0">
            <i className="ri-terminal-box-line"></i>
          </span>
          <div className="min-w-0 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Log de llamadas a Raga</h3>
              {orderNumber && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                  PO {orderNumber}
                </span>
              )}
              {apiEnvLabel && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">
                  {apiEnvLabel}
                </span>
              )}
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${conError > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                {conError > 0 ? `${conError} con error` : 'Sin errores'}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Petición enviada y respuesta de la API, de la más reciente a la más antigua.
            </p>
          </div>
        </div>
        <i className={`${abierto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} text-xl text-gray-400 flex-shrink-0`}></i>
      </button>

      {abierto && (
        <div className="border-t border-gray-100 px-5 py-4 space-y-3">
          {error && traza.length === 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <p className="text-xs font-semibold text-red-800 uppercase tracking-wide">Error</p>
              <p className="text-sm text-red-700 mt-1 break-words">{error}</p>
            </div>
          )}

          {traza.map((paso, indice) => {
            const estado = estadoPaso(paso);
            const expandido = pasoAbierto === indice;
            return (
              <div key={`${paso.etiqueta}-${indice}`} className="rounded-lg border border-gray-200 overflow-hidden">
                <button
                  onClick={() => setPasoAbierto(expandido ? null : indice)}
                  className="w-full flex items-start justify-between gap-3 px-3 py-2.5 bg-gray-50 hover:bg-gray-100 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${estado.clase}`}>{estado.texto}</span>
                      <span className="text-xs font-mono font-semibold text-gray-700">{paso.metodo}</span>
                      <span className="text-xs text-gray-600 break-all">{paso.url}</span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">{paso.etiqueta} · {paso.duracion_ms} ms</p>
                  </div>
                  <i className={`${expandido ? 'ri-subtract-line' : 'ri-add-line'} text-gray-500 flex-shrink-0`}></i>
                </button>

                {expandido && (
                  <div className="px-3 py-3 space-y-3 bg-white">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">Parámetros</p>
                      <pre className="max-h-40 overflow-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-mono text-gray-800 whitespace-pre-wrap break-words">
                        {bonito(paso.parametros)}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">Cuerpo enviado</p>
                      <pre className="max-h-40 overflow-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-mono text-gray-800 whitespace-pre-wrap break-words">
                        {bonito(paso.cuerpo)}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                        Respuesta de Raga
                      </p>
                      <pre className="max-h-56 overflow-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-mono text-gray-800 whitespace-pre-wrap break-words">
                        {bonito(paso.respuesta)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {onVerHistorial && (
            <button
              onClick={onVerHistorial}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
            >
              <i className="ri-history-line mr-1"></i>
              Ver historial completo de llamadas
            </button>
          )}
        </div>
      )}
    </div>
  );
}