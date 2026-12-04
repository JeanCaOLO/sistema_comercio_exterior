import { supabase } from './supabase';
import type { PasoTrazaRaga } from './ragaApi';

// ============================================================
// LOG DE LLAMADAS A RAGA
// Guarda, por cada petición real que la app hace a la API de
// Raga, cómo se hizo la llamada (método, URL, parámetros,
// cabeceras sin credenciales y cuerpo enviado) y qué respondió
// la API (código, cuerpo y duración).
// Solo los administradores pueden consultar el historial.
// ============================================================

export interface ContextoLogRaga {
  usuarioId?: string | null;
  usuarioEmail?: string | null;
  usuarioNombre?: string | null;
  modulo?: string;
  origen?: string;
  accion: string;
  apiEnv?: string | null;
  orderNumber?: string | null;
  solicitudId?: string | null;
  errorMensaje?: string | null;
}

export interface LogRaga {
  id: string;
  created_at: string;
  usuario_id: string | null;
  usuario_email: string | null;
  usuario_nombre: string | null;
  modulo: string | null;
  origen: string | null;
  accion: string;
  api_env: string | null;
  order_number: string | null;
  solicitud_id: string | null;
  etiqueta: string | null;
  metodo: string | null;
  url: string | null;
  parametros: Record<string, string> | null;
  cabeceras: Record<string, string> | null;
  cuerpo: unknown;
  status_http: number | null;
  respuesta: string | null;
  duracion_ms: number | null;
  ok: boolean;
  error_mensaje: string | null;
}

const MAX_RESPUESTA = 4000;

// Nombre visible de cada acción de la función raga-olo.
export const ACCIONES_LOG_RAGA: Record<string, string> = {
  'get-purchase-order': 'Consulta de PO',
  'update-etd-initial': 'Actualizar ETD Inicial',
  'update-kanban-status': 'Cambiar etapa',
  'update-purchase-order-fields': 'Actualizar campos',
  'diagnose-kanban': 'Diagnóstico de etapa',
  'bl-consulta-po': 'BL · Consulta de PO',
  'bl-actualizar-campo': 'BL · Actualizar campo',
  'sync-dropship-consulta': 'Sincronización · Consulta de PO',
  'sync-bandeja-consulta': 'Bandeja · Consulta de PO',
};

// Módulos del sistema que llaman a Raga.
export const MODULOS_LOG_RAGA: Record<string, string> = {
  etd: 'ETD Inicial',
  'carga-lista': 'Carga Lista',
  incoterm: 'Incoterm',
  etapa: 'Cambio de etapa',
  'po-fechas': 'Fechas de PO',
  'bl-contenedor': 'BL y Contenedor',
  'sync-dropship': 'Sincronización Dropship/ZF',
  'sync-bandeja': 'Sincronización de bandeja',
  raga: 'General',
};

export function etiquetaModulo(modulo: string | null | undefined): string {
  const clave = (modulo || '').trim().toLowerCase();
  return MODULOS_LOG_RAGA[clave] || 'General';
}

export function etiquetaAccion(accion: string): string {
  return ACCIONES_LOG_RAGA[accion] || accion;
}

function recortar(valor: unknown, max = MAX_RESPUESTA): string | null {
  if (valor === null || valor === undefined) return null;
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
  if (!texto) return null;
  return texto.slice(0, max);
}

function pasoOk(status: number | null): boolean {
  return typeof status === 'number' && status >= 200 && status < 300;
}

function filasDesdeTraza(traza: PasoTrazaRaga[], ctx: ContextoLogRaga): Record<string, unknown>[] {
  return traza.map((paso) => ({
    usuario_id: ctx.usuarioId || null,
    usuario_email: (ctx.usuarioEmail || '').trim().toLowerCase() || null,
    usuario_nombre: ctx.usuarioNombre || null,
    modulo: ctx.modulo || 'raga',
    origen: ctx.origen || null,
    accion: ctx.accion,
    api_env: ctx.apiEnv || null,
    order_number: paso.order_number || ctx.orderNumber || null,
    solicitud_id: ctx.solicitudId || null,
    etiqueta: paso.etiqueta || null,
    metodo: paso.metodo || null,
    url: paso.url || null,
    parametros: paso.parametros || null,
    cabeceras: paso.cabeceras || null,
    cuerpo: paso.cuerpo === undefined ? null : paso.cuerpo,
    status_http: paso.status ?? null,
    respuesta: recortar(paso.respuesta),
    duracion_ms: Number.isFinite(paso.duracion_ms) ? Math.round(paso.duracion_ms) : null,
    ok: pasoOk(paso.status),
    error_mensaje: pasoOk(paso.status) ? null : recortar(paso.respuesta, 600),
  }));
}

