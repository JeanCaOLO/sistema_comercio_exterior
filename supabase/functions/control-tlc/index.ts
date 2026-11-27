// ============================================================
// EDGE FUNCTION: control-tlc  (v3)
//
// Arma el listado del módulo Control TLC limitado a las POs que
// hoy están en el tablero de Dropship y que en Raga Next tienen
// marcado el check de TLC.
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_PROD_URL = 'https://next.ologistics.com';
const DEFAULT_QA_URL = 'https://olo.orders.raga-x.ai';

// El Control TLC trabaja únicamente con el tablero de Dropship.
const MODULO_TABLERO = 'dropship';

// Columnas que hoy existen en el tablero de Dropship (texto normalizado).
const ESTADOS_TABLERO = [
  'no asignado',
  'asignado',
  'en proceso',
  'espera de respuesta',
  'liberacion',
  'recepcion de carga',
  'facturacion',
  'notificado',
  'visto listo',
];

// Los mismos estados tal cual están guardados, para filtrar en la propia base
// y no traer expedientes que no están en el tablero.
const ESTADOS_TABLERO_DB = [
  'No Asignado',
  'Asignado',
  'En Proceso',
  'Espera de Respuesta',
  'Liberación',
  'Recepción de Carga',
  'Facturación',
  'Notificado',
  'Visto Listo',
];

// El tablero oculta los tickets terminados (Visto Listo) después de 10 días.
const DIAS_VISIBLE_TERMINADO_MS = 10 * 24 * 60 * 60 * 1000;

const POS_POR_PAGINA = 200;
// El listado de Raga se pide en paralelo: una sola vuelta de red en vez de
// cinco o seis seguidas.
const PAGINAS_LISTADO = 3;
// Si el expediente no tiene la fecha de arribo, se consulta la PO puntual a Raga.
const ATA_MAX_CONSULTAS = 60;
const ATA_CONCURRENCIA = 5;
const TIMEOUT_MS = 8000;
const FILAS_POR_PAGINA = 1000;
const MAX_FILAS = 4000;
const BLOQUE_PO = 150;

const ESTADOS_FACTURA = ['notificado', 'visto listo', 'completado', 'liberado'];

// El CO debe llegar al menos 7 días antes del ATA (arribo real).
const DIAS_ANTES_ATA_CO = 7;

interface TicketTablero {
  id: string;
  tipo_modulo: string;
  estado: string;
  numero_bl: string;
  bl_cargado: boolean;
  aplica_tlc: boolean;
  fecha_notificado: string;
  fecha_liberacion: string;
  fecha_visto_listo: string;
  // Fecha real de arribo (ATA), guardada en el expediente como ETA Real.
  eta_real: string;
  updated_at: string;
  pos: string[];
}

