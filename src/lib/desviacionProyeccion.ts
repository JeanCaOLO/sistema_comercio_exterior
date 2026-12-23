import {
  diasEntre,
  fechaDeFila,
  nivelDesviacion,
  type CampoDesviacionId,
  type FilaFotoSupabase,
  type NivelDesviacion,
} from './desviacionFechas';

// ============================================================
// DESVIACIÓN DE FECHAS · LÓGICA NUEVA (dos secciones)
//
// 1) Proyección de desviación
//    Suma de tres tramos encadenados:
//      Carga Lista Teórica  → Carga Lista Validada
//      Carga Lista Validada → ATD
//      ATD                  → ETA Variable
//    La suma de los días de esos tres tramos es la desviación
//    total proyectada. Además se registra cuántas veces se movió
//    cada tramo entre fotos (si se ha cambiado y cuánto).
//
// 2) Desviación real
//      Carga Lista Teórica  → ATA
//    Con detalle por PO y por ruta logística.
//
// Los datos salen de las fotos diarias de POs Activas
// (tablas desviacion_fechas_pos / desviacion_fechas_fotos).
// ============================================================

export interface ConfigTramoProyeccion {
  id: string;
  etiqueta: string;
  corto: string;
  desdeTexto: string;
  hastaTexto: string;
  desde: CampoDesviacionId;
  hasta: CampoDesviacionId;
  chip: string;
}

export const TRAMOS_PROYECCION: ConfigTramoProyeccion[] = [
  {
    id: 'cl-teorica-validada',
    etiqueta: 'Carga Lista Teórica vs Carga Lista Validada',
    corto: 'CL Teórica → CL Validada',
    desdeTexto: 'CL Teórica',
    hastaTexto: 'CL Validada',
    desde: 'cargaListaTeorica',
    hasta: 'cargaListaValidada',
    chip: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  },
  {
    id: 'cl-validada-atd',
    etiqueta: 'Carga Lista Validada vs ATD',
    corto: 'CL Validada → ATD',
    desdeTexto: 'CL Validada',
    hastaTexto: 'ATD',
    desde: 'cargaListaValidada',
    hasta: 'atd',
    chip: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    id: 'atd-eta-variable',
    etiqueta: 'ATD vs ETA Variable',
    corto: 'ATD → ETA Variable',
    desdeTexto: 'ATD',
    hastaTexto: 'ETA Variable',
    desde: 'atd',
    hasta: 'etaVariable',
    chip: 'bg-teal-50 text-teal-700 border-teal-200',
  },
];

// ------------------------- agrupación por PO -------------------------

