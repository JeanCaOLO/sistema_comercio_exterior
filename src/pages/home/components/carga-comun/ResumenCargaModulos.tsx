import type { EstadoModulo } from '@/lib/cargaUnificada';

const ESTILOS: Record<EstadoModulo['estado'], { icono: string; color: string }> = {
  pendiente: { icono: 'ri-checkbox-blank-circle-line', color: 'text-gray-300' },
  ejecutando: { icono: 'ri-loader-4-line animate-spin', color: 'text-teal-600' },
  ok: { icono: 'ri-checkbox-circle-fill', color: 'text-emerald-600' },
  error: { icono: 'ri-error-warning-fill', color: 'text-red-600' },
};

interface ResumenCargaModulosProps {
  estados: EstadoModulo[];
}

export default function ResumenCargaModulos({ estados }: ResumenCargaModulosProps) {
  if (estados.length === 0) return null;

  return (
    <div className="rounded-lg border border-gray-200 divide-y divide-gray-100 overflow-hidden">
      {estados.map((modulo) => {
        const estilo = ESTILOS[modulo.estado];
        return (
          <div key={modulo.id} className="flex items-start gap-2.5 px-4 py-2.5">
            <span className="w-4 h-4 flex items-center justify-center mt-0.5 flex-shrink-0">
              <i className={`${estilo.icono} ${estilo.color} text-sm`}></i>
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-gray-800">{modulo.nombre}</p>
              <p
                className={`text-[11px] leading-relaxed ${
                  modulo.estado === 'error' ? 'text-red-600' : 'text-gray-500'
                }`}
              >
                {modulo.detalle || modulo.descripcion}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}