interface PoSalida {
  po: string;
  tipo_modulo: string;
  etapa: string;
  proveedor: string;
  agente: string;
  ruta: string;
  pais: string;
  estado: string;
  numero_bl: string;
  tiene_bl: boolean;
  tiene_factura: boolean;
  tiene_documentos: boolean;
  fecha_lista: string | null;
  ata: string | null;
  co_recibido: boolean;
  co_fecha: string | null;
  dias_co_lista: number | null;
  dias_ata_co: number | null;
  ata_ok: boolean | null;
  en_sistema: boolean;
  campo_tlc: string;
  origen_tlc: string;
  fuera_tablero?: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return json({ ok: true }, 200);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ ok: false, error: 'Faltan las credenciales del backend.' }, 500);
    }

    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ ok: false, error: 'Falta la autenticación del usuario.' }, 401);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData?.user?.email) {
      return json({ ok: false, error: 'Sesión inválida o expirada. Iniciá sesión de nuevo.' }, 401);
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let body: Record<string, unknown> = {};
    try {
      body = await req.json();
    } catch (_e) {
      body = {};
    }

    const apiEnv = String(body?.api_env || '').trim().toLowerCase() === 'qa' ? 'qa' : 'production';
    const baseUrl = apiEnv === 'production'
      ? (Deno.env.get('RAGA_API_BASE_URL_PROD') || DEFAULT_PROD_URL)
      : (Deno.env.get('RAGA_API_BASE_URL_QA') || DEFAULT_QA_URL);

    const avisos: string[] = [];

    const tickets = await cargarTicketsTablero(db);
    if (tickets.length === 0) {
      const historicoVacio = await cargarHistoricoFueraTablero(db, new Set<string>());
      return json({
        ok: true,
        fuente: 'sistema',
        campo_tlc: null,
        consultado_at: new Date().toISOString(),
        total: 0,
        sin_documentos: 0,
        con_documentos: 0,
        co_recibidos: 0,
        con_fecha_lista: 0,
        pos: [],
        total_historico: historicoVacio.length,
        pos_historico: historicoVacio,
        avisos: ['No hay tickets de Dropship en el tablero para revisar.'],
      });
    }

    const mapaPos = new Map<string, TicketTablero>();
    tickets.forEach((ticket) => {
      ticket.pos.forEach((po) => {
        const clave = normalizarPo(po);
        if (!clave) return;
        const previo = mapaPos.get(clave);
        if (!previo) {
          mapaPos.set(clave, ticket);
          return;
        }
        mapaPos.set(clave, {
          ...previo,
          numero_bl: previo.numero_bl || ticket.numero_bl,
          bl_cargado: previo.bl_cargado || ticket.bl_cargado,
          aplica_tlc: previo.aplica_tlc || ticket.aplica_tlc,
          fecha_notificado: previo.fecha_notificado || ticket.fecha_notificado,
          fecha_liberacion: previo.fecha_liberacion || ticket.fecha_liberacion,
          fecha_visto_listo: previo.fecha_visto_listo || ticket.fecha_visto_listo,
          estado: previo.estado || ticket.estado,
        });
      });
    });

    if (mapaPos.size === 0) {
      const historicoSinPos = await cargarHistoricoFueraTablero(db, new Set<string>());
      return json({
        ok: true,
        fuente: 'sistema',
        campo_tlc: null,
        consultado_at: new Date().toISOString(),
        total: 0,
        sin_documentos: 0,
        con_documentos: 0,
        co_recibidos: 0,
        con_fecha_lista: 0,
        pos: [],
        total_historico: historicoSinPos.length,
        pos_historico: historicoSinPos,
        avisos: ['Los tickets del tablero de Dropship no tienen número de PO cargado.'],
      });
    }

    const posTablero = Array.from(mapaPos.keys());

    // Solo se busca el histórico de las POs cuyo ticket no tiene la fecha de
    // notificación guardada. Todo lo demás viaja en el mismo viaje de red.
    const idsSinFecha = tickets
      .filter((t) => !soloFecha(t.fecha_notificado))
      .map((t) => t.id);

    // La fecha ATA que devuelve el listado de Raga se guarda acá.
    const atasRaga = new Map<string, string>();

    const [raga, sistema, co, fechasHistoricas, posHistorico] = await Promise.all([
      detectarTlcRaga(baseUrl, new Set(posTablero), avisos, atasRaga),
      cargarDatosSistema(db, posTablero),
      cargarCo(db, posTablero),
      cargarFechasHistoricas(db, idsSinFecha),
      cargarHistoricoFueraTablero(db, new Set(posTablero)),
    ]);

    const pos: PoSalida[] = posTablero
      .filter((clave) => {
        const marca = raga.get(clave);
        if (marca) return marca.aplica;
        return mapaPos.get(clave)?.aplica_tlc === true;
      })
      .map((clave) => {
        const ticket = mapaPos.get(clave) as TicketTablero;
        const datos = sistema.get(clave) || null;
        const marcaCo = co.get(clave) || null;
        const ragaTlc = raga.get(clave) || null;

        const numeroBl = ticket.numero_bl || datos?.numero_bl || '';
        const tieneBl = Boolean(numeroBl) || ticket.bl_cargado || datos?.bl_cargado === true;

        // En Dropship la PO queda lista cuando se notifica (factura emitida).
        const fechaLista = soloFecha(ticket.fecha_notificado)
          || soloFecha(fechasHistoricas.get(`${ticket.id}|notificado`));

        const tieneFactura = Boolean(fechaLista) || ESTADOS_FACTURA.includes(normalizarTexto(ticket.estado));
        const coFecha = marcaCo?.co_fecha || null;
        // ATA = fecha real de arribo. Se toma del expediente y, si no está, de
        // Raga Next (date_ata).
        const ata = soloFecha(ticket.eta_real) || atasRaga.get(clave) || null;
        const diasAtaCo = diferenciaDias(ata, coFecha);

        return {
          po: clave,
          tipo_modulo: 'Dropship',
          etapa: datos?.etapa || '',
          proveedor: datos?.proveedor || '',
          agente: datos?.agente || '',
          ruta: datos?.ruta || '',
          pais: datos?.pais || '',
          estado: ticket.estado,
          numero_bl: numeroBl,
          tiene_bl: tieneBl,
          tiene_factura: tieneFactura,
          tiene_documentos: tieneBl && tieneFactura,
          fecha_lista: fechaLista || null,
          ata,
          co_recibido: marcaCo?.co_recibido === true,
          co_fecha: coFecha,
          dias_co_lista: diferenciaDias(coFecha, fechaLista || null),
          dias_ata_co: diasAtaCo,
          ata_ok: diasAtaCo === null ? null : diasAtaCo >= DIAS_ANTES_ATA_CO,
          en_sistema: true,
          campo_tlc: ragaTlc?.campo || 'TLC (sistema)',
          origen_tlc: ragaTlc ? 'raga' : 'sistema',
        } as PoSalida;
      });

    pos.sort((a, b) => {
      const faltanA = a.tiene_documentos ? 1 : 0;
      const faltanB = b.tiene_documentos ? 1 : 0;
      if (faltanA !== faltanB) return faltanA - faltanB;
      return a.po.localeCompare(b.po);
    });

    // La sincronización solo escribe la ETA Real mientras el ticket está en el
    // tablero operativo; las POs ya notificadas se quedan sin ATA. Para esas se
    // consulta la PO puntual en Raga Next (date_ata).
    const faltanAta = Array.from(
      new Set([
        ...pos.filter((p) => !p.ata).map((p) => p.po),
        ...posHistorico.filter((p) => !p.ata).map((p) => p.po),
      ]),
    );
    if (faltanAta.length > 0) {
      const ataRaga = await cargarAtaRaga(baseUrl, faltanAta, avisos);
      if (ataRaga.size > 0) {
        [...pos, ...posHistorico].forEach((fila) => {
          if (fila.ata) return;
          const ata = ataRaga.get(normalizarPo(fila.po));
          if (!ata) return;
          fila.ata = ata;
          fila.dias_ata_co = diferenciaDias(ata, fila.co_fecha);
          fila.ata_ok = fila.dias_ata_co === null ? null : fila.dias_ata_co >= DIAS_ANTES_ATA_CO;
        });
      }
    }

    const desdeRaga = pos.filter((p) => p.origen_tlc === 'raga').length;
    avisos.push(
      desdeRaga > 0
        ? `Se revisaron ${pos.length} PO(s) del tablero de Dropship: ${desdeRaga} con el check de TLC validado en Raga Next y ${pos.length - desdeRaga} con la marca que ya tiene el sistema.`
        : 'Raga no devolvió el check para estas POs, así que se usó la marca de TLC que ya tiene el sistema.'
    );

    if (posHistorico.length > 0) {
      avisos.push(
        `El reporte conserva ${posHistorico.length} PO(s) que ya salieron del tablero y mantienen su CO registrado.`
      );
    }

    return json({
      ok: true,
      fuente: desdeRaga > 0 ? 'raga' : 'sistema',
      campo_tlc: pos.find((p) => p.origen_tlc === 'raga')?.campo_tlc || null,
      consultado_at: new Date().toISOString(),
      total: pos.length,
      sin_documentos: pos.filter((p) => !p.tiene_documentos).length,
      con_documentos: pos.filter((p) => p.tiene_documentos).length,
      co_recibidos: pos.filter((p) => p.co_recibido).length,
      con_fecha_lista: pos.filter((p) => Boolean(p.fecha_lista)).length,
      pos,
      total_historico: posHistorico.length,
      pos_historico: posHistorico,
      avisos,
    });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : 'Error inesperado al armar el Control TLC.';
    return json({ ok: false, error: mensaje }, 500);
  }
});

