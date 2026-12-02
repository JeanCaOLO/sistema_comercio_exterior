import { useEffect, useMemo, useState } from 'react';
import { formatearEntero, PAISES_INFO } from '@/lib/agenteCarga';
import { descargarExcel } from '@/lib/exportar';
import {
  DIAS_PRODUCCION,
  formatearFechaCorta,
  infoEtapa,
  TRANSITO_POR_REGION,
  type EtapaProyeccion,
  type PoProyeccion,
  type SemanaProyeccion,
} from '@/lib/proyeccionCarga';

interface ModalDetalleProyeccionProps {
  etapa: EtapaProyeccion;
  semana: SemanaProyeccion;
  pos: PoProyeccion[];
  onClose: () => void;
}

const ETIQUETA_BASE: Record<EtapaProyeccion, string> = {
  produccion: 'CL variable',
  booking: 'ETD variable o inicial',
  transito: 'ETA estimado',
};

export default function ModalDetalleProyeccion({
  etapa,
  semana,
  pos,
  onClose,
}: ModalDetalleProyeccionProps) {
  const [busqueda, setBusqueda] = useState('');
  const [visibles, setVisibles] = useState(120);

  const info = infoEtapa(etapa);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return pos;
    return pos.filter((p) =>
      [p.po, p.proveedorServicio, p.etapa, p.origen, p.region, p.puertoArribo, p.rutaLogistica, p.tipoContenedor]
        .join(' ')
        .toLowerCase()
        .includes(texto)
    );
  }, [pos, busqueda]);

  const mostradas = filtradas.slice(0, visibles);

  const exportar = () => {
    descargarExcel(
      `proyeccion-${etapa}-${semana.clave}.xlsx`,
      filtradas.map((p) => ({
        PO: p.po,
        Etapa: p.etapa,
        'Puerto de embarque': p.origen,
        Región: p.region,
        'Ruta logística': p.rutaLogistica || '',
        'Tránsito (días)': p.diasTransito || '',
        [`${ETIQUETA_BASE[etapa]}`]: p.fechaBase || '',
        'Días agregados': p.diasAgregados,
        'Fecha proyectada': p.fechaProyectada || '',
        'Semana proyectada': semana.etiqueta,
        'Puerto de arribo': p.puertoArribo,
        'País destino': PAISES_INFO[p.paisDestino]?.nombre || p.paisDestino,
        'Tipo de contenedor': p.tipoContenedor,
        'Proveedor de servicio': p.proveedorServicio,
      }))
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-6xl rounded-xl border border-gray-200 my-8">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
              <i className="ri-route-line text-lg"></i>
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-gray-900">{info.nombre}</h2>
                <span className="text-xs text-gray-400">·</span>
                <p className="text-sm text-gray-700">{semana.etiqueta}</p>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {formatearEntero(pos.length)} POs · {formatearFechaCorta(semana.lunes)} al {formatearFechaCorta(semana.domingo)} · {info.detalle}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors cursor-pointer flex-shrink-0"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
        </div>

        <div className="px-6 py-3 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por PO, proveedor, puerto..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500 whitespace-nowrap">
              {formatearEntero(filtradas.length)} de {formatearEntero(pos.length)} POs
            </span>
            <button
              onClick={exportar}
              disabled={filtradas.length === 0}
              className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <i className="ri-download-2-line mr-1"></i>Excel
            </button>
          </div>
        </div>

        <div className="max-h-[58vh] overflow-auto">
          <table className="w-full text-sm border-collapse min-w-[1080px]">
            <thead className="sticky top-0 bg-gray-50 z-10">
              <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">PO</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Etapa</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Embarque / Región</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Ruta logística</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">{ETIQUETA_BASE[etapa]}</th>
                <th className="px-4 py-2.5 font-semibold text-center whitespace-nowrap">Días</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Fecha proyectada</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Arribo / Destino</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Tipo</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Proveedor de servicio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {mostradas.map((p) => (
                <tr key={`${p.po}-${p.etapaProyeccion}`} className="hover:bg-teal-50/30 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-gray-900 whitespace-nowrap">{p.po}</td>
                  <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">{p.etapa || '—'}</td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center rounded bg-gray-100 text-gray-700 px-1.5 py-0.5 font-semibold">
                      {p.region}
                    </span>
                    {p.origen && (
                      <p className="text-[10px] text-gray-400 truncate max-w-[160px]" title={p.origen}>{p.origen}</p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-gray-700">
                    {p.rutaLogistica ? (
                      <p className="truncate max-w-[180px]" title={p.rutaLogistica}>{p.rutaLogistica}</p>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">{formatearFechaCorta(p.fechaBase)}</td>
                  <td className="px-4 py-2.5 text-center text-xs whitespace-nowrap">
                    {etapa === 'booking' && (
                      <span className="inline-flex items-center rounded bg-emerald-50 text-emerald-700 font-semibold px-1.5 py-0.5">
                        +{TRANSITO_POR_REGION[p.region]}
                      </span>
                    )}
                    {etapa === 'produccion' && (
                      <span className="inline-flex items-center rounded bg-violet-50 text-violet-700 font-semibold px-1.5 py-0.5">
                        +{DIAS_PRODUCCION}+{TRANSITO_POR_REGION[p.region]}
                      </span>
                    )}
                    {etapa === 'transito' && <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-semibold text-gray-900 whitespace-nowrap">
                    {formatearFechaCorta(p.fechaProyectada)}
                  </td>
                  <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                    <span className="inline-flex items-center rounded bg-gray-100 text-gray-700 text-[11px] font-semibold px-1.5 py-0.5">
                      {PAISES_INFO[p.paisDestino]?.abbr || p.paisDestino}
                    </span>
                    {p.puertoArribo && (
                      <p className="text-[10px] text-gray-400 truncate max-w-[160px]" title={p.puertoArribo}>
                        {p.puertoArribo}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    {p.tipoContenedor ? (
                      <span className="inline-flex items-center rounded bg-teal-50 text-teal-800 text-[11px] font-semibold px-1.5 py-0.5 font-mono">
                        {p.tipoContenedor}
                      </span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-700 text-xs">
                    <p className="truncate max-w-[200px]" title={p.proveedorServicio}>{p.proveedorServicio || '—'}</p>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-gray-400">
                    <i className="ri-inbox-line text-3xl mb-2 block"></i>
                    No hay POs que coincidan con la búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filtradas.length > visibles && (
            <div className="py-4 text-center border-t border-gray-100">
              <button
                onClick={() => setVisibles((v) => v + 120)}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                Ver más POs ({formatearEntero(filtradas.length - visibles)} restantes)
              </button>
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}