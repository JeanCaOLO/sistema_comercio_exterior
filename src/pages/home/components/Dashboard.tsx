// Dashboard de Control — orquestador de secciones.
// La lógica vive en dashboard/useDashboard y las piezas visuales en dashboard/.
// El contenido se agrupa en pestañas para que el panel quede ordenado: cada
// área (resumen, Dropship, Zona Franca y análisis) se ve por separado.

import { useState } from 'react';
import { useDashboard } from './dashboard/useDashboard';
import FiltrosPeriodo from './dashboard/FiltrosPeriodo';
import SeccionExpedientesGeneral from './dashboard/SeccionExpedientesGeneral';
import SeccionDropship from './dashboard/SeccionDropship';
import SeccionZonaFranca from './dashboard/SeccionZonaFranca';
import SeccionAnalisisGeneral from './dashboard/SeccionAnalisisGeneral';
import EncabezadoSeccion from './dashboard/EncabezadoSeccion';
import KpiDocumentacionCompleta from './dashboard/KpiDocumentacionCompleta';
import EstadosExpedientes from './dashboard/EstadosExpedientes';

type Pestana = 'resumen' | 'dropship' | 'zf' | 'analisis';

interface ConfigPestana {
  id: Pestana;
  label: string;
  icono: string;
  descripcion: string;
}

const PESTANAS: ConfigPestana[] = [
  {
    id: 'resumen',
    label: 'Resumen general',
    icono: 'ri-dashboard-line',
    descripcion: 'Estado de los expedientes y documentación',
  },
  {
    id: 'dropship',
    label: 'Dropship',
    icono: 'ri-ship-2-line',
    descripcion: 'Tiempos, notificación y cumplimiento',
  },
  {
    id: 'zf',
    label: 'Zona Franca',
    icono: 'ri-building-4-line',
    descripcion: 'Cumplimiento de ETA y tránsito corto',
  },
  {
    id: 'analisis',
    label: 'Análisis del período',
    icono: 'ri-pie-chart-line',
    descripcion: 'Solicitantes y trazabilidad',
  },
];

export default function Dashboard() {
  const datos = useDashboard();
  const [pestana, setPestana] = useState<Pestana>('resumen');

  if (datos.loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
          <p className="mt-4 text-gray-600">Cargando datos...</p>
        </div>
      </div>
    );
  }

  const conteos: Record<Pestana, number | null> = {
    resumen: datos.estadoData.total,
    dropship: datos.estadoDataDropship.total,
    zf: datos.estadoDataZF.total,
    analisis: null,
  };

  const cambiarPestana = (siguiente: Pestana) => {
    setPestana(siguiente);
    if (siguiente === 'dropship') datos.seleccionarModulo('dropship');
    else if (siguiente === 'zf') datos.seleccionarModulo('zf');
    else datos.seleccionarModulo('general');
  };

  return (
    <div className="p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900">Dashboard de Control</h1>
        <p className="text-gray-500 mt-2">Resumen general de solicitudes y expedientes</p>
      </div>

      <FiltrosPeriodo
        fechaInicio={datos.fechaInicio}
        fechaFin={datos.fechaFin}
        periodoActivo={datos.periodoActivo}
        errorFiltros={datos.errorFiltros}
        onFechaInicio={datos.setFechaInicio}
        onFechaFin={datos.setFechaFin}
        onSeleccionarPeriodo={datos.seleccionarPeriodo}
        onAplicar={datos.aplicarFiltroPersonalizado}
        onLimpiar={datos.limpiarFiltros}
      />

      {/* Navegación interna del dashboard */}
      <div className="sticky top-0 z-20 -mx-6 lg:-mx-8 px-6 lg:px-8 py-3 mb-6 bg-gray-50/95 backdrop-blur border-b border-gray-200">
        <div className="flex flex-wrap items-center gap-2">
          {PESTANAS.map((item) => {
            const activo = pestana === item.id;
            const total = conteos[item.id];
            return (
              <button
                key={item.id}
                onClick={() => cambiarPestana(item.id)}
                title={item.descripcion}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  activo
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <span className="w-4 h-4 flex items-center justify-center">
                  <i className={`${item.icono} text-sm`}></i>
                </span>
                {item.label}
                {total !== null && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                      activo ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {total}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {pestana === 'resumen' && (
        <>
          <EncabezadoSeccion
            icono="ri-list-check-2"
            titulo="Expedientes · Estado Actual"
            descripcion="Dónde está cada expediente del período, por estado y por módulo"
            chips={[`${datos.estadoData.total} expedientes`, 'General · Dropship · ZF']}
            colorIcono="bg-teal-600"
          />

          <div className="mb-8">
            <EstadosExpedientes
              estadoData={datos.estadoData}
              estadoDataDropship={datos.estadoDataDropship}
              estadoDataZF={datos.estadoDataZF}
              vista={datos.vistaEstados}
              onVista={datos.setVistaEstados}
              anchoCompleto
            />
          </div>

          <SeccionExpedientesGeneral
            kpiData={datos.kpiData}
            comparativos={datos.comparativos}
            documentosPendientes={datos.documentosPendientes}
          />

          <EncabezadoSeccion
            icono="ri-folder-check-line"
            titulo="Documentación"
            descripcion="POs en etapa de documentación que solo tienen la factura cargada (sin BL, packing list ni contenedor)"
            chips={['Estado actual', 'Dropship + ZF']}
            colorIcono="bg-emerald-600"
          />

          <KpiDocumentacionCompleta />
        </>
      )}

      {pestana === 'dropship' && <SeccionDropship datos={datos} />}

      {pestana === 'zf' && <SeccionZonaFranca datos={datos} />}

      {pestana === 'analisis' && <SeccionAnalisisGeneral datos={datos} />}
    </div>
  );
}