// ------------------------- tablero del sistema -------------------------

async function cargarTicketsTablero(
  db: ReturnType<typeof createClient>,
): Promise<TicketTablero[]> {
  const filas = await leerFilas(
    db,
    'expedientes',
    'id, po_tiquetera, tipo_modulo, estado_expediente, numero_bl, bl_cargado, aplica_tlc, fecha_notificado, fecha_liberacion, fecha_visto_listo, eta_real, updated_at',
    { columna: 'updated_at', ascending: false },
    (consulta) =>
      consulta
        .in('tipo_modulo', [MODULO_TABLERO])
        .in('estado_expediente', ESTADOS_TABLERO_DB),
  );

  const tickets: TicketTablero[] = [];
  const ahora = Date.now();
  filas.forEach((fila) => {
    const modulo = texto(fila.tipo_modulo).toLowerCase();
    if (modulo !== MODULO_TABLERO) return;

    const estadoNormalizado = normalizarTexto(texto(fila.estado_expediente));
    if (!ESTADOS_TABLERO.includes(estadoNormalizado)) return;

    // Igual que el tablero: los tickets en "Visto Listo" se dejan de ver a los 10 días.
    if (estadoNormalizado === 'visto listo') {
      const referencia = texto(fila.fecha_liberacion) || texto(fila.updated_at);
      const fecha = referencia ? new Date(referencia) : null;
      if (!fecha || Number.isNaN(fecha.getTime())) return;
      if (ahora - fecha.getTime() >= DIAS_VISIBLE_TERMINADO_MS) return;
    }

    const pos = dividirPos(texto(fila.po_tiquetera))
      .map((p) => p.trim())
      .filter((p) => /^[A-Za-z0-9-]{3,}$/.test(p));
    if (pos.length === 0) return;

    tickets.push({
      id: texto(fila.id),
      tipo_modulo: modulo,
      estado: texto(fila.estado_expediente),
      numero_bl: texto(fila.numero_bl),
      bl_cargado: fila.bl_cargado === true,
      aplica_tlc: fila.aplica_tlc === true,
      fecha_notificado: texto(fila.fecha_notificado),
      fecha_liberacion: texto(fila.fecha_liberacion),
      fecha_visto_listo: texto(fila.fecha_visto_listo),
      eta_real: texto(fila.eta_real),
      updated_at: texto(fila.updated_at),
      pos: Array.from(new Set(pos)),
    });
  });

  return tickets;
}

