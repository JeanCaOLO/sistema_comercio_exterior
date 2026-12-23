import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import { inferirPaisDestino, inferirPaisPorPuerto } from './agenteCarga';
import { clasificarOrigen } from './proyeccionCarga';

// ============================================================
// REPORTE DE DESVIACIÓN DE FECHAS
// Cada vez que se carga el Excel de POs Activas (Proyección de
// Carga o Asignación de Agentes de Carga) se guarda una "foto"
// del día con todas las fechas de cada PO. Con el histórico de
// fotos se calcula, por cada fecha monitoreada:
//   · cuántas veces cambió
//   · cuántos días se movió (primera vs última)
//   · en qué nivel de alerta cae
//
// Fechas monitoreadas:
//   ETD Inicial · ETD Variable · ATD ·
//   ETA Inicial · ETA Variable · ATA ·
//   Carga Lista Teórica · Carga Lista Validada
//
// Alertas por días de desviación acumulada:
//   0 a 7    → verde
//   8 a 14   → amarillo claro
//   15 a 22  → amarillo
//   más de 22 → rojo
// ============================================================

export type NivelDesviacion = 'verde' | 'amarillo-claro' | 'amarillo' | 'rojo';

export interface ConfigNivel {
  id: NivelDesviacion;
  etiqueta: string;
  rango: string;
  punto: string;
  chip: string;
  barra: string;
  texto: string;
}

export const NIVELES_DESVIACION: ConfigNivel[] = [
  {
    id: 'verde',
    etiqueta: 'En rango',
    rango: '0 – 7 días',
    punto: 'bg-emerald-500',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barra: 'bg-emerald-500',
    texto: 'text-emerald-700',
  },
  {
    id: 'amarillo-claro',
    etiqueta: 'Atención',
    rango: '8 – 14 días',
    punto: 'bg-lime-400',
    chip: 'bg-lime-50 text-lime-800 border-lime-200',
    barra: 'bg-lime-400',
    texto: 'text-lime-700',
  },
  {
    id: 'amarillo',
    etiqueta: 'Advertencia',
    rango: '15 – 22 días',
    punto: 'bg-amber-400',
    chip: 'bg-amber-50 text-amber-800 border-amber-200',
    barra: 'bg-amber-400',
    texto: 'text-amber-700',
  },
  {
    id: 'rojo',
    etiqueta: 'Crítico',
    rango: 'más de 22 días',
    punto: 'bg-red-500',
    chip: 'bg-red-50 text-red-700 border-red-200',
    barra: 'bg-red-500',
    texto: 'text-red-700',
  },
];

export function configNivel(nivel: NivelDesviacion): ConfigNivel {
  return NIVELES_DESVIACION.find((n) => n.id === nivel) || NIVELES_DESVIACION[0];
}

/** Nivel de alerta según los días de desviación (valor absoluto). */
export function nivelDesviacion(dias: number): NivelDesviacion {
  const valor = Math.abs(Math.round(dias || 0));
  if (valor <= 7) return 'verde';
  if (valor <= 14) return 'amarillo-claro';
  if (valor <= 22) return 'amarillo';
  return 'rojo';
}

// ------------------------- campos monitoreados -------------------------

export type CampoDesviacionId =
  | 'etdInicial'
  | 'etdVariable'
  | 'atd'
  | 'etaInicial'
  | 'etaVariable'
  | 'ata'
  | 'cargaListaTeorica'
  | 'cargaListaValidada';

export interface CampoDesviacionConfig {
  id: CampoDesviacionId;
  etiqueta: string;
  corto: string;
  /** Color del chip del campo en la tabla. */
  chip: string;
}

