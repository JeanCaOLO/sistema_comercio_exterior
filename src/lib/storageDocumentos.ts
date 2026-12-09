// Subida de documentos al bucket de Storage, optimizada para el comportamiento
// real de este proyecto.
//
// Diagnóstico medido en producción:
//   - El archivo SÍ se escribe en el bucket en menos de 1 segundo.
//   - Pero la respuesta HTTP de la subida nunca regresa: el gateway la corta a
//     los 60 s con una página HTML de 504.
//
// Por eso se lanza la subida y, en paralelo, se consulta la URL pública del
// archivo; en cuanto aparece, la carga se da por buena y se aborta la petición
// que quedó colgada para liberar la conexión del navegador.
//
// PROBLEMA REAL DETECTADO (carga de varios documentos):
// El navegador solo permite ~6 conexiones simultáneas por dominio, y las
// funciones de Raga, la base de datos y Storage viven todas en
// <proyecto>.supabase.co. Al subir 3, 4 o más archivos en paralelo, las
// peticiones que quedan colgadas ocupan todos los canales disponibles, así que
// las consultas de verificación (y las siguientes subidas) ya no pueden salir.
// El resultado era el mensaje "no se pudo confirmar la subida" aunque algunos
// archivos sí habían llegado al bucket.
//
// Solución: subir de a un archivo por vez, verificar con tiempo límite corto y
// reintentar automáticamente con una ruta nueva si algo falla.

import { supabase } from '@/lib/supabase';

export const BUCKET_DOCUMENTOS = 'expedientes-documentos';

const SUPABASE_URL = import.meta.env.VITE_PUBLIC_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string;

/** Cada cuánto se consulta si el archivo ya apareció. */
const MS_ENTRE_CONSULTAS = 400;
/** Tiempo máximo por intento esperando a que el archivo aparezca. */
const MS_ESPERA_POR_INTENTO = 20000;
/** Tiempo máximo de cada consulta de verificación (HEAD / listado). */
const MS_TIMEOUT_VERIFICACION = 5000;
/** Intentos totales por archivo antes de darse por vencido. */
const INTENTOS = 3;

/** Limpia el nombre del archivo para que sea seguro en Storage. */
export const sanitizarNombreArchivo = (name: string): string => {
  const dotIndex = name.lastIndexOf('.');
  const base = dotIndex > 0 ? name.substring(0, dotIndex) : name;
  const ext = dotIndex > 0 ? name.substring(dotIndex).toLowerCase() : '';
  const limpio = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return `${limpio || 'documento'}${ext}`;
};

const nuevoId = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* navegadores sin randomUUID */
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const esperar = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Ejecuta una promesa con tiempo límite; si vence, resuelve con el valor de respaldo. */
const conTiempoLimite = async <T,>(promesa: Promise<T>, ms: number, respaldo: T): Promise<T> => {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<T>((resolve) => {
    temporizador = setTimeout(() => resolve(respaldo), ms);
  });
  try {
    return await Promise.race([promesa, limite]);
  } catch {
    return respaldo;
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
};

/** Consulta la URL pública (HEAD). Única fuente fiable cuando el bucket es público. */
const archivoExiste = async (url: string): Promise<boolean> => {
  const consulta = (async () => {
    try {
      const respuesta = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      return respuesta.ok;
    } catch {
      return false;
    }
  })();
  return conTiempoLimite(consulta, MS_TIMEOUT_VERIFICACION, false);
};

/** Comprobación alternativa por listado, por si el HEAD público no responde bien. */
const estaEnListado = async (ruta: string): Promise<boolean> => {
  const corte = ruta.lastIndexOf('/');
  if (corte < 0) return false;
  const carpeta = ruta.substring(0, corte);
  const nombre = ruta.substring(corte + 1);

  const consulta = (async () => {
    try {
      const { data } = await supabase.storage.from(BUCKET_DOCUMENTOS).list(carpeta, {
        limit: 100,
        search: nombre,
      });
      return (data || []).some((item) => item.name === nombre);
    } catch {
      return false;
    }
  })();

  return conTiempoLimite(consulta, MS_TIMEOUT_VERIFICACION, false);
};

/** Una verificación doble y barata: primero HEAD, luego listado. */
const confirmarArchivo = async (urlPublica: string, ruta: string): Promise<boolean> => {
  if (await archivoExiste(urlPublica)) return true;
  return estaEnListado(ruta);
};

const leerToken = async (): Promise<string> => {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || SUPABASE_ANON_KEY;
  } catch {
    return SUPABASE_ANON_KEY;
  }
};

interface ResultadoPeticion {
  ok: boolean;
  mensaje: string;
}