async function cargarFechasHistoricas(
  db: ReturnType<typeof createClient>,
  ids: string[],
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (ids.length === 0) return mapa;

  for (const bloque of partir(ids, 250)) {
    try {
      const { data, error } = await db
        .from('expedientes_tiempos_estados')
        .select('expediente_id, estado_nuevo, fecha_inicio')
        .in('expediente_id', bloque)
        .in('estado_nuevo', ['Notificado']);
      if (error) continue;
      ((data || []) as Array<Record<string, unknown>>).forEach((fila) => {
        const expId = texto(fila.expediente_id);
        const estado = normalizarTexto(texto(fila.estado_nuevo));
        const fecha = soloFecha(fila.fecha_inicio);
        if (!expId || !estado || !fecha) return;
        const clave = `${expId}|${estado}`;
        const actual = mapa.get(clave);
        if (!actual || fecha < actual) mapa.set(clave, fecha);
      });
    } catch (_e) {
      // Si no hay histórico, se usa la fecha que tenga el ticket.
    }
  }
  return mapa;
}

// ------------------------- TLC en Raga -------------------------

interface MarcaTlc {
  aplica: boolean;
  campo: string;
}

async function detectarTlcRaga(
  baseUrl: string,
  posTablero: Set<string>,
  avisos: string[],
  atas: Map<string, string>,
): Promise<Map<string, MarcaTlc>> {
  const encontradas = new Map<string, MarcaTlc>();
  let listadoDisponible = false;

  const variantes = [
    `${baseUrl}/api/purchase-orders?per_page=${POS_POR_PAGINA}&page=1`,
    `${baseUrl}/api/purchase-orders`,
    `${baseUrl}/api/purchase-orders?limit=${POS_POR_PAGINA}`,
  ];

  // Primera página: se prueba el endpoint habitual y, solo si falla, los respaldos.
  let primera: Record<string, any>[] = [];
  for (const url of variantes) {
    const res = await pedirRaga(url);
    if (!res.ok) {
      avisos.push(res.error || 'No se pudo listar las POs de Raga.');
      continue;
    }
    const lista = normalizarLista(res.payload);
    if (lista.length === 0) continue;
    primera = lista;
    break;
  }

  if (primera.length > 0) {
    listadoDisponible = true;
    guardarMarcas(primera, posTablero, encontradas, atas);

    // Las páginas restantes se piden todas juntas: una sola vuelta de red.
    if (primera.length >= POS_POR_PAGINA) {
      const paginas: number[] = [];
      for (let pagina = 2; pagina <= PAGINAS_LISTADO; pagina += 1) paginas.push(pagina);
      const respuestas = await Promise.all(
        paginas.map((pagina) =>
          pedirRaga(`${baseUrl}/api/purchase-orders?per_page=${POS_POR_PAGINA}&page=${pagina}`),
        ),
      );
      respuestas.forEach((res) => {
        if (!res.ok) return;
        guardarMarcas(normalizarLista(res.payload), posTablero, encontradas, atas);
      });
    }
  }

  if (!listadoDisponible) {
    avisos.push('Raga no entregó el listado de POs; el check de TLC se toma de la marca del sistema.');
  }

  return encontradas;
}

