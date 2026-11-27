import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EMAIL_ALERTA_TLC,
  cargarControlTlc,
  guardarCoPo,
  leerControlTlcGuardado,
  type PoTlc,
  type RespuestaControlTlc,
} from '@/lib/controlTlc';
import TarjetasTlc from './TarjetasTlc';
import TablaTlc from './TablaTlc';
import CoMarcadasTlc from './CoMarcadasTlc';
import CoPendientesTlc from './CoPendientesTlc';
import ReporteTlc from './ReporteTlc';

interface ControlTlcProps {
  usuario: string;
  usuarioEmail: string;
}

type VistaTlc = 'control' | 'co-pendientes' | 'co-marcadas' | 'reporte';

const VISTAS: Array<{ id: VistaTlc; etiqueta: string; icono: string }> = [
  { id: 'control', etiqueta: 'Control', icono: 'ri-shield-check-line' },
  { id: 'co-pendientes', etiqueta: 'CO pendientes', icono: 'ri-time-line' },
  { id: 'co-marcadas', etiqueta: 'CO marcadas', icono: 'ri-file-shield-2-line' },
  { id: 'reporte', etiqueta: 'Reporte CO', icono: 'ri-file-chart-line' },
];

export default function ControlTlc({ usuario, usuarioEmail }: ControlTlcProps) {
  const [datos, setDatos] = useState<RespuestaControlTlc | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [vista, setVista] = useState<VistaTlc>('control');
  const [guardandoPo, setGuardandoPo] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const cargar = useCallback(async (opciones?: { fondo?: boolean }) => {
    const enFondo = opciones?.fondo === true;
    if (!enFondo) setCargando(true);
    setError('');
    try {
      const res = await cargarControlTlc();
      if (!res.ok) {
        setError(res.error || 'No se pudo cargar el Control TLC.');
        if (!enFondo) setDatos(null);
        return;
      }
      setDatos(res);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    let activo = true;
    const iniciar = async () => {
      const guardado = await leerControlTlcGuardado();
      if (!activo) return;
      if (guardado) {
        setDatos(guardado.datos);
        setCargando(false);
        if (guardado.vencido) cargar({ fondo: true });
        return;
      }
      cargar();
    };
    iniciar();
    return () => {
      activo = false;
    };
  }, [cargar]);

  useEffect(() => {
    if (!mensaje) return undefined;
    const temporizador = setTimeout(() => setMensaje(null), 4500);
    return () => clearTimeout(temporizador);
  }, [mensaje]);

  const pos = useMemo(() => datos?.pos || [], [datos]);
  // El reporte y la vista de CO marcadas suman las POs que ya salieron del
  // tablero pero conservan su CO.
  const posReporte = useMemo(
    () => [...pos, ...(datos?.pos_historico || [])],
    [pos, datos]
  );

  const sinDocumentos = useMemo(() => pos.filter((p) => !p.tiene_documentos), [pos]);
  const conDocumentos = useMemo(() => pos.filter((p) => p.tiene_documentos), [pos]);
  const coRecibidos = useMemo(() => pos.filter((p) => p.co_recibido), [pos]);
  // POs que ya tienen factura y BL pero todavía no tienen el CO marcado.
  const coPendientes = useMemo(
    () => pos.filter((p) => p.tiene_documentos && !p.co_recibido),
    [pos]
  );
  // Solo las que ya tienen factura y BL y además su CO marcado.
  const coMarcadas = useMemo(
    () => posReporte.filter((p) => p.tiene_documentos && p.co_recibido),
    [posReporte]
  );

  const pendientes = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    if (!termino) return sinDocumentos;
    return sinDocumentos.filter((p) =>
      [p.po, p.proveedor, p.etapa, p.agente, p.ruta, p.pais, p.numero_bl]
        .some((valor) => (valor || '').toLowerCase().includes(termino))
    );
  }, [sinDocumentos, busqueda]);

  const actualizarCo = (po: string, cambios: Partial<PoTlc>) => {
    setDatos((actual) => {
      if (!actual) return actual;
      const aplicar = (lista?: PoTlc[]) =>
        (lista || []).map((p) => (p.po === po ? { ...p, ...cambios } : p));
      return {
        ...actual,
        pos: aplicar(actual.pos),
        pos_historico: actual.pos_historico ? aplicar(actual.pos_historico) : actual.pos_historico,
      };
    });
  };

  const marcarCo = async (fila: PoTlc, recibido: boolean, fecha: string | null) => {
    if (guardandoPo) return;
    const previo = { co_recibido: fila.co_recibido, co_fecha: fila.co_fecha };
    setGuardandoPo(fila.po);
    actualizarCo(fila.po, { co_recibido: recibido, co_fecha: recibido ? fecha : null });

    const res = await guardarCoPo({
      po: fila.po,
      recibido,
      fecha,
      usuarioEmail,
      usuarioNombre: usuario,
    });

    if (!res.ok) {
      actualizarCo(fila.po, previo);
      setMensaje({ tipo: 'error', texto: res.error || 'No se pudo guardar el CO.' });
    } else {
      setMensaje({
        tipo: 'ok',
        texto: recibido
          ? `CO de la PO ${fila.po} marcado como recibido.`
          : `CO de la PO ${fila.po} marcado como pendiente.`,
      });
    }
    setGuardandoPo(null);
  };

  const consultado = datos?.consultado_at
    ? new Date(datos.consultado_at).toLocaleString('es-CR', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      })
    : '';

  const mensajeVacioControl =
    'Todas las POs con TLC del tablero ya tienen factura y BL cargados. Seguí el CO en CO pendientes y CO marcadas.';

  return (
    <div className="p-6 lg:p-8 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 flex items-center justify-center bg-teal-600 rounded-lg flex-shrink-0">
            <i className="ri-shield-check-line text-white text-xl"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Control TLC</h1>
            <p className="text-sm text-gray-500 mt-0.5 max-w-2xl">
              POs con TLC que hoy están en el tablero de Dropship. En <strong>Control</strong> quedan
              solo las que todavía no tienen factura o BL; en <strong>CO pendientes</strong> están las que
              ya tienen ambos documentos pero les falta marcar el CO; en <strong>CO marcadas</strong> las
              que ya tienen el CO registrado, y en <strong>Reporte CO</strong> se compara la fecha del CO
              contra la fecha en que la PO quedó lista y contra el ATA.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          {consultado && (
            <span className="text-xs text-gray-400 whitespace-nowrap">
              <i className="ri-time-line mr-1"></i>
              Actualizado: {consultado}
            </span>
          )}
          <button
            type="button"
            onClick={() => cargar()}
            disabled={cargando}
            className="px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <i className={`ri-refresh-line mr-1.5 ${cargando ? 'animate-spin inline-block' : ''}`}></i>
            Actualizar
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <i className="ri-error-warning-line text-red-600 mt-0.5"></i>
            <p className="text-sm text-red-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => cargar()}
            className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Reintentar
          </button>
        </div>
      )}

      {mensaje && (
        <div
          className={`rounded-lg px-4 py-3 flex items-start gap-2 border ${
            mensaje.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <i className={mensaje.tipo === 'ok' ? 'ri-checkbox-circle-line mt-0.5' : 'ri-error-warning-line mt-0.5'}></i>
          <p className="text-sm">{mensaje.texto}</p>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex items-center bg-gray-100 rounded-full px-1 py-1 gap-1 w-fit">
        {VISTAS.map((item) => {
          const activo = vista === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setVista(item.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activo ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <i className={`${item.icono} mr-1`}></i>
              {item.etiqueta}
            </button>
          );
        })}
      </div>

      {cargando && !datos ? (
        <div className="bg-white rounded-xl border border-gray-200 py-20 text-center">
          <i className="ri-loader-4-line animate-spin text-3xl text-teal-600"></i>
          <p className="mt-3 text-sm text-gray-500">Consultando las POs del tablero de Dropship...</p>
        </div>
      ) : vista === 'control' ? (
        <>
          <TarjetasTlc
            total={pos.length}
            conDocumentos={conDocumentos.length}
            sinDocumentos={sinDocumentos.length}
            coRecibidos={coRecibidos.length}
            cargando={cargando && !datos}
          />

          {sinDocumentos.length > 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-amber-100 text-amber-700 flex-shrink-0">
                <i className="ri-notification-3-line"></i>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-900">
                  {sinDocumentos.length} PO(s) con TLC siguen sin factura o sin BL
                </p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Se envía un recordatorio en la campanita cada 3 días a {EMAIL_ALERTA_TLC} mientras
                  queden POs en esta situación.
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
              <span className="w-9 h-9 flex items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 flex-shrink-0">
                <i className="ri-checkbox-circle-line"></i>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-emerald-900">
                  Ninguna PO pendiente de documentos
                </p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Todas las POs con TLC del tablero ya tienen factura y BL. Seguí el CO en la pestaña
                  CO marcadas.
                </p>
              </div>
            </div>
          )}

          {/* Filtros */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 whitespace-nowrap">
                <i className="ri-filter-3-line"></i>
                Pendientes de documentos
              </span>
            </div>

            <div className="relative flex-1 min-w-[240px]">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por PO, proveedor, agente o BL..."
                className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-lg text-sm box-border focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
            </div>

            <span className="text-sm text-gray-500 whitespace-nowrap lg:ml-auto">
              <span className="font-bold text-teal-600">{pendientes.length}</span> PO(s)
            </span>
          </div>

          {datos?.avisos && datos.avisos.length > 0 && (
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-1.5">
              {datos.avisos.map((aviso, indice) => (
                <p key={indice} className="text-xs text-gray-600 flex items-start gap-2">
                  <i className="ri-information-line text-gray-400 mt-0.5"></i>
                  <span>{aviso}</span>
                </p>
              ))}
            </div>
          )}

          <TablaTlc
            pos={pendientes}
            guardandoPo={guardandoPo}
            mensajeVacio={mensajeVacioControl}
            onMarcarCo={marcarCo}
          />

          <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="flex items-start gap-2">
              <i className="ri-information-line text-gray-400 mt-0.5"></i>
              <p className="text-[11px] text-gray-500 leading-relaxed max-w-3xl">
                El check de TLC se lee del campo de Raga Next
                {datos?.campo_tlc ? ` ("${datos.campo_tlc}")` : ''}. La factura se considera
                emitida cuando el ticket del expediente está en estado <strong>Notificado</strong>,
                y el BL cuando el expediente tiene número de BL o la marca de BL cargado. Las POs que
                ya tienen ambos documentos se siguen en CO pendientes y CO marcadas.
                {datos?.fuente === 'sistema' && ' El listado se armó con las POs conocidas por el sistema.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-teal-50 text-teal-700 whitespace-nowrap self-start sm:self-auto">
              <i className="ri-database-2-line"></i>
              Fuente: {datos?.fuente === 'sistema' ? 'Sistema' : 'Raga Next'}
            </span>
          </div>
        </>
      ) : vista === 'co-pendientes' ? (
        <CoPendientesTlc pos={coPendientes} guardandoPo={guardandoPo} onMarcarCo={marcarCo} />
      ) : vista === 'co-marcadas' ? (
        <CoMarcadasTlc pos={coMarcadas} guardandoPo={guardandoPo} onMarcarCo={marcarCo} />
      ) : (
        <ReporteTlc pos={posReporte} guardandoPo={guardandoPo} onMarcarCo={marcarCo} />
      )}
    </div>
  );
}