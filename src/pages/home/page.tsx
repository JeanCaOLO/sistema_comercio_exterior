import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { PERMISOS_DEFAULT, cargarMatrizPermisos, obtenerModulosPermitidos, esModuloAgentesCarga } from '@/lib/permisos';
import { ITEM_CONFIGURACION, ITEMS_NAVEGACION, grupoDeVista } from '@/lib/navegacion';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import GestionExpedientes from './components/GestionExpedientes';
import ListaExpedientes from './components/ListaExpedientes';
import Reportes from './components/Reportes';
import Configuracion from './components/Configuracion';
import FormularioExpediente from './components/FormularioExpediente';
import CargaDocumentosCAA from './components/CargaDocumentosCAA';
import Documentacion from './components/Documentacion';
import RepositorioDocumentacion from './components/RepositorioDocumentacion';
import Facturas from './components/Facturas';
import CampanitaNotificaciones from './components/CampanitaNotificaciones';
import GestionCambiosOrden, { type VistaCambios } from './components/cambios/GestionCambiosOrden';
import GestionPoSinTracking from './components/po-sin-tracking/GestionPoSinTracking';
import type { VistaPoTracking } from './components/po-sin-tracking/types';
import AnalisisControlFechas from './components/control-fechas/AnalisisControlFechas';
import ControlTlc from './components/control-tlc/ControlTlc';
import ComparadorDocumentos from './components/herramientas/ComparadorDocumentos';
import AnalisisAgenteCarga from './components/agente-carga/AnalisisAgenteCarga';
import ProyeccionCarga from './components/agente-carga/proyeccion/ProyeccionCarga';
import DesviacionFechas from './components/desviacion/DesviacionFechas';
import Gerencial from './components/gerencial/Gerencial';
import GestionBlContenedor from './components/bl-contenedor/GestionBlContenedor';
import type { VistaBlContenedor } from './components/bl-contenedor/types';
import GestionEtapaPo, { type VistaEtapaPo } from './components/etapa-po/GestionEtapaPo';
import { verificarSolicitudesEtdAtrasadas, verificarCambiosCampoAtrasados, verificarFechasAtrasadas } from '@/lib/notificaciones';
import { avisarPosTlcSinDocumentos, EMAIL_ALERTA_TLC } from '@/lib/controlTlc';
import { useSincronizacionRaga } from '@/hooks/useSincronizacionRaga';
import { useSincronizacionBandeja } from '@/hooks/useSincronizacionBandeja';

// Vistas del menú que pertenecen al centro unificado de cambios de órdenes.
const VISTAS_CAMBIOS: Record<string, VistaCambios> = {
  'etd-dashboard': 'dashboard',
  'etd-solicitar': 'etd-solicitar',
  'carga-lista-solicitar': 'carga-lista-solicitar',
  'incoterm-solicitar': 'incoterm-solicitar',
  'etd-aprobaciones': 'aprobaciones',
  'etd-historial': 'historial',
};

// Mapea la sección interna de vuelta al id del módulo del menú lateral.
const VISTA_A_MODULO: Record<VistaCambios, string> = {
  dashboard: 'etd-dashboard',
  'etd-solicitar': 'etd-solicitar',
  'carga-lista-solicitar': 'carga-lista-solicitar',
  'incoterm-solicitar': 'incoterm-solicitar',
  aprobaciones: 'etd-aprobaciones',
  historial: 'etd-historial',
};

// Vistas del módulo "Cambios PO sin Tracking".
const VISTAS_PO_TRACKING: Record<string, VistaPoTracking> = {
  'po-sin-tracking-dashboard': 'dashboard',
  'po-sin-tracking-solicitar': 'solicitar',
  'po-sin-tracking-aprobaciones': 'aprobaciones',
  'po-sin-tracking-historial': 'historial',
};

const VISTA_PO_TRACKING_A_MODULO: Record<VistaPoTracking, string> = {
  dashboard: 'po-sin-tracking-dashboard',
  solicitar: 'po-sin-tracking-solicitar',
  aprobaciones: 'po-sin-tracking-aprobaciones',
  historial: 'po-sin-tracking-historial',
};

