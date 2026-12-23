import {
  clasificarOrigen,
  TRANSITO_POR_REGION,
  type RegionOrigen,
} from './proyeccionCarga';

// ============================================================
// DÍAS DE TRÁNSITO SEGÚN PUERTO DE EMBARQUE
// Reutiliza exactamente la misma clasificación de regiones y los
// mismos días que ya usa Proyección de Carga:
//   Asia 65 · Miami 15 · Colombia 15 · Brasil 25 · Europa 30
// Se usa para saber si el tramo ATD → ETA Variable se pasó o no
// del tránsito esperado: lo que excede ese número es desviación.
// ============================================================

export interface TransitoEsperado {
  /** Región de origen detectada (Asia, Miami, Colombia, Brasil, Europa). */
  region: RegionOrigen;
  /** Días de tránsito esperados para esa región. */
  dias: number;
  /** De dónde salió la región: puerto de embarque o ruta logística. */
  origen: 'puerto' | 'ruta';
  /** Texto que se usó para clasificar (para mostrar en la tabla). */
  referencia: string;
}

/**
 * Días de tránsito esperados para una PO según su puerto de embarque.
 * Si el puerto no se reconoce, intenta con la ruta logística.
 * Devuelve null cuando no hay forma de saber la región.
 */
export function transitoEsperado(
  puertoEmbarque: string | null | undefined,
  rutaLogistica?: string | null
): TransitoEsperado | null {
  const puerto = String(puertoEmbarque ?? '').trim();
  if (puerto) {
    const region = clasificarOrigen(puerto);
    if (region !== 'Otros') {
      return { region, dias: TRANSITO_POR_REGION[region], origen: 'puerto', referencia: puerto };
    }
  }

  const ruta = String(rutaLogistica ?? '').trim();
  if (ruta) {
    const region = clasificarOrigen(ruta);
    if (region !== 'Otros') {
      return { region, dias: TRANSITO_POR_REGION[region], origen: 'ruta', referencia: ruta };
    }
  }

  // El puerto existe pero no está en la lista conocida: se aplican los días
  // de "Otros" (30), igual que en Proyección de Carga.
  if (puerto) {
    return {
      region: 'Otros',
      dias: TRANSITO_POR_REGION.Otros,
      origen: 'puerto',
      referencia: puerto,
    };
  }

  return null;
}

/** Etiqueta corta de los días de tránsito: "Asia · 65 d". */
export function etiquetaTransito(transito: TransitoEsperado | null): string {
  if (!transito) return 'Sin puerto de embarque';
  return `${transito.region} · ${transito.dias} d`;
}