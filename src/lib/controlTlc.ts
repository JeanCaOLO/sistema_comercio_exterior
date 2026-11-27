import { supabase } from './supabase';

// ============================================================
// CONTROL TLC
// Lista las POs que aplican TLC (check marcado en Raga Next) y
// las divide entre las que ya tienen factura y BL y las que no.
// Además guarda el check y la fecha de recepción del CO por PO.
// ============================================================

export const EMAIL_ALERTA_TLC = 'mpaniagua@ologistics.com';
export const DIAS_ENTRE_ALERTAS_TLC = 3;
export const TIPO_NOTIFICACION_TLC = 'tlc_documentos_faltantes';
export const VISTA_CONTROL_TLC = 'control-tlc';

export interface PoTlc {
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
  /** Fecha real de arribo (ATA) registrada en el expediente. */
  ata?: string | null;
  co_recibido: boolean;
  co_fecha: string | null;
  dias_co_lista: number | null;
  /** Días entre el CO y el ATA (positivo = CO llegó antes del arribo). */
  dias_ata_co?: number | null;
  /** true cuando el CO llegó al menos 7 días antes del ATA. */
  ata_ok?: boolean | null;
  en_sistema: boolean;
  campo_tlc: string;
  origen_tlc: string;
  /** La PO ya no está en el tablero: se conserva solo en el reporte. */
  fuera_tablero?: boolean;
}

export interface RespuestaControlTlc {
  ok: boolean;
  error?: string;
  fuente?: 'raga' | 'sistema' | string;
  campo_tlc?: string | null;
  consultado_at?: string;
  total?: number;
  sin_documentos?: number;
  con_documentos?: number;
  co_recibidos?: number;
  con_fecha_lista?: number;
  pos?: PoTlc[];
  total_historico?: number;
  pos_historico?: PoTlc[];
  avisos?: string[];
}

// Mensaje real que devolvió la función, incluso con código HTTP de error.
async function mensajeDeErrorFuncion(error: unknown): Promise<string> {
  const contexto = (error as { context?: unknown } | null)?.context;
  if (contexto && typeof contexto === 'object' && typeof (contexto as Response).text === 'function') {
    try {
      const texto = await (contexto as Response).clone().text();
      const limpio = (texto || '').trim();
      if (limpio) {
        try {
          const cuerpo = JSON.parse(limpio) as Record<string, any>;
          const mensaje = String(
            cuerpo?.error || cuerpo?.message || cuerpo?.meta?.message || cuerpo?.meta?.detail || ''
          ).trim();
          if (mensaje) return mensaje;
        } catch (_e) {
          return limpio.slice(0, 300);
        }
        return limpio.slice(0, 300);
      }
    } catch (_e) {
      // Se usa el mensaje genérico de abajo.
    }
  }
  const mensaje = error instanceof Error ? error.message : '';
  if (mensaje && !/non-2xx status code/i.test(mensaje)) return mensaje;
  return 'No se pudo consultar el Control TLC.';
}

// La última consulta se guarda en el navegador para que al volver a abrir el
// módulo no haya que esperar a Raga otra vez. Pasada la vigencia se muestra
// lo guardado y se refresca por detrás.
export const VIGENCIA_CACHE_TLC_MS = 5 * 60 * 1000;
const CACHE_TLC = 'control-tlc-v1';
const CLAVE_CACHE_TLC = 'https://control-tlc.local/ultima-consulta.json';

async function leerCacheTlc(): Promise<{ datos: RespuestaControlTlc; guardado: number } | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(CACHE_TLC);
    const respuesta = await cache.match(CLAVE_CACHE_TLC);
    if (!respuesta) return null;
    const payload = (await respuesta.json()) as { guardado?: number; datos?: RespuestaControlTlc };
    if (!payload?.datos || payload.datos.ok !== true) return null;
    return { datos: payload.datos, guardado: Number(payload.guardado) || 0 };
  } catch (_e) {
    return null;
  }
}

async function guardarCacheTlc(datos: RespuestaControlTlc): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_TLC);
    const cuerpo = JSON.stringify({ guardado: Date.now(), datos });
    await cache.put(
      CLAVE_CACHE_TLC,
      new Response(cuerpo, { headers: { 'Content-Type': 'application/json' } }),
    );
  } catch (_e) {
    // Si el navegador no permite guardar, la carga sigue funcionando normal.
  }
}

// Devuelve lo último guardado en el navegador, si existe.
export async function leerControlTlcGuardado(): Promise<
  { datos: RespuestaControlTlc; vencido: boolean } | null
> {
  const guardado = await leerCacheTlc();
  if (!guardado) return null;
  return {
    datos: guardado.datos,
    vencido: Date.now() - guardado.guardado > VIGENCIA_CACHE_TLC_MS,
  };
}