/** Dispara la subida real. Puede quedarse colgada: se cancela con el signal. */
const enviarArchivo = async (
  ruta: string,
  file: File,
  signal: AbortSignal
): Promise<ResultadoPeticion> => {
  const token = await leerToken();
  const rutaCodificada = ruta
    .split('/')
    .map((parte) => encodeURIComponent(parte))
    .join('/');

  const respuesta = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET_DOCUMENTOS}/${rutaCodificada}`,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': file.type || 'application/octet-stream',
        'cache-control': 'max-age=3600',
        'x-upsert': 'false',
      },
      body: file,
      signal,
    }
  );

  if (respuesta.ok) return { ok: true, mensaje: '' };

  let mensaje = '';
  try {
    mensaje = (await respuesta.text()).substring(0, 300);
  } catch {
    mensaje = `HTTP ${respuesta.status}`;
  }
  return { ok: false, mensaje, status: respuesta.status } as ResultadoPeticion & { status: number };
};

export interface OpcionesSubida {
  /** Carpeta destino dentro del bucket (por defecto "caa"). */
  carpeta?: string;
}

const construirRuta = (carpeta: string, file: File): string =>
  `${carpeta}/${nuevoId()}/${Date.now()}_${sanitizarNombreArchivo(file.name)}`;

/** Un intento completo de subida: lanza la petición y verifica que el archivo exista. */
const intentarSubida = async (ruta: string, file: File): Promise<string> => {
  const { data: urlData } = supabase.storage.from(BUCKET_DOCUMENTOS).getPublicUrl(ruta);
  const urlPublica = urlData?.publicUrl || '';
  if (!urlPublica) {
    throw new Error(`No se pudo preparar la subida de "${file.name}".`);
  }

  const control = new AbortController();
  let peticionTerminada = false;
  let mensajeError = '';
  let peticionExitosa = false;

  enviarArchivo(ruta, file, control.signal)
    .then((resultado) => {
      peticionExitosa = resultado.ok;
      mensajeError = resultado.ok ? '' : resultado.mensaje;
    })
    .catch((error: unknown) => {
      const texto = error instanceof Error ? error.message : String(error);
      if (!texto.toLowerCase().includes('abort')) mensajeError = texto;
    })
    .finally(() => {
      peticionTerminada = true;
    });

  const inicio = Date.now();
  let verificado = false;

  while (Date.now() - inicio < MS_ESPERA_POR_INTENTO) {
    // Verificamos siempre: es más fiable que la respuesta de la propia subida.
    if (await confirmarArchivo(urlPublica, ruta)) {
      verificado = true;
      break;
    }

    if (peticionExitosa) {
      // La subida respondió bien: damos un instante para que se propague.
      await esperar(MS_ENTRE_CONSULTAS);
      verificado = true;
      break;
    }

    if (peticionTerminada && mensajeError) break;

    await esperar(MS_ENTRE_CONSULTAS);
  }

  // Liberamos el canal del navegador pase lo que pase.
  control.abort();

  if (verificado) return urlPublica;

  // Última comprobación antes de rendir el intento.
  if (await confirmarArchivo(urlPublica, ruta)) return urlPublica;

  if (mensajeError.toLowerCase().includes('bucket')) {
    throw new Error(
      'El almacenamiento de documentos no está configurado (bucket "expedientes-documentos").'
    );
  }

  const detalle = limpiarMensaje(mensajeError);
  if (detalle) {
    const error = new Error(detalle);
    (error as Error & { detalleReal?: string }).detalleReal = detalle;
    throw error;
  }

  throw new Error('sin-confirmacion');
};

/**
 * Sube un archivo y devuelve su URL pública.
 * Reintenta automáticamente con una ruta nueva si el primer intento no se confirma.
 */
export async function subirDocumento(
  file: File,
  opciones: OpcionesSubida = {}
): Promise<string> {
  const carpeta = (opciones.carpeta || 'caa').replace(/^\/+|\/+$/g, '');
  let ultimoDetalle = '';

  for (let intento = 1; intento <= INTENTOS; intento += 1) {
    const ruta = construirRuta(carpeta, file);
    try {
      return await intentarSubida(ruta, file);
    } catch (error: unknown) {
      const texto = error instanceof Error ? error.message : String(error);

      // Errores definitivos: no tiene sentido reintentar.
      if (texto.toLowerCase().includes('bucket') || texto.includes('no está configurado')) {
        throw error instanceof Error ? error : new Error(texto);
      }
      if (texto.toLowerCase().includes('demasiado grande') || texto.toLowerCase().includes('too large')) {
        throw new Error(`"${file.name}" excede el tamaño máximo permitido por el almacenamiento.`);
      }

      ultimoDetalle = texto === 'sin-confirmacion' ? '' : texto.slice(0, 200);

      // Pequeña pausa antes de reintentar, para que el servicio se recupere.
      if (intento < INTENTOS) await esperar(1200 * intento);
    }
  }

  if (ultimoDetalle) {
    throw new Error(`Error subiendo "${file.name}": ${ultimoDetalle}`);
  }

  throw new Error(
    `No se pudo completar la subida de "${file.name}". El servicio de archivos está respondiendo lento; ` +
      `espera unos segundos y vuelve a intentar.`
  );
}

/**
 * Sube varios archivos y devuelve las URLs en el mismo orden.
 * Se hace de a uno: en paralelo se saturan las conexiones del navegador y
 * algunas subidas nunca llegan a salir (era la causa del error de confirmación).
 */
export async function subirDocumentos(
  files: File[],
  opciones: OpcionesSubida = {}
): Promise<string[]> {
  const urls: string[] = [];
  for (const file of files) {
    // eslint-disable-next-line no-await-in-loop
    urls.push(await subirDocumento(file, opciones));
  }
  return urls;
}

const esErrorDeServicio = (mensaje: string): boolean => {
  const m = (mensaje || '').toLowerCase();
  return (
    m.includes('unexpected token') ||
    m.includes('<html') ||
    m.includes('gateway') ||
    m.includes('timeout') ||
    m.includes('timed out') ||
    m.includes('failed to fetch') ||
    m.includes('network') ||
    m.includes('504') ||
    m.includes('503') ||
    m.includes('502')
  );
};

const limpiarMensaje = (mensaje: string): string => {
  const texto = (mensaje || '').trim();
  if (!texto || esErrorDeServicio(texto)) return '';
  return texto.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 200);
};