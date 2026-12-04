import { supabase } from './supabase';

// ============================================================
// CONFIGURACIÓN DE NOTIFICACIONES EMERGENTES (TOASTS) POR USUARIO
// Se guarda en configuracion_sistema con la clave indicada, para que un
// administrador pueda activar o desactivar los avisos flotantes de cada
// persona desde Configuración. La campanita NO se ve afectada: el historial
// de notificaciones siempre llega completo.
// ============================================================

export interface ConfigToastUsuario {
  /** Recibe avisos emergentes (toasts). */
  habilitadas: boolean;
  /** Cuando está activo, solo recibe los avisos del módulo Control TLC. */
  soloTlc: boolean;
}

export type ConfigToasts = Record<string, ConfigToastUsuario>;

const CLAVE_CONFIG = 'notificaciones_toast_config';

// Evento que avisa a la aplicación de que la configuración cambió,
// para que los avisos se apliquen sin recargar la página.
export const EVENTO_CONFIG_TOAST = 'configToastActualizada';

// Tipo de notificación generado por el Control TLC.
export const TIPO_TLC = 'tlc_documentos_faltantes';

let cache: ConfigToasts = {};
let yaCargado = false;
let promesaCarga: Promise<ConfigToasts> | null = null;

export function normalizarEmailToast(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function esTipoTlc(tipo?: string | null): boolean {
  return (tipo || '') === TIPO_TLC;
}

// El valor de configuracion_sistema es texto; se tolera tanto el JSON
// serializado como un objeto ya parseado.
export function parsearConfigToasts(valor: unknown): ConfigToasts {
  let objeto: unknown = valor;

  if (typeof valor === 'string') {
    const texto = valor.trim();
    if (!texto) return {};
    try {
      objeto = JSON.parse(texto);
    } catch {
      return {};
    }
  }

  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) return {};

  const resultado: ConfigToasts = {};
  Object.entries(objeto as Record<string, unknown>).forEach(([email, entrada]) => {
    const clave = normalizarEmailToast(email);
    if (!clave || !entrada || typeof entrada !== 'object') return;
    const valorEntrada = entrada as Record<string, unknown>;
    const habilitadas = valorEntrada.habilitadas !== false;
    const soloTlc = habilitadas && valorEntrada.soloTlc === true;
    resultado[clave] = { habilitadas, soloTlc };
  });

  return resultado;
}

// Devuelve la configuración en memoria sin consultar la base de datos.
// Se usa en la ruta crítica de los avisos para no bloquear la interfaz.
export function obtenerConfigToasts(): ConfigToasts {
  return cache;
}

export async function cargarConfigToasts(forzar = false): Promise<ConfigToasts> {
  if (!forzar && yaCargado) return cache;
  if (promesaCarga) return promesaCarga;

  promesaCarga = (async () => {
    try {
      const { data, error } = await supabase
        .from('configuracion_sistema')
        .select('valor')
        .eq('clave', CLAVE_CONFIG)
        .maybeSingle();

      if (error) throw error;

      cache = parsearConfigToasts(data?.valor);
      yaCargado = true;
      return cache;
    } catch (err) {
      console.warn(
        '[Notificaciones] No se pudo cargar la configuración de avisos emergentes, se usan las reglas del sistema.',
        err
      );
      return cache;
    } finally {
      promesaCarga = null;
    }
  })();

  return promesaCarga;
}

export async function guardarConfigToasts(config: ConfigToasts): Promise<void> {
  const valor = JSON.stringify(config);

  const { data: existente, error: errorSelect } = await supabase
    .from('configuracion_sistema')
    .select('id')
    .eq('clave', CLAVE_CONFIG)
    .maybeSingle();

  if (errorSelect) throw errorSelect;

  if (existente) {
    const { error } = await supabase
      .from('configuracion_sistema')
      .update({ valor, updated_at: new Date().toISOString() })
      .eq('clave', CLAVE_CONFIG);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from('configuracion_sistema')
      .insert([{
        clave: CLAVE_CONFIG,
        valor,
        descripcion: 'Preferencias de notificaciones emergentes (toasts) por usuario',
      }]);
    if (error) throw error;
  }

  cache = { ...config };
  yaCargado = true;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_CONFIG_TOAST));
  }
}