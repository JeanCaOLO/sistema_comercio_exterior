import { useMemo, useState } from 'react';
import { descargarExcel } from '@/lib/exportar';
import type { PoTlc } from '@/lib/controlTlc';

interface ReporteTlcProps {
  pos: PoTlc[];
  guardandoPo: string | null;
  onMarcarCo: (po: PoTlc, recibido: boolean, fecha: string | null) => void;
}

type FiltroReporte = 'todas' | 'con-co' | 'sin-co';

const FILTROS_REPORTE: Array<{ id: FiltroReporte; etiqueta: string }> = [
  { id: 'todas', etiqueta: 'Todas' },
  { id: 'con-co', etiqueta: 'Con CO recibido' },
  { id: 'sin-co', etiqueta: 'Sin CO' },
];

const formatearFecha = (valor: string | null): string => {
  if (!valor) return '—';
  const partes = valor.slice(0, 10).split('-');
  if (partes.length !== 3) return valor;
  const fecha = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
  if (Number.isNaN(fecha.getTime())) return valor;
  return fecha.toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric' });
};

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Devuelve el año y la semana ISO (lunes a domingo) de una fecha YYYY-MM-DD.
function semanaIso(valor: string | null): { anio: number; semana: number } | null {
  if (!valor) return null;
  const partes = valor.slice(0, 10).split('-');
  if (partes.length !== 3) return null;
  const anio = Number(partes[0]);
  const mes = Number(partes[1]);
  const dia = Number(partes[2]);
  if (!anio || !mes || !dia) return null;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (Number.isNaN(fecha.getTime())) return null;
  const diaSemana = (fecha.getUTCDay() + 6) % 7;
  fecha.setUTCDate(fecha.getUTCDate() - diaSemana + 3);
  const anioIso = fecha.getUTCFullYear();
  const primerJueves = new Date(Date.UTC(anioIso, 0, 4));
  const diaPrimerJueves = (primerJueves.getUTCDay() + 6) % 7;
  primerJueves.setUTCDate(primerJueves.getUTCDate() - diaPrimerJueves + 3);
  const semana = 1 + Math.round((fecha.getTime() - primerJueves.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return { anio: anioIso, semana };
}

function rangoSemana(anio: number, semana: number): { inicio: Date; fin: Date } {
  const cuatroEnero = new Date(Date.UTC(anio, 0, 4));
  const dia = (cuatroEnero.getUTCDay() + 6) % 7;
  const lunesSemana1 = new Date(Date.UTC(anio, 0, 4 - dia));
  const inicio = new Date(lunesSemana1);
  inicio.setUTCDate(lunesSemana1.getUTCDate() + (semana - 1) * 7);
  const fin = new Date(inicio);
  fin.setUTCDate(inicio.getUTCDate() + 6);
  return { inicio, fin };
}

function semanasDelAnio(anio: number): number {
  const info = semanaIso(`${anio}-12-28`);
  return info && info.anio === anio ? info.semana : 52;
}

function textoRango(inicio: Date, fin: Date): string {
  const a = `${String(inicio.getUTCDate()).padStart(2, '0')} ${MESES_CORTOS[inicio.getUTCMonth()]}`;
  const b = `${String(fin.getUTCDate()).padStart(2, '0')} ${MESES_CORTOS[fin.getUTCMonth()]}`;
  return `${a} – ${b}`;
}

function etiquetaDias(dias: number | null) {
  if (dias === null) return { texto: '—', clases: 'text-gray-400' };
  if (dias === 0) return { texto: 'Mismo día', clases: 'text-gray-600' };
  if (dias < 0) return { texto: `${Math.abs(dias)} día(s) antes`, clases: 'text-emerald-700' };
  return { texto: `${dias} día(s) después`, clases: 'text-amber-700' };
}

// El CO debería llegar 7 días antes del ATA. Si cumple, verde; si no, rojo.
const DIAS_ANTES_ATA_CO = 7;

function etiquetaAtaCo(fila: PoTlc) {
  const dias = fila.dias_ata_co ?? null;
  if (dias === null) {
    return {
      texto: '—',
      clases: 'bg-gray-50 text-gray-400 border-gray-200',
      titulo: 'Falta la fecha ATA o la fecha del CO',
    };
  }
  const cumple = fila.ata_ok ?? dias >= DIAS_ANTES_ATA_CO;
  const detalle = dias === 0
    ? 'mismo día del ATA'
    : dias > 0
      ? `${dias} día(s) antes del ATA`
      : `${Math.abs(dias)} día(s) después del ATA`;
  return {
    texto: detalle,
    clases: cumple
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-red-50 text-red-700 border-red-200',
    titulo: cumple
      ? 'Cumple: el CO llegó al menos 7 días antes del ATA'
      : 'No cumple: el CO llegó con menos de 7 días de anticipación al ATA',
  };
}

export default function ReporteTlc({ pos, guardandoPo, onMarcarCo }: ReporteTlcProps) {
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroReporte>('todas');
  const [baseSemana, setBaseSemana] = useState<'co' | 'lista'>('co');
  const [anioSemana, setAnioSemana] = useState(String(new Date().getFullYear()));
  const [semanaSel, setSemanaSel] = useState('todas');

  const conCo = useMemo(() => pos.filter((p) => p.co_recibido), [pos]);
  const sinCo = useMemo(() => pos.filter((p) => !p.co_recibido), [pos]);
  const historico = useMemo(() => pos.filter((p) => p.fuera_tablero).length, [pos]);

  const promedioDias = useMemo(() => {
    const valores = pos
      .map((p) => p.dias_co_lista)
      .filter((valor): valor is number => valor !== null);
    if (valores.length === 0) return null;
    const suma = valores.reduce((total, valor) => total + valor, 0);
    return Math.round((suma / valores.length) * 10) / 10;
  }, [pos]);

  const fechaDeReferencia = (p: PoTlc): string | null =>
    (baseSemana === 'co' ? p.co_fecha : p.fecha_lista) || null;

  const aniosDisponibles = useMemo(() => {
    const anios = new Set<number>([new Date().getFullYear(), Number(anioSemana)]);
    pos.forEach((p) => {
      const info = semanaIso(fechaDeReferencia(p));
      if (info) anios.add(info.anio);
    });
    return Array.from(anios).filter((a) => Number.isFinite(a)).sort((a, b) => b - a);
  }, [pos, baseSemana, anioSemana]);

  const conteoPorSemana = useMemo(() => {
    const mapa = new Map<number, number>();
    const anio = Number(anioSemana);
    pos.forEach((p) => {
      const info = semanaIso(fechaDeReferencia(p));
      if (!info || info.anio !== anio) return;
      mapa.set(info.semana, (mapa.get(info.semana) || 0) + 1);
    });
    return mapa;
  }, [pos, anioSemana, baseSemana]);

  const filtradas = useMemo(() => {
    const base = filtro === 'con-co' ? conCo : filtro === 'sin-co' ? sinCo : pos;
    const termino = busqueda.trim().toLowerCase();
    let lista = base;

    if (termino) {
      lista = lista.filter((p) =>
        [p.po, p.proveedor, p.estado, p.tipo_modulo, p.ruta, p.numero_bl]
          .some((valor) => (valor || '').toLowerCase().includes(termino))
      );
    }

    if (semanaSel !== 'todas') {
      const anio = Number(anioSemana);
      const numero = Number(semanaSel);
      lista = lista.filter((p) => {
        const info = semanaIso(fechaDeReferencia(p));
        return Boolean(info && info.anio === anio && info.semana === numero);
      });
    }

    return lista;
  }, [filtro, conCo, sinCo, pos, busqueda, semanaSel, anioSemana, baseSemana]);

  const exportar = () => {
    const sufijoSemana =
      semanaSel === 'todas' ? new Date().toISOString().slice(0, 10) : `semana-${semanaSel}-${anioSemana}`;
    descargarExcel(
      `control-tlc-reporte-${sufijoSemana}.xlsx`,
      filtradas.map((p) => ({
        PO: p.po,
        Proveedor: p.proveedor,
        Estado: p.estado,
        Origen: p.fuera_tablero ? 'Fuera del tablero' : 'En el tablero',
        'Fecha PO lista': p.fecha_lista || '',
        'ATA (arribo real)': p.ata || '',
        'CO recibido': p.co_recibido ? 'Sí' : 'No',
        'Fecha CO': p.co_fecha || '',
        'Días CO vs lista': p.dias_co_lista === null ? '' : p.dias_co_lista,
        'Días ATA vs CO': p.dias_ata_co === null || p.dias_ata_co === undefined ? '' : p.dias_ata_co,
        'CO antes del ATA':
          p.ata_ok === null || p.ata_ok === undefined ? '' : p.ata_ok ? 'Cumple (7+ días)' : 'Fuera de plazo',
        BL: p.tiene_bl ? 'Cargado' : 'Falta',
        Factura: p.tiene_factura ? 'Notificado' : 'Falta',
      }))
    );
  };

  const conteoFiltro = (id: FiltroReporte) =>
    id === 'con-co' ? conCo.length : id === 'sin-co' ? sinCo.length : pos.length;

  const tarjetas = [
    { id: 'total', etiqueta: 'POs con TLC', valor: pos.length, icono: 'ri-shield-check-line', clases: 'bg-teal-50 text-teal-600' },
    { id: 'co', etiqueta: 'CO recibidos', valor: conCo.length, icono: 'ri-file-shield-2-line', clases: 'bg-emerald-50 text-emerald-600' },
    { id: 'pend', etiqueta: 'Sin CO', valor: sinCo.length, icono: 'ri-time-line', clases: 'bg-amber-50 text-amber-600' },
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
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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

      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center bg-gray-100 rounded-full px-1 py-1 gap-1 flex-shrink-0">
          {FILTROS_REPORTE.map((item) => {
            const activo = filtro === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFiltro(item.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activo ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {item.etiqueta}
                <span className={`ml-1.5 ${activo ? 'text-teal-600' : 'text-gray-400'}`}>
                  {conteoFiltro(item.id)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 min-w-[220px]">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por PO, proveedor o estado..."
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

      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-teal-50 text-teal-700 whitespace-nowrap">
              <i className="ri-calendar-2-line"></i>
              Filtrar por semana
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <select
              value={baseSemana}
              onChange={(e) => setBaseSemana(e.target.value === 'lista' ? 'lista' : 'co')}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer"
              aria-label="Fecha de referencia para la semana"
            >
              <option value="co">Semana de la fecha CO</option>
              <option value="lista">Semana de PO lista</option>
            </select>

            <select
              value={anioSemana}
              onChange={(e) => {
                setAnioSemana(e.target.value);
                setSemanaSel('todas');
              }}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer"
              aria-label="Año"
            >
              {aniosDisponibles.map((anio) => (
                <option key={anio} value={String(anio)}>{anio}</option>
              ))}
            </select>

            <select
              value={semanaSel}
              onChange={(e) => setSemanaSel(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer min-w-[210px]"
              aria-label="Semana del año"
            >
              <option value="todas">Todas las semanas</option>
              {Array.from({ length: semanasDelAnio(Number(anioSemana)) }, (_, indice) => indice + 1).map((numero) => {
                const rango = rangoSemana(Number(anioSemana), numero);
                const cantidad = conteoPorSemana.get(numero) || 0;
                return (
                  <option key={numero} value={String(numero)}>
                    {`Semana ${numero} · ${textoRango(rango.inicio, rango.fin)} (${cantidad})`}
                  </option>
                );
              })}
            </select>

            {semanaSel !== 'todas' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-teal-600 text-white whitespace-nowrap">
                <i className="ri-checkbox-circle-line"></i>
                {`Semana ${semanaSel} · ${textoRango(
                  rangoSemana(Number(anioSemana), Number(semanaSel)).inicio,
                  rangoSemana(Number(anioSemana), Number(semanaSel)).fin
                )}`}
                <button
                  type="button"
                  onClick={() => setSemanaSel('todas')}
                  className="ml-1 hover:opacity-80 cursor-pointer"
                  aria-label="Quitar filtro de semana"
                >
                  <i className="ri-close-line"></i>
                </button>
              </span>
            )}
          </div>

          <p className="text-xs text-gray-500 leading-relaxed xl:ml-auto max-w-sm">
            El filtro se aplica a la tabla y al Excel: la descarga incluye solo las POs de la semana
            elegida.
          </p>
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
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">ATA</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Fecha CO</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">CO vs lista</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">ATA vs CO</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">CO recibido</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {filtradas.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <i className="ri-inbox-line text-4xl text-gray-300"></i>
                      <p className="text-sm text-gray-500 max-w-md">
                        No hay POs con esos criterios en el reporte.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtradas.map((fila) => {
                  const guardando = guardandoPo === fila.po;
                  const dias = etiquetaDias(fila.dias_co_lista);
                  const ataCo = etiquetaAtaCo(fila);
                  return (
                    <tr key={`reporte-${fila.po}`} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0 ${
                              fila.fuera_tablero ? 'bg-gray-100 text-gray-500' : 'bg-teal-50 text-teal-600'
                            }`}
                          >
                            <i className={fila.fuera_tablero ? 'ri-archive-line text-sm' : 'ri-file-list-3-line text-sm'}></i>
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
                        {fila.ata ? (
                          <span className="text-xs font-medium text-gray-700">{formatearFecha(fila.ata)}</span>
                        ) : (
                          <span className="text-xs text-gray-400">Sin ATA</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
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
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className={`text-xs font-medium ${dias.clases}`}>{dias.texto}</span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span
                          title={ataCo.titulo}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap ${ataCo.clases}`}
                        >
                          {fila.dias_ata_co !== null && fila.dias_ata_co !== undefined && (
                            <i className={fila.ata_ok ?? fila.dias_ata_co >= DIAS_ANTES_ATA_CO ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'}></i>
                          )}
                          {ataCo.texto}
                        </span>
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
          La columna <strong>PO lista</strong> muestra la fecha en que la PO quedó lista: en Dropship es la
          fecha de notificación (factura emitida). La columna <strong>CO vs lista</strong> compara la fecha de
          recepción del Certificado de Origen contra esa fecha, para ver si el CO llegó antes o después
          de que la PO estuviera lista. La columna <strong>ATA</strong> es la fecha real de arribo que trae
          Raga Next para la PO (el <em>date_ata</em>); si el expediente ya la tiene guardada, se usa esa.
          <strong>ATA vs CO</strong> mide cuántos días antes del arribo llegó el
          CO: se pinta en <strong className="text-emerald-700">verde</strong> cuando el CO llegó 7 días o más
          antes del ATA y en <strong className="text-red-700">rojo</strong> cuando llegó con menos anticipación.
          Las POs marcadas como <strong>Histórico</strong> ya salieron del tablero (por ejemplo por los 10 días en
          Visto Listo) y se conservan aquí porque tienen su CO registrado. El filtro por semana usa la
          fecha del CO (o la fecha en que la PO quedó lista) y permite descargar el Excel de una semana
          puntual, por ejemplo la semana 32 del año.
        </p>
      </div>
    </div>
  );
}