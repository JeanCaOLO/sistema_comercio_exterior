import { supabase } from './supabase';
import { SIN_PROVEEDOR } from './agenteCarga';
import { calcularDesviaciones, cargarHistoricoFechas } from './desviacionFechas';
import { cargarExpedientesPorFechaAsignado } from '@/pages/home/components/dashboard/servicios';

// ============================================================
// PANEL GERENCIAL
// Vista consolidada de todas las áreas: expedientes, cambios de
// ETD, asignación de carga y desviación de fechas. Es solo
// lectura: resume el estado del período para la gerencia.
// ============================================================

export interface ConteoEstado {
  estado: string;
  total: number;
}

export interface DesviacionResumen {
  fotos: number;
  posMonitoreadas: number;
  posConCambios: number;
  promedio: number;
  rojos: number;
  amarillos: number;
}

export interface DesviacionTop {
  po: string;
  proveedor: string;
  etapa: string;
  dias: number;
  nivel: string;
  cambios: number;
}

export interface TendenciaMes {
  etiqueta: string;
  total: number;
}

export interface ResumenGerencial {
  periodo: { inicio: string; fin: string };
  expedientes: {
    total: number;
    dropship: number;
    zf: number;
    entregados: number;
    enProceso: number;
    sinEtd: number;
    porcentajeEntregado: number;
  };
  porEstado: ConteoEstado[];
  etd: { total: number; pendientes: number; aprobadas: number; rechazadas: number };
  carga: { pos: number; proveedores: number; sinProveedor: number };
  desviacion: DesviacionResumen;
  topDesviaciones: DesviacionTop[];
  tendencia: TendenciaMes[];
}

const ESTADOS_ENTREGADOS = ['notificado', 'visto listo', 'entregado', 'completado', 'cerrado'];

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function normalizar(valor: unknown): string {
  return String(valor ?? '').trim().toLowerCase();
}

function esEntregado(estado: string): boolean {
  return ESTADOS_ENTREGADOS.some((e) => estado.includes(e));
}

/** Rango del período elegido en el panel. */
export function rangoPeriodo(
  periodo: string,
  desde: string,
  hasta: string
): { inicio: string; fin: string } {
  const hoy = new Date();
  const iso = (fecha: Date) => {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  };

  if (periodo === 'personalizado' && desde && hasta) {
    return desde <= hasta ? { inicio: desde, fin: hasta } : { inicio: hasta, fin: desde };
  }

  const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const finMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);

  if (periodo === 'mes-anterior') {
    return {
      inicio: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)),
      fin: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)),
    };
  }
  if (periodo === 'trimestre') {
    return { inicio: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1)), fin: iso(finMes) };
  }
  if (periodo === 'anio') {
    return { inicio: `${hoy.getFullYear()}-01-01`, fin: iso(finMes) };
  }

  return { inicio: iso(inicioMes), fin: iso(finMes) };
}

export const OPCIONES_PERIODO = [
  { id: 'mes-actual', etiqueta: 'Mes actual' },
  { id: 'mes-anterior', etiqueta: 'Mes anterior' },
  { id: 'trimestre', etiqueta: 'Últimos 3 meses' },
  { id: 'anio', etiqueta: 'Año en curso' },
  { id: 'personalizado', etiqueta: 'Rango personalizado' },
];

