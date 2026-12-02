import { useMemo, useState } from 'react';
import { descargarExcel } from '@/lib/exportar';
import MultiSelectFiltro from '@/pages/home/components/MultiSelectFiltro';
import type { PoTlc } from '@/lib/controlTlc';

interface ReporteTlcProps {
  pos: PoTlc[];
  guardandoPo: string | null;
  onMarcarCo: (po: PoTlc, recibido: boolean, fecha: string | null) => void;
}

type FiltroReporte = 'todas' | 'con-co' | 'sin-co';
/** Fecha que se usa para el período, el rango de fechas y el Excel. */
type BaseFecha = 'co' | 'lista' | 'ata';
/** Cómo se acota el período del reporte. */
type ModoPeriodo = 'todas' | 'semana' | 'mes';

const FILTROS_REPORTE: Array<{ id: FiltroReporte; etiqueta: string }> = [
  { id: 'todas', etiqueta: 'Todas' },
  { id: 'con-co', etiqueta: 'Con CO recibido' },
  { id: 'sin-co', etiqueta: 'Sin CO' },
];

const BASES_FECHA: Array<{ id: BaseFecha; etiqueta: string }> = [
  { id: 'co', etiqueta: 'Fecha del CO' },
  { id: 'lista', etiqueta: 'Fecha PO lista' },
  { id: 'ata', etiqueta: 'Fecha ATA' },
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
const MESES_LARGOS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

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

function cumpleAtaCo(fila: PoTlc): boolean | null {
  const dias = fila.dias_ata_co;
  if (dias === null || dias === undefined) return null;
  return fila.ata_ok ?? dias >= DIAS_ANTES_ATA_CO;
}

function etiquetaAtaCo(fila: PoTlc) {
  const dias = fila.dias_ata_co ?? null;
  if (dias === null) {
    return {
      texto: '—',
      clases: 'bg-gray-50 text-gray-400 border-gray-200',
      titulo: 'Falta la fecha ATA o la fecha del CO',
      cumple: null as boolean | null,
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
    cumple,
  };
}

export default function ReporteTlc({ pos, guardandoPo, onMarcarCo }: ReporteTlcProps) {
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroReporte>('todas');
  const [rutasSel, setRutasSel] = useState<string[]>([]);
  const [baseFecha, setBaseFecha] = useState<BaseFecha>('co');
  const [modoPeriodo, setModoPeriodo] = useState<ModoPeriodo>('todas');
  const [anioPeriodo, setAnioPeriodo] = useState(String(new Date().getFullYear()));
  const [semanaSel, setSemanaSel] = useState('todas');
  const [mesSel, setMesSel] = useState('todas');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');

  const fechaDeReferencia = (p: PoTlc): string | null => {
    if (baseFecha === 'lista') return p.fecha_lista || null;
    if (baseFecha === 'ata') return p.ata || null;
    return p.co_fecha || null;
  };

  // Opciones de ruta logística: solo las que tienen POs, ordenadas alfabéticamente.
  const opcionesRuta = useMemo(() => {
    const rutas = new Set<string>();
    pos.forEach((p) => {
      const valor = (p.ruta || '').trim();
      if (valor) rutas.add(valor);
    });
    return Array.from(rutas)
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((ruta) => ({ value: ruta, label: ruta }));
  }, [pos]);

  const aniosDisponibles = useMemo(() => {
    const anios = new Set<number>([new Date().getFullYear(), Number(anioPeriodo)]);
    pos.forEach((p) => {
      const info = semanaIso(fechaDeReferencia(p));
      if (info) anios.add(info.anio);
    });
    return Array.from(anios).filter((a) => Number.isFinite(a)).sort((a, b) => b - a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, baseFecha, anioPeriodo]);

  const conteoPorSemana = useMemo(() => {
    const mapa = new Map<number, number>();
    const anio = Number(anioPeriodo);
    pos.forEach((p) => {
      const info = semanaIso(fechaDeReferencia(p));
      if (!info || info.anio !== anio) return;
      mapa.set(info.semana, (mapa.get(info.semana) || 0) + 1);
    });
    return mapa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, anioPeriodo, baseFecha]);

  const conteoPorMes = useMemo(() => {
    const mapa = new Map<number, number>();
    const anio = Number(anioPeriodo);
    pos.forEach((p) => {
      const valor = fechaDeReferencia(p);
      if (!valor || valor.slice(0, 4) !== String(anio)) return;
      const mes = Number(valor.slice(5, 7));
      if (!mes) return;
      mapa.set(mes, (mapa.get(mes) || 0) + 1);
    });
    return mapa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, anioPeriodo, baseFecha]);

  const filtradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return pos.filter((p) => {
      if (filtro === 'con-co' && !p.co_recibido) return false;
      if (filtro === 'sin-co' && p.co_recibido) return false;
      if (rutasSel.length > 0 && !rutasSel.includes((p.ruta || '').trim())) return false;

      if (termino) {
        const coincide = [p.po, p.proveedor, p.estado, p.tipo_modulo, p.ruta, p.numero_bl]
          .some((valor) => (valor || '').toLowerCase().includes(termino));
        if (!coincide) return false;
      }

      const referencia = fechaDeReferencia(p);

      if (modoPeriodo === 'semana' && semanaSel !== 'todas') {
        const info = semanaIso(referencia);
        if (!info || info.anio !== Number(anioPeriodo) || info.semana !== Number(semanaSel)) return false;
      }

      if (modoPeriodo === 'mes' && mesSel !== 'todas') {
        if (!referencia || referencia.slice(0, 4) !== anioPeriodo) return false;
        if (Number(referencia.slice(5, 7)) !== Number(mesSel)) return false;
      }

      if (fechaInicio || fechaFin) {
        if (!referencia) return false;
        const dia = referencia.slice(0, 10);
        if (fechaInicio && dia < fechaInicio) return false;
        if (fechaFin && dia > fechaFin) return false;
      }

      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, filtro, rutasSel, busqueda, modoPeriodo, semanaSel, mesSel, anioPeriodo, fechaInicio, fechaFin, baseFecha]);

  const conCo = useMemo(() => filtradas.filter((p) => p.co_recibido), [filtradas]);
  const sinCo = useMemo(() => filtradas.filter((p) => !p.co_recibido), [filtradas]);
  const historico = useMemo(() => filtradas.filter((p) => p.fuera_tablero).length, [filtradas]);

  const promedioDias = useMemo(() => {
    const valores = filtradas
      .map((p) => p.dias_co_lista)
      .filter((valor): valor is number => valor !== null);
    if (valores.length === 0) return null;
    const suma = valores.reduce((total, valor) => total + valor, 0);
    return Math.round((suma / valores.length) * 10) / 10;
  }, [filtradas]);

  // ---- Cumplimiento: CO llegó 7 días o más antes del ATA ----
  const cumplimiento = useMemo(() => {
    let cumple = 0;
    let noCumple = 0;
    let sinFechas = 0;
    filtradas.forEach((p) => {
      const estado = cumpleAtaCo(p);
      if (estado === null) sinFechas += 1;
      else if (estado) cumple += 1;
      else noCumple += 1;
    });
    const evaluables = cumple + noCumple;
    const porcentaje = evaluables > 0 ? Math.round((cumple / evaluables) * 1000) / 10 : null;
    return { cumple, noCumple, sinFechas, evaluables, porcentaje };
  }, [filtradas]);

  const hayFiltrosActivos =
    filtro !== 'todas' ||
    rutasSel.length > 0 ||
    busqueda.trim() !== '' ||
    modoPeriodo !== 'todas' ||
    Boolean(fechaInicio) ||
    Boolean(fechaFin);

  const limpiarFiltros = () => {
    setFiltro('todas');
    setRutasSel([]);
    setBusqueda('');
    setModoPeriodo('todas');
    setSemanaSel('todas');
    setMesSel('todas');
    setFechaInicio('');
    setFechaFin('');
  };

  const etiquetaPeriodo = useMemo(() => {
    if (modoPeriodo === 'semana' && semanaSel !== 'todas') {
      const rango = rangoSemana(Number(anioPeriodo), Number(semanaSel));
      return `Semana ${semanaSel} · ${textoRango(rango.inicio, rango.fin)} ${anioPeriodo}`;
    }
    if (modoPeriodo === 'mes' && mesSel !== 'todas') {
      return `${MESES_LARGOS[Number(mesSel) - 1]} ${anioPeriodo}`;
    }
    if (fechaInicio || fechaFin) {
      const desde = fechaInicio ? formatearFecha(fechaInicio) : 'sin límite';
      const hasta = fechaFin ? formatearFecha(fechaFin) : 'sin límite';
      return `${desde} → ${hasta}`;
    }
    return 'Todo el período';
  }, [modoPeriodo, semanaSel, mesSel, anioPeriodo, fechaInicio, fechaFin]);

  const exportar = () => {
    const sufijo = `${baseFecha}-${new Date().toISOString().slice(0, 10)}`;
    descargarExcel(
      `control-tlc-reporte-${sufijo}.xlsx`,
      filtradas.map((p) => ({
        PO: p.po,
        'Ruta logística': p.ruta || '',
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
          cumpleAtaCo(p) === null ? '' : cumpleAtaCo(p) ? 'Cumple (7+ días)' : 'Fuera de plazo',
        BL: p.tiene_bl ? 'Cargado' : 'Falta',
        Factura: p.tiene_factura ? 'Notificado' : 'Falta',
      }))
    );
  };

  const conteoFiltro = (id: FiltroReporte) => {
    const base = pos.filter((p) => {
      if (rutasSel.length > 0 && !rutasSel.includes((p.ruta || '').trim())) return false;
      return true;
    });
    if (id === 'con-co') return base.filter((p) => p.co_recibido).length;
    if (id === 'sin-co') return base.filter((p) => !p.co_recibido).length;
    return base.length;
  };

  const tarjetas = [
    {
      id: 'total',
      etiqueta: 'POs con TLC',
      valor: String(filtradas.length),
      icono: 'ri-shield-check-line',
      clases: 'bg-teal-50 text-teal-600',
    },
    {
      id: 'co',
      etiqueta: 'CO recibidos',
      valor: String(conCo.length),
      icono: 'ri-file-shield-2-line',
      clases: 'bg-emerald-50 text-emerald-600',
    },
    {
      id: 'pend',
      etiqueta: 'Sin CO',
      valor: String(sinCo.length),
      icono: 'ri-time-line',
      clases: 'bg-amber-50 text-amber-600',
    },
    {
      id: 'prom',
      etiqueta: 'Promedio CO vs lista',
      valor: promedioDias === null ? '—' : `${promedioDias} d`,
      icono: 'ri-bar-chart-line',
      clases: 'bg-sky-50 text-sky-600',
    },
  ];

  const pct = cumplimiento.porcentaje;
  const colorPct = pct === null ? 'text-gray-400' : pct >= 90 ? 'text-emerald-600' : pct >= 70 ? 'text-amber-600' : 'text-red-600';
  const barraPct = pct === null ? 'bg-gray-300' : pct >= 90 ? 'bg-emerald-500' : pct >= 70 ? 'bg-amber-500' : 'bg-red-500';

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

      {/* Indicador de cumplimiento CO 7 días antes del ATA */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-5">
          <div className="flex items-start gap-3 min-w-0 lg:w-1/3">
            <div className="w-11 h-11 flex items-center justify-center rounded-lg bg-teal-50 text-teal-600 flex-shrink-0">
              <i className="ri-percent-line text-xl"></i>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">Cumplimiento CO vs ATA</p>
              <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                CO recibido 7 días o más antes del ATA
              </p>
              <span className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 whitespace-nowrap">
                <i className="ri-calendar-2-line"></i>
                {etiquetaPeriodo}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-end gap-2">
              <span className={`text-3xl font-bold leading-none ${colorPct}`}>
                {pct === null ? '—' : `${pct}%`}
              </span>
              <span className="text-xs text-gray-500 mb-0.5">
                {cumplimiento.evaluables} PO(s) con ATA y CO
              </span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-gray-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${barraPct}`}
                style={{ width: `${pct === null ? 0 : Math.min(100, Math.max(0, pct))}%` }}
              ></div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <i className="ri-checkbox-circle-line"></i>
                Cumplen: <strong>{cumplimiento.cumple}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-red-600">
                <i className="ri-error-warning-line"></i>
                Fuera de plazo: <strong>{cumplimiento.noCumple}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-gray-500">
                <i className="ri-question-line"></i>
                Sin ATA o CO: <strong>{cumplimiento.sinFechas}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Filtros principales */}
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

        <div className="relative flex-1 min-w-[200px]">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por PO, proveedor o estado..."
            className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm box-border focus:ring-2 focus:ring-teal-500 focus:border-transparent"
          />
        </div>

        <div className="w-full lg:w-64">
          <MultiSelectFiltro
            opciones={opcionesRuta}
            seleccionados={rutasSel}
            onChange={setRutasSel}
            placeholder="Todas las rutas logísticas"
            icono="ri-route-line"
          />
        </div>

        <div className="flex items-center gap-2 lg:ml-auto">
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

      {/* Período y rango de fechas */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-teal-50 text-teal-700 whitespace-nowrap self-start">
            <i className="ri-calendar-2-line"></i>
            Período del reporte
          </span>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <select
              value={baseFecha}
              onChange={(e) => setBaseFecha(e.target.value as BaseFecha)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer"
              aria-label="Fecha de referencia"
            >
              {BASES_FECHA.map((base) => (
                <option key={base.id} value={base.id}>{base.etiqueta}</option>
              ))}
            </select>

            <select
              value={modoPeriodo}
              onChange={(e) => {
                const modo = e.target.value as ModoPeriodo;
                setModoPeriodo(modo);
                setSemanaSel('todas');
                setMesSel('todas');
              }}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer"
              aria-label="Tipo de período"
            >
              <option value="todas">Todo el período</option>
              <option value="semana">Por semana</option>
              <option value="mes">Por mes</option>
            </select>

            {modoPeriodo !== 'todas' && (
              <select
                value={anioPeriodo}
                onChange={(e) => {
                  setAnioPeriodo(e.target.value);
                  setSemanaSel('todas');
                  setMesSel('todas');
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer"
                aria-label="Año"
              >
                {aniosDisponibles.map((anio) => (
                  <option key={anio} value={String(anio)}>{anio}</option>
                ))}
              </select>
            )}

            {modoPeriodo === 'semana' && (
              <select
                value={semanaSel}
                onChange={(e) => setSemanaSel(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer min-w-[210px]"
                aria-label="Semana del año"
              >
                <option value="todas">Todas las semanas</option>
                {Array.from({ length: semanasDelAnio(Number(anioPeriodo)) }, (_, indice) => indice + 1).map((numero) => {
                  const rango = rangoSemana(Number(anioPeriodo), numero);
                  const cantidad = conteoPorSemana.get(numero) || 0;
                  return (
                    <option key={numero} value={String(numero)}>
                      {`Semana ${numero} · ${textoRango(rango.inicio, rango.fin)} (${cantidad})`}
                    </option>
                  );
                })}
              </select>
            )}

            {modoPeriodo === 'mes' && (
              <select
                value={mesSel}
                onChange={(e) => setMesSel(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent cursor-pointer min-w-[170px]"
                aria-label="Mes"
              >
                <option value="todas">Todos los meses</option>
                {MESES_LARGOS.map((nombre, indice) => {
                  const numero = indice + 1;
                  const cantidad = conteoPorMes.get(numero) || 0;
                  return (
                    <option key={nombre} value={String(numero)}>
                      {`${nombre} (${cantidad})`}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
            <span className="text-xs text-gray-500 whitespace-nowrap">Desde</span>
            <input
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white cursor-pointer focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              aria-label="Fecha inicial"
            />
            <span className="text-xs text-gray-500 whitespace-nowrap">Hasta</span>
            <input
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 box-border bg-white cursor-pointer focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              aria-label="Fecha final"
            />
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <i className="ri-close-circle-line"></i>
                Limpiar filtros
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-gray-500 leading-relaxed">
          El período y el rango de fechas se aplican sobre la <strong>{BASES_FECHA.find((b) => b.id === baseFecha)?.etiqueta.toLowerCase()}</strong> y
          afectan a las tarjetas, al indicador de cumplimiento, a la tabla y al Excel exportado.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">PO</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">Ruta logística</th>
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
                  <td colSpan={10} className="px-4 py-14 text-center">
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
                        {fila.ruta ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-sky-50 text-sky-700 whitespace-nowrap">
                            <i className="ri-route-line text-[12px]"></i>
                            {fila.ruta}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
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
                          {ataCo.cumple !== null && (
                            <i className={ataCo.cumple ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'}></i>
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
          fecha de notificación (factura emitida). <strong>CO vs lista</strong> compara la fecha de recepción del
          Certificado de Origen contra esa fecha. <strong>ATA</strong> es la fecha real de arribo que trae
          Raga Next para la PO. El indicador de <strong>Cumplimiento CO vs ATA</strong> toma el período
          seleccionado y calcula qué porcentaje de POs recibió el CO <strong>7 días o más antes del ATA</strong>;
          las POs sin ATA o sin fecha de CO no entran en el porcentaje, se muestran aparte como
          "Sin ATA o CO". Las POs marcadas como <strong>Histórico</strong> ya salieron del tablero y se
          conservan aquí porque tienen su CO registrado.
        </p>
      </div>
    </div>
  );
}