function clavePo(po: string): string {
  return String(po ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
}

export interface PoAgrupada {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  paisDestino: string;
  fotos: FilaFotoSupabase[];
}

function ultimoTexto(
  fotos: FilaFotoSupabase[],
  campo: 'etapa' | 'proveedor_servicio' | 'ruta_logistica' | 'pais_destino'
): string {
  for (let i = fotos.length - 1; i >= 0; i -= 1) {
    const valor = fotos[i][campo];
    if (valor && String(valor).trim()) return String(valor).trim();
  }
  return '';
}

/** Agrupa las filas por PO y ordena las fotos de la más antigua a la más nueva. */
export function agruparPorPo(filas: FilaFotoSupabase[]): PoAgrupada[] {
  const mapa = new Map<string, FilaFotoSupabase[]>();

  filas.forEach((fila) => {
    const clave = clavePo(fila.po);
    if (!clave) return;
    if (!mapa.has(clave)) mapa.set(clave, []);
    mapa.get(clave)!.push(fila);
  });

  const grupos: PoAgrupada[] = [];
  mapa.forEach((lista) => {
    const orden = [...lista].sort((a, b) => a.fecha_corte.localeCompare(b.fecha_corte));
    grupos.push({
      po: orden[orden.length - 1].po,
      etapa: ultimoTexto(orden, 'etapa'),
      proveedorServicio: ultimoTexto(orden, 'proveedor_servicio'),
      rutaLogistica: ultimoTexto(orden, 'ruta_logistica'),
      paisDestino: ultimoTexto(orden, 'pais_destino'),
      fotos: orden,
    });
  });

  return grupos;
}

// ------------------------- lectura de un par de fechas -------------------------

export interface StatsParFechas {
  /** Última fecha conocida de cada lado. */
  desde: string | null;
  hasta: string | null;
  /** Diferencia actual en días (hasta − desde). */
  dias: number | null;
  /** Primera diferencia registrada entre fotos. */
  diasPrimera: number | null;
  /** Veces que cambió la diferencia entre fotos. */
  cambios: number;
  /** Veces que se movió alguna de las dos fechas. */
  cambiosFechas: number;
}

/**
 * Recorre todas las fotos de una PO llevando el último valor conocido de las
 * dos fechas. Así se sabe la diferencia actual y cuántas veces cambió.
 */
function statsParFechas(
  fotos: FilaFotoSupabase[],
  desdeCampo: CampoDesviacionId,
  hastaCampo: CampoDesviacionId
): StatsParFechas {
  let desde: string | null = null;
  let hasta: string | null = null;
  let difAnterior: number | null = null;
  let diasPrimera: number | null = null;
  let cambios = 0;
  let cambiosFechas = 0;

  fotos.forEach((foto) => {
    const valorDesde = fechaDeFila(foto, desdeCampo);
    const valorHasta = fechaDeFila(foto, hastaCampo);

    if (valorDesde) {
      if (desde && valorDesde !== desde) cambiosFechas += 1;
      desde = valorDesde;
    }
    if (valorHasta) {
      if (hasta && valorHasta !== hasta) cambiosFechas += 1;
      hasta = valorHasta;
    }

    if (desde && hasta) {
      const dif = diasEntre(desde, hasta);
      if (diasPrimera === null) diasPrimera = dif;
      if (difAnterior !== null && dif !== difAnterior) cambios += 1;
      difAnterior = dif;
    }
  });

  const dias = desde && hasta ? diasEntre(desde, hasta) : null;

  return { desde, hasta, dias, diasPrimera, cambios, cambiosFechas };
}

// ------------------------- sección 1: proyección -------------------------

export interface TramoProyeccion {
  id: string;
  etiqueta: string;
  corto: string;
  desdeTexto: string;
  hastaTexto: string;
  chip: string;
  desde: string | null;
  hasta: string | null;
  /** Días de diferencia del tramo en la última foto. */
  dias: number | null;
  /** Días que tenía el tramo en la primera foto donde se pudo medir. */
  diasPrimera: number | null;
  /** Cambios de la diferencia entre fotos. */
  cambios: number;
  /** Cambios de las fechas que forman el tramo. */
  cambiosFechas: number;
  /** Si el tramo se movió al menos una vez. */
  cambiado: boolean;
  completa: boolean;
}

export interface FilaProyeccion {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  paisDestino: string;
  fotos: number;
  tramos: TramoProyeccion[];
  /** Suma de los días de los tres tramos medidos. */
  diasTotal: number | null;
  /** Los tres tramos tienen las dos fechas cargadas. */
  completa: boolean;
  tramosMedidos: number;
  cambiosTotales: number;
  cambiado: boolean;
  nivel: NivelDesviacion;
  /** Última foto registrada para la PO. */
  ultimaFoto: string;
}

/**
 * Proyección de desviación por PO: los tres tramos encadenados
 * (CL Teórica → CL Validada → ATD → ETA Variable) y la suma de sus días.
 */
export function calcularProyeccion(filas: FilaFotoSupabase[]): FilaProyeccion[] {
  const grupos = agruparPorPo(filas);

  const resultado = grupos.map((grupo) => {
    const tramos: TramoProyeccion[] = TRAMOS_PROYECCION.map((config) => {
      const stats = statsParFechas(grupo.fotos, config.desde, config.hasta);
      return {
        id: config.id,
        etiqueta: config.etiqueta,
        corto: config.corto,
        desdeTexto: config.desdeTexto,
        hastaTexto: config.hastaTexto,
        chip: config.chip,
        desde: stats.desde,
        hasta: stats.hasta,
        dias: stats.dias,
        diasPrimera: stats.diasPrimera,
        cambios: stats.cambios,
        cambiosFechas: stats.cambiosFechas,
        cambiado: stats.cambios > 0 || stats.cambiosFechas > 0,
        completa: stats.dias !== null,
      };
    });

    const medidos = tramos.filter((tramo) => tramo.dias !== null);
    const diasTotal = medidos.length > 0
      ? medidos.reduce((acc, tramo) => acc + (tramo.dias as number), 0)
      : null;
    const completa = tramos.every((tramo) => tramo.completa);
    const cambiosTotales = tramos.reduce(
      (acc, tramo) => acc + tramo.cambios + tramo.cambiosFechas,
      0
    );

    return {
      po: grupo.po,
      etapa: grupo.etapa,
      proveedorServicio: grupo.proveedorServicio,
      rutaLogistica: grupo.rutaLogistica,
      paisDestino: grupo.paisDestino,
      fotos: grupo.fotos.length,
      tramos,
      diasTotal,
      completa,
      tramosMedidos: medidos.length,
      cambiosTotales,
      cambiado: cambiosTotales > 0,
      nivel: diasTotal === null ? 'verde' : nivelDesviacion(diasTotal),
      ultimaFoto: grupo.fotos[grupo.fotos.length - 1].fecha_corte,
    } as FilaProyeccion;
  });

  return resultado.sort((a, b) => {
    const absA = a.diasTotal === null ? -1 : Math.abs(a.diasTotal);
    const absB = b.diasTotal === null ? -1 : Math.abs(b.diasTotal);
    return absB - absA;
  });
}

export interface ResumenTramoProyeccion {
  id: string;
  etiqueta: string;
  corto: string;
  chip: string;
  /** POs donde el tramo tiene las dos fechas. */
  conDatos: number;
  /** POs donde el tramo se movió al menos una vez. */
  posCambiadas: number;
  /** Cambios registrados (diferencia + fechas). */
  cambios: number;
  /** Días de diferencia promedio del tramo. */
  promedio: number;
  /** Mayor diferencia en valor absoluto. */
  maxima: number;
  atrasan: number;
  adelantan: number;
}

export interface ResumenProyeccion {
  pos: number;
  completas: number;
  conCambios: number;
  cambiosTotales: number;
  /** Promedio de la desviación total (suma de tramos). */
  promedioTotal: number;
  maximaTotal: number;
  atrasadas: number;
  adelantadas: number;
  enFecha: number;
  porTramo: ResumenTramoProyeccion[];
}

/** Totales de la sección de proyección. */
export function resumenProyeccion(rows: FilaProyeccion[]): ResumenProyeccion {
  const porTramo = TRAMOS_PROYECCION.map((config) => {
    let conDatos = 0;
    let posCambiadas = 0;
    let cambios = 0;
    let suma = 0;
    let maxima = 0;
    let atrasan = 0;
    let adelantan = 0;

    rows.forEach((fila) => {
      const tramo = fila.tramos.find((t) => t.id === config.id);
      if (!tramo) return;
      cambios += tramo.cambios + tramo.cambiosFechas;
      if (tramo.cambiado) posCambiadas += 1;
      if (tramo.dias === null) return;
      conDatos += 1;
      suma += tramo.dias;
      const abs = Math.abs(tramo.dias);
      if (abs > maxima) maxima = abs;
      if (tramo.dias > 0) atrasan += 1;
      else if (tramo.dias < 0) adelantan += 1;
    });

    return {
      id: config.id,
      etiqueta: config.etiqueta,
      corto: config.corto,
      chip: config.chip,
      conDatos,
      posCambiadas,
      cambios,
      promedio: conDatos > 0 ? Math.round((suma / conDatos) * 10) / 10 : 0,
      maxima,
      atrasan,
      adelantan,
    };
  });

  let sumaTotal = 0;
  let conTotal = 0;
  let maximaTotal = 0;
  let atrasadas = 0;
  let adelantadas = 0;
  let enFecha = 0;
  let conCambios = 0;
  let cambiosTotales = 0;
  let completas = 0;

  rows.forEach((fila) => {
    cambiosTotales += fila.cambiosTotales;
    if (fila.cambiado) conCambios += 1;
    if (fila.completa) completas += 1;
    if (fila.diasTotal === null) return;
    conTotal += 1;
    sumaTotal += fila.diasTotal;
    const abs = Math.abs(fila.diasTotal);
    if (abs > maximaTotal) maximaTotal = abs;
    if (fila.diasTotal > 0) atrasadas += 1;
    else if (fila.diasTotal < 0) adelantadas += 1;
    else enFecha += 1;
  });

  return {
    pos: rows.length,
    completas,
    conCambios,
    cambiosTotales,
    promedioTotal: conTotal > 0 ? Math.round((sumaTotal / conTotal) * 10) / 10 : 0,
    maximaTotal,
    atrasadas,
    adelantadas,
    enFecha,
    porTramo,
  };
}

// ------------------------- sección 2: desviación real -------------------------

export interface FilaDesviacionReal {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  paisDestino: string;
  fotos: number;
  cargaListaTeorica: string | null;
  ata: string | null;
  /** Días entre carga lista teórica y ATA (real). */
  dias: number | null;
  diasPrimera: number | null;
  /** Cambios de la diferencia entre fotos. */
  cambios: number;
  /** Cambios de las fechas CL Teórica / ATA. */
  cambiosFechas: number;
  cambiado: boolean;
  /** Todavía no hay ATA: la PO está en tránsito. */
  pendiente: boolean;
  nivel: NivelDesviacion;
  ultimaFoto: string;
}

/** Desviación real por PO: Carga Lista Teórica vs ATA. */
export function calcularDesviacionReal(filas: FilaFotoSupabase[]): FilaDesviacionReal[] {
  const grupos = agruparPorPo(filas);

  const resultado = grupos.map((grupo) => {
    const stats = statsParFechas(grupo.fotos, 'cargaListaTeorica', 'ata');
    const pendiente = stats.dias === null;

    return {
      po: grupo.po,
      etapa: grupo.etapa,
      proveedorServicio: grupo.proveedorServicio,
      rutaLogistica: grupo.rutaLogistica,
      paisDestino: grupo.paisDestino,
      fotos: grupo.fotos.length,
      cargaListaTeorica: stats.desde,
      ata: stats.hasta,
      dias: stats.dias,
      diasPrimera: stats.diasPrimera,
      cambios: stats.cambios,
      cambiosFechas: stats.cambiosFechas,
      cambiado: stats.cambios > 0 || stats.cambiosFechas > 0,
      pendiente,
      nivel: pendiente ? 'verde' : nivelDesviacion(stats.dias as number),
      ultimaFoto: grupo.fotos[grupo.fotos.length - 1].fecha_corte,
    } as FilaDesviacionReal;
  });

  return resultado.sort((a, b) => {
    const absA = a.dias === null ? -1 : Math.abs(a.dias);
    const absB = b.dias === null ? -1 : Math.abs(b.dias);
    return absB - absA;
  });
}

export interface ResumenReal {
  pos: number;
  conAta: number;
  pendientes: number;
  promedio: number;
  maxima: number;
  atrasadas: number;
  adelantadas: number;
  enFecha: number;
  conCambios: number;
  cambiosTotales: number;
}

/** Totales de la sección de desviación real. */
export function resumenReal(rows: FilaDesviacionReal[]): ResumenReal {
  let conAta = 0;
  let suma = 0;
  let maxima = 0;
  let atrasadas = 0;
  let adelantadas = 0;
  let enFecha = 0;
  let conCambios = 0;
  let cambiosTotales = 0;

  rows.forEach((fila) => {
    if (fila.cambiado) conCambios += 1;
    cambiosTotales += fila.cambios + fila.cambiosFechas;
    if (fila.dias === null) return;
    conAta += 1;
    suma += fila.dias;
    const abs = Math.abs(fila.dias);
    if (abs > maxima) maxima = abs;
    if (fila.dias > 0) atrasadas += 1;
    else if (fila.dias < 0) adelantadas += 1;
    else enFecha += 1;
  });

  return {
    pos: rows.length,
    conAta,
    pendientes: rows.length - conAta,
    promedio: conAta > 0 ? Math.round((suma / conAta) * 10) / 10 : 0,
    maxima,
    atrasadas,
    adelantadas,
    enFecha,
    conCambios,
    cambiosTotales,
  };
}

export interface ResumenRutaReal {
  ruta: string;
  pos: number;
  conAta: number;
  promedio: number;
  maxima: number;
  atrasadas: number;
  adelantadas: number;
  conCambios: number;
}

/** Desviación real agrupada por ruta logística. */
export function resumenRealPorRuta(rows: FilaDesviacionReal[]): ResumenRutaReal[] {
  const mapa = new Map<string, FilaDesviacionReal[]>();

  rows.forEach((fila) => {
    const ruta = fila.rutaLogistica.trim() || 'Sin ruta';
    if (!mapa.has(ruta)) mapa.set(ruta, []);
    mapa.get(ruta)!.push(fila);
  });

  const resultado: ResumenRutaReal[] = [];
  mapa.forEach((lista, ruta) => {
    const conAtaFilas = lista.filter((fila) => fila.dias !== null);
    const suma = conAtaFilas.reduce((acc, fila) => acc + (fila.dias as number), 0);
    const maxima = conAtaFilas.reduce(
      (acc, fila) => Math.max(acc, Math.abs(fila.dias as number)),
      0
    );
    resultado.push({
      ruta,
      pos: lista.length,
      conAta: conAtaFilas.length,
      promedio: conAtaFilas.length > 0 ? Math.round((suma / conAtaFilas.length) * 10) / 10 : 0,
      maxima,
      atrasadas: conAtaFilas.filter((fila) => (fila.dias as number) > 0).length,
      adelantadas: conAtaFilas.filter((fila) => (fila.dias as number) < 0).length,
      conCambios: lista.filter((fila) => fila.cambiado).length,
    });
  });

  return resultado.sort((a, b) => Math.abs(b.promedio) - Math.abs(a.promedio) || b.pos - a.pos);
}

/** Devuelve las rutas logísticas únicas de las dos secciones. */
export function listarRutas(
  proyeccion: FilaProyeccion[],
  real: FilaDesviacionReal[]
): string[] {
  const set = new Set<string>();
  proyeccion.forEach((fila) => {
    const ruta = fila.rutaLogistica.trim();
    if (ruta) set.add(ruta);
  });
  real.forEach((fila) => {
    const ruta = fila.rutaLogistica.trim();
    if (ruta) set.add(ruta);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}