/** Carga y resume todos los módulos para el panel gerencial. */
export async function cargarResumenGerencial(
  inicio: string,
  fin: string
): Promise<ResumenGerencial> {
  const [expedientes, etdData, cargaData, historico] = await Promise.all([
    cargarExpedientesPorFechaAsignado(inicio, fin).catch(() => [] as Record<string, unknown>[]),
    supabase.from('etd_initial_change_requests').select('status'),
    supabase.from('agente_carga_pos').select('po, proveedor_servicio'),
    cargarHistoricoFechas().catch(() => ({ fotos: [], filas: [] })),
  ]);

  const lista = (expedientes || []) as Record<string, unknown>[];

  const porEstadoMapa = new Map<string, number>();
  const porModuloMapa = new Map<string, number>();
  let dropship = 0;
  let zf = 0;
  let entregados = 0;
  let sinEtd = 0;

  lista.forEach((exp) => {
    const estado = String(exp.estado_expediente ?? 'Sin estado');
    porEstadoMapa.set(estado, (porEstadoMapa.get(estado) || 0) + 1);

    const modulo = normalizar(exp.tipo_modulo) === 'zf' ? 'ZF' : 'Dropship';
    porModuloMapa.set(modulo, (porModuloMapa.get(modulo) || 0) + 1);
    if (modulo === 'ZF') zf += 1;
    else dropship += 1;

    if (esEntregado(normalizar(estado))) entregados += 1;
    if (!exp.etd) sinEtd += 1;
  });

  const porEstado = Array.from(porEstadoMapa.entries())
    .map(([estado, total]) => ({ estado, total }))
    .sort((a, b) => b.total - a.total);

  // ── Solicitudes de cambio de ETD ──
  const etdFilas = ((etdData?.data || []) as { status: string | null }[]);
  let pendientes = 0;
  let aprobadas = 0;
  let rechazadas = 0;
  etdFilas.forEach((fila) => {
    const estado = normalizar(fila.status);
    if (estado.includes('aprob')) aprobadas += 1;
    else if (estado.includes('rechaz')) rechazadas += 1;
    else pendientes += 1;
  });

  // ── Asignación de carga ──
  const cargaFilas = ((cargaData?.data || []) as { po: string | null; proveedor_servicio: string | null }[]);
  const proveedores = new Set<string>();
  let sinProveedor = 0;
  cargaFilas.forEach((fila) => {
    const proveedor = String(fila.proveedor_servicio ?? '').trim();
    if (!proveedor || proveedor === SIN_PROVEEDOR) sinProveedor += 1;
    else proveedores.add(proveedor);
  });

  // ── Desviación de fechas ──
  const desviaciones = calcularDesviaciones(historico.filas);
  const sumaDesviacion = desviaciones.reduce((acc, d) => acc + Math.abs(d.desviacionDias), 0);
  const desviacionResumen: DesviacionResumen = {
    fotos: historico.fotos.length,
    posMonitoreadas: desviaciones.length,
    posConCambios: desviaciones.filter((d) => d.totalCambios > 0).length,
    promedio: desviaciones.length > 0 ? Math.round((sumaDesviacion / desviaciones.length) * 10) / 10 : 0,
    rojos: desviaciones.filter((d) => d.nivel === 'rojo').length,
    amarillos: desviaciones.filter((d) => d.nivel === 'amarillo').length,
  };

  const topDesviaciones = desviaciones
    .filter((d) => d.totalCambios > 0)
    .slice(0, 6)
    .map((d) => ({
      po: d.po,
      proveedor: d.proveedorServicio,
      etapa: d.etapa,
      dias: d.desviacionDias,
      nivel: d.nivel,
      cambios: d.totalCambios,
    }));

  // ── Tendencia por mes (últimos 6 meses del rango) ──
  const tendenciaMapa = new Map<string, number>();
  lista.forEach((exp) => {
    const fecha = String(exp.fecha_solicitud || exp.created_at || '').slice(0, 10);
    if (!fecha) return;
    const clave = fecha.slice(0, 7);
    tendenciaMapa.set(clave, (tendenciaMapa.get(clave) || 0) + 1);
  });
  const tendencia = Array.from(tendenciaMapa.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([clave, total]) => {
      const [anio, mes] = clave.split('-').map(Number);
      return {
        etiqueta: `${MESES_CORTOS[(mes || 1) - 1]} ${String(anio).slice(2)}`,
        total,
      };
    });

  const total = lista.length;

  return {
    periodo: { inicio, fin },
    expedientes: {
      total,
      dropship,
      zf,
      entregados,
      enProceso: total - entregados,
      sinEtd,
      porcentajeEntregado: total > 0 ? Math.round((entregados / total) * 100) : 0,
    },
    porEstado,
    etd: { total: etdFilas.length, pendientes, aprobadas, rechazadas },
    carga: { pos: cargaFilas.length, proveedores: proveedores.size, sinProveedor },
    desviacion: desviacionResumen,
    topDesviaciones,
    tendencia,
  };
}