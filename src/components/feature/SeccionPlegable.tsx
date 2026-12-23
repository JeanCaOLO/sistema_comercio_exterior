import { useState, type ReactNode } from 'react';

interface SeccionPlegableProps {
  titulo: string;
  descripcion?: string;
  icono: string;
  iconoClases?: string;
  meta?: ReactNode;
  abiertaInicial?: boolean;
  children: ReactNode;
}

export default function SeccionPlegable({
  titulo,
  descripcion,
  icono,
  iconoClases = 'bg-gray-100 text-gray-600',
  meta,
  abiertaInicial = true,
  children,
}: SeccionPlegableProps) {
  const [abierta, setAbierta] = useState(abiertaInicial);

  return (
    <div className="border-t border-gray-100">
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-expanded={abierta}
        className="w-full flex items-center justify-between gap-3 px-5 py-3 text-left hover:bg-gray-50/70 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className={`w-7 h-7 flex items-center justify-center rounded-lg flex-shrink-0 ${iconoClases}`}
          >
            <i className={`${icono} text-sm`}></i>
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
              {titulo}
            </span>
            {descripcion && (
              <span className="block text-[10px] text-gray-400 leading-relaxed">{descripcion}</span>
            )}
          </span>
        </span>
        <span className="flex items-center gap-2 flex-shrink-0">
          {meta}
          <i
            className={`ri-arrow-down-s-line text-gray-400 text-base transition-transform ${
              abierta ? 'rotate-180' : ''
            }`}
          ></i>
        </span>
      </button>
      {abierta && <div className="px-5 pb-4">{children}</div>}
    </div>
  );
}