function guardarMarcas(
  lista: Record<string, any>[],
  posTablero: Set<string>,
  destino: Map<string, MarcaTlc>,
  atas: Map<string, string>,
): void {
  lista.forEach((obj) => {
    const numero = normalizarPo(numeroDePo(obj));
    if (!numero || !posTablero.has(numero)) return;

    // La fecha de arribo se captura aunque la PO no tenga el check de TLC.
    if (!atas.has(numero)) {
      const ata = ataDePo(obj);
      if (ata) atas.set(numero, ata);
    }

    const deteccion = detectarTlc(obj);
    if (!deteccion.existe && !deteccion.aplica) return;
    const previa = destino.get(numero);
    destino.set(numero, {
      aplica: Boolean(previa?.aplica) || deteccion.aplica,
      campo: deteccion.campo || previa?.campo || 'TLC',
    });
  });
}

function esVerdadero(valor: unknown): boolean {
  if (valor === true) return true;
  if (valor === false || valor === null || valor === undefined) return false;
  if (typeof valor === 'number') return valor > 0;
  const t = normalizarTexto(String(valor));
  if (!t) return false;
  return ['si', 'yes', 'y', 'true', '1', 'x', 'aplica', 'tlc', 'ok', 'on'].includes(t);
}

const CLAVES_TLC = ['tlc', 'tratado', 'libre comercio', 'librecomercio', 'free trade', 'freetrade', 'certificado de origen'];

function esClaveTlc(clave: string): boolean {
  const k = normalizarTexto(clave).replace(/[^a-z0-9 ]+/g, ' ').trim();
  if (!k) return false;
  return CLAVES_TLC.some((patron) => k.includes(patron));
}

interface DeteccionTlc {
  aplica: boolean;
  campo: string;
  existe: boolean;
}

function detectarTlc(po: Record<string, unknown>): DeteccionTlc {
  let campo = '';
  let aplica = false;
  let existe = false;

  const visitar = (valor: unknown, profundidad: number): void => {
    if (profundidad > 3 || valor === null || valor === undefined) return;
    if (Array.isArray(valor)) {
      valor.slice(0, 8).forEach((item) => visitar(item, profundidad + 1));
      return;
    }
    if (typeof valor !== 'object') return;
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      if (esClaveTlc(k) && (typeof v !== 'object' || v === null)) {
        existe = true;
        if (!campo) campo = k;
        if (!aplica && esVerdadero(v)) {
          aplica = true;
          campo = k;
        }
        continue;
      }
      visitar(v, profundidad + 1);
    }
  };

  visitar(po, 0);
  return { aplica, campo, existe };
}

function numeroDePo(po: Record<string, unknown>): string {
  const candidatos = [po.order_number, po.po_number, po.numero_orden, po.number, po.po];
  for (const candidato of candidatos) {
    const t = texto(candidato);
    if (t) return t;
  }
  return '';
}

function normalizarLista(payload: unknown): Record<string, any>[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload as Record<string, any>[];
  if (typeof payload !== 'object') return [];
  const obj = payload as Record<string, any>;
  for (const clave of ['data', 'purchase_orders', 'orders', 'results', 'items']) {
    if (Array.isArray(obj[clave])) return obj[clave] as Record<string, any>[];
  }
  if (obj.data && typeof obj.data === 'object') {
    const anidado = obj.data as Record<string, unknown>;
    for (const clave of ['data', 'purchase_orders', 'orders', 'results', 'items']) {
      if (Array.isArray(anidado[clave])) return anidado[clave] as Record<string, any>[];
    }
  }
  if (Object.keys(obj).length > 0) return [obj];
  return [];
}

function cabecerasRaga(): Record<string, string> | null {
  const token = (Deno.env.get('RAGA_API_TOKEN') || '').trim();
  if (!token) return null;
  return { Authorization: `Bearer ${token}`, Accept: 'application/json' };
}

async function pedirRaga(url: string): Promise<{ ok: boolean; payload?: unknown; error?: string }> {
  const cabeceras = cabecerasRaga();
  if (!cabeceras) return { ok: false, error: 'Falta configurar el token de Raga en el backend (RAGA_API_TOKEN).' };

  const controller = new AbortController();
  const temporizador = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const resp = await fetch(url, { method: 'GET', headers: cabeceras, signal: controller.signal });
    const cuerpo = await resp.text();
    if (!resp.ok) return { ok: false, error: `Raga respondió ${resp.status}.` };
    try {
      return { ok: true, payload: JSON.parse(cuerpo) };
    } catch (_e) {
      return { ok: false, error: 'Raga devolvió una respuesta no legible.' };
    }
  } catch (error) {
    const abortado = error instanceof Error && error.name === 'AbortError';
    return { ok: false, error: abortado ? 'Raga no respondió a tiempo.' : 'No se pudo consultar Raga.' };
  } finally {
    clearTimeout(temporizador);
  }
}

