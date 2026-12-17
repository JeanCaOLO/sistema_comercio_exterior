import { parsearArchivoExcel } from './agenteCarga';
import { guardarDetalleCarga } from './agenteCargaPeriodos';
import { guardarProyeccion, parsearExcelProyeccion } from './proyeccionCarga';
import { formatearFecha, guardarFotoFechas, hoyIso, parsearExcelFechas } from './desviacionFechas';

// ============================================================
// CARGA UNIFICADA DEL ARCHIVO DE POs ACTIVAS
// El mismo Excel alimenta tres módulos distintos:
//   · Asignación de Agentes de Carga (detalle por periodo)
//   · Proyección de Carga (llegadas por semana y etapa)
//   · Desviación de Fechas (foto diaria de las 8 fechas por PO)
// En lugar de cargarlo tres veces, una sola carga escribe en los
// tres. Si un módulo falla, los demás igual se guardan y el
// resultado se informa por módulo.
// ============================================================

export type ModuloCargaId = 'asignacion' | 'proyeccion' | 'desviacion';

export type EstadoEjecucion = 'pendiente' | 'ejecutando' | 'ok' | 'error';

export interface EstadoModulo {
  id: ModuloCargaId;
  nombre: string;
  descripcion: string;
  estado: EstadoEjecucion;
  detalle: string;
}

export const MODULOS_CARGA: { id: ModuloCargaId; nombre: string; descripcion: string }[] = [
  {
    id: 'asignacion',
    nombre: 'Asignación de Carga',
    descripcion: 'Detalle de POs por mes de asignación',
  },
  {
    id: 'proyeccion',
    nombre: 'Proyección de Carga',
    descripcion: 'Llegadas proyectadas por semana y etapa',
  },
  {
    id: 'desviacion',
    nombre: 'Desviación de Fechas',
    descripcion: 'Foto del día con las 8 fechas por PO',
  },
];

function estadosIniciales(): EstadoModulo[] {
  return MODULOS_CARGA.map((modulo) => ({ ...modulo, estado: 'pendiente', detalle: '' }));
}

export interface OpcionesCargaUnificada {
  /** Se dispara cada vez que cambia el estado de algún módulo. */
  onEstado?: (estados: EstadoModulo[]) => void;
  /** Avance global de 0 a 100. */
  onProgreso?: (avance: number) => void;
}

function mensajeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'No se pudo guardar en este módulo.';
}

/**
 * Lee el Excel una sola vez por módulo y lo guarda en Asignación,
 * Proyección y Desviación. Devuelve el estado final de cada uno.
 */
export async function ejecutarCargaUnificada(
  archivo: File,
  usuario: string,
  opciones: OpcionesCargaUnificada = {}
): Promise<EstadoModulo[]> {
  const { onEstado, onProgreso } = opciones;
  const estados = estadosIniciales();
  const total = estados.length;

  const publicar = () => {
    onEstado?.(estados.map((estado) => ({ ...estado })));
  };

  publicar();

  const avanceModulo = (indice: number, avance: number) => {
    onProgreso?.(Math.min(100, Math.round(((indice + Math.max(0, Math.min(100, avance)) / 100) / total) * 100)));
  };

  const ejecutarModulo = async (indice: number) => {
    const modulo = estados[indice];
    const progreso = (avance: number) => avanceModulo(indice, avance);

    modulo.estado = 'ejecutando';
    publicar();
    progreso(0);

    try {
      if (modulo.id === 'asignacion') {
        const lectura = await parsearArchivoExcel(archivo);
        const resultado = await guardarDetalleCarga(lectura.pos, archivo.name, usuario, progreso);
        modulo.detalle = `${resultado.total} POs en ${resultado.periodos.length} periodo(s)`;
      } else if (modulo.id === 'proyeccion') {
        const lectura = await parsearExcelProyeccion(archivo);
        const meta = await guardarProyeccion(lectura.pos, archivo.name, usuario, progreso);
        modulo.detalle = `${meta.totalPos} POs proyectadas`;
      } else {
        const lectura = await parsearExcelFechas(archivo);
        const foto = await guardarFotoFechas(
          lectura.pos,
          archivo.name,
          usuario,
          'carga-unificada',
          hoyIso(),
          progreso
        );
        modulo.detalle = `${foto.totalPos} POs en la foto del ${formatearFecha(foto.fechaCorte)}`;
      }
      modulo.estado = 'ok';
    } catch (error) {
      modulo.estado = 'error';
      modulo.detalle = mensajeError(error);
    }

    avanceModulo(indice, 100);
    publicar();
  };

  for (let indice = 0; indice < total; indice += 1) {
    await ejecutarModulo(indice);
  }

  onProgreso?.(100);
  return estados;
}

/** Módulos que fallaron, para armar el mensaje de error. */
export function modulosConError(estados: EstadoModulo[]): EstadoModulo[] {
  return estados.filter((estado) => estado.estado === 'error');
}

/** Texto del botón principal según el avance de la carga. */
export function textoBotonCarga(estados: EstadoModulo[], guardando: boolean): string {
  if (!guardando) return 'Guardar en los 3 módulos';
  const actual = estados.find((estado) => estado.estado === 'ejecutando');
  if (!actual) return 'Guardando...';
  return `Guardando ${actual.nombre}...`;
}