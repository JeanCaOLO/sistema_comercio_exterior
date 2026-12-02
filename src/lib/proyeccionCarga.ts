import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import { inferirPaisDestino, inferirPaisPorPuerto } from './agenteCarga';

// ============================================================
// PROYECCIÓN DE LLEGADAS FUTURAS
// Lee el mismo Excel de POs Activas que usa la Asignación de
// Agentes de Carga y calcula, para cada PO, la semana en la que
// se estima que llegará a destino. La data se guarda en la base
// y se sobrescribe completa en cada carga de Excel.
//
// Reglas de proyección (una fecha por orden y etapa):
//  · Producción  → Fecha Carga Lista Variable + 15 días + tránsito según región
//                  (si la variable viene vacía, se usa la Teórica)
//  · Booking     → ETD Variable (o ETD Inicial si la variable viene vacía)
//                  + tránsito según región del Puerto de Embarque
//  · En Tránsito → ETA Estimado (o ETA Variable si no hay ETA)
// El Puerto de Embarque define la región de origen y, con eso, los días de
// tránsito: Asia 65 · Miami 15 · Colombia 15 · Brasil 25 · Europa 30.
// El Puerto de Arribo define el país destino de la PO.
// ============================================================

export const DIAS_PRODUCCION = 15;

export type RegionOrigen = 'Asia' | 'Miami' | 'Colombia' | 'Brasil' | 'Europa' | 'Otros';

export const REGIONES_ORIGEN: RegionOrigen[] = ['Asia', 'Miami', 'Colombia', 'Brasil', 'Europa', 'Otros'];

/** Días de tránsito aplicados sobre el ETD según la región de origen. */
export const TRANSITO_POR_REGION: Record<RegionOrigen, number> = {
  Asia: 65,
  Miami: 15,
  Colombia: 15,
  Brasil: 25,
  Europa: 30,
  Otros: 30,
};

export type EtapaProyeccion = 'produccion' | 'booking' | 'transito';

export const ETAPAS_PROYECCION: {
  id: EtapaProyeccion;
  nombre: string;
  detalle: string;
  chip: string;
  texto: string;
  barra: string;
}[] = [
  {
    id: 'produccion',
    nombre: 'Producción',
    detalle: 'CL variable + 15 días + tránsito',
    chip: 'bg-violet-50 text-violet-800 border border-violet-100',
    texto: 'text-violet-700',
    barra: 'bg-violet-500',
  },
  {
    id: 'booking',
    nombre: 'Booking',
    detalle: 'ETD variable / inicial + tránsito',
    chip: 'bg-emerald-50 text-emerald-800 border border-emerald-100',
    texto: 'text-emerald-700',
    barra: 'bg-emerald-500',
  },
  {
    id: 'transito',
    nombre: 'Tránsito',
    detalle: 'ETA estimado / variable',
    chip: 'bg-teal-50 text-teal-800 border border-teal-100',
    texto: 'text-teal-700',
    barra: 'bg-teal-500',
  },
];

export function infoEtapa(etapa: EtapaProyeccion) {
  return ETAPAS_PROYECCION.find((e) => e.id === etapa) || ETAPAS_PROYECCION[0];
}

// ------------------------- utilidades de texto -------------------------

function normalizar(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function clave(valor: unknown): string {
  return normalizar(valor).replace(/[^a-z0-9]+/g, ' ').trim();
}

function aTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor).trim();
  if (texto === '-- N/A --') return '';
  return texto;
}

function pad(numero: number): string {
  return String(numero).padStart(2, '0');
}