// ------------------------- fecha ATA en Raga -------------------------

// Nombres con los que Raga Next expone el arribo real (ATA).
const CLAVES_ATA = [
  'date_ata', 'ata', 'date_arrival', 'arrival_date', 'date_arribo',
  'arribo_real', 'fecha_ata', 'fecha_arribo', 'date_real_arrival',
];

// Devuelve la fecha de arribo real (ATA) que trae una PO de Raga, si existe.
// Nunca toma fechas estimadas (ETA, ETD, carga lista teórica).
function ataDePo(po: Record<string, any> | undefined): string {
  if (!po) return '';

  for (const clave of CLAVES_ATA) {
    const valor = po[clave];
    if (valor === null || valor === undefined || valor === '') continue;
    const fecha = soloFecha(valor);
    if (fecha) return fecha;
  }

  for (const [clave, valor] of Object.entries(po)) {
    const k = clave.toLowerCase();
    if (!/(^|_)ata($|_)|arrival|arribo/.test(k)) continue;
    if (/initial|theorical|theoretical|estimated|variable/.test(k)) continue;
    const fecha = soloFecha(valor);
    if (fecha) return fecha;
  }

  return '';
}

// Consulta la PO puntual en Raga para completar la fecha ATA cuando el
// expediente todavía no la tiene guardada.
async function cargarAtaRaga(
  baseUrl: string,
  pos: string[],
  avisos: string[],
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (pos.length === 0) return mapa;

  const objetivo = pos.slice(0, ATA_MAX_CONSULTAS);
  let conError = 0;

  for (const bloque of partir(objetivo, ATA_CONCURRENCIA)) {
    const respuestas = await Promise.all(
      bloque.map(async (po) => {
        const res = await pedirRaga(
          `${baseUrl}/api/purchase-orders?order_number=${encodeURIComponent(po)}`,
        );
        if (!res.ok) return { po, ata: '', error: true };
        const lista = normalizarLista(res.payload);
        const encontrada = lista.find((obj) => normalizarPo(numeroDePo(obj)) === po) || lista[0];
        return { po, ata: ataDePo(encontrada), error: false };
      }),
    );

    respuestas.forEach((res) => {
      if (res.error) {
        conError += 1;
        return;
      }
      if (res.ata) mapa.set(normalizarPo(res.po), res.ata);
    });
  }

  if (conError > 0) {
    avisos.push(
      `No se pudo consultar la fecha ATA en Raga para ${conError} PO(s). Esas filas quedan sin ATA hasta que el arribo esté registrado en Next.`,
    );
  }

  return mapa;
}

// ------------------------- datos del sistema -------------------------

interface DatosSistema {
  etapa: string;
  proveedor: string;
  agente: string;
  ruta: string;
  pais: string;
  numero_bl: string;
  bl_cargado: boolean;
}

async function cargarDatosSistema(
  db: ReturnType<typeof createClient>,
  posTablero: string[],
): Promise<Map<string, DatosSistema>> {
  const mapa = new Map<string, DatosSistema>();
  const buscadas = new Set(posTablero);

  const registrar = (clave: string, parcial: Partial<DatosSistema>) => {
    if (!buscadas.has(clave)) return;
    const actual = mapa.get(clave) || {
      etapa: '', proveedor: '', agente: '', ruta: '', pais: '',
      numero_bl: '', bl_cargado: false,
    };
    mapa.set(clave, {
      etapa: actual.etapa || parcial.etapa || '',
      proveedor: actual.proveedor || parcial.proveedor || '',
      agente: actual.agente || parcial.agente || '',
      ruta: actual.ruta || parcial.ruta || '',
      pais: actual.pais || parcial.pais || '',
      numero_bl: actual.numero_bl || parcial.numero_bl || '',
      bl_cargado: actual.bl_cargado || parcial.bl_cargado === true,
    });
  };

  const [filasCarga, filasFechas] = await Promise.all([
    leerPorBloquesPo(
      db,
      'agente_carga_pos',
      'po, etapa, proveedor, agente_carga, ruta_logistica, pais_destino',
      { columna: 'cargado_at', ascending: false },
      posTablero,
    ),
    leerPorBloquesPo(
      db,
      'control_fechas_pos',
      'po, etapa, proveedor',
      { columna: 'cargado_at', ascending: false },
      posTablero,
    ),
  ]);

  filasCarga.forEach((fila) => {
    const po = normalizarPo(texto(fila.po));
    if (!po) return;
    registrar(po, {
      etapa: texto(fila.etapa),
      proveedor: texto(fila.proveedor),
      agente: texto(fila.agente_carga),
      ruta: texto(fila.ruta_logistica),
      pais: texto(fila.pais_destino),
    });
  });

  filasFechas.forEach((fila) => {
    const po = normalizarPo(texto(fila.po));
    if (!po) return;
    registrar(po, {
      etapa: texto(fila.etapa),
      proveedor: texto(fila.proveedor),
    });
  });

  return mapa;
}