// Vistas del módulo "Cambios de Etapa PO".
const VISTAS_ETAPA: Record<string, VistaEtapaPo> = {
  'etapa-solicitar': 'solicitar',
  'etapa-aprobaciones': 'aprobaciones',
  'etapa-historial': 'historial',
};

const VISTA_ETAPA_A_MODULO: Record<VistaEtapaPo, string> = {
  solicitar: 'etapa-solicitar',
  aprobaciones: 'etapa-aprobaciones',
  historial: 'etapa-historial',
};

// Vistas del módulo "Agentes de Carga · BL y Contenedor".
const VISTAS_BL: Record<string, VistaBlContenedor> = {
  'carga-bl-dashboard': 'dashboard',
  'carga-bl-actualizar': 'actualizar',
  'carga-bl-historial': 'historial',
};

const VISTA_BL_A_MODULO: Record<VistaBlContenedor, string> = {
  dashboard: 'carga-bl-dashboard',
  actualizar: 'carga-bl-actualizar',
  historial: 'carga-bl-historial',
};

export default function Home() {
  const [activeView, setActiveView] = useState('');
  const [showFormulario, setShowFormulario] = useState(false);
  const [refreshExpedientes, setRefreshExpedientes] = useState(0);
  const [tipoModuloActual, setTipoModuloActual] = useState<'dropship' | 'zf'>('dropship');
  const [usuarioId, setUsuarioId] = useState('');
  const [matrizPermisos, setMatrizPermisos] = useState<Record<string, string[]>>(PERMISOS_DEFAULT);
  const [solicitudEtdObjetivo, setSolicitudEtdObjetivo] = useState<string | null>(null);
  const [solicitudFechasObjetivo, setSolicitudFechasObjetivo] = useState<string | null>(null);
  const [solicitudEtapaObjetivo, setSolicitudEtapaObjetivo] = useState<string | null>(null);
  const [expedienteRagaObjetivo, setExpedienteRagaObjetivo] = useState<string | null>(null);
  const navigate = useNavigate();
  const { user, perfil, loading, signOut } = useAuth();

  const userRoles = perfil?.roles || [];
  const modulosPermitidos = obtenerModulosPermitidos(userRoles, matrizPermisos, {
    email: perfil?.email || user?.email || '',
    nombre: perfil?.nombre || '',
    id: perfil?.id || '',
  });
  // Un usuario cuyo acceso se limita al módulo de Agentes de Carga (BL y
  // Contenedor) no recibe campanita ni avisos operativos del resto del sistema.
  const clientePuro = modulosPermitidos.length > 0 && modulosPermitidos.every((id) => esModuloAgentesCarga(id));
  const vistaPermitida = modulosPermitidos.includes(activeView);
  const userName = perfil?.nombre || user?.email || '';
  const emailUsuario = (perfil?.email || user?.email || '').trim().toLowerCase();

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login');
    }
  }, [user, loading, navigate]);

  // Establecer vista inicial según roles y permisos
  useEffect(() => {
    if (perfil?.roles && perfil.roles.length > 0 && !activeView) {
      const inicial = modulosPermitidos.includes('dashboard')
        ? 'dashboard'
        : (modulosPermitidos[0] || '');
      setActiveView(inicial);
    }
  }, [perfil, activeView, modulosPermitidos]);

  // Si la vista actual deja de estar permitida (por ejemplo al cargar los permisos reales), redirigir
  useEffect(() => {
    if (!activeView) return;
    if (modulosPermitidos.length === 0) return;
    if (!modulosPermitidos.includes(activeView)) {
      setActiveView(modulosPermitidos.includes('dashboard') ? 'dashboard' : modulosPermitidos[0]);
    }
  }, [modulosPermitidos, activeView]);

  // Obtener usuarioId para las notificaciones
  useEffect(() => {
    const obtenerUsuarioId = async () => {
      if (user?.email) {
        const { data: usuario } = await supabase
          .from('usuarios')
          .select('id')
          .eq('email', user.email)
          .maybeSingle();
        if (usuario) setUsuarioId(usuario.id);
      }
    };
    obtenerUsuarioId();
  }, [user]);

  // Cargar la matriz de permisos desde la base de datos
  useEffect(() => {
    cargarMatrizPermisos().then((m) => setMatrizPermisos(m));
  }, []);

  useEffect(() => {
    const handleOpenFormulario = (event: any) => {
      const tipoModulo = event.detail?.tipoModulo || 'dropship';
      setTipoModuloActual(tipoModulo);
      setShowFormulario(true);
    };

    const handleNavigateTo = (event: any) => {
      const view = event.detail?.view;
      if (view) setActiveView(view);
    };

    // Al hacer clic en una notificación de ETD se abre esa solicitud
    // directamente en el módulo de Aprobaciones Pendientes.
    const handleAbrirSolicitudEtd = (event: any) => {
      const id = event.detail?.id;
      setActiveView('etd-aprobaciones');
      setSolicitudEtdObjetivo(typeof id === 'string' && id ? id : null);
    };

    // Al hacer clic en una notificación de fechas de PO se abre la solicitud
    // directamente en el módulo "Cambios PO sin Tracking".
    const handleAbrirSolicitudFechas = (event: any) => {
      const id = event.detail?.id;
      setActiveView('po-sin-tracking-aprobaciones');
      setSolicitudFechasObjetivo(typeof id === 'string' && id ? id : null);
    };

    // Al hacer clic en un aviso de la sincronización con Raga se abre el ticket
    // que se completó con BL, contenedor o fechas reales, en su módulo
    // correspondiente (Dropship o ZF).
    const handleAbrirExpedienteRaga = async (event: any) => {
      const id = event.detail?.id;
      if (typeof id !== 'string' || !id) return;

      let modulo = event.detail?.tipo_modulo;
      if (modulo !== 'dropship' && modulo !== 'zf') {
        const { data } = await supabase
          .from('expedientes')
          .select('tipo_modulo')
          .eq('id', id)
          .maybeSingle();
        modulo = data?.tipo_modulo || 'dropship';
      }

      setActiveView(modulo === 'zf' ? 'gestion-zf' : 'gestion-dropship');
      setExpedienteRagaObjetivo(id);
    };

    // Al hacer clic en una notificación de etapa se abre la solicitud:
    // las pendientes van a Aprobaciones y los resultados al Historial.
    const handleAbrirSolicitudEtapa = (event: any) => {
      const id = event.detail?.id;
      const tipo = String(event.detail?.tipo || '');
      const esPendiente = tipo === 'etapa_solicitud_pendiente';
      setActiveView(esPendiente ? 'etapa-aprobaciones' : 'etapa-historial');
      setSolicitudEtapaObjetivo(typeof id === 'string' && id ? id : null);
    };

    window.addEventListener('openFormularioExpediente', handleOpenFormulario);
    window.addEventListener('navigateTo', handleNavigateTo);
    window.addEventListener('abrirSolicitudEtd', handleAbrirSolicitudEtd);
    window.addEventListener('abrirSolicitudFechas', handleAbrirSolicitudFechas);
    window.addEventListener('abrirSolicitudEtapa', handleAbrirSolicitudEtapa);
    window.addEventListener('abrirExpedienteRaga', handleAbrirExpedienteRaga);

    return () => {
      window.removeEventListener('openFormularioExpediente', handleOpenFormulario);
      window.removeEventListener('navigateTo', handleNavigateTo);
      window.removeEventListener('abrirSolicitudEtd', handleAbrirSolicitudEtd);
      window.removeEventListener('abrirSolicitudFechas', handleAbrirSolicitudFechas);
      window.removeEventListener('abrirSolicitudEtapa', handleAbrirSolicitudEtapa);
      window.removeEventListener('abrirExpedienteRaga', handleAbrirExpedienteRaga);
    };
  }, []);

  // Recordatorio automático: solicitudes de ETD Inicial con más de 2 días sin aprobar.
  useEffect(() => {
    if (!usuarioId || clientePuro) return;
    verificarSolicitudesEtdAtrasadas();
    verificarCambiosCampoAtrasados();
    verificarFechasAtrasadas();
    const interval = setInterval(() => {
      verificarSolicitudesEtdAtrasadas();
      verificarCambiosCampoAtrasados();
      verificarFechasAtrasadas();
    }, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [usuarioId, clientePuro]);

  // Recordatorio del Control TLC: cada 3 días, solo para el responsable.
  useEffect(() => {
    if (!usuarioId || clientePuro) return undefined;
    if (emailUsuario !== EMAIL_ALERTA_TLC) return undefined;
    avisarPosTlcSinDocumentos(emailUsuario);
    const interval = setInterval(() => {
      avisarPosTlcSinDocumentos(emailUsuario);
    }, 6 * 60 * 60 * 1000);
    return () => clearInterval(interval);
  }, [usuarioId, clientePuro, emailUsuario]);

  // Sincronización automática con Raga para los expedientes de Dropship.
  useSincronizacionRaga(Boolean(usuarioId) && !clientePuro);

  // Etapa y ETD de la bandeja: se refrescan cada 2 horas desde Raga.
  useSincronizacionBandeja({ activo: Boolean(usuarioId) && !clientePuro });

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login');
    } catch (error) {
      console.error('Error al cerrar sesión:', error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
          <p className="mt-4 text-gray-600">Cargando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const handleCloseFormulario = () => {
    setShowFormulario(false);
    if (activeView === 'gestion-dropship' || activeView === 'gestion-zf') {
      setRefreshExpedientes(prev => prev + 1);
    }
  };

  // Mapea la vista activa del menú (module id) a la sección interna del centro de cambios
  const vistaCambiosActual: VistaCambios = VISTAS_CAMBIOS[activeView] || 'dashboard';
  const vistaPoTrackingActual: VistaPoTracking = VISTAS_PO_TRACKING[activeView] || 'dashboard';
  const vistaBlActual: VistaBlContenedor = VISTAS_BL[activeView] || 'dashboard';
  const vistaEtapaActual: VistaEtapaPo = VISTAS_ETAPA[activeView] || 'solicitar';

  // Contexto de navegación para la barra superior (solo visual)
  const grupoActual = grupoDeVista(activeView);
  const itemActual = activeView === ITEM_CONFIGURACION.id
    ? ITEM_CONFIGURACION
    : ITEMS_NAVEGACION.find((item) => item.id === activeView);

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar 
        activeView={activeView} 
        setActiveView={setActiveView}
        onLogout={handleLogout}
        userName={userName}
        userRoles={userRoles}
        modulosPermitidos={modulosPermitidos}
      />
      
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Barra superior con módulo actual y campanita */}
        <div className="flex items-center justify-between gap-4 px-6 py-3 bg-white border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="w-5 h-5 flex items-center justify-center flex-shrink-0 text-teal-600">
              <i className="ri-layout-grid-line"></i>
            </span>
            {grupoActual && (
              <>
                <span className="text-gray-400 whitespace-nowrap">{grupoActual.nombre}</span>
                <i className="ri-arrow-right-s-line text-gray-300"></i>
              </>
            )}
            <span className="font-medium text-gray-800 whitespace-nowrap truncate">
              {itemActual?.label || 'Panel'}
            </span>
          </div>
          {usuarioId && !clientePuro && (
            <CampanitaNotificaciones usuarioId={usuarioId} usuarioNombre={userName} usuarioEmail={user.email || ''} usuarioRoles={userRoles} />
          )}
        </div>

        {/* Contenido principal */}
        <div className="flex-1 overflow-auto">
          {modulosPermitidos.length === 0 ? (
            <div className="p-12 flex flex-col items-center justify-center text-center">
              <i className="ri-shield-line text-5xl text-gray-300 mb-4"></i>
              <h2 className="text-lg font-semibold text-gray-800 mb-1">Sin módulos asignados</h2>
              <p className="text-sm text-gray-500 max-w-md">
                Tu rol no tiene acceso a ningún módulo del sistema. Contacta al administrador para que te asigne permisos en la Matriz de Permisos.
              </p>
            </div>
          ) : vistaPermitida ? (
            <>
              {activeView === 'dashboard' && <Dashboard />}
              {activeView === 'gestion-dropship' && (
                <GestionExpedientes 
                  onNuevoExpediente={() => setShowFormulario(true)}
                  refreshTrigger={refreshExpedientes}
                  tipoModulo="dropship"
                  expedienteObjetivoId={expedienteRagaObjetivo}
                  onObjetivoConsumido={() => setExpedienteRagaObjetivo(null)}
                />
              )}
              {activeView === 'gestion-zf' && (
                <GestionExpedientes 
                  onNuevoExpediente={() => setShowFormulario(true)}
                  refreshTrigger={refreshExpedientes}
                  tipoModulo="zf"
                  expedienteObjetivoId={expedienteRagaObjetivo}
                  onObjetivoConsumido={() => setExpedienteRagaObjetivo(null)}
                />
              )}
              {activeView === 'lista-expedientes' && <ListaExpedientes />}
              {activeView === 'reportes' && <Reportes />}
              {activeView === 'configuracion' && <Configuracion onPermisosActualizados={setMatrizPermisos} />}
              {activeView === 'carga-caa' && <CargaDocumentosCAA />}
              {activeView === 'documentacion' && <Documentacion />}
              {activeView === 'repositorio' && <RepositorioDocumentacion />}
              {activeView === 'facturas' && <Facturas />}
              {activeView === 'agente-carga' && <AnalisisAgenteCarga usuario={userName} />}
              {activeView === 'proyeccion-carga' && <ProyeccionCarga usuario={userName} />}
              {activeView === 'desviacion-fechas' && <DesviacionFechas usuario={userName} />}
              {activeView === 'gerencial' && <Gerencial />}
              {activeView === 'control-fechas' && <AnalisisControlFechas usuario={userName} />}
              {activeView === 'control-tlc' && <ControlTlc usuario={userName} usuarioEmail={emailUsuario} />}
              {activeView === 'comparador-documentos' && <ComparadorDocumentos />}
              {VISTAS_CAMBIOS[activeView] && (
                <GestionCambiosOrden
                  vista={vistaCambiosActual}
                  onCambiarVista={(vista) => setActiveView(VISTA_A_MODULO[vista])}
                  solicitudObjetivoId={solicitudEtdObjetivo}
                  onObjetivoConsumido={() => setSolicitudEtdObjetivo(null)}
                />
              )}
              {VISTAS_PO_TRACKING[activeView] && (
                <GestionPoSinTracking
                  vista={vistaPoTrackingActual}
                  onCambiarVista={(vista) => setActiveView(VISTA_PO_TRACKING_A_MODULO[vista])}
                  solicitudObjetivoId={solicitudFechasObjetivo}
                  onObjetivoConsumido={() => setSolicitudFechasObjetivo(null)}
                />
              )}
              {VISTAS_BL[activeView] && (
                <GestionBlContenedor
                  vista={vistaBlActual}
                  onCambiarVista={(vista) => setActiveView(VISTA_BL_A_MODULO[vista])}
                />
              )}
              {VISTAS_ETAPA[activeView] && (
                <GestionEtapaPo
                  vista={vistaEtapaActual}
                  onCambiarVista={(vista) => setActiveView(VISTA_ETAPA_A_MODULO[vista])}
                  solicitudObjetivoId={solicitudEtapaObjetivo}
                  onObjetivoConsumido={() => setSolicitudEtapaObjetivo(null)}
                />
              )}
            </>
          ) : (
            <div className="p-12 flex flex-col items-center justify-center text-center">
              <i className="ri-lock-line text-5xl text-gray-300 mb-4"></i>
              <h2 className="text-lg font-semibold text-gray-800 mb-1">Acceso restringido</h2>
              <p className="text-sm text-gray-500 max-w-md">
                No tienes permiso para ver este módulo. Selecciona otra opción del menú lateral.
              </p>
            </div>
          )}
        </div>
      </div>

      {showFormulario && (
        <FormularioExpediente 
          onClose={handleCloseFormulario} 
          tipoModulo={tipoModuloActual}
        />
      )}
    </div>
  );
}