// Trae el listado completo del módulo.
export async function cargarControlTlc(): Promise<RespuestaControlTlc> {
  try {
    const { data, error } = await supabase.functions.invoke('control-tlc', {
      body: { action: 'listar' },
    });
    if (error) return { ok: false, error: await mensajeDeErrorFuncion(error) };
    if (!data) return { ok: false, error: 'La consulta devolvió una respuesta vacía.' };
    if (data.ok === false) return { ok: false, error: data.error || 'No se pudo armar el Control TLC.' };
    const respuesta = data as RespuestaControlTlc;
    await guardarCacheTlc(respuesta);
    return respuesta;
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : 'Error inesperado al consultar el Control TLC.';
    return { ok: false, error: mensaje };
  }
}

// Guarda el check del CO y su fecha de recepción para una PO.
export async function guardarCoPo(params: {
  po: string;
  recibido: boolean;
  fecha: string | null;
  usuarioEmail: string;
  usuarioNombre: string;
}): Promise<{ ok: boolean; error?: string }> {
  const po = (params.po || '').trim();
  if (!po) return { ok: false, error: 'La PO es obligatoria.' };

  try {
    const { error } = await supabase
      .from('control_tlc_co')
      .upsert(
        {
          po,
          co_recibido: params.recibido,
          co_fecha: params.recibido ? (params.fecha || null) : null,
          marcado_por: params.usuarioEmail || null,
          marcado_por_nombre: params.usuarioNombre || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'po' }
      );

    if (error) return { ok: false, error: `No se pudo guardar el CO: ${error.message}` };
    return { ok: true };
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : 'Error inesperado al guardar el CO.';
    return { ok: false, error: mensaje };
  }
}

interface ResultadoAlertaTlc {
  avisada: boolean;
  cantidad: number;
  motivo?: string;
  error?: string;
}

// Aviso cada 3 días, únicamente a mpaniagua, por las POs con TLC que
// siguen sin factura o sin BL cargado.
export async function avisarPosTlcSinDocumentos(
  usuarioEmail: string
): Promise<ResultadoAlertaTlc> {
  const correo = (usuarioEmail || '').trim().toLowerCase();
  if (correo !== EMAIL_ALERTA_TLC) {
    return { avisada: false, cantidad: 0, motivo: 'no-corresponde' };
  }

  try {
    const { data: usuario } = await supabase
      .from('usuarios')
      .select('id')
      .eq('email', EMAIL_ALERTA_TLC)
      .maybeSingle();

    const usuarioId = (usuario as { id?: string } | null)?.id;
    if (!usuarioId) return { avisada: false, cantidad: 0, motivo: 'sin-usuario' };

    // Si ya se avisó dentro de los últimos 3 días, no se repite.
    const desde = new Date(Date.now() - DIAS_ENTRE_ALERTAS_TLC * 24 * 60 * 60 * 1000).toISOString();
    const { data: previas } = await supabase
      .from('notificaciones')
      .select('id')
      .eq('usuario_id', usuarioId)
      .eq('tipo', TIPO_NOTIFICACION_TLC)
      .gte('created_at', desde)
      .limit(1);

    if (previas && previas.length > 0) {
      return { avisada: false, cantidad: 0, motivo: 'reciente' };
    }

    const resultado = await cargarControlTlc();
    if (!resultado.ok) {
      return { avisada: false, cantidad: 0, motivo: 'sin-datos', error: resultado.error };
    }

    const pendientes = (resultado.pos || []).filter((p) => !p.tiene_documentos);
    if (pendientes.length === 0) {
      return { avisada: false, cantidad: 0, motivo: 'sin-pendientes' };
    }

    const muestra = pendientes.slice(0, 10).map((p) => p.po).join(', ');
    const restantes = pendientes.length > 10 ? ` y ${pendientes.length - 10} más` : '';
    const mensaje =
      `Control TLC: ${pendientes.length} PO(s) con TLC siguen sin factura o sin BL cargado. ` +
      `Revisar: ${muestra}${restantes}.`;

    const { error } = await supabase.from('notificaciones').insert([
      {
        usuario_id: usuarioId,
        mensaje,
        tipo: TIPO_NOTIFICACION_TLC,
        expediente_id: null,
        po_tiquetera: null,
        usuario_genero: 'Sistema',
        icono: 'ri-shield-check-line',
        leida: false,
      },
    ]);

    if (error) return { avisada: false, cantidad: pendientes.length, error: error.message };
    return { avisada: true, cantidad: pendientes.length };
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : 'Error inesperado al generar el aviso de TLC.';
    return { avisada: false, cantidad: 0, error: mensaje };
  }
}