async function cargarCo(
  db: ReturnType<typeof createClient>,
  posTablero: string[],
): Promise<Map<string, { co_recibido: boolean; co_fecha: string | null }>> {
  const mapa = new Map<string, { co_recibido: boolean; co_fecha: string | null }>();
  const buscadas = new Set(posTablero);
  try {
    const filas = await leerPorBloquesPo(
      db,
      'control_tlc_co',
      'po, co_recibido, co_fecha',
      null,
      posTablero,
    );
    filas.forEach((fila) => {
      const po = normalizarPo(texto(fila.po));
      if (!po || !buscadas.has(po)) return;
      mapa.set(po, {
        co_recibido: fila.co_recibido === true,
        co_fecha: soloFecha(fila.co_fecha) || null,
      });
    });
  } catch (_e) {
    // Sin marcas de CO guardadas todavía.
  }
  return mapa;
}

// POs que ya salieron del tablero (por ejemplo pasados los 10 días en Visto
// Listo) pero que conservan su CO registrado. Solo alimentan el reporte; el
// control diario sigue mostrando únicamente lo que está en el tablero.
async function cargarHistoricoFueraTablero(
  db: ReturnType<typeof createClient>,
  posTablero: Set<string>,
): Promise<PoSalida[]> {
  let filas: Array<Record<string, unknown>> = [];
  try {
    const { data, error } = await db
      .from('control_tlc_co')
      .select('po, co_recibido, co_fecha')
      .limit(500);
    if (!error) filas = (data || []) as Array<Record<string, unknown>>;
  } catch (_e) {
    return [];
  }

  const fuera = new Map<string, { recibido: boolean; fecha: string | null }>();
  filas.forEach((fila) => {
    const po = normalizarPo(texto(fila.po));
    if (!po || posTablero.has(po)) return;
    fuera.set(po, {
      recibido: fila.co_recibido === true,
      fecha: soloFecha(fila.co_fecha) || null,
    });
  });

  if (fuera.size === 0) return [];
  const claves = Array.from(fuera.keys()).slice(0, 120);

  const [expedientes, datos] = await Promise.all([
    buscarExpedientesPorPo(db, claves),
    cargarDatosSistema(db, claves),
  ]);

  return claves.map((po) => {
    const marca = fuera.get(po) as { recibido: boolean; fecha: string | null };
    const exp = expedientes.get(po) || null;
    const det = datos.get(po) || null;
    const numeroBl = exp?.numero_bl || '';
    const fechaLista = exp?.fecha_notificado || null;
    const tieneBl = Boolean(numeroBl) || exp?.bl_cargado === true;
    const tieneFactura = Boolean(fechaLista);
    const ata = exp?.eta_real || null;
    const diasAtaCo = diferenciaDias(ata, marca.fecha);

    return {
      po,
      tipo_modulo: 'Dropship',
      etapa: det?.etapa || '',
      proveedor: det?.proveedor || '',
      agente: det?.agente || '',
      ruta: det?.ruta || '',
      pais: det?.pais || '',
      estado: exp?.estado || 'Fuera del tablero',
      numero_bl: numeroBl,
      tiene_bl: tieneBl,
      tiene_factura: tieneFactura,
      tiene_documentos: tieneBl && tieneFactura,
      fecha_lista: fechaLista,
      ata,
      co_recibido: marca.recibido,
      co_fecha: marca.fecha,
      dias_co_lista: diferenciaDias(marca.fecha, fechaLista),
      dias_ata_co: diasAtaCo,
      ata_ok: diasAtaCo === null ? null : diasAtaCo >= DIAS_ANTES_ATA_CO,
      en_sistema: Boolean(exp),
      campo_tlc: 'TLC (sistema)',
      origen_tlc: 'sistema',
      fuera_tablero: true,
    } as PoSalida;
  });
}

