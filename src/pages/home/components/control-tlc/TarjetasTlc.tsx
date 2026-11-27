interface TarjetasTlcProps {
  total: number;
  conDocumentos: number;
  sinDocumentos: number;
  coRecibidos: number;
  cargando: boolean;
}

interface Tarjeta {
  id: string;
  etiqueta: string;
  valor: number;
  icono: string;
  clasesIcono: string;
  clasesValor: string;
}

export default function TarjetasTlc({
  total,
  conDocumentos,
  sinDocumentos,
  coRecibidos,
  cargando,
}: TarjetasTlcProps) {
  const tarjetas: Tarjeta[] = [
    {
      id: 'total',
      etiqueta: 'POs con TLC',
      valor: total,
      icono: 'ri-shield-check-line',
      clasesIcono: 'bg-teal-50 text-teal-600',
      clasesValor: 'text-gray-900',
    },
    {
      id: 'con',
      etiqueta: 'Con factura y BL',
      valor: conDocumentos,
      icono: 'ri-checkbox-circle-line',
      clasesIcono: 'bg-emerald-50 text-emerald-600',
      clasesValor: 'text-emerald-700',
    },
    {
      id: 'sin',
      etiqueta: 'Sin documentos',
      valor: sinDocumentos,
      icono: 'ri-error-warning-line',
      clasesIcono: 'bg-amber-50 text-amber-600',
      clasesValor: 'text-amber-700',
    },
    {
      id: 'co',
      etiqueta: 'CO recibidos',
      valor: coRecibidos,
      icono: 'ri-file-shield-2-line',
      clasesIcono: 'bg-sky-50 text-sky-600',
      clasesValor: 'text-sky-700',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {tarjetas.map((tarjeta) => (
        <div key={tarjeta.id} className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 flex items-center justify-center rounded-lg flex-shrink-0 ${tarjeta.clasesIcono}`}>
              <i className={`${tarjeta.icono} text-xl`}></i>
            </div>
            <div className="min-w-0">
              <p className={`text-2xl font-bold leading-tight ${tarjeta.clasesValor}`}>
                {cargando ? '—' : new Intl.NumberFormat('es-CR').format(tarjeta.valor)}
              </p>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{tarjeta.etiqueta}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}