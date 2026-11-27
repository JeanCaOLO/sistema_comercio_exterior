import type { PoTlc } from '@/lib/controlTlc';

const formatearFecha = (valor: string | null): string => {
  if (!valor) return '—';
  const partes = valor.slice(0, 10).split('-');
  if (partes.length !== 3) return valor;
  const fecha = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
  if (Number.isNaN(fecha.getTime())) return valor;
  return fecha.toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric' });
};

interface TablaTlcProps {
  pos: PoTlc[];
  guardandoPo: string | null;
  mensajeVacio: string;
  onMarcarCo: (po: PoTlc, recibido: boolean, fecha: string | null) => void;
}

function badgeDocumento(ok: boolean, etiquetaOk: string, etiquetaFalta: string) {
  const clases = ok
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : 'bg-amber-50 text-amber-700 border-amber-200';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap ${clases}`}>
      <i className={ok ? 'ri-checkbox-circle-fill text-[12px]' : 'ri-alert-line text-[12px]'}></i>
      {ok ? etiquetaOk : etiquetaFalta}
    </span>
  );
}

export default function TablaTlc({ pos, guardandoPo, mensajeVacio, onMarcarCo }: TablaTlcProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">PO</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Etapa</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Proveedor</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Ruta</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">BL</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Factura</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">PO lista</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">CO recibido</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Fecha recepción CO</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-100">
            {pos.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-14 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <i className="ri-inbox-line text-4xl text-gray-300"></i>
                    <p className="text-sm text-gray-500 max-w-md">{mensajeVacio}</p>
                  </div>
                </td>
              </tr>
            ) : (
              pos.map((fila) => {
                const guardando = guardandoPo === fila.po;
                return (
                  <tr key={fila.po} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
                          <i className="ri-file-list-3-line text-sm"></i>
                        </span>
                        <span className="text-sm font-semibold text-gray-900">{fila.po}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {fila.etapa ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-sky-50 text-sky-700">
                          <i className="ri-route-line text-[12px]"></i>
                          {fila.etapa}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-sm text-gray-700">{fila.proveedor || '—'}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-xs text-gray-500">{fila.ruta || '—'}</span>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {badgeDocumento(fila.tiene_bl, 'Cargado', 'Falta')}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        {badgeDocumento(fila.tiene_factura, 'Notificado', 'Falta')}
                        {fila.estado && (
                          <span className="text-[10px] text-gray-400 whitespace-nowrap">{fila.estado}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {fila.fecha_lista ? (
                        <span className="text-xs font-medium text-gray-700">{formatearFecha(fila.fecha_lista)}</span>
                      ) : (
                        <span className="text-xs text-gray-400">Sin fecha</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={fila.co_recibido}
                          aria-label={`Marcar CO recibido de la PO ${fila.po}`}
                          onClick={() => {
                            if (guardando) return;
                            const hoy = new Date().toISOString().slice(0, 10);
                            onMarcarCo(fila, !fila.co_recibido, fila.co_recibido ? null : (fila.co_fecha || hoy));
                          }}
                          className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                            fila.co_recibido ? 'bg-emerald-600' : 'bg-gray-300'
                          } ${guardando ? 'opacity-60' : ''}`}
                        >
                          <span
                            className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                              fila.co_recibido ? 'translate-x-5' : 'translate-x-0.5'
                            }`}
                          ></span>
                        </button>
                        {guardando && (
                          <i className="ri-loader-4-line animate-spin text-sm text-emerald-600"></i>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <input
                        type="date"
                        value={fila.co_fecha || ''}
                        disabled={!fila.co_recibido || guardando}
                        onChange={(e) => onMarcarCo(fila, true, e.target.value || null)}
                        className={`px-2.5 py-1.5 border rounded-lg text-xs box-border w-[140px] ${
                          fila.co_recibido
                            ? 'border-gray-300 text-gray-700 focus:ring-2 focus:ring-emerald-500 focus:border-transparent'
                            : 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
                        }`}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}