// Busca el expediente de una PO puntual, sin importar en qué estado quedó.
async function buscarExpedientesPorPo(
  db: ReturnType<typeof createClient>,
  claves: string[],
): Promise<
  Map<
    string,
    {
      estado: string;
      numero_bl: string;
      bl_cargado: boolean;
      fecha_notificado: string | null;
      eta_real: string | null;
    }
  >
> {
  const mapa = new Map<
    string,
    {
      estado: string;
      numero_bl: string;
      bl_cargado: boolean;
      fecha_notificado: string | null;
      eta_real: string | null;
    }
  >();

  const consultas = claves.map(async (po) => {
    try {
      const { data, error } = await db
        .from('expedientes')
        .select('estado_expediente, numero_bl, bl_cargado, fecha_notificado, eta_real, updated_at')
        .eq('tipo_modulo', MODULO_TABLERO)
        .ilike('po_tiquetera', `%${po}%`)
        .order('updated_at', { ascending: false, nullsFirst: false })
        .limit(1);
      if (error) return;
      const fila = (data || [])[0] as Record<string, unknown> | undefined;
      if (!fila) return;
      mapa.set(po, {
        estado: texto(fila.estado_expediente),
        numero_bl: texto(fila.numero_bl),
        bl_cargado: fila.bl_cargado === true,
        fecha_notificado: soloFecha(fila.fecha_notificado) || null,
        eta_real: soloFecha(fila.eta_real) || null,
      });
    } catch (_e) {
      // Si falla una PO, el resto del histórico se arma igual.
    }
  });

  await Promise.all(consultas);
  return mapa;
}

// ------------------------- utilidades -------------------------

async function leerPorBloquesPo(
  db: ReturnType<typeof createClient>,
  tabla: string,
  columnas: string,
  orden: { columna: string; ascending: boolean } | null,
  pos: string[],
): Promise<Array<Record<string, unknown>>> {
  if (pos.length === 0) return [];
  const bloques = partir(pos, BLOQUE_PO);
  const respuestas = await Promise.all(
    bloques.map((bloque) =>
      leerFilas(db, tabla, columnas, orden, (consulta) => consulta.in('po', bloque)),
    ),
  );
  const filas: Array<Record<string, unknown>> = [];
  respuestas.forEach((bloque) => filas.push(...bloque));
  return filas;
}

async function leerFilas(
  db: ReturnType<typeof createClient>,
  tabla: string,
  columnas: string,
  orden: { columna: string; ascending: boolean } | null,
  aplicar?: (consulta: any) => any,
): Promise<Array<Record<string, unknown>>> {
  const filas: Array<Record<string, unknown>> = [];
  for (let desde = 0; desde < MAX_FILAS; desde += FILAS_POR_PAGINA) {
    let consulta: any = db.from(tabla).select(columnas);
    if (aplicar) consulta = aplicar(consulta);
    if (orden) consulta = consulta.order(orden.columna, { ascending: orden.ascending, nullsFirst: false });
    const { data, error } = await consulta.range(desde, desde + FILAS_POR_PAGINA - 1);
    if (error) break;
    const pagina = (data || []) as unknown as Array<Record<string, unknown>>;
    filas.push(...pagina);
    if (pagina.length < FILAS_POR_PAGINA) break;
  }
  return filas;
}

function partir<T>(lista: T[], tamano: number): T[][] {
  const bloques: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) {
    bloques.push(lista.slice(i, i + tamano));
  }
  return bloques;
}

function dividirPos(valor: string): string[] {
  if (!valor) return [];
  return valor
    .split(/[/,;\n|]+/)
    .map((parte) => parte.trim())
    .filter(Boolean);
}

function normalizarPo(valor: string): string {
  return (valor || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizarTexto(valor: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function diferenciaDias(desde: string | null, hasta: string | null): number | null {
  const a = soloFecha(desde);
  const b = soloFecha(hasta);
  if (!a || !b) return null;
  const inicio = new Date(`${a}T00:00:00`);
  const fin = new Date(`${b}T00:00:00`);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime())) return null;
  return Math.round((inicio.getTime() - fin.getTime()) / (1000 * 60 * 60 * 24));
}

function soloFecha(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const t = typeof valor === 'string' ? valor.trim() : String(valor);
  if (!t) return '';
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  if (m) return m[1];
  const fecha = new Date(t);
  if (Number.isNaN(fecha.getTime())) return '';
  const yyyy = fecha.getFullYear();
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const dd = String(fecha.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  return '';
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
