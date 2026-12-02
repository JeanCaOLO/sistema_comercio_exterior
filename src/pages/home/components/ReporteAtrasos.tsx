import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { parseFechaSegura, formatearFechaCorta } from '@/lib/fechas';
import FiltroFechas from './FiltroFechas';

interface Expediente {
  id: string;
  po_tiquetera: string;
  tipo_po: string;
  solicitante: string;
  prioridad: string;
  prioridad_urgente: boolean;
  exp_id: string;
  estado_expediente: string;
  responsable_creacion: string;
  fecha_requerimiento: string;
  fecha_liberacion: string | null;
  dias_entrega: number | null;
  dias_entrega_real: number | null;
  tipo_modulo: string;
  created_at: string;
  fecha_creacion_expediente: string;
  fecha_solicitud: string;
}

type Nivel = 'verde' | 'ambar' | 'rojo';

// Umbrales del semáforo (fáciles de ajustar)
const UMBRAL_AGING_AMBAR = 3; // > 3 días → ámbar
const UMBRAL_AGING_ROJO = 7; // > 7 días → rojo
const UMBRAL_RETRASO_AMBAR = 0; // > 0 días → ámbar (ya vencido)
const UMBRAL_RETRASO_ROJO = 3; // > 3 días → rojo

const COLORES: Record<Nivel, { dot: string; text: string; chip: string; label: string }> = {
  verde: { dot: 'bg-emerald-500', text: 'text-emerald-700', chip: 'bg-emerald-100 text-emerald-800', label: 'En rango' },
  ambar: { dot: 'bg-amber-500', text: 'text-amber-700', chip: 'bg-amber-100 text-amber-800', label: 'Atención' },
  rojo: { dot: 'bg-red-500', text: 'text-red-700', chip: 'bg-red-100 text-red-800', label: 'Crítico' }
};

const diffDias = (a: Date, b: Date): number => {
  return Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
};

// Convierte cualquier valor (incluido null/undefined) en texto seguro para comparar
const texto = (valor: unknown): string => {
  if (valor === null || valor === undefined) return '';
  return String(valor);
};

const esTerminal = (exp: Expediente): boolean => {
  const modulo = (exp.tipo_modulo || '').toLowerCase();
  const estado = (exp.estado_expediente || '').trim();
  if (modulo === 'dropship') {
    return estado === 'Notificado' || estado === 'Visto Listo';
  }
  if (modulo === 'zf') {
    return estado === 'Completado';
  }
  return false;
};

const nivelAging = (dias: number): Nivel =>
  dias <= UMBRAL_AGING_AMBAR ? 'verde' : dias <= UMBRAL_AGING_ROJO ? 'ambar' : 'rojo';

const nivelRetraso = (dias: number): Nivel =>
  dias <= UMBRAL_RETRASO_AMBAR ? 'verde' : dias <= UMBRAL_RETRASO_ROJO ? 'ambar' : 'rojo';

// El semáforo visible es el PEOR entre envejecimiento y vencimiento:
// un expediente que se movió de estado ayer pero está vencido hace 30 días NO puede verse "En rango".
const SEVERIDAD: Record<Nivel, number> = { verde: 0, ambar: 1, rojo: 2 };

const peorNivel = (...niveles: Nivel[]): Nivel =>
  niveles.reduce<Nivel>((peor, n) => (SEVERIDAD[n] > SEVERIDAD[peor] ? n : peor), 'verde');

interface FilaEstancado {
  id: string;
  po: string;
  ruta: string;
  expId: string;
  modulo: string;
  estado: string;
  responsable: string;
  solicitante: string;
  prioridad: string;
  urgente: boolean;
  fechaCreacion: string;
  fechaRequerimiento: string;
  aging: number;
  retraso: number;
  nivelAging: Nivel;
  nivelRetraso: Nivel;
  nivelGlobal: Nivel;
  motivo: string;
}

interface FilaAtraso {
  id: string;
  po: string;
  ruta: string;
  expId: string;
  modulo: string;
  responsable: string;
  solicitante: string;
  fechaRequerimiento: string;
  fechaLiberacion: string | null;
  retraso: number;
}