// Guarda la traza devuelta por la función. Nunca lanza: el log no debe
// romper la operación principal del usuario.
export async function registrarTrazaRaga(
  traza: PasoTrazaRaga[] | undefined,
  ctx: ContextoLogRaga
): Promise<void> {
  try {
    // Si el módulo no tiene el perfil a mano, se completa con la sesión actual.
    const usuario = await usuarioActualLogRaga();
    const contexto: ContextoLogRaga = {
      ...ctx,
      usuarioId: ctx.usuarioId ?? usuario.id,
      usuarioEmail: ctx.usuarioEmail || usuario.email,
      usuarioNombre: ctx.usuarioNombre || usuario.nombre,
    };

    const pasos = traza || [];
    if (pasos.length === 0) {
      if (!ctx.errorMensaje) return;
      // La función falló antes de llegar a Raga (por ejemplo, sin sesión o sin token):
      // se registra igual para no perder el rastro del intento.
      await supabase.from('raga_api_logs').insert([{
        usuario_id: contexto.usuarioId || null,
        usuario_email: (contexto.usuarioEmail || '').trim().toLowerCase() || null,
        usuario_nombre: contexto.usuarioNombre || null,
        modulo: contexto.modulo || 'raga',
        origen: contexto.origen || null,
        accion: contexto.accion,
        api_env: contexto.apiEnv || null,
        order_number: contexto.orderNumber || null,
        solicitud_id: contexto.solicitudId || null,
        etiqueta: 'Función del backend (sin llamada HTTP a Raga)',
        metodo: 'POST',
        url: 'edge-function',
        status_http: null,
        respuesta: recortar(contexto.errorMensaje, 600),
        ok: false,
        error_mensaje: recortar(contexto.errorMensaje, 600),
      }]);
      return;
    }

    const { error } = await supabase.from('raga_api_logs').insert(filasDesdeTraza(pasos, contexto));
    if (error) {
      console.warn('[Logs Raga] No se pudo guardar el registro:', error.message);
    }
  } catch (err) {
    console.warn('[Logs Raga] Error inesperado al guardar el registro:', err);
  }
}

export interface FiltrosLogsRaga {
  limite?: number;
  accion?: string;
  soloErrores?: boolean;
  orderNumber?: string;
  origen?: string;
  apiEnv?: string;
  modulo?: string;
}

// Historial de llamadas. La seguridad la aplica la base: solo un administrador
// puede leer estas filas.
export async function listarLogsRaga(filtros?: FiltrosLogsRaga): Promise<LogRaga[]> {
  const limite = filtros?.limite && filtros.limite > 0 ? Math.min(filtros.limite, 500) : 200;

  let consulta = supabase
    .from('raga_api_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limite);

  if (filtros?.accion) consulta = consulta.eq('accion', filtros.accion);
  if (filtros?.soloErrores) consulta = consulta.eq('ok', false);
  if (filtros?.origen) consulta = consulta.eq('origen', filtros.origen);
  if (filtros?.apiEnv) consulta = consulta.eq('api_env', filtros.apiEnv);
  if (filtros?.modulo) consulta = consulta.eq('modulo', filtros.modulo);
  if (filtros?.orderNumber && filtros.orderNumber.trim()) {
    consulta = consulta.ilike('order_number', `%${filtros.orderNumber.trim()}%`);
  }

  const { data, error } = await consulta;
  if (error) throw error;
  return (data || []) as LogRaga[];
}

// ─────────────────────────────────────────────────────────────
// USUARIO ACTUAL
// Los módulos que llaman a Raga no siempre tienen a mano el perfil;
// se resuelve una sola vez por sesión y se usa solo para completar el log.
// ─────────────────────────────────────────────────────────────

interface UsuarioLogRaga {
  id: string | null;
  email: string | null;
  nombre: string | null;
}

let usuarioActualCache: Promise<UsuarioLogRaga> | null = null;

export function usuarioActualLogRaga(): Promise<UsuarioLogRaga> {
  if (!usuarioActualCache) {
    usuarioActualCache = (async (): Promise<UsuarioLogRaga> => {
      try {
        const { data } = await supabase.auth.getSession();
        const user = data.session?.user;
        if (!user) return { id: null, email: null, nombre: null };
        const email = (user.email || '').trim().toLowerCase() || null;
        let nombre: string | null = null;
        if (email) {
          const { data: perfil } = await supabase
            .from('usuarios')
            .select('nombre')
            .eq('email', email)
            .maybeSingle();
          nombre = (perfil?.nombre as string | undefined) || null;
        }
        return { id: user.id, email, nombre };
      } catch (_e) {
        return { id: null, email: null, nombre: null };
      }
    })();
  }
  return usuarioActualCache;
}

// Si la sesión cambia, se vuelve a resolver el usuario en la próxima llamada.
try {
  supabase.auth.onAuthStateChange(() => {
    usuarioActualCache = null;
  });
} catch (_e) {
  // Sin listener, el log usa el usuario resuelto en la primera llamada.
}