import { useMemo, useState } from 'react';
import { descargarExcel } from '@/lib/exportar';
import type { PoTlc } from '@/lib/controlTlc';

interface CoMarcadasTlcProps {
  pos: PoTlc[];
  guardandoPo: string | null;
  onMarcarCo: (po: PoTlc, recibido: boolean, fecha: string | null) => void;
}

const formatearFecha = (valor: string | null): string => {
  if (!valor) return '—';
  const partes = valor.slice(0, 10).split('-');
  if (partes.length !== 3) return valor;
  const fecha = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
  if (Number.isNaN(fecha.getTime())) return valor;
  return fecha.toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric' });
};

function etiquetaDias(dias: number | null) {
  if (dias === null) return { texto: '—', clases: 'text-gray-400' };
  if (dias === 0) return { texto: 'Mismo día', clases: 'text-gray-600' };
  if (dias < 0) return { texto: `${Math.abs(dias)} día(s) antes`, clases: 'text-emerald-700' };
  return { texto: `${dias} día(s) después`, clases: 'text-amber-700' };
}

export default function CoMarcadasTlc({ pos, guardandoPo, onMarcarCo }: CoMarcadasTlcProps) {
  const [busqueda, setBusqueda] = useState('');

  const delMes = useMemo(() => {
    const hoy = new Date();
    const prefijo = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    return pos.filter((p) => (p.co_fecha || '').slice(0, 7) === prefijo).length;
  }, [pos]);

  const promedioDias = useMemo(() => {
    const valores = pos
      .map((p) => p.dias_co_lista)
      .filter((valor): valor is number => valor !== null);
    if (valores.length === 0) return null;
    const suma = valores.reduce((total, valor) => total + valor, 0);
    return Math.round((suma / valores.length) * 10) / 10;
  }, [pos]);

  const historico = useMemo(() => pos.filter((p) => p.fuera_tablero).length, [pos]);

  const filtradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    const ordenadas = [...pos].sort((a, b) => (b.co_fecha || '').localeCompare(a.co_fecha || ''));
    if (!termino) return ordenadas;
    return ordenadas.filter((p) =>
      [p.po, p.proveedor, p.estado, p.ruta, p.numero_bl]
        .some((valor) => (valor || '').toLowerCase().includes(termino))
    );
  }, [pos, busqueda]);

  const exportar = () => {
    descargarExcel(
      `control-tlc-co-marcadas-${new Date().toISOString().slice(0, 10)}.xlsx`,
      filtradas.map((p) => ({
        PO: p.po,
        Proveedor: p.proveedor,
        Estado: p.estado,
        Origen: p.fuera_tablero ? 'Fuera del tablero' : 'En el tablero',
        'PO lista': p.fecha_lista || '',
        'Fecha CO': p.co_fecha || '',
        'Días CO vs lista': p.dias_co_lista === null ? '' : p.dias_co_lista,
        BL: p.tiene_bl ? 'Cargado' : 'Falta',
        Factura: p.tiene_factura ? 'Notificado' : 'Falta',
      }))
    );
  };

  const tarjetas = [
    {
      id: 'total',
      etiqueta: 'CO marcadas',
      valor: pos.length,
      icono: 'ri-file-shield-2-line',
      clases: 'bg-emerald-50 text-emerald-600',
    },
    {
      id: 'mes',
      etiqueta: 'Marcadas este mes',
      valor: delMes,
      icono: 'ri-calendar-check-line',
      clases: 'bg-teal-50 text-teal-600',
    },
    {
      id: 'prom',
      etiqueta: 'Promedio CO vs lista',
      valor: promedioDias === null ? '—' : `${promedioDias} d`,
      icono: 'ri-bar-chart-line',
      clases: 'bg-sky-50 text-sky-600',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {tarjetas.map((tarjeta) => (
          <div key={tarjeta.id} className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 flex items-center justify-center rounded-lg flex-shrink-0 ${tarjeta.clases}`}>
                <i className={`${tarjeta.icono} text-xl`}></i>
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold leading-tight text-gray-900">{tarjeta.valor}</p>
                <p className="text-xs text-gray-500 mt-0.5 truncate">{tarjeta.etiqueta}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
        <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 flex-shrink-0">
          <i className="ri-checkbox-circle-line"></i>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-emerald-900">
            {pos.length} PO(s) con factura y BL cargados y CO ya marcado
          </p>
          <p className="text-xs text-emerald-700 mt-0.5">
            Las POs con factura y BL que todavía no tienen CO se ven en la pestaña
            <strong> CO pendientes</strong>, donde podés marcarlo. Si desmarcás un CO aquí, la PO vuelve
            a CO pendientes.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por PO, proveedor, estado o BL..."
            className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm box-border focus:ring-2 focus:ring-teal-500 focus:border-transparent"
          />
        </div>

        <div className="flex items-center gap-2 lg:ml-auto">
          {historico > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 whitespace-nowrap">
              <i className="ri-history-line"></i>
              {historico} histórico
            </span>
          )}
          <span className="text-sm text-gray-500 whitespace-nowrap">
            <span className="font-bold text-teal-600">{filtradas.length}</span> PO(s)
          </span>
          <button
            type="button"
            onClick={exportar}
            disabled={filtradas.length === 0}
            className="px-3 py-2 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <i className="ri-download-2-line mr-1"></i>
            Exportar
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">PO</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Proveedor</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Estado</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">PO lista</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Fecha CO</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">CO vs lista</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">CO marcado</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {filtradas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-14 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <i className="ri-file-shield-2-line text-4xl text-gray-300"></i>
                      <p className="text-sm text-gray-500 max-w-md">
                        Todavía no hay POs con factura y BL que tengan el CO marcado.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtradas.map((fila) => {
                  const guardando = guardandoPo === fila.po;
                  const dias = etiquetaDias(fila.dias_co_lista);
                  return (
                    <tr key={`co-${fila.po}`} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 flex items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 flex-shrink-0">
                            <i className="ri-file-shield-2-line text-sm"></i>
                          </span>
                          <span className="text-sm font-semibold text-gray-900">{fila.po}</span>
                          {fila.fuera_tablero && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-600 whitespace-nowrap">
                              <i className="ri-history-line"></i>
                              Histórico
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-sm text-gray-700">{fila.proveedor || '—'}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs text-gray-500">{fila.estado || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {fila.fecha_lista ? (
                          <span className="text-xs font-medium text-gray-700">{formatearFecha(fila.fecha_lista)}</span>
                        ) : (
                          <span className="text-xs text-gray-400">Sin fecha</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <input
                          type="date"
                          value={fila.co_fecha || ''}
                          disabled={guardando}
                          onChange={(e) => onMarcarCo(fila, true, e.target.value || null)}
                          className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs box-border w-[140px] text-gray-700 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        />
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className={`text-xs font-medium ${dias.clases}`}>{dias.texto}</span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked
                            aria-label={`Desmarcar CO de la PO ${fila.po}`}
                            onClick={() => {
                              if (guardando) return;
                              onMarcarCo(fila, false, null);
                            }}
                            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer flex-shrink-0 bg-emerald-600 ${
                              guardando ? 'opacity-60' : ''
                            }`}
                          >
                            <span className="absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform translate-x-5"></span>
                          </button>
                          {guardando && <i className="ri-loader-4-line animate-spin text-sm text-emerald-600"></i>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-start gap-2">
        <i className="ri-information-line text-gray-400 mt-0.5"></i>
        <p className="text-[11px] text-gray-500 leading-relaxed max-w-3xl">
          Aquí se concentran las POs que ya tienen factura y BL cargados y cuyo Certificado de Origen
          ya se marcó como recibido. Podés corregir la <strong>fecha del CO</strong> o desmarcarlo para
          devolverlo a pendiente. Las POs marcadas como <strong>Histórico</strong> ya salieron del
          tablero de Dropship y se mantienen aquí por su registro de CO.
        </p>
      </div>
    </div>
  );
}