export default function ReporteAtrasos() {
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [tiemposAbiertos, setTiemposAbiertos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroModulo, setFiltroModulo] = useState<'todos' | 'dropship' | 'zf'>('todos');
  const [filtroNivel, setFiltroNivel] = useState<'todos' | Nivel>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [filtroRuta, setFiltroRuta] = useState<string>('todas');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');

  useEffect(() => {
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    try {
      setLoading(true);
      setError('');

      const [resExp, resTiempos] = await Promise.all([
        supabase
          .from('expedientes')
          .select('*')
          .neq('estado_expediente', 'Documentación')
          .order('created_at', { ascending: false }),
        supabase
          .from('expedientes_tiempos_estados')
          .select('expediente_id, fecha_inicio')
          .is('fecha_fin', null)
      ]);

      if (resExp.error) throw resExp.error;

      // Mapa: expediente_id → fecha de entrada al estado actual (la más temprana abierta)
      const mapa: Record<string, string> = {};
      (resTiempos.data || []).forEach((t: any) => {
        if (!mapa[t.expediente_id] || t.fecha_inicio < mapa[t.expediente_id]) {
          mapa[t.expediente_id] = t.fecha_inicio;
        }
      });
      setTiemposAbiertos(mapa);

      setExpedientes(resExp.data || []);
    } catch (err: any) {
      console.error('Error al cargar reporte de atrasos:', err);
      setError(err?.message || 'Error al cargar los datos');
    } finally {
      setLoading(false);
    }
  };

  const ahora = useMemo(() => new Date(), []);

  const dentroRango = (fechaStr: string): boolean => {
    if (!fechaInicio && !fechaFin) return true;
    const f = parseFechaSegura(fechaStr);
    if (Number.isNaN(f.getTime())) return false;
    if (fechaInicio && f < new Date(fechaInicio + 'T00:00:00')) return false;
    if (fechaFin && f > new Date(fechaFin + 'T23:59:59')) return false;
    return true;
  };

  const expedientesFiltrados = expedientes.filter((exp) =>
    dentroRango(exp.fecha_solicitud || exp.created_at)
  );

  // Rutas logísticas disponibles según los expedientes del período
  const rutasDisponibles = useMemo(() => {
    const set = new Set<string>();
    expedientesFiltrados.forEach((exp) => {
      const ruta = (exp.tipo_po || '').trim();
      if (ruta) set.add(ruta);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [expedientesFiltrados]);

  // ── Expedientes estancados (no terminales) ──
  const estancados: FilaEstancado[] = useMemo(() => {
    return expedientesFiltrados
      .filter((exp) => !esTerminal(exp))
      .map((exp) => {
        const fechaEstado = tiemposAbiertos[exp.id] || exp.created_at || exp.fecha_creacion_expediente;
        const aging = Math.max(0, diffDias(ahora, new Date(fechaEstado)));
        const req = parseFechaSegura(exp.fecha_requerimiento);
        const retraso = Number.isNaN(req.getTime()) ? 0 : diffDias(ahora, req);

        const nvAging = nivelAging(aging);
        const nvRetraso = nivelRetraso(retraso);
        const nvGlobal = peorNivel(nvAging, nvRetraso);

        const motivos: string[] = [];
        if (nvAging !== 'verde') motivos.push(`${aging} días sin cambiar de estado`);
        if (retraso > 0) motivos.push(`vencido hace ${retraso} días`);
        const motivo = motivos.length > 0 ? motivos.join(' · ') : 'Dentro de rango y a tiempo';

        return {
          id: exp.id,
          po: texto(exp.po_tiquetera),
          ruta: texto(exp.tipo_po),
          expId: texto(exp.exp_id),
          modulo: texto(exp.tipo_modulo).toLowerCase(),
          estado: texto(exp.estado_expediente),
          responsable: texto(exp.responsable_creacion),
          solicitante: texto(exp.solicitante),
          prioridad: texto(exp.prioridad),
          urgente: !!exp.prioridad_urgente,
          fechaCreacion: exp.created_at || exp.fecha_creacion_expediente || '',
          fechaRequerimiento: texto(exp.fecha_requerimiento),
          aging,
          retraso,
          nivelAging: nvAging,
          nivelRetraso: nvRetraso,
          nivelGlobal: nvGlobal,
          motivo
        };
      })
      .sort((a, b) => b.aging - a.aging);
  }, [expedientesFiltrados, tiemposAbiertos, ahora]);

  // ── Entregados con retraso (terminales que se pasaron del vencimiento) ──
  const entregadosConRetraso: FilaAtraso[] = useMemo(() => {
    return expedientesFiltrados
      .filter((exp) => esTerminal(exp))
      .map((exp) => {
        const req = parseFechaSegura(exp.fecha_requerimiento);
        let retraso = 0;
        if (!Number.isNaN(req.getTime())) {
          if (exp.fecha_liberacion) {
            retraso = diffDias(new Date(exp.fecha_liberacion), req);
          } else if (exp.dias_entrega_real != null && exp.dias_entrega != null) {
            retraso = exp.dias_entrega_real - exp.dias_entrega;
          }
        }
        return {
          id: exp.id,
          po: texto(exp.po_tiquetera),
          ruta: texto(exp.tipo_po),
          expId: texto(exp.exp_id),
          modulo: texto(exp.tipo_modulo).toLowerCase(),
          responsable: texto(exp.responsable_creacion),
          solicitante: texto(exp.solicitante),
          fechaRequerimiento: texto(exp.fecha_requerimiento),
          fechaLiberacion: exp.fecha_liberacion || null,
          retraso
        };
      })
      .filter((f) => f.retraso > 0)
      .sort((a, b) => b.retraso - a.retraso);
  }, [expedientesFiltrados]);

  // ── Filtros ──
  const estancadosFiltrados = estancados.filter((f) => {
    if (filtroModulo !== 'todos' && f.modulo !== filtroModulo) return false;
    if (filtroRuta !== 'todas' && f.ruta !== filtroRuta) return false;
    if (filtroNivel !== 'todos' && f.nivelGlobal !== filtroNivel) return false;
    if (busqueda) {
      const term = busqueda.toLowerCase().trim();
      const coincide =
        texto(f.po).toLowerCase().includes(term) ||
        texto(f.expId).toLowerCase().includes(term) ||
        texto(f.responsable).toLowerCase().includes(term) ||
        texto(f.solicitante).toLowerCase().includes(term) ||
        texto(f.estado).toLowerCase().includes(term);
      if (!coincide) return false;
    }
    return true;
  });

  const entregadosFiltrados = entregadosConRetraso.filter((f) => {
    if (filtroModulo !== 'todos' && f.modulo !== filtroModulo) return false;
    if (filtroRuta !== 'todas' && f.ruta !== filtroRuta) return false;
    if (busqueda) {
      const term = busqueda.toLowerCase().trim();
      const coincide =
        texto(f.po).toLowerCase().includes(term) ||
        texto(f.expId).toLowerCase().includes(term) ||
        texto(f.responsable).toLowerCase().includes(term) ||
        texto(f.solicitante).toLowerCase().includes(term);
      if (!coincide) return false;
    }
    return true;
  });

  // ── KPIs (reflejan los filtros aplicados) ──
  const hayFiltros =
    filtroModulo !== 'todos' ||
    filtroRuta !== 'todas' ||
    filtroNivel !== 'todos' ||
    busqueda.trim().length > 0 ||
    fechaInicio !== '' ||
    fechaFin !== '';

  const totalEnProceso = estancadosFiltrados.length;
  const criticos = estancadosFiltrados.filter((f) => f.nivelGlobal === 'rojo').length;
  const atrasados = estancadosFiltrados.filter((f) => f.retraso > 0).length;
  const entregadosTarde = entregadosFiltrados.length;
  const sumaRetraso = estancadosFiltrados.reduce((s, f) => s + Math.max(0, f.retraso), 0) +
    entregadosFiltrados.reduce((s, f) => s + f.retraso, 0);
  const totalConRetraso = atrasados + entregadosTarde;
  const promedioRetraso = totalConRetraso > 0 ? Math.round((sumaRetraso / totalConRetraso) * 10) / 10 : 0;

  const exportarCSV = () => {
    const headersEst = ['PO', 'EXP ID', 'Ruta', 'Módulo', 'Estado', 'Responsable', 'Solicitante', 'Prioridad', 'Días en estado', 'Vencimiento', 'Días de retraso'];
    const rowsEst = estancadosFiltrados.map((f) => [
      f.po, f.expId, f.ruta, f.modulo === 'dropship' ? 'Dropship' : 'ZF', f.estado,
      f.responsable, f.solicitante, f.urgente ? 'URGENTE' : f.prioridad,
      f.aging, formatearFechaCorta(f.fechaRequerimiento), f.retraso
    ]);
    const headersEnt = ['PO', 'EXP ID', 'Ruta', 'Módulo', 'Responsable', 'Solicitante', 'Vencimiento', 'Entregado', 'Días de retraso'];
    const rowsEnt = entregadosFiltrados.map((f) => [
      f.po, f.expId, f.ruta, f.modulo === 'dropship' ? 'Dropship' : 'ZF',
      f.responsable, f.solicitante,
      formatearFechaCorta(f.fechaRequerimiento),
      f.fechaLiberacion ? formatearFechaCorta(f.fechaLiberacion) : '—',
      f.retraso
    ]);
    const csv = [
      '--- Expedientes en proceso ---',
      headersEst.join(','),
      ...rowsEst.map((r) => r.join(',')),
      '',
      '--- Entregados con retraso ---',
      headersEnt.join(','),
      ...rowsEnt.map((r) => r.join(','))
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reporte-atrasos-aging.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
          <p className="mt-4 text-gray-600">Calculando atrasos y envejecimiento...</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Encabezado */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Atrasos &amp; Aging</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Expedientes con semáforo por estancamiento y por vencimiento; el color toma el peor de los dos
          </p>
        </div>
        <button
          onClick={exportarCSV}
          disabled={estancadosFiltrados.length === 0}
          className="flex items-center gap-2 px-4 py-2.5 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <i className="ri-download-line"></i>
          Exportar CSV
        </button>
      </div>

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <i className="ri-error-warning-line text-red-600 text-xl"></i>
          <div>
            <p className="text-red-800 font-semibold text-sm">No se pudieron cargar los datos</p>
            <p className="text-red-600 text-xs mt-0.5">{error}</p>
          </div>
          <button
            onClick={cargarDatos}
            className="ml-auto px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 cursor-pointer whitespace-nowrap"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">En proceso</p>
            <div className="w-10 h-10 bg-teal-50 rounded-lg flex items-center justify-center">
              <i className="ri-loader-4-line text-teal-600 text-xl"></i>
            </div>
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-2">{totalEnProceso}</p>
          <p className="text-xs text-gray-500 mt-1">expedientes sin finalizar</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Críticos (rojo)</p>
            <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center">
              <i className="ri-alarm-warning-line text-red-600 text-xl"></i>
            </div>
          </div>
          <p className="text-3xl font-bold text-red-600 mt-2">{criticos}</p>
          <p className="text-xs text-gray-500 mt-1">estancados o vencidos en rojo</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Con retraso</p>
            <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center">
              <i className="ri-time-line text-amber-600 text-xl"></i>
            </div>
          </div>
          <p className="text-3xl font-bold text-amber-600 mt-2">{totalConRetraso}</p>
          <p className="text-xs text-gray-500 mt-1">{atrasados} en proceso + {entregadosTarde} entregados tarde</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">Retraso promedio</p>
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
              <i className="ri-bar-chart-box-line text-gray-600 text-xl"></i>
            </div>
          </div>
          <p className="text-3xl font-bold text-gray-900 mt-2">{promedioRetraso}</p>
          <p className="text-xs text-gray-500 mt-1">días de atraso promedio</p>
        </div>
      </div>

      {hayFiltros && (
        <div className="flex items-center gap-2 -mt-2 mb-6 text-xs text-teal-700">
          <i className="ri-filter-3-line"></i>
          <span>Los indicadores de arriba reflejan los filtros aplicados.</span>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6">
        <div className="relative w-full mb-3">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por PO, EXP ID, responsable, solicitante o estado..."
            className="w-full box-border pl-9 pr-10 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
          />
          {busqueda && (
            <button
              onClick={() => setBusqueda('')}
              title="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <i className="ri-close-line"></i>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            {(['todos', 'dropship', 'zf'] as const).map((mod) => (
              <button
                key={mod}
                onClick={() => setFiltroModulo(mod)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  filtroModulo === mod ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {mod === 'todos' ? 'Todos' : mod === 'dropship' ? 'Dropship' : 'ZF'}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <i className="ri-route-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
            <select
              value={filtroRuta}
              onChange={(e) => setFiltroRuta(e.target.value)}
              className="w-full appearance-none pl-9 pr-9 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm text-gray-700 cursor-pointer"
            >
              <option value="todas">Todas las rutas logísticas</option>
              {rutasDisponibles.map((ruta) => (
                <option key={ruta} value={ruta}>
                  {ruta}
                </option>
              ))}
            </select>
            <i className="ri-arrow-down-s-line absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-base pointer-events-none"></i>
          </div>

          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            {([
              { id: 'todos', label: 'Todos' },
              { id: 'verde', label: 'Verde' },
              { id: 'ambar', label: 'Ámbar' },
              { id: 'rojo', label: 'Rojo' }
            ] as const).map((n) => (
              <button
                key={n.id}
                onClick={() => setFiltroNivel(n.id)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  filtroNivel === n.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {n.id !== 'todos' && <span className={`w-2 h-2 rounded-full ${COLORES[n.id as Nivel].dot}`}></span>}
                {n.label}
              </button>
            ))}
          </div>

          <div className="ml-auto min-w-0">
            <FiltroFechas inicio={fechaInicio} fin={fechaFin} onChange={(i, f) => { setFechaInicio(i); setFechaFin(f); }} />
          </div>
        </div>

        {/* Leyenda semáforo */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3 pt-3 border-t border-gray-100">
          <span className="text-xs text-gray-500 font-medium">Semáforo (toma el peor de los dos criterios):</span>
          <span className="flex items-center gap-1.5 text-xs text-gray-600">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> en estado 0–{UMBRAL_AGING_AMBAR} días y sin vencer
          </span>
          <span className="flex items-center gap-1.5 text-xs text-gray-600">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> en estado {UMBRAL_AGING_AMBAR + 1}–{UMBRAL_AGING_ROJO} días o vencido {UMBRAL_RETRASO_ROJO} días o menos
          </span>
          <span className="flex items-center gap-1.5 text-xs text-gray-600">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span> más de {UMBRAL_AGING_ROJO} días en estado o más de {UMBRAL_RETRASO_ROJO} días vencido
          </span>
        </div>
      </div>

      {/* Tabla de estancados */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-8">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Expedientes en proceso</h2>
          <span className="text-sm text-gray-500">{estancadosFiltrados.length} de {estancados.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Semáforo</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">PO / EXP</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Módulo</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Ruta logística</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Estado</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Responsable</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Prioridad</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Creado</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Días en estado</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Vencimiento</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Días de retraso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {estancadosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-14 text-center text-gray-400">
                    <i className="ri-inbox-line text-4xl mb-2"></i>
                    <p className="text-sm">No hay expedientes en esta categoría</p>
                  </td>
                </tr>
              ) : (
                estancadosFiltrados.map((f) => {
                  const c = COLORES[f.nivelGlobal];
                  const ca = COLORES[f.nivelAging];
                  const cr = COLORES[f.nivelRetraso];
                  return (
                    <tr key={f.id} className={`hover:bg-gray-50 transition-colors ${f.nivelGlobal === 'rojo' ? 'bg-red-50/40' : ''}`}>
                      <td className="px-4 py-3">
                        <span
                          title={f.motivo}
                          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-medium ${c.chip}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${c.dot}`}></span>
                          {c.label}
                        </span>
                        {f.retraso > 0 && (
                          <div className="text-[11px] text-red-600 font-medium mt-1 whitespace-nowrap">
                            vencido hace {f.retraso} d
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-gray-900 whitespace-nowrap">{f.po}</div>
                        <div className="text-xs text-gray-500 whitespace-nowrap">{f.expId}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          f.modulo === 'dropship' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800'
                        }`}>
                          {f.modulo === 'dropship' ? 'Dropship' : 'ZF'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-gray-700 whitespace-nowrap">{f.ruta || '—'}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-gray-700 whitespace-nowrap">{f.estado}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{f.responsable}</td>
                      <td className="px-4 py-3">
                        {f.urgente ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 whitespace-nowrap">
                            URGENTE
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 whitespace-nowrap">
                            {f.prioridad}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatearFechaCorta(f.fechaCreacion)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`text-base font-bold ${ca.text}`}>{f.aging}</span>
                        <span className="text-xs text-gray-400 ml-1">días</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatearFechaCorta(f.fechaRequerimiento)}</td>
                      <td className="px-4 py-3 text-center">
                        {f.retraso > 0 ? (
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${cr.chip}`}>
                            <i className="ri-alarm-warning-fill"></i> +{f.retraso} días
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-600 font-medium whitespace-nowrap">A tiempo</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Entregados con retraso */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Entregados con retraso</h2>
          <span className="text-sm text-gray-500">{entregadosFiltrados.length} de {entregadosConRetraso.length} expedientes</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">PO / EXP</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Módulo</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Ruta logística</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Responsable</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Vencimiento</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Entregado</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-600 uppercase whitespace-nowrap">Días de retraso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {entregadosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                    <i className="ri-checkbox-circle-line text-4xl mb-2"></i>
                    <p className="text-sm">Sin entregas fuera de plazo 🎉</p>
                  </td>
                </tr>
              ) : (
                entregadosFiltrados.map((f) => {
                  const cr = COLORES[nivelRetraso(f.retraso)];
                  return (
                    <tr key={f.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-gray-900 whitespace-nowrap">{f.po}</div>
                        <div className="text-xs text-gray-500 whitespace-nowrap">{f.expId}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          f.modulo === 'dropship' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800'
                        }`}>
                          {f.modulo === 'dropship' ? 'Dropship' : 'ZF'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-gray-700 whitespace-nowrap">{f.ruta || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{f.responsable}</td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatearFechaCorta(f.fechaRequerimiento)}</td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{f.fechaLiberacion ? formatearFechaCorta(f.fechaLiberacion) : '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${cr.chip}`}>
                          <i className="ri-alarm-warning-fill"></i> +{f.retraso} días
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}