interface RangoFechasProps {
  etiqueta: string;
  ayuda?: string;
  icono: string;
  desde: string;
  hasta: string;
  /** Aviso cuando la fecha todavía no viene en las fotos guardadas. */
  aviso?: string;
  onCambiar: (desde: string, hasta: string) => void;
}

/** Rango de fechas compacto usado en la barra de filtros del módulo. */
export default function RangoFechas({
  etiqueta,
  ayuda,
  icono,
  desde,
  hasta,
  aviso,
  onCambiar,
}: RangoFechasProps) {
  const activo = Boolean(desde || hasta);

  return (
    <div
      className={`min-w-0 rounded-lg border px-2.5 py-2 bg-white transition-colors ${
        activo ? 'border-teal-500' : 'border-gray-300'
      }`}
    >
      <div className="flex items-center gap-1.5 mb-1.5">
        <span
          className={`w-4 h-4 flex items-center justify-center flex-shrink-0 text-xs ${
            activo ? 'text-teal-600' : 'text-gray-400'
          }`}
        >
          <i className={icono}></i>
        </span>
        <span
          className={`text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
            activo ? 'text-teal-800' : 'text-gray-500'
          }`}
          title={ayuda}
        >
          {etiqueta}
        </span>
        {activo && (
          <button
            type="button"
            onClick={() => onCambiar('', '')}
            title="Quitar este rango de fechas"
            className="w-4 h-4 flex items-center justify-center ml-auto flex-shrink-0 text-gray-400 hover:text-red-600 transition-colors cursor-pointer"
          >
            <i className="ri-close-line text-xs"></i>
          </button>
        )}
      </div>
      <div className="flex items-center gap-1 min-w-0">
        <input
          type="date"
          value={desde}
          onChange={(e) => onCambiar(e.target.value, hasta)}
          aria-label={`${etiqueta} desde`}
          className="w-full min-w-0 px-1.5 py-1 text-[11px] text-gray-700 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
        />
        <span className="text-gray-300 text-[10px] flex-shrink-0">→</span>
        <input
          type="date"
          value={hasta}
          onChange={(e) => onCambiar(desde, e.target.value)}
          aria-label={`${etiqueta} hasta`}
          className="w-full min-w-0 px-1.5 py-1 text-[11px] text-gray-700 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-teal-500 focus:border-teal-500"
        />
      </div>
      {aviso && (
        <p className="flex items-start gap-1 mt-1 text-[9px] leading-tight text-amber-600">
          <i className="ri-information-line mt-px"></i>
          <span>{aviso}</span>
        </p>
      )}
    </div>
  );
}