export const CAMPOS_DESVIACION: CampoDesviacionConfig[] = [
  { id: 'etdInicial', etiqueta: 'ETD Inicial', corto: 'ETD Ini', chip: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'etdVariable', etiqueta: 'ETD Variable', corto: 'ETD Var', chip: 'bg-blue-50 text-blue-700 border-blue-200' },
  { id: 'atd', etiqueta: 'ATD', corto: 'ATD', chip: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'etaInicial', etiqueta: 'ETA Inicial', corto: 'ETA Ini', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'etaVariable', etiqueta: 'ETA Variable', corto: 'ETA Var', chip: 'bg-teal-50 text-teal-700 border-teal-200' },
  { id: 'ata', etiqueta: 'ATA', corto: 'ATA', chip: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  { id: 'cargaListaTeorica', etiqueta: 'Carga Lista Teórica', corto: 'CL Teórica', chip: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200' },
  { id: 'cargaListaValidada', etiqueta: 'Carga Lista Validada', corto: 'CL Validada', chip: 'bg-violet-50 text-violet-700 border-violet-200' },
];

// ------------------------- utilidades -------------------------

function pad(numero: number): string {
  return String(numero).padStart(2, '0');
}

function normalizar(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function claveTexto(valor: unknown): string {
  return normalizar(valor).replace(/[^a-z0-9]+/g, ' ').trim();
}

function aTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor).trim();
  if (texto === '-- N/A --') return '';
  return texto;
}

function isoDeFecha(fecha: Date): string {
  return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}`;
}

/** Convierte celdas de Excel (texto, número serial o Date) a YYYY-MM-DD. */
function aFechaIso(valor: unknown): string | null {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return `${valor.getFullYear()}-${pad(valor.getMonth() + 1)}-${pad(valor.getDate())}`;
  }
  if (typeof valor === 'number' && valor > 0) {
    const partes = XLSX.SSF.parse_date_code(valor);
    if (partes && partes.y) return `${partes.y}-${pad(partes.m)}-${pad(partes.d)}`;
    return null;
  }
  const texto = aTexto(valor);
  if (!texto) return null;
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const anio = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${anio}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  }
  const parseada = new Date(texto);
  if (!Number.isNaN(parseada.getTime())) return isoDeFecha(parseada);
  return null;
}

function aFechaUTC(fecha: string): Date {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(anio || 1970, (mes || 1) - 1, dia || 1));
}

/** Diferencia en días entre dos fechas ISO (b − a). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFechaUTC(hasta).getTime() - aFechaUTC(desde).getTime()) / 86400000);
}

/** Fecha de hoy en formato YYYY-MM-DD (hora local del navegador). */
export function hoyIso(): string {
  return isoDeFecha(new Date());
}

/** "2026-11-27" → "27/11/2026" */
export function formatearFecha(fecha: string | null): string {
  if (!fecha) return '—';
  const partes = String(fecha).slice(0, 10).split('-');
  if (partes.length !== 3) return String(fecha);
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

/** "27/11" para etiquetas cortas de timeline. */
export function formatearFechaCorta(fecha: string | null): string {
  if (!fecha) return '—';
  const partes = String(fecha).slice(0, 10).split('-');
  if (partes.length !== 3) return String(fecha);
  return `${partes[2]}/${partes[1]}`;
}

/** +12 → "+12 días" · −3 → "−3 días" · 0 → "Sin cambio" */
export function formatearDias(dias: number | null): string {
  if (dias === null || dias === undefined) return '—';
  if (dias === 0) return 'Sin cambio';
  const signo = dias > 0 ? '+' : '−';
  const valor = Math.abs(dias);
  return `${signo}${valor} ${valor === 1 ? 'día' : 'días'}`;
}

// ------------------------- lectura del Excel -------------------------

const COLUMNAS: Record<string, string[]> = {
  po: [
    'n orden de compra po', 'orden de compra po', 'numero de orden de compra',
    'n de orden de compra', 'orden de compra', 'n po', 'no po', 'po',
  ],
  etapa: ['etapa', 'estatus', 'status'],
  proveedorServicio: ['proveedor de servicio', 'proveedor servicio', 'proveedor'],
  rutaLogistica: ['ruta logistica'],
  puertoArribo: ['puerto de arribo', 'puerto arribo', 'puerto de destino', 'puerto destino', 'pod', 'port of discharge'],
  puertoEmbarque: [
    'puerto de embarque pol', 'puerto de embarque', 'puerto embarque', 'puerto de embarque origen',
    'puerto de origen', 'puerto origen', 'puerto de salida', 'puerto salida', 'pol',
    'port of loading', 'loading port', 'port of origin',
  ],
  fechaEmisionPo: [
    'fecha emision po', 'fecha de emision po', 'emision po', 'fecha emision', 'fecha de emision',
    'fecha creacion po', 'fecha de creacion po', 'fecha de creacion de la po', 'fecha creacion',
    'fecha de creacion', 'issue date', 'po issue date',
  ],
  fechaAsignacion: ['fecha asignacion agente de carga', 'fecha de asignacion agente de carga', 'fecha asignacion', 'fecha de asignacion'],
  cargaListaTeorica: ['fecha carga lista teorica', 'fecha de carga lista teorica', 'carga lista teorica', 'cl teorica', 'fecha carga lista', 'fecha cl', 'carga lista', 'cargo ready date', 'crd'],
  cargaListaValidada: ['fecha carga lista validada', 'fecha de carga lista validada', 'carga lista validada', 'cl validada', 'fecha carga lista variable', 'fecha de carga lista variable', 'carga lista variable', 'cl variable'],
  etdInicial: ['etd inicial', 'fecha etd inicial', 'etd ini'],
  etdVariable: ['etd variable', 'fecha etd variable', 'etd var'],
  atd: ['atd', 'fecha atd', 'actual departure date', 'fecha de salida real'],
  etaInicial: ['eta inicial', 'fecha eta inicial', 'eta estimado', 'eta confirmado', 'fecha eta estimado', 'eta ini'],
  etaVariable: ['eta variable', 'fecha eta variable', 'eta var'],
  ata: ['ata', 'fecha ata', 'actual arrival date', 'fecha de llegada real'],
};

const TOKENS_ENCABEZADO = [
  'orden de compra', 'etapa', 'estatus', 'proveedor', 'puerto', 'etd', 'eta',
  'carga lista', 'ruta', 'contenedor', 'origen', 'region', 'incoterm',
];

function indiceColumna(encabezados: string[], candidatos: string[], evitados: number[] = []): number {
  const claves = encabezados.map(claveTexto);
  for (const candidato of candidatos) {
    const exacto = claves.findIndex((k, i) => k === candidato && !evitados.includes(i));
    if (exacto >= 0) return exacto;
  }
  for (const candidato of candidatos) {
    const parcial = claves.findIndex((k, i) => k.includes(candidato) && !evitados.includes(i));
    if (parcial >= 0) return parcial;
  }
  return -1;
}

function buscarEncabezado(filas: unknown[][]): { indice: number; encabezados: string[] } | null {
  const limite = Math.min(filas.length, 25);
  let mejor: { indice: number; encabezados: string[] } | null = null;
  let mejorPuntaje = 0;
  for (let i = 0; i < limite; i += 1) {
    const fila = filas[i] || [];
    const claves = fila.map(claveTexto);
    const tienePo = claves.some(
      (c) => c.includes('orden de compra') || c === 'po' || c === 'n po' || c === 'no po'
    );
    const tieneEtapa = claves.some((c) => c.includes('etapa') || c.includes('estatus'));
    if (!tienePo || !tieneEtapa) continue;
    const puntaje = claves.reduce(
      (acc, c) => acc + (TOKENS_ENCABEZADO.some((t) => c.includes(t)) ? 1 : 0),
      0
    );
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = { indice: i, encabezados: fila.map((c) => String(c ?? '')) };
    }
  }
  return mejor;
}

/** Cuántas celdas de una columna se reconocen como puerto de origen. */
function puntajePuertosDesv(filas: unknown[][], indice: number, limite = 150): number {
  if (indice < 0) return 0;
  let total = 0;
  const fin = Math.min(filas.length, limite);
  for (let i = 0; i < fin; i += 1) {
    const texto = aTexto(filas[i]?.[indice]);
    if (!texto || texto.length < 3) continue;
    if (clasificarOrigen(texto) !== 'Otros') {
      total += 1;
      if (total >= 25) break;
    }
  }
  return total;
}

/** Elige la columna cuyo contenido tiene más puertos reconocibles. */
function columnaPuertoPorContenido(
  filas: unknown[][],
  encabezados: string[],
  excluidos: Set<number>
): number {
  let mejor = -1;
  let mejorPuntaje = 0;
  const limite = Math.max(encabezados.length, 30);
  for (let i = 0; i < limite; i += 1) {
    if (excluidos.has(i)) continue;
    const puntaje = puntajePuertosDesv(filas, i);
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = i;
    }
  }
  return mejorPuntaje >= 3 ? mejor : -1;
}

export interface FilaFoto {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  puertoArribo: string;
  puertoEmbarque: string;
  paisDestino: string;
  fechaEmisionPo: string | null;
  fechaAsignacion: string | null;
  etdInicial: string | null;
  etdVariable: string | null;
  atd: string | null;
  etaInicial: string | null;
  etaVariable: string | null;
  ata: string | null;
  cargaListaTeorica: string | null;
  cargaListaValidada: string | null;
}

export interface ResultadoFotoExcel {
  pos: FilaFoto[];
  filasLeidas: number;
  duplicadas: number;
  conFechas: number;
  advertencias: string[];
}

/** Lee el Excel de POs Activas y devuelve las fechas monitoreables por PO. */
export async function parsearExcelFechas(archivo: File): Promise<ResultadoFotoExcel> {
  const buffer = await archivo.arrayBuffer();
  const libro = XLSX.read(buffer, { type: 'array', cellDates: true });

  let hojaElegida: { nombre: string; encabezados: string[]; filas: unknown[][] } | null = null;
  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    if (!hoja) continue;
    const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: '' });
    const encabezado = buscarEncabezado(filas);
    if (encabezado) {
      hojaElegida = {
        nombre,
        encabezados: encabezado.encabezados,
        filas: filas.slice(encabezado.indice + 1),
      };
      break;
    }
  }

  if (!hojaElegida) {
    throw new Error(
      'No encontré la estructura esperada. Usá el mismo Excel de POs Activas (debe traer N° de Orden de Compra y Etapa).'
    );
  }

  const { encabezados, filas } = hojaElegida;
  const indices: Record<string, number> = {};
  Object.entries(COLUMNAS).forEach(([campo, candidatos]) => {
    indices[campo] = indiceColumna(encabezados, candidatos);
  });
  // Evitar que una misma columna se use para dos campos distintos.
  indices.cargaListaValidada = indiceColumna(
    encabezados,
    COLUMNAS.cargaListaValidada,
    indices.cargaListaTeorica >= 0 ? [indices.cargaListaTeorica] : []
  );
  indices.etaInicial = indiceColumna(
    encabezados,
    COLUMNAS.etaInicial,
    indices.etaVariable >= 0 ? [indices.etaVariable] : []
  );
  // El puerto de embarque nunca puede ser la misma columna que el de arribo.
  indices.puertoEmbarque = indiceColumna(
    encabezados,
    COLUMNAS.puertoEmbarque,
    indices.puertoArribo >= 0 ? [indices.puertoArribo] : []
  );

  // Si la columna elegida por el encabezado no trae puertos reconocibles, se
  // busca la columna correcta por su contenido (misma idea que Proyección de Carga).
  let puertoEmbarquePorContenido = false;
  if (puntajePuertosDesv(filas, indices.puertoEmbarque) === 0) {
    const excluidos = new Set<number>();
    Object.values(indices).forEach((indice) => {
      if (indice >= 0 && indice !== indices.puertoEmbarque) excluidos.add(indice);
    });
    const porContenido = columnaPuertoPorContenido(filas, encabezados, excluidos);
    indices.puertoEmbarque = porContenido;
    puertoEmbarquePorContenido = porContenido >= 0;
  }

  const advertencias: string[] = [];
  if (indices.etdVariable < 0 && indices.etdInicial < 0) {
    advertencias.push('No se detectó la columna ETD Inicial ni ETD Variable.');
  }
  if (indices.fechaAsignacion < 0) {
    advertencias.push('No se detectó la Fecha Asignación Agente de Carga.');
  }
  if (indices.puertoEmbarque < 0) {
    advertencias.push(
      'No se detectó el Puerto de Embarque: la desviación de ATD vs ETA Variable se medirá solo contra los días del tramo.'
    );
  } else if (puertoEmbarquePorContenido) {
    advertencias.push(
      'El Puerto de Embarque se tomó por el contenido de la columna (la que trae los puertos), no por el encabezado.'
    );
  }
  if (indices.fechaEmisionPo < 0) {
    advertencias.push('No se detectó la columna Fecha Emisión PO: el filtro por emisión de la PO quedará sin datos.');
  }

  const valor = (fila: unknown[], campo: string): unknown => {
    const indice = indices[campo];
    if (indice === undefined || indice < 0) return '';
    return fila[indice];
  };

  const vistos = new Set<string>();
  const pos: FilaFoto[] = [];
  let filasLeidas = 0;
  let duplicadas = 0;
  let conFechas = 0;

  filas.forEach((fila) => {
    if (!Array.isArray(fila)) return;
    const po = aTexto(valor(fila, 'po'));
    if (!po || claveTexto(po) === 'total' || claveTexto(po).startsWith('total')) return;
    filasLeidas += 1;

    const clavePo = claveTexto(po);
    if (vistos.has(clavePo)) {
      duplicadas += 1;
      return;
    }
    vistos.add(clavePo);

    const etdInicial = aFechaIso(valor(fila, 'etdInicial'));
    const etdVariable = aFechaIso(valor(fila, 'etdVariable'));
    const atd = aFechaIso(valor(fila, 'atd'));
    const etaInicial = aFechaIso(valor(fila, 'etaInicial'));
    const etaVariable = aFechaIso(valor(fila, 'etaVariable'));
    const ata = aFechaIso(valor(fila, 'ata'));
    const cargaListaTeorica = aFechaIso(valor(fila, 'cargaListaTeorica'));
    const cargaListaValidada = aFechaIso(valor(fila, 'cargaListaValidada'));

    if (etdInicial || etdVariable || atd || etaInicial || etaVariable || ata || cargaListaTeorica || cargaListaValidada) {
      conFechas += 1;
    }

    const ruta = aTexto(valor(fila, 'rutaLogistica'));
    const puerto = aTexto(valor(fila, 'puertoArribo'));
    const paisPorPuerto = inferirPaisPorPuerto(puerto);

    pos.push({
      po,
      etapa: aTexto(valor(fila, 'etapa')),
      proveedorServicio: aTexto(valor(fila, 'proveedorServicio')),
      rutaLogistica: ruta,
      puertoArribo: puerto,
      puertoEmbarque: aTexto(valor(fila, 'puertoEmbarque')),
      paisDestino: paisPorPuerto !== 'OTROS' ? paisPorPuerto : inferirPaisDestino(ruta, puerto),
      fechaEmisionPo: aFechaIso(valor(fila, 'fechaEmisionPo')),
      fechaAsignacion: aFechaIso(valor(fila, 'fechaAsignacion')),
      etdInicial,
      etdVariable,
      atd,
      etaInicial,
      etaVariable,
      ata,
      cargaListaTeorica,
      cargaListaValidada,
    });
  });

  if (pos.length === 0) {
    throw new Error('El archivo se leyó pero no tiene POs para guardar la foto de fechas.');
  }

  if (conFechas === 0) {
    advertencias.push('Ninguna PO trae fechas: la foto se guardará igual, pero el reporte no tendrá desviación para comparar.');
  }

  return { pos, filasLeidas, duplicadas, conFechas, advertencias };
}

// ------------------------- persistencia -------------------------

const TAMANO_PAGINA = 1000;
const TAMANO_LOTE = 300;

export interface FotoFechas {
  id: string;
  fechaCorte: string;
  archivo: string;
  cargadoPor: string;
  origen: string;
  totalPos: number;
  cargadoAt: string;
}

export interface FilaFotoSupabase {
  foto_id: string;
  fecha_corte: string;
  po: string;
  etapa: string;
  proveedor_servicio: string;
  ruta_logistica: string;
  puerto_arribo: string;
  puerto_embarque: string;
  pais_destino: string;
  fecha_emision_po: string | null;
  fecha_asignacion: string | null;
  etd_inicial: string | null;
  etd_variable: string | null;
  atd: string | null;
  eta_inicial: string | null;
  eta_variable: string | null;
  ata: string | null;
  carga_lista_teorica: string | null;
  carga_lista_validada: string | null;
}

function mapearFila(fila: Record<string, unknown>): FilaFotoSupabase {  return {
    foto_id: String(fila.foto_id ?? ''),
    fecha_corte: String(fila.fecha_corte ?? '').slice(0, 10),
    po: String(fila.po ?? ''),
    etapa: String(fila.etapa ?? ''),
    proveedor_servicio: String(fila.proveedor_servicio ?? ''),
    ruta_logistica: String(fila.ruta_logistica ?? ''),
    puerto_arribo: String(fila.puerto_arribo ?? ''),
    puerto_embarque: String(fila.puerto_embarque ?? ''),
    pais_destino: String(fila.pais_destino ?? ''),
    fecha_emision_po: (fila.fecha_emision_po as string | null) ?? null,
    fecha_asignacion: (fila.fecha_asignacion as string | null) ?? null,
    etd_inicial: (fila.etd_inicial as string | null) ?? null,
    etd_variable: (fila.etd_variable as string | null) ?? null,
    atd: (fila.atd as string | null) ?? null,
    eta_inicial: (fila.eta_estimado as string | null) ?? null,
    eta_variable: (fila.eta_variable as string | null) ?? null,
    ata: (fila.ata as string | null) ?? null,
    carga_lista_teorica: (fila.carga_lista_teorica as string | null) ?? null,
    carga_lista_validada: (fila.carga_lista_validada as string | null) ?? null,
  };
}

/**
 * La configuración del reporte usa ids en camelCase, pero la fila guardada
 * trae las fechas con el nombre real de la columna (snake_case).
 */
export const COLUMNA_POR_CAMPO: Record<CampoDesviacionId, keyof FilaFotoSupabase> = {
  etdInicial: 'etd_inicial',
  etdVariable: 'etd_variable',
  atd: 'atd',
  etaInicial: 'eta_inicial',
  etaVariable: 'eta_variable',
  ata: 'ata',
  cargaListaTeorica: 'carga_lista_teorica',
  cargaListaValidada: 'carga_lista_validada',
};

/** Devuelve la fecha (YYYY-MM-DD) de una fila para el campo pedido. */
export function fechaDeFila(
  fila: FilaFotoSupabase,
  campo: CampoDesviacionId
): string | null {
  const valor = fila[COLUMNA_POR_CAMPO[campo]];
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim().slice(0, 10);
  return limpio.length === 10 ? limpio : null;
}

/**
 * Guarda la foto del día. Si ya existe una foto de hoy, la reemplaza:
 * así una segunda carga el mismo día corrige la anterior en vez de duplicarla.
 */
export async function guardarFotoFechas(
  pos: FilaFoto[],
  archivo: string,
  usuario: string,
  origen: string,
  fechaCorte: string = hoyIso(),
  onProgreso?: (avance: number) => void
): Promise<FotoFechas> {
  if (pos.length === 0) throw new Error('El archivo no contiene POs para guardar la foto.');

  const cargadoAt = new Date().toISOString();

  const { error: errorLimpieza } = await supabase
    .from('desviacion_fechas_pos')
    .delete()
    .eq('fecha_corte', fechaCorte);
  if (errorLimpieza) {
    throw new Error(`No se pudo reemplazar la foto del ${formatearFecha(fechaCorte)}: ${errorLimpieza.message}`);
  }

  const { data: fotoData, error: errorFoto } = await supabase
    .from('desviacion_fechas_fotos')
    .upsert(
      {
        fecha_corte: fechaCorte,
        archivo_origen: archivo || null,
        cargado_por: usuario || null,
        origen_carga: origen || null,
        total_pos: pos.length,
        cargado_at: cargadoAt,
      },
      { onConflict: 'fecha_corte' }
    )
    .select('id')
    .maybeSingle();

  if (errorFoto || !fotoData) {
    throw new Error(`No se pudo registrar la foto del día: ${errorFoto?.message || 'sin respuesta'}`);
  }

  const fotoId = String((fotoData as { id: string }).id);

  const filas = pos.map((p) => ({
    foto_id: fotoId,
    fecha_corte: fechaCorte,
    po: p.po,
    etapa: p.etapa || null,
    proveedor_servicio: p.proveedorServicio || null,
    ruta_logistica: p.rutaLogistica || null,
    puerto_arribo: p.puertoArribo || null,
    puerto_embarque: p.puertoEmbarque || null,
    pais_destino: p.paisDestino || null,
    fecha_emision_po: p.fechaEmisionPo,
    fecha_asignacion: p.fechaAsignacion,
    etd_inicial: p.etdInicial,
    etd_variable: p.etdVariable,
    atd: p.atd,
    eta_estimado: p.etaInicial,
    eta_variable: p.etaVariable,
    ata: p.ata,
    carga_lista_teorica: p.cargaListaTeorica,
    carga_lista_validada: p.cargaListaValidada,
  }));

  for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
    const lote = filas.slice(i, i + TAMANO_LOTE);
    const { error } = await supabase.from('desviacion_fechas_pos').insert(lote);
    if (error) throw new Error(`No se pudo guardar el detalle de la foto: ${error.message}`);
    onProgreso?.(Math.min(100, Math.round(((i + lote.length) / filas.length) * 100)));
  }

  onProgreso?.(100);

  return {
    id: fotoId,
    fechaCorte,
    archivo: archivo || 'archivo.xlsx',
    cargadoPor: usuario || '',
    origen: origen || '',
    totalPos: pos.length,
    cargadoAt,
  };
}

/** Guarda la foto a partir del archivo, sin romper el flujo si falla. */
export async function registrarFotoDesdeArchivo(
  archivo: File,
  usuario: string,
  origen: string
): Promise<FotoFechas | null> {
  try {
    const lectura = await parsearExcelFechas(archivo);
    return await guardarFotoFechas(lectura.pos, archivo.name, usuario, origen);
  } catch (error) {
    console.warn('No se pudo guardar la foto de desviación de fechas:', error);
    return null;
  }
}

/** Lista las fotos guardadas (más antigua primero). */
export async function listarFotos(): Promise<FotoFechas[]> {
  const { data, error } = await supabase
    .from('desviacion_fechas_fotos')
    .select('id, fecha_corte, archivo_origen, cargado_por, origen_carga, total_pos, cargado_at')
    .order('fecha_corte', { ascending: true });

  if (error) throw error;

  return ((data || []) as unknown as Record<string, unknown>[]).map((f) => ({
    id: String(f.id),
    fechaCorte: String(f.fecha_corte).slice(0, 10),
    archivo: String(f.archivo_origen ?? 'archivo.xlsx'),
    cargadoPor: String(f.cargado_por ?? ''),
    origen: String(f.origen_carga ?? ''),
    totalPos: Number(f.total_pos) || 0,
    cargadoAt: String(f.cargado_at ?? ''),
  }));
}

/** Trae todo el histórico de fotos y de fechas por PO. */
export async function cargarHistoricoFechas(): Promise<{
  fotos: FotoFechas[];
  filas: FilaFotoSupabase[];
}> {
  const fotos = await listarFotos();

  const filas: FilaFotoSupabase[] = [];
  for (let desde = 0; ; desde += TAMANO_PAGINA) {
    const { data, error } = await supabase
      .from('desviacion_fechas_pos')
      .select(
        'foto_id, fecha_corte, po, etapa, proveedor_servicio, ruta_logistica, puerto_arribo, puerto_embarque, pais_destino, fecha_emision_po, fecha_asignacion, etd_inicial, etd_variable, atd, eta_estimado, eta_variable, ata, carga_lista_teorica, carga_lista_validada'
      )
      .order('fecha_corte', { ascending: true })
      .order('po', { ascending: true })
      .range(desde, desde + TAMANO_PAGINA - 1);

    if (error) throw error;
    const lote = (data || []) as unknown as Record<string, unknown>[];
    filas.push(...lote.map(mapearFila));
    if (lote.length < TAMANO_PAGINA) break;
  }

  return { fotos, filas };
}

// ------------------------- cálculo de desviaciones -------------------------

export interface PuntoHistorial {
  fechaCorte: string;
  etapa: string;
  etdInicial: string | null;
  etdVariable: string | null;
  atd: string | null;
  etaInicial: string | null;
  etaVariable: string | null;
  ata: string | null;
  cargaListaTeorica: string | null;
  cargaListaValidada: string | null;
}

export interface DesviacionCampo {
  id: CampoDesviacionId;
  etiqueta: string;
  corto: string;
  chip: string;
  inicial: string | null;
  final: string | null;
  cambios: number;
  dias: number;
}

export interface DesviacionPo {
  po: string;
  etapa: string;
  proveedorServicio: string;
  rutaLogistica: string;
  paisDestino: string;
  fotos: number;
  campos: DesviacionCampo[];
  camposConCambio: number;
  totalCambios: number;
  /** Mayor movimiento en días entre todas las fechas monitoreadas. */
  desviacionDias: number;
  nivel: NivelDesviacion;
  ultimaFoto: string;
  historial: PuntoHistorial[];
}

/**
 * Calcula, por PO, cuántas veces cambió cada fecha entre fotos y cuántos días
 * se movió respecto a la primera foto registrada.
 */
export function calcularDesviaciones(filas: FilaFotoSupabase[]): DesviacionPo[] {
  const grupos = new Map<string, FilaFotoSupabase[]>();
  filas.forEach((fila) => {
    if (!fila.po) return;
    const clave = claveTexto(fila.po);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave)!.push(fila);
  });

  const resultado: DesviacionPo[] = [];

  grupos.forEach((lista) => {
    const orden = [...lista].sort((a, b) => a.fecha_corte.localeCompare(b.fecha_corte));

    const campos: DesviacionCampo[] = CAMPOS_DESVIACION.map((config) => {
      const serie = orden
        .map((f) => ({ corte: f.fecha_corte, valor: fechaDeFila(f, config.id) }))
        .filter((punto) => Boolean(punto.valor));

      let cambios = 0;
      for (let i = 1; i < serie.length; i += 1) {
        if (serie[i].valor !== serie[i - 1].valor) cambios += 1;
      }

      const inicial = serie.length > 0 ? serie[0].valor : null;
      const final = serie.length > 0 ? serie[serie.length - 1].valor : null;
      const dias = inicial && final ? diasEntre(inicial, final) : 0;

      return { ...config, inicial, final, cambios, dias };
    });

    const totalCambios = campos.reduce((acc, campo) => acc + campo.cambios, 0);
    const camposConCambio = campos.filter((campo) => campo.cambios > 0).length;
    const desviacionDias = campos.reduce((max, campo) => Math.max(max, Math.abs(campo.dias)), 0);

    const ultima = orden[orden.length - 1];

    resultado.push({
      po: ultima.po,
      etapa: ultima.etapa,
      proveedorServicio: ultima.proveedor_servicio,
      rutaLogistica: ultima.ruta_logistica,
      paisDestino: ultima.pais_destino,
      fotos: orden.length,
      campos,
      camposConCambio,
      totalCambios,
      desviacionDias,
      nivel: nivelDesviacion(desviacionDias),
      ultimaFoto: ultima.fecha_corte,
      historial: orden.map((f) => ({
        fechaCorte: f.fecha_corte,
        etapa: f.etapa,
        etdInicial: f.etd_inicial,
        etdVariable: f.etd_variable,
        atd: f.atd,
        etaInicial: f.eta_inicial,
        etaVariable: f.eta_variable,
        ata: f.ata,
        cargaListaTeorica: f.carga_lista_teorica,
        cargaListaValidada: f.carga_lista_validada,
      })),
    });
  });

  return resultado.sort((a, b) => Math.abs(b.desviacionDias) - Math.abs(a.desviacionDias));
}

export interface ResumenDesviacion {
  fotos: number;
  posMonitoreadas: number;
  posConCambios: number;
  desviacionPromedio: number;
  desviacionMaxima: number;
  porNivel: Record<NivelDesviacion, number>;
}

/** Totales para las tarjetas del reporte. */
export function resumenDesviacion(rows: DesviacionPo[], fotos: number): ResumenDesviacion {
  const porNivel: Record<NivelDesviacion, number> = {
    verde: 0,
    'amarillo-claro': 0,
    amarillo: 0,
    rojo: 0,
  };

  let suma = 0;
  let maxima = 0;
  let conCambios = 0;

  rows.forEach((fila) => {
    porNivel[fila.nivel] += 1;
    const abs = Math.abs(fila.desviacionDias);
    suma += abs;
    if (abs > maxima) maxima = abs;
    if (fila.totalCambios > 0) conCambios += 1;
  });

  return {
    fotos,
    posMonitoreadas: rows.length,
    posConCambios: conCambios,
    desviacionPromedio: rows.length > 0 ? Math.round((suma / rows.length) * 10) / 10 : 0,
    desviacionMaxima: maxima,
    porNivel,
  };
}

// ------------------------- desviación por tipo de fecha -------------------------

export interface MovimientoCampo {
  id: CampoDesviacionId;
  etiqueta: string;
  corto: string;
  chip: string;
  /** POs donde la fecha cambió al menos una vez entre fotos. */
  posConCambio: number;
  /** Cantidad total de cambios detectados en esa fecha. */
  cambios: number;
  /** Días de movimiento promedio (última − primera), firmado. */
  promedio: number;
  /** Días de movimiento promedio en valor absoluto. */
  promedioAbs: number;
  /** Mayor movimiento en días (valor absoluto). */
  maxima: number;
  adelantan: number;
  atrasan: number;
}

/**
 * Cuánto se movió cada tipo de fecha entre la primera y la última foto de cada PO.
 * Sirve para ver, por ejemplo, cuánto se movió en promedio el ETD Variable
 * y en cuántas POs cambió.
 */
export function movimientoPorCampo(rows: DesviacionPo[]): MovimientoCampo[] {
  return CAMPOS_DESVIACION.map((config) => {
    let posConCambio = 0;
    let cambios = 0;
    let suma = 0;
    let sumaAbs = 0;
    let conDatos = 0;
    let maxima = 0;
    let adelantan = 0;
    let atrasan = 0;

    rows.forEach((fila) => {
      const campo = fila.campos.find((c) => c.id === config.id);
      if (!campo) return;
      cambios += campo.cambios;
      if (campo.cambios > 0) posConCambio += 1;
      if (campo.inicial && campo.final) {
        conDatos += 1;
        suma += campo.dias;
        sumaAbs += Math.abs(campo.dias);
        if (Math.abs(campo.dias) > maxima) maxima = Math.abs(campo.dias);
        if (campo.dias > 0) atrasan += 1;
        else if (campo.dias < 0) adelantan += 1;
      }
    });

    return {
      ...config,
      posConCambio,
      cambios,
      promedio: conDatos > 0 ? Math.round((suma / conDatos) * 10) / 10 : 0,
      promedioAbs: conDatos > 0 ? Math.round((sumaAbs / conDatos) * 10) / 10 : 0,
      maxima,
      adelantan,
      atrasan,
    };
  });
}

type CampoFechaHistorial =
  | 'etdInicial'
  | 'etdVariable'
  | 'atd'
  | 'etaInicial'
  | 'etaVariable'
  | 'ata'
  | 'cargaListaTeorica'
  | 'cargaListaValidada';

interface ParFechaConfig {
  id: string;
  etiqueta: string;
  desde: CampoFechaHistorial;
  hasta: CampoFechaHistorial;
  /** Si la fecha planificada no viene, se usa esta como respaldo. */
  respaldoDesde?: CampoFechaHistorial;
  desdeTexto: string;
  hastaTexto: string;
}

const PARES_FECHAS: ParFechaConfig[] = [
  {
    id: 'etd',
    etiqueta: 'ETD Variable vs ETD Inicial',
    desde: 'etdInicial',
    hasta: 'etdVariable',
    desdeTexto: 'ETD Ini',
    hastaTexto: 'ETD Var',
  },
  {
    id: 'eta',
    etiqueta: 'ETA Variable vs ETA Inicial',
    desde: 'etaInicial',
    hasta: 'etaVariable',
    desdeTexto: 'ETA Ini',
    hastaTexto: 'ETA Var',
  },
  {
    id: 'cl',
    etiqueta: 'Carga Lista Validada vs Teórica',
    desde: 'cargaListaTeorica',
    hasta: 'cargaListaValidada',
    desdeTexto: 'CL Teórica',
    hastaTexto: 'CL Validada',
  },
  {
    id: 'atd',
    etiqueta: 'ATD vs ETD planificado',
    desde: 'etdVariable',
    hasta: 'atd',
    respaldoDesde: 'etdInicial',
    desdeTexto: 'ETD plan',
    hastaTexto: 'ATD',
  },
  {
    id: 'ata',
    etiqueta: 'ATA vs ETA planificado',
    desde: 'etaVariable',
    hasta: 'ata',
    respaldoDesde: 'etaInicial',
    desdeTexto: 'ETA plan',
    hastaTexto: 'ATA',
  },
];

interface CampoEvolucionConfig {
  id: string;
  etiqueta: string;
  campo: CampoDesviacionId;
  corto: string;
}

/**
 * Fechas que se comparan contra sí mismas a lo largo del tiempo:
 * primera foto registrada vs última foto registrada.
 * Así se ve cuánto se movió cada fecha variable (ETD, ETA, ATD, ATA,
 * Carga Lista Validada) desde que se empezó a monitorear la PO.
 */
const CAMPOS_EVOLUCION: CampoEvolucionConfig[] = [
  { id: 'evol-etd-variable', etiqueta: 'ETD Variable vs ETD Variable', campo: 'etdVariable', corto: 'ETD Var' },
  { id: 'evol-eta-variable', etiqueta: 'ETA Variable vs ETA Variable', campo: 'etaVariable', corto: 'ETA Var' },
  { id: 'evol-carga-lista-validada', etiqueta: 'Carga Lista Validada vs Carga Lista Validada', campo: 'cargaListaValidada', corto: 'CL Validada' },
  { id: 'evol-atd', etiqueta: 'ATD vs ATD', campo: 'atd', corto: 'ATD' },
  { id: 'evol-ata', etiqueta: 'ATA vs ATA', campo: 'ata', corto: 'ATA' },
];

export interface DesvioEntreFechas {
  id: string;
  etiqueta: string;
  desdeTexto: string;
  hastaTexto: string;
  /** POs con las dos fechas cargadas. */
  conDatos: number;
  /** Diferencia promedio en días (hasta − desde). */
  promedio: number;
  promedioAbs: number;
  maxima: number;
  /** POs donde la fecha se fue más adelante (atraso). */
  atrasan: number;
  /** POs donde la fecha se adelantó. */
  adelantan: number;
  enFecha: number;
}

/**
 * Compara, en la última foto de cada PO, la fecha variable contra la inicial
 * (y lo real contra lo planificado) para saber cuántos días de desvío hay.
 */
export function desvioEntreFechas(rows: DesviacionPo[]): DesvioEntreFechas[] {
  return PARES_FECHAS.map((par) => {
    let conDatos = 0;
    let suma = 0;
    let sumaAbs = 0;
    let maxima = 0;
    let atrasan = 0;
    let adelantan = 0;
    let enFecha = 0;

    rows.forEach((fila) => {
      const ultimo = fila.historial[fila.historial.length - 1];
      if (!ultimo) return;
      const desde = ultimo[par.desde] || (par.respaldoDesde ? ultimo[par.respaldoDesde] : null);
      const hasta = ultimo[par.hasta];
      if (!desde || !hasta) return;
      const dif = diasEntre(desde, hasta);
      conDatos += 1;
      suma += dif;
      sumaAbs += Math.abs(dif);
      if (Math.abs(dif) > maxima) maxima = Math.abs(dif);
      if (dif > 0) atrasan += 1;
      else if (dif < 0) adelantan += 1;
      else enFecha += 1;
    });

    return {
      id: par.id,
      etiqueta: par.etiqueta,
      desdeTexto: par.desdeTexto,
      hastaTexto: par.hastaTexto,
      conDatos,
      promedio: conDatos > 0 ? Math.round((suma / conDatos) * 10) / 10 : 0,
      promedioAbs: conDatos > 0 ? Math.round((sumaAbs / conDatos) * 10) / 10 : 0,
      maxima,
      atrasan,
      adelantan,
      enFecha,
    };
  });
}

/**
 * Desviación de cada fecha variable contra sí misma en el tiempo:
 * primera foto registrada vs última foto registrada de la PO.
 *
 * Sirve para responder "cuánto cambió el ETD Variable", "cuánto cambió
 * el ETA Variable", "cuánto se movió la Carga Lista Validada", y lo mismo
 * con ATD y ATA, ya sin necesidad de compararlas contra la fecha inicial.
 */
export function evolucionFechasVariables(rows: DesviacionPo[]): DesvioEntreFechas[] {
  return CAMPOS_EVOLUCION.map((config) => {
    let conDatos = 0;
    let suma = 0;
    let sumaAbs = 0;
    let maxima = 0;
    let atrasan = 0;
    let adelantan = 0;
    let enFecha = 0;

    rows.forEach((fila) => {
      const campo = fila.campos.find((c) => c.id === config.campo);
      if (!campo || !campo.inicial || !campo.final) return;
      const dif = diasEntre(campo.inicial, campo.final);
      conDatos += 1;
      suma += dif;
      sumaAbs += Math.abs(dif);
      if (Math.abs(dif) > maxima) maxima = Math.abs(dif);
      if (dif > 0) atrasan += 1;
      else if (dif < 0) adelantan += 1;
      else enFecha += 1;
    });

    return {
      id: config.id,
      etiqueta: config.etiqueta,
      desdeTexto: `${config.corto} · 1ª foto`,
      hastaTexto: 'última foto',
      conDatos,
      promedio: conDatos > 0 ? Math.round((suma / conDatos) * 10) / 10 : 0,
      promedioAbs: conDatos > 0 ? Math.round((sumaAbs / conDatos) * 10) / 10 : 0,
      maxima,
      atrasan,
      adelantan,
      enFecha,
    };
  });
}