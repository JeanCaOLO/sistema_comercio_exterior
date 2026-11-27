import { useMemo, useState } from 'react';
import type { PoTlc } from '@/lib/controlTlc';
import TablaTlc from './TablaTlc';

interface CoPendientesTlcProps {
  pos: PoTlc[];
  guardandoPo: string | null;
  onMarcarCo: (po: PoTlc, recibido: boolean, fecha: string | null) => void;
}

const MENSAJE_VACIO =
  'No hay POs con factura y BL esperando el CO. Las que ya lo tienen marcado se ven en la pestaña CO marcadas.';

export default function CoPendientesTlc({ pos, guardandoPo, onMarcarCo }: CoPendientesTlcProps) {
  const [busqueda, setBusqueda] = useState('');

  const filtradas = useMemo(() => {
    const ordenadas = [...pos].sort((a, b) =>
      (b.fecha_lista || '').localeCompare(a.fecha_lista || '')
    );
    const termino = busqueda.trim().toLowerCase();
    if (!termino) return ordenadas;
    return ordenadas.filter((p) =>
      [p.po, p.proveedor, p.estado, p.etapa, p.agente, p.ruta, p.numero_bl]
        .some((valor) => (valor || '').toLowerCase().includes(termino))
    );
  }, [pos, busqueda]);

  return (
    <div className="space-y-5">
      <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 flex items-start gap-3">
        <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-sky-100 text-sky-700 flex-shrink-0">
          <i className="ri-file-list-3-line"></i>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-sky-900">
            {pos.length} PO(s) con factura y BL cargados, esperando el CO
          </p>
          <p className="text-xs text-sky-700 mt-0.5">
            Estas POs ya salieron de la pestaña Control porque tienen sus documentos. Marcá aquí el
            <strong> CO recibido</strong> y su fecha para pasarlas a CO marcadas.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700 whitespace-nowrap">
            <i className="ri-time-line"></i>
            Documentos completos
          </span>
        </div>

        <div className="relative flex-1 min-w-[240px]">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por PO, proveedor, agente o BL..."
            className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm box-border focus:ring-2 focus:ring-teal-500 focus:border-transparent"
          />
        </div>

        <span className="text-sm text-gray-500 whitespace-nowrap lg:ml-auto">
          <span className="font-bold text-teal-600">{filtradas.length}</span> PO(s)
        </span>
      </div>

      <TablaTlc
        pos={filtradas}
        guardandoPo={guardandoPo}
        mensajeVacio={MENSAJE_VACIO}
        onMarcarCo={onMarcarCo}
      />

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-start gap-2">
        <i className="ri-information-line text-gray-400 mt-0.5"></i>
        <p className="text-[11px] text-gray-500 leading-relaxed max-w-3xl">
          Aquí se juntan las POs que ya tienen <strong>factura emitida</strong> y <strong>BL cargado</strong>
          pero todavía no tienen el Certificado de Origen registrado. Al marcar el CO con su fecha, la
          PO pasa a <strong>CO marcadas</strong> y queda disponible en el Reporte CO.
        </p>
      </div>
    </div>
  );
}