function isoDeFecha(fecha: Date): string {
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}`;
}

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

/** Suma días a una fecha ISO (YYYY-MM-DD) sin problemas de zona horaria. */
export function sumarDias(fechaIso: string, dias: number): string {
  const partes = fechaIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!partes) return fechaIso;
  const fecha = new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])));
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return isoDeFecha(fecha);
}

/** "2026-11-27" → "27/11/2026" */
export function formatearFechaCorta(fecha: string | null): string {
  if (!fecha) return '—';
  const partes = String(fecha).slice(0, 10).split('-');
  if (partes.length !== 3) return fecha;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

// ------------------------- origen y tránsito -------------------------

const CLAVES_ORIGEN: { region: RegionOrigen; claves: string[] }[] = [
  {
    region: 'Asia',
    claves: [
      'asia', 'china', 'chino', 'shanghai', 'shangai', 'ningbo', 'shenzhen', 'yantian', 'qingdao',
      'xiamen', 'tianjin', 'dalian', 'taiwan', 'kaohsiung', 'keelung', 'taichung', 'vietnam', 'viet nam',
      'ho chi minh', 'haiphong', 'hai phong', 'cai mep', 'cai lan', 'da nang', 'india', 'nhava sheva',
      'chennai', 'mundra', 'pipavav', 'tuticorin', 'kochi', 'cochin', 'visakhapatnam', 'kolkata',
      'hazira', 'indonesia', 'jakarta', 'surabaya', 'thailand', 'tailandia', 'laem chabang', 'bangkok',
      'malaysia', 'malasia', 'port klang', 'penang', 'johor', 'tanjung pelepas', 'pasir gudang',
      'singapore', 'singapur', 'korea', 'corea', 'busan', 'incheon', 'gwangyang', 'ulsan', 'kwangyang',
      'japon', 'japan', 'yokohama', 'tokyo', 'osaka', 'kobe', 'nagoya', 'shimizu', 'moji', 'hakata',
      'hong kong', 'hongkong', 'bangladesh', 'chittagong', 'pakistan', 'karachi', 'sri lanka', 'colombo',
      'filipinas', 'manila', 'subic', 'cebu', 'batangas', 'cambodia', 'camboya', 'sihanoukville',
      'myanmar', 'yangon', 'nansha', 'shekou', 'chiwan', 'xingang', 'lianyungang', 'rizhao', 'yantai',
      'fuzhou', 'quanzhou', 'shantou', 'zhuhai', 'huangpu', 'jiangmen', 'nanjing', 'zhangjiagang',
      'taicang', 'jiaxing', 'wenzhou', 'zhoushan', 'prc', 'mainland china', 'republica popular china',
    ],
  },
  {
    region: 'Brasil',
    claves: [
      'brasil', 'brazil', 'santos', 'itajai', 'navegantes', 'paranagua', 'rio de janeiro',
      'rio grande', 'suape', 'pecem', 'manaus', 'fortaleza', 'belem', 'imbituba', 'vila do conde',
      'sao francisco do sul',
    ],
  },
  {
    region: 'Colombia',
    claves: [
      'colombia', 'cartagena', 'buenaventura', 'barranquilla', 'santa marta', 'cucuta', 'bogota',
      'puerto bolivar', 'tumaco',
    ],
  },
  {
    region: 'Europa',
    claves: [
      'europa', 'europe', 'rotterdam', 'antwerp', 'amberes', 'hamburg', 'hamburgo', 'bremerhaven',
      'genova', 'genoa', 'italia', 'italy', 'espana', 'spain', 'valencia', 'barcelona', 'algeciras',
      'nederland', 'netherlands', 'holanda', 'alemania', 'germany', 'francia', 'france', 'le havre',
      'marseille', 'portugal', 'lisboa', 'sines', 'reino unido', 'felixstowe', 'southampton', 'london',
      'belgica', 'belgium', 'polonia', 'poland', 'gdansk', 'grecia', 'greece', 'piraeus', 'turquia',
      'turkey', 'istanbul', 'mersin', 'bilbao', 'leixoes', 'vigo', 'fos', 'la spezia', 'livorno',
      'napoles', 'naples', 'trieste', 'koper', 'rijeka', 'constanza', 'odessa', 'gdynia', 'szczecin',
      'helsinki', 'gotemburgo', 'gothenburg', 'oslo', 'copenhague', 'copenhagen', 'aarhus', 'dunkerque',
      'dunkirk', 'zeebrugge', 'moerdijk', 'eslovenia', 'croacia', 'croatia', 'dinamarca', 'denmark',
      'suecia', 'sweden', 'noruega', 'norway', 'finlandia', 'finland', 'irlanda', 'ireland', 'austria',
      'rusia', 'russia', 'ucrania', 'ukraine', 'rumania', 'romania',
    ],
  },
  {
    region: 'Miami',
    claves: [
      'miami', 'estados unidos', 'united states', 'eeuu', 'usa', 'u s a', 'florida', 'houston',
      'savannah', 'new york', 'norfolk', 'charleston', 'los angeles', 'long beach', 'jacksonville',
      'everglades', 'oakland', 'seattle', 'baltimore', 'philadelphia', 'boston', 'tampa', 'new orleans',
      'nueva orleans', 'mobile', 'gulfport', 'san francisco', 'san diego', 'portland', 'tacoma',
    ],
  },
];

/** Códigos de país (ISO) usados como prefijo de los códigos de puerto UN/LOCODE. */
const PREFIJOS_PAIS: { region: RegionOrigen; codigos: string[] }[] = [
  {
    region: 'Asia',
    codigos: ['cn', 'hk', 'tw', 'vn', 'in', 'id', 'th', 'my', 'sg', 'kr', 'jp', 'bd', 'pk', 'lk', 'ph', 'kh', 'mm', 'mo'],
  },
  { region: 'Brasil', codigos: ['br'] },
  { region: 'Colombia', codigos: ['co'] },
  {
    region: 'Europa',
    codigos: [
      'nl', 'be', 'de', 'it', 'es', 'fr', 'pt', 'gb', 'uk', 'pl', 'gr', 'tr', 'dk', 'se', 'no', 'fi',
      'ie', 'at', 'cz', 'ro', 'si', 'hr', 'lt', 'lv', 'ee', 'bg', 'hu', 'sk', 'mt', 'cy', 'ru', 'ua',
    ],
  },
  { region: 'Miami', codigos: ['us'] },
];

/** Resuelve la región con un código tipo UN/LOCODE: CNSHA, CN SHA, US-MIA... */
function regionPorCodigoPuerto(textoClave: string): RegionOrigen {
  const tokens = textoClave.split(' ').filter(Boolean);
  if (tokens.length === 0) return 'Otros';
  const primero = tokens[0];
  const codigo = /^[a-z]{5}$/.test(primero) ? primero.slice(0, 2) : primero;
  if (codigo.length !== 2) return 'Otros';
  for (const grupo of PREFIJOS_PAIS) {
    if (grupo.codigos.includes(codigo)) return grupo.region;
  }
  return 'Otros';
}

/** Clasifica el origen de la carga en una de las regiones con tránsito definido. */
export function clasificarOrigen(origen: string): RegionOrigen {
  const textoClave = clave(origen);
  if (!textoClave) return 'Otros';
  const texto = ` ${textoClave} `;
  for (const grupo of CLAVES_ORIGEN) {
    for (const termino of grupo.claves) {
      if (texto.includes(` ${termino} `)) return grupo.region;
    }
  }
  return regionPorCodigoPuerto(textoClave);
}

// ------------------------- semanas ISO -------------------------

export interface SemanaProyeccion {
  anio: number;
  numero: number;
  clave: string;
  etiqueta: string;
  corta: string;
  lunes: string;
  domingo: string;
}

/** Semana ISO (lunes a domingo) a la que pertenece una fecha. */
export function semanaIsoDeFecha(fechaIso: string | null): { anio: number; numero: number } | null {
  if (!fechaIso) return null;
  const partes = String(fechaIso).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!partes) return null;
  const fecha = new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])));
  const dia = fecha.getUTCDay() || 7;
  fecha.setUTCDate(fecha.getUTCDate() + 4 - dia);
  const anio = fecha.getUTCFullYear();
  const inicioAnio = Date.UTC(anio, 0, 1);
  const numero = Math.ceil(((fecha.getTime() - inicioAnio) / 86400000 + 1) / 7);
  return { anio, numero };
}

/** Lunes de una semana ISO concreta. */
export function lunesDeSemana(anio: number, numero: number): string {
  const ene4 = new Date(Date.UTC(anio, 0, 4));
  const dia = ene4.getUTCDay() || 7;
  const lunesSemana1 = new Date(ene4);
  lunesSemana1.setUTCDate(ene4.getUTCDate() - (dia - 1));
  const lunes = new Date(lunesSemana1);
  lunes.setUTCDate(lunesSemana1.getUTCDate() + (numero - 1) * 7);
  return isoDeFecha(lunes);
}

export function crearSemana(anio: number, numero: number): SemanaProyeccion {
  const lunes = lunesDeSemana(anio, numero);
  return {
    anio,
    numero,
    clave: `${anio}-W${pad(numero)}`,
    etiqueta: `Semana ${pad(numero)}, ${anio}`,
    corta: `S${pad(numero)} ${anio}`,
    lunes,
    domingo: sumarDias(lunes, 6),
  };
}

/** Lista secuencial de semanas a partir de una semana ISO. */
export function semanasDesde(anio: number, numero: number, cantidad: number): SemanaProyeccion[] {
  const lista: SemanaProyeccion[] = [];
  let lunes = lunesDeSemana(anio, numero);
  for (let i = 0; i < cantidad; i += 1) {
    const info = semanaIsoDeFecha(lunes);
    if (!info) break;
    lista.push(crearSemana(info.anio, info.numero));
    lunes = sumarDias(lunes, 7);
  }
  return lista;
}

/** Semana ISO actual (hoy). */
export function semanaActual(): { anio: number; numero: number } {
  const hoy = new Date();
  const iso = `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`;
  return semanaIsoDeFecha(iso) || { anio: hoy.getFullYear(), numero: 1 };
}

/** Opciones del selector "Semana desde" (semanas atrás y adelante de hoy). */
export function opcionesSemana(atras = 30, adelante = 104): SemanaProyeccion[] {
  const actual = semanaActual();
  let lunes = sumarDias(lunesDeSemana(actual.anio, actual.numero), -7 * atras);
  const lista: SemanaProyeccion[] = [];
  for (let i = 0; i < atras + adelante + 1; i += 1) {
    const info = semanaIsoDeFecha(lunes);
    if (!info) break;
    lista.push(crearSemana(info.anio, info.numero));
    lunes = sumarDias(lunes, 7);
  }
  return lista;
}
// ------------------------- modelo de datos -------------------------

export interface PoProyeccion {
  po: string;
  etapa: string;
  etapaProyeccion: EtapaProyeccion | null;
  origen: string;
  region: RegionOrigen;
  proveedorServicio: string;
  tipoContenedor: string;
  rutaLogistica: string;
  puertoArribo: string;
  paisDestino: string;
  fechaCargaLista: string | null;
  etdEstimado: string | null;
  etaEstimado: string | null;
  etaVariable: string | null;
  fechaBase: string | null;
  diasAgregados: number;
  diasTransito: number;
  fechaProyectada: string | null;
}

function normalizarEtapa(etapa: string): EtapaProyeccion | null {
  const texto = clave(etapa);
  if (!texto) return null;
  if (texto.includes('produccion') || texto.includes('production')) return 'produccion';
  if (texto.includes('booking') || texto.includes('reserva')) return 'booking';
  if (texto.includes('transito') || texto.includes('transit')) return 'transito';
  return null;
}

/** Calcula la fecha proyectada de llegada de una PO según su etapa. */
function calcularProyeccion(
  etapaProyeccion: EtapaProyeccion,
  region: RegionOrigen,
  fechas: { cargaLista: string | null; etd: string | null; eta: string | null; etaVariable: string | null }
): {
  fechaBase: string | null;
  diasAgregados: number;
  diasTransito: number;
  fechaProyectada: string | null;
} {
  if (etapaProyeccion === 'produccion') {
    const base = fechas.cargaLista;
    // Producción = Carga Lista Variable + 15 días + días de tránsito del origen.
    const transito = TRANSITO_POR_REGION[region] || 0;
    const dias = DIAS_PRODUCCION + transito;
    return {
      fechaBase: base,
      diasAgregados: dias,
      diasTransito: transito,
      fechaProyectada: base ? sumarDias(base, dias) : null,
    };
  }
  if (etapaProyeccion === 'booking') {
    const base = fechas.etd;
    const dias = TRANSITO_POR_REGION[region] || 0;
    return {
      fechaBase: base,
      diasAgregados: dias,
      diasTransito: dias,
      fechaProyectada: base ? sumarDias(base, dias) : null,
    };
  }
  const base = fechas.eta || fechas.etaVariable || null;
  return {
    fechaBase: base,
    diasAgregados: 0,
    diasTransito: 0,
    fechaProyectada: base,
  };
}

// ------------------------- lectura del Excel -------------------------

const COLUMNAS: Record<string, string[]> = {
  po: ['n orden de compra po', 'orden de compra po', 'n po', 'numero de orden de compra', 'orden de compra', 'po'],
  etapa: ['etapa', 'estatus', 'status'],
  origen: [
    'region de origen', 'region origen', 'origen region', 'pais de origen', 'pais origen',
    'country of origin', 'source region', 'origin country', 'origen', 'region', 'origin',
  ],
  fechaCargaListaVariable: [
    'fecha carga lista variable', 'fecha de carga lista variable', 'carga lista variable',
    'fecha cl variable', 'cl variable', 'date variable date', 'variable date', 'cl var',
  ],
  fechaCargaLista: [
    'fecha carga lista teorica', 'fecha de carga lista teorica', 'carga lista teorica', 'cl teorica',
    'fecha carga lista', 'fecha cl', 'carga lista', 'cargo ready date', 'crd',
  ],
  etdVariable: ['etd variable', 'fecha etd variable', 'etd var'],
  etdInicial: ['etd inicial', 'fecha etd inicial', 'etd ini'],
  etdEstimado: ['etd estimado', 'etd proyectado', 'fecha etd estimado'],
  etaEstimado: ['eta estimado', 'eta confirmado', 'fecha eta estimado', 'eta'],
  etaVariable: ['eta variable', 'fecha eta variable', 'eta var'],
  rutaLogistica: ['ruta logistica'],
  puertoArribo: ['puerto de arribo', 'puerto arribo', 'puerto de destino', 'puerto destino', 'pod', 'port of discharge'],
  proveedorServicio: ['proveedor de servicio'],
  tipoContenedor: ['tipo de contenedor', 'tipo contenedor', 'container type'],
};

function indiceColumna(encabezados: string[], candidatos: string[]): number {
  const claves = encabezados.map(clave);
  for (const candidato of candidatos) {
    const exacto = claves.indexOf(candidato);
    if (exacto >= 0) return exacto;
  }
  for (const candidato of candidatos) {
    const parcial = claves.findIndex((k) => k.includes(candidato));
    if (parcial >= 0) return parcial;
  }
  return -1;
}

/** Igual que indiceColumna, pero nunca devuelve una de las columnas ya usadas. */
function indiceColumnaEvitando(encabezados: string[], candidatos: string[], evitados: number[]): number {
  const claves = encabezados.map(clave);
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

/** Nombres posibles de la columna del puerto de embarque (POL). */
const CANDIDATOS_PUERTO_EMBARQUE = [
  'puerto de embarque pol', 'pol puerto de embarque', 'puerto de embarque', 'puerto embarque',
  'puerto de embarque origen', 'puerto de origen', 'puerto origen', 'puerto de carga',
  'puerto de salida', 'puerto salida', 'puerto pol', 'port of loading', 'loading port',
  'port of origin', 'origin port', 'port origin', 'puerto', 'pol', 'embarque',
];

/** Palabras que identifican una columna de destino (nunca es el puerto de embarque). */
const TERMINOS_DESTINO = ['arribo', 'destino', 'descarga', 'discharge', 'pod', 'entrega', 'destination'];

/** Letra de columna estilo Excel (0 → A, 9 → J) para los mensajes de carga. */
export function letraColumna(indice: number): string {
  if (indice < 0) return '—';
  let n = indice;
  let letra = '';
  while (n >= 0) {
    letra = String.fromCharCode((n % 26) + 65) + letra;
    n = Math.floor(n / 26) - 1;
  }
  return letra;
}

function indicePuertoEmbarque(encabezados: string[], filas: unknown[][]): number {
  const claves = encabezados.map(clave);
  const esDestino = (texto: string) => {
    const hablaDeEmbarque = ['embarque', 'origen', 'pol', 'loading', 'origin'].some((t) => texto.includes(t));
    return !hablaDeEmbarque && TERMINOS_DESTINO.some((t) => texto.includes(t));
  };

  const candidatos: number[] = [];
  CANDIDATOS_PUERTO_EMBARQUE.forEach((candidato) => {
    claves.forEach((k, indice) => {
      if (k.includes(candidato) && !esDestino(k) && !candidatos.includes(indice)) candidatos.push(indice);
    });
  });
  if (candidatos.length === 0) return -1;

  // Si hay más de una columna con ese nombre, gana la que tenga datos reales.
  let mejor = candidatos[0];
  let mejorConteo = celdasConDatos(filas, mejor);
  candidatos.slice(1).forEach((indice) => {
    const conteo = celdasConDatos(filas, indice);
    if (conteo > mejorConteo) {
      mejor = indice;
      mejorConteo = conteo;
    }
  });
  return mejor;
}

/** Cuenta cuántas celdas de una columna tienen contenido en las primeras filas. */
function celdasConDatos(filas: unknown[][], indice: number, limite = 80): number {
  let total = 0;
  const fin = Math.min(filas.length, limite);
  for (let i = 0; i < fin; i += 1) {
    if (aTexto(filas[i]?.[indice])) total += 1;
  }
  return total;
}

/** Cuántas celdas de una columna se reconocen como puerto de origen. */
function puntajePuertos(filas: unknown[][], indice: number, limite = 200): number {
  if (indice < 0) return 0;
  let total = 0;
  const fin = Math.min(filas.length, limite);
  for (let i = 0; i < fin; i += 1) {
    const texto = aTexto(filas[i]?.[indice]);
    if (!texto || texto.length < 3) continue;
    if (clasificarOrigen(texto) !== 'Otros') {
      total += 1;
      if (total >= 30) break;
    }
  }
  return total;
}

/** Porcentaje de valores de la columna que son fechas (descarta columnas de fecha). */
function pareceFechas(filas: unknown[][], indice: number, limite = 60): boolean {
  if (indice < 0) return false;
  const fin = Math.min(filas.length, limite);
  let conDatos = 0;
  let fechas = 0;
  for (let i = 0; i < fin; i += 1) {
    const texto = aTexto(filas[i]?.[indice]);
    if (!texto) continue;
    conDatos += 1;
    if (aFechaIso(filas[i]?.[indice])) fechas += 1;
  }
  return conDatos > 0 && fechas / conDatos >= 0.5;
}

/**
 * Último respaldo: elige la columna cuyo CONTENIDO tiene más puertos de origen
 * reconocibles. Cubre archivos donde el encabezado está en otra fila (título,
 * fila combinada) o donde la columna quedó desplazada.
 */
function indicePuertoEmbarquePorContenido(
  encabezados: string[],
  filas: unknown[][],
  excluidos: Set<number>
): number {
  const claves = encabezados.map(clave);
  let mejor = -1;
  let mejorPuntaje = 0;
  const limiteColumnas = Math.max(encabezados.length, 30);
  for (let i = 0; i < limiteColumnas; i += 1) {
    if (excluidos.has(i)) continue;
    const cabecera = claves[i] || '';
    if (TERMINOS_DESTINO.some((t) => cabecera.includes(t))) continue;
    if (['ruta', 'proveedor', 'fecha', 'etapa', 'estatus', 'contenedor', 'pais', 'destino'].some((t) => cabecera.includes(t))) {
      continue;
    }
    if (pareceFechas(filas, i)) continue;
    const puntaje = puntajePuertos(filas, i);
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = i;
    }
  }
  return mejorPuntaje >= 3 ? mejor : -1;
}

/** Campos que nunca contienen el puerto de embarque. */
const CAMPOS_EXCLUIDOS_ORIGEN = [
  'puertoArribo', 'rutaLogistica', 'proveedorServicio', 'tipoContenedor',
  'fechaCargaLista', 'etdVariable', 'etdInicial', 'etdEstimado', 'etaEstimado', 'etaVariable',
];

function textoDeCelda(fila: unknown[], indice: number): string {
  if (indice === undefined || indice < 0) return '';
  return aTexto(fila[indice]);
}

/**
 * Determina el origen real de una fila del Excel, en este orden:
 *  1. La columna de Puerto de Embarque (POL).
 *  2. La columna Origen / Región.
 *  3. Un barrido de la fila buscando cualquier celda con un puerto de origen
 *     reconocible (cubre archivos donde la columna viene con otro nombre).
 */
function origenDeFila(
  fila: unknown[],
  indices: Record<string, number>
): { origen: string; region: RegionOrigen } {
  const directo = textoDeCelda(fila, indices.puertoEmbarque);
  const respaldo = textoDeCelda(fila, indices.origen);

  for (const candidato of [directo, respaldo]) {
    if (!candidato) continue;
    const region = clasificarOrigen(candidato);
    if (region !== 'Otros') return { origen: candidato, region };
  }

  const excluidos = new Set<number>();
  CAMPOS_EXCLUIDOS_ORIGEN.forEach((campo) => {
    const indice = indices[campo];
    if (indice !== undefined && indice >= 0) excluidos.add(indice);
  });

  for (let i = 0; i < fila.length; i += 1) {
    if (excluidos.has(i)) continue;
    const texto = aTexto(fila[i]);
    if (!texto || texto.length < 4) continue;
    const region = clasificarOrigen(texto);
    if (region !== 'Otros') return { origen: texto, region };
  }

  return { origen: directo || respaldo, region: 'Otros' };
}

/** Palabras típicas de una fila de encabezados (para elegir la fila correcta). */
const TOKENS_ENCABEZADO = [
  'orden de compra', 'etapa', 'estatus', 'puerto', 'etd', 'eta', 'carga lista',
  'ruta', 'contenedor', 'proveedor', 'origen', 'region', 'incoterm', 'peso', 'cantidad',
];

function buscarEncabezado(filas: unknown[][]): { indice: number; encabezados: string[] } | null {
  const limite = Math.min(filas.length, 25);
  let mejor: { indice: number; encabezados: string[] } | null = null;
  let mejorPuntaje = 0;
  for (let i = 0; i < limite; i += 1) {
    const fila = filas[i] || [];
    const claves = fila.map(clave);
    const tienePo = claves.some((c) => c.includes('orden de compra') || c === 'po' || c === 'n po' || c === 'no po');
    const tieneEtapa = claves.some((c) => c.includes('etapa') || c.includes('estatus'));
    if (!tienePo || !tieneEtapa) continue;
    // Si hay varias filas candidatas, gana la que tenga más encabezados conocidos.
    const puntaje = claves.reduce((acc, c) => acc + (TOKENS_ENCABEZADO.some((t) => c.includes(t)) ? 1 : 0), 0);
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = { indice: i, encabezados: fila.map((c) => String(c ?? '')) };
    }
  }
  return mejor;
}

export interface ResultadoProyeccion {
  pos: PoProyeccion[];
  filasLeidas: number;
  duplicadas: number;
  excluidas: number;
  sinFecha: number;
  origenDesconocido: number;
  advertencias: string[];
}

/** Lee el Excel de POs y calcula la proyección de cada PO (sin tocar la base). */
export async function parsearExcelProyeccion(archivo: File): Promise<ResultadoProyeccion> {
  const buffer = await archivo.arrayBuffer();
  const libro = XLSX.read(buffer, { type: 'array', cellDates: true });

  const advertencias: string[] = [];
  let hojaElegida: { nombre: string; encabezados: string[]; filas: unknown[][] } | null = null;

  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    if (!hoja) continue;
    const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: '' });
    const encabezado = buscarEncabezado(filas);
    if (encabezado) {
      hojaElegida = { nombre, encabezados: encabezado.encabezados, filas: filas.slice(encabezado.indice + 1) };
      break;
    }
  }

  if (!hojaElegida) {
    throw new Error(
      'No encontré la estructura esperada. El archivo debe tener las columnas de N° de PO y Etapa (el mismo Excel de POs Activas).'
    );
  }

  const { encabezados, filas } = hojaElegida;
  const indices: Record<string, number> = {};
  Object.entries(COLUMNAS).forEach(([campo, candidatos]) => {
    indices[campo] = indiceColumna(encabezados, candidatos);
  });

  // ETD de Booking: se usa el ETD Variable cuando existe y, si viene vacío o
  // no está esa columna, el ETD Inicial. "ETD Estimado" queda solo como
  // respaldo de archivos anteriores.
  indices.etdVariable = indiceColumna(encabezados, ['etd variable', 'fecha etd variable', 'etd var']);
  indices.etdInicial = indiceColumnaEvitando(
    encabezados,
    ['etd inicial', 'fecha etd inicial', 'etd ini'],
    indices.etdVariable >= 0 ? [indices.etdVariable] : []
  );
  indices.etdEstimado = indiceColumnaEvitando(
    encabezados,
    ['etd estimado', 'etd proyectado', 'fecha etd estimado', 'fecha etd', 'etd'],
    [indices.etdVariable, indices.etdInicial].filter((i) => i >= 0)
  );

  // La Carga Lista Variable es la fecha real de Producción; la Teórica queda
  // como respaldo cuando la variable viene vacía.
  indices.fechaCargaLista = indiceColumnaEvitando(
    encabezados,
    COLUMNAS.fechaCargaLista,
    indices.fechaCargaListaVariable >= 0 ? [indices.fechaCargaListaVariable] : []
  );
  indices.puertoEmbarque = indicePuertoEmbarque(encabezados, filas);

  // Respaldo por contenido: si el encabezado no se encontró (o apunta a una
  // columna vacía), se elige la columna que realmente trae nombres de puerto.
  // Cubre el caso típico del archivo de POs Activas, donde el puerto de
  // embarque vive en la columna J.
  const excluidosContenido = new Set<number>();
  CAMPOS_EXCLUIDOS_ORIGEN.forEach((campo) => {
    const indice = indices[campo];
    if (indice !== undefined && indice >= 0) excluidosContenido.add(indice);
  });
  const datosPuerto = indices.puertoEmbarque >= 0 ? celdasConDatos(filas, indices.puertoEmbarque) : 0;
  const porContenido = indicePuertoEmbarquePorContenido(encabezados, filas, excluidosContenido);
  let puertoPorRespaldo = false;

  if (porContenido >= 0 && (datosPuerto === 0 || puntajePuertos(filas, porContenido) > puntajePuertos(filas, indices.puertoEmbarque))) {
    indices.puertoEmbarque = porContenido;
    puertoPorRespaldo = datosPuerto === 0;
    if (puertoPorRespaldo) {
      advertencias.push(
        `La columna del Puerto de Embarque se tomó de la columna ${letraColumna(porContenido)} porque es la que trae los puertos.`
      );
    } else {
      advertencias.push(
        `El Puerto de Embarque se leyó de la columna ${letraColumna(porContenido)} (la que tiene los puertos), no de la que dice el encabezado.`
      );
    }
  } else if (indices.puertoEmbarque < 0 && porContenido < 0) {
    // Último recurso: la columna J (índice 9), que es donde viene en el archivo de POs Activas.
    if (filas.some((fila) => aTexto(fila?.[9])) && !pareceFechas(filas, 9)) {
      indices.puertoEmbarque = 9;
      puertoPorRespaldo = true;
      advertencias.push(
        'No se reconoció el encabezado del Puerto de Embarque: se está usando la columna J por posición. Revisá el detalle de una semana para confirmar los puertos.'
      );
    }
  }

  if (indices.fechaCargaListaVariable < 0 && indices.fechaCargaLista < 0) {
    advertencias.push('No se detectó la columna "Fecha Carga Lista Variable" ni la Teórica: las POs en Producción quedarán sin fecha proyectada.');
  } else if (indices.fechaCargaListaVariable < 0) {
    advertencias.push('No se detectó la columna "Fecha Carga Lista Variable": en Producción se está usando la Carga Lista Teórica.');
  }
  if (indices.etdVariable >= 0) {
    if (indices.etdInicial < 0 && indices.etdEstimado < 0) {
      advertencias.push('Booking se calcula con el ETD Variable y no se detectó "ETD Inicial" como respaldo.');
    }
  } else if (indices.etdInicial >= 0) {
    advertencias.push('No se detectó la columna "ETD Variable": en Booking se está usando el ETD Inicial.');
  } else if (indices.etdEstimado < 0) {
    advertencias.push('No se detectó "ETD Variable" ni "ETD Inicial": las POs en Booking quedarán sin fecha proyectada.');
  }
  if (indices.etaEstimado < 0) {
    const alternativa = indiceColumna(encabezados, ['eta inicial']);
    indices.etaEstimado = alternativa;
    advertencias.push(
      alternativa >= 0
        ? 'No se detectó "ETA Estimado": en Tránsito se está usando el ETA Inicial.'
        : 'No se detectó "ETA Estimado": las POs en Tránsito quedarán sin fecha proyectada.'
    );
  }
  if (indices.puertoEmbarque < 0) {
    const listado = encabezados.filter(Boolean).slice(0, 18).join(' · ');
    advertencias.push(
      indices.origen >= 0
        ? `No se detectó la columna "Puerto de Embarque": la región se busca en Origen/Región y, si no alcanza, en el resto de la fila. Columnas del archivo: ${listado}.`
        : `No se detectó la columna "Puerto de Embarque": se busca un puerto reconocible en el resto de la fila. Columnas del archivo: ${listado}.`
    );
  }

  if (indices.puertoArribo < 0) {
    advertencias.push('No se detectó la columna "Puerto de Arribo": el país destino se deduce desde la Ruta Logística.');
  }

  const valor = (fila: unknown[], campo: string): unknown => {
    const indice = indices[campo];
    if (indice === undefined || indice < 0) return '';
    return fila[indice];
  };

  const vistos = new Set<string>();
  const pos: PoProyeccion[] = [];
  let filasLeidas = 0;
  let duplicadas = 0;
  let excluidas = 0;
  let origenDesconocido = 0;
  let clVariable = 0;
  let clTeoricaRespaldo = 0;
  let etdVariableUsado = 0;
  let etdInicialRespaldo = 0;

  filas.forEach((fila) => {
    if (!Array.isArray(fila)) return;
    const po = aTexto(valor(fila, 'po'));
    if (!po || clave(po) === 'total' || clave(po).startsWith('total')) return;
    filasLeidas += 1;

    const etapa = aTexto(valor(fila, 'etapa'));
    const etapaProyeccion = normalizarEtapa(etapa);
    if (!etapaProyeccion) {
      excluidas += 1;
      return;
    }

    // La región de origen se define por el PUERTO DE EMBARQUE (POL), con
    // respaldo en Origen/Región y en el barrido de la propia fila.
    const { origen: origenTexto, region } = origenDeFila(fila, indices);
    if (region === 'Otros') origenDesconocido += 1;

    const ruta = aTexto(valor(fila, 'rutaLogistica'));
    // El destino se define por el PUERTO DE ARRIBO (POD); la ruta queda como respaldo.
    const puerto = aTexto(valor(fila, 'puertoArribo'));
    const paisPorPuerto = inferirPaisPorPuerto(puerto);
    const paisDestino = paisPorPuerto !== 'OTROS' ? paisPorPuerto : inferirPaisDestino(ruta, puerto);

    // Producción se proyecta con la Carga Lista VARIABLE (fecha real de
    // embarque). Solo si viene vacía se toma la Teórica como respaldo.
    const cargaListaVariable = aFechaIso(valor(fila, 'fechaCargaListaVariable'));
    const cargaListaTeorica = aFechaIso(valor(fila, 'fechaCargaLista'));
    const cargaLista = cargaListaVariable || cargaListaTeorica;
    if (etapaProyeccion === 'produccion') {
      if (cargaListaVariable) clVariable += 1;
      else if (cargaListaTeorica) clTeoricaRespaldo += 1;
    }

    // ETD de Booking: manda el ETD Variable; si viene vacío (o no existe la
    // columna) se usa el ETD Inicial, y el ETD Estimado queda como respaldo.
    const etdVariable = aFechaIso(valor(fila, 'etdVariable'));
    const etdInicial = aFechaIso(valor(fila, 'etdInicial'));
    const etdBase = etdVariable || etdInicial || aFechaIso(valor(fila, 'etdEstimado'));
    if (etapaProyeccion === 'booking' && etdBase) {
      if (etdVariable) etdVariableUsado += 1;
      else etdInicialRespaldo += 1;
    }

    const fechas = {
      cargaLista,
      etd: etdBase,
      eta: aFechaIso(valor(fila, 'etaEstimado')),
      etaVariable: aFechaIso(valor(fila, 'etaVariable')),
    };

    const calculo = calcularProyeccion(etapaProyeccion, region, fechas);

    // Una sola fila por orden y etapa para no duplicar el conteo.
    const firma = `${po}|${etapaProyeccion}`;
    if (vistos.has(firma)) {
      duplicadas += 1;
      return;
    }
    vistos.add(firma);

    pos.push({
      po,
      etapa,
      etapaProyeccion,
      origen: origenTexto,
      region,
      proveedorServicio: aTexto(valor(fila, 'proveedorServicio')),
      tipoContenedor: aTexto(valor(fila, 'tipoContenedor')),
      rutaLogistica: ruta,
      puertoArribo: puerto,
      paisDestino,
      fechaCargaLista: fechas.cargaLista,
      etdEstimado: fechas.etd,
      etaEstimado: fechas.eta,
      etaVariable: fechas.etaVariable,
      fechaBase: calculo.fechaBase,
      diasAgregados: calculo.diasAgregados,
      diasTransito: calculo.diasTransito,
      fechaProyectada: calculo.fechaProyectada,
    });
  });

  if (pos.length === 0) {
    throw new Error('El archivo se leyó pero no tiene POs en Producción, Booking o En Tránsito para proyectar.');
  }

  const sinFecha = pos.filter((p) => !p.fechaProyectada).length;
  if (sinFecha > 0) {
    advertencias.push(`${sinFecha} POs quedaron sin fecha proyectada porque les falta la fecha base de su etapa.`);
  }
  if (clVariable > 0) {
    advertencias.push(
      `Producción se calculó con la Fecha Carga Lista Variable en ${clVariable} POs (Carga Lista Variable + ${DIAS_PRODUCCION} días + tránsito según el origen).`
    );
  }
  if (clTeoricaRespaldo > 0) {
    advertencias.push(
      `${clTeoricaRespaldo} POs en Producción no tienen Fecha Carga Lista Variable cargada: se usó la Teórica como respaldo.`
    );
  }
  if (etdVariableUsado > 0) {
    advertencias.push(
      `Booking se proyectó con el ETD Variable en ${etdVariableUsado} POs (ETD Variable + tránsito del origen).`
    );
  }
  if (etdInicialRespaldo > 0) {
    advertencias.push(
      `${etdInicialRespaldo} POs en Booking no tienen ETD Variable cargado: se usó el ETD Inicial como respaldo.`
    );
  }
  if (origenDesconocido > 0) {
    advertencias.push(
      `${origenDesconocido} POs tienen un puerto de embarque que no está en la lista (Asia, Miami, Colombia, Brasil, Europa): se aplicaron 30 días de tránsito.`
    );
  }
  if (hojaElegida.nombre !== 'POs Activas') {
    advertencias.push(`La hoja usada fue "${hojaElegida.nombre}".`);
  }

  return { pos, filasLeidas, duplicadas, excluidas, sinFecha, origenDesconocido, advertencias };
}

// ------------------------- persistencia -------------------------

const TAMANO_PAGINA = 1000;
const TAMANO_LOTE = 300;

export interface MetaProyeccion {
  archivo: string;
  cargadoPor: string;
  cargadoAt: string;
  totalPos: number;
}

export interface DetalleProyeccion {
  pos: PoProyeccion[];
  meta: MetaProyeccion | null;
}

interface FilaProyeccionSupabase {
  po: string;
  etapa: string | null;
  etapa_proyeccion: string | null;
  origen: string | null;
  region: string | null;
  proveedor_servicio: string | null;
  tipo_contenedor: string | null;
  ruta_logistica: string | null;
  puerto_arribo: string | null;
  pais_destino: string | null;
  fecha_carga_lista: string | null;
  etd_estimado: string | null;
  eta_estimado: string | null;
  eta_variable: string | null;
  fecha_base: string | null;
  dias_agregados: number | null;
  dias_transito: number | null;
  fecha_proyectada: string | null;
}

/** Trae la proyección vigente guardada (la última carga de Excel). */
export async function cargarProyeccion(): Promise<DetalleProyeccion> {
  const { data: metaData, error: errorMeta } = await supabase
    .from('proyeccion_carga_cargas')
    .select('carga_id, archivo_origen, cargado_por, cargado_at, total_pos')
    .order('cargado_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (errorMeta) throw errorMeta;

  const meta = metaData as unknown as {
    carga_id: string;
    archivo_origen: string | null;
    cargado_por: string | null;
    cargado_at: string;
    total_pos: number | null;
  } | null;

  if (!meta?.carga_id) return { pos: [], meta: null };

  const filas: FilaProyeccionSupabase[] = [];
  for (let desde = 0; ; desde += TAMANO_PAGINA) {
    const { data, error } = await supabase
      .from('proyeccion_carga_pos')
      .select(
        'po, etapa, etapa_proyeccion, origen, region, proveedor_servicio, tipo_contenedor, ruta_logistica, puerto_arribo, pais_destino, fecha_carga_lista, etd_estimado, eta_estimado, eta_variable, fecha_base, dias_agregados, dias_transito, fecha_proyectada'
      )
      .eq('carga_id', meta.carga_id)
      .order('po', { ascending: true })
      .range(desde, desde + TAMANO_PAGINA - 1);

    if (error) throw error;
    const lote = (data || []) as unknown as FilaProyeccionSupabase[];
    filas.push(...lote);
    if (lote.length < TAMANO_PAGINA) break;
  }

  const pos: PoProyeccion[] = filas.map((f) => ({
    po: f.po,
    etapa: f.etapa || '',
    etapaProyeccion: (f.etapa_proyeccion as EtapaProyeccion | null) ?? null,
    origen: f.origen || '',
    region: ((f.region as RegionOrigen) || 'Otros') as RegionOrigen,
    proveedorServicio: f.proveedor_servicio || '',
    tipoContenedor: f.tipo_contenedor || '',
    rutaLogistica: f.ruta_logistica || '',
    puertoArribo: f.puerto_arribo || '',
    paisDestino: f.pais_destino || 'OTROS',
    fechaCargaLista: f.fecha_carga_lista,
    etdEstimado: f.etd_estimado,
    etaEstimado: f.eta_estimado,
    etaVariable: f.eta_variable,
    fechaBase: f.fecha_base,
    diasAgregados: Number(f.dias_agregados) || 0,
    diasTransito: Number(f.dias_transito) || 0,
    fechaProyectada: f.fecha_proyectada,
  }));

  return {
    pos,
    meta: {
      archivo: meta.archivo_origen || 'archivo.xlsx',
      cargadoPor: meta.cargado_por || '',
      cargadoAt: meta.cargado_at,
      totalPos: Number(meta.total_pos) || pos.length,
    },
  };
}

/**
 * Guarda la proyección completa y descarta la anterior.
 * Es la única fuente de verdad del módulo: cada carga la sobrescribe.
 */
export async function guardarProyeccion(
  pos: PoProyeccion[],
  archivo: string,
  usuario: string,
  onProgreso?: (avance: number) => void
): Promise<MetaProyeccion> {
  if (pos.length === 0) throw new Error('El archivo no contiene POs para proyectar.');

  const cargaId = crypto.randomUUID();
  const cargadoAt = new Date().toISOString();

  const filas = pos.map((p) => {
    const semana = semanaIsoDeFecha(p.fechaProyectada);
    return {
      carga_id: cargaId,
      po: p.po,
      etapa: p.etapa || null,
      etapa_proyeccion: p.etapaProyeccion,
      origen: p.origen || null,
      region: p.region,
      proveedor_servicio: p.proveedorServicio || null,
      tipo_contenedor: p.tipoContenedor || null,
      ruta_logistica: p.rutaLogistica || null,
      puerto_arribo: p.puertoArribo || null,
      pais_destino: p.paisDestino,
      fecha_carga_lista: p.fechaCargaLista,
      etd_estimado: p.etdEstimado,
      eta_estimado: p.etaEstimado,
      eta_variable: p.etaVariable,
      fecha_base: p.fechaBase,
      dias_agregados: p.diasAgregados,
      dias_transito: p.diasTransito,
      fecha_proyectada: p.fechaProyectada,
      semana_anio: semana?.anio ?? null,
      semana_numero: semana?.numero ?? null,
      archivo_origen: archivo || null,
      cargado_por: usuario || null,
      cargado_at: cargadoAt,
    };
  });

  for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
    const lote = filas.slice(i, i + TAMANO_LOTE);
    const { error } = await supabase.from('proyeccion_carga_pos').insert(lote);
    if (error) throw new Error(`No se pudo guardar la proyección: ${error.message}`);
    onProgreso?.(Math.min(85, Math.round(((i + lote.length) / filas.length) * 85)));
  }

  // Se descarta todo lo anterior: la proyección vigente es solo esta carga.
  const { error: errorLimpieza } = await supabase
    .from('proyeccion_carga_pos')
    .delete()
    .neq('carga_id', cargaId);
  if (errorLimpieza) {
    console.warn('No se pudo limpiar la proyección anterior:', errorLimpieza.message);
  }

  const { error: errorMetaLimpieza } = await supabase
    .from('proyeccion_carga_cargas')
    .delete()
    .gte('created_at', new Date(0).toISOString());
  if (errorMetaLimpieza) {
    console.warn('No se pudo limpiar la cabecera anterior:', errorMetaLimpieza.message);
  }

  const meta: MetaProyeccion = {
    archivo: archivo || 'archivo.xlsx',
    cargadoPor: usuario || '',
    cargadoAt,
    totalPos: pos.length,
  };

  const { error: errorMeta } = await supabase.from('proyeccion_carga_cargas').insert({
    carga_id: cargaId,
    archivo_origen: meta.archivo,
    cargado_por: meta.cargadoPor,
    cargado_at: cargadoAt,
    total_pos: pos.length,
  });
  if (errorMeta) {
    console.warn('No se pudo registrar la cabecera de la proyección:', errorMeta.message);
  }

  onProgreso?.(100);
  return meta;
}

// ------------------------- construcción de la matriz -------------------------

export interface FilaSemanal {
  etapa: EtapaProyeccion;
  nombre: string;
  detalle: string;
  porSemana: Record<string, number>;
  total: number;
}

export interface ProyeccionSemanal {
  filas: FilaSemanal[];
  totalPorSemana: Record<string, number>;
  total: number;
  porEtapa: Record<EtapaProyeccion, number>;
}

/** Arma la matriz etapa × semana para el rango de semanas indicado. */
export function construirProyeccion(pos: PoProyeccion[], semanas: SemanaProyeccion[]): ProyeccionSemanal {
  const claves = new Set(semanas.map((s) => s.clave));
  const porEtapa: Record<EtapaProyeccion, number> = { produccion: 0, booking: 0, transito: 0 };

  const filas: FilaSemanal[] = ETAPAS_PROYECCION.map((etapa) => {
    const porSemana: Record<string, number> = {};
    semanas.forEach((s) => { porSemana[s.clave] = 0; });
    return { etapa: etapa.id, nombre: etapa.nombre, detalle: etapa.detalle, porSemana, total: 0 };
  });

  const mapa = new Map(filas.map((f) => [f.etapa, f]));

  pos.forEach((p) => {
    if (!p.etapaProyeccion || !p.fechaProyectada) return;
    const semana = semanaIsoDeFecha(p.fechaProyectada);
    if (!semana) return;
    const k = `${semana.anio}-W${pad(semana.numero)}`;
    if (!claves.has(k)) return;
    const fila = mapa.get(p.etapaProyeccion);
    if (!fila) return;
    fila.porSemana[k] = (fila.porSemana[k] || 0) + 1;
    fila.total += 1;
    porEtapa[p.etapaProyeccion] += 1;
  });

  const totalPorSemana: Record<string, number> = {};
  semanas.forEach((s) => {
    totalPorSemana[s.clave] = filas.reduce((acc, f) => acc + (f.porSemana[s.clave] || 0), 0);
  });

  const total = filas.reduce((acc, f) => acc + f.total, 0);

  return { filas, totalPorSemana, total, porEtapa };
}

/** POs de una etapa y semana concretas (para el detalle al hacer clic). */
export function filtrarDetalle(
  pos: PoProyeccion[],
  etapa: EtapaProyeccion,
  semana: SemanaProyeccion
): PoProyeccion[] {
  return pos.filter((p) => {
    if (p.etapaProyeccion !== etapa || !p.fechaProyectada) return false;
    const info = semanaIsoDeFecha(p.fechaProyectada);
    if (!info) return false;
    return info.anio === semana.anio && info.numero === semana.numero;
  });
}

/** Conteo por región de origen, para el resumen de tránsito aplicado. */
export function conteoPorRegion(pos: PoProyeccion[]): { region: RegionOrigen; total: number }[] {
  const mapa = new Map<RegionOrigen, number>();
  pos.forEach((p) => {
    if (!p.etapaProyeccion) return;
    mapa.set(p.region, (mapa.get(p.region) || 0) + 1);
  });
  return REGIONES_ORIGEN
    .map((region) => ({ region, total: mapa.get(region) || 0 }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
}