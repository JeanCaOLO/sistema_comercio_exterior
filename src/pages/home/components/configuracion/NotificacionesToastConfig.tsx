import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { debeSilenciarToast } from '@/lib/notificaciones';
import {
  cargarConfigToasts,
  guardarConfigToasts,
  normalizarEmailToast,
  type ConfigToastUsuario,
  type ConfigToasts,
} from '@/lib/notificacionesToast';

interface UsuarioToast {
  id: string;
  nombre: string;
  email: string;
  rol: string;
  estado: string;
}

// Roles del usuario tal como vienen guardados en la columna `rol`.
function rolesDe(usuario: UsuarioToast): string[] {
  if (!usuario.rol) return [];
  return usuario.rol.split(',').map((r) => r.trim()).filter(Boolean);
}

// Estado que realmente se aplica hoy a un usuario: su preferencia guardada
// o, si no tiene, las reglas del sistema.
function estadoEfectivo(usuario: UsuarioToast, config: ConfigToasts): ConfigToastUsuario {
  const clave = normalizarEmailToast(usuario.email);
  const guardada = config[clave];
  if (guardada) return guardada;
  const silenciado = debeSilenciarToast(usuario.email, rolesDe(usuario), undefined, {});
  return { habilitadas: !silenciado, soloTlc: false };
}

function Interruptor({
  activo,
  deshabilitado,
  onCambiar,
  etiqueta,
}: {
  activo: boolean;
  deshabilitado?: boolean;
  onCambiar: () => void;
  etiqueta: string;
}) {
  return (
    <button
      type="button"
      onClick={onCambiar}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className={`relative inline-flex h-7 w-[52px] items-center rounded-full transition-colors whitespace-nowrap ${
        deshabilitado
          ? 'bg-gray-200 cursor-not-allowed'
          : activo
            ? 'bg-teal-600 cursor-pointer'
            : 'bg-gray-300 cursor-pointer'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
          activo ? 'translate-x-[26px]' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function NotificacionesToastConfig() {
  const [usuarios, setUsuarios] = useState<UsuarioToast[]>([]);
  const [config, setConfig] = useState<ConfigToasts>({});
  const [original, setOriginal] = useState<ConfigToasts>({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  useEffect(() => {
    let activo = true;

    const cargar = async () => {
      setCargando(true);
      setError(null);
      try {
        const [respuestaUsuarios, configGuardada] = await Promise.all([
          supabase
            .from('usuarios')
            .select('id, nombre, email, rol, estado')
            .order('nombre', { ascending: true }),
          cargarConfigToasts(true),
        ]);

        if (respuestaUsuarios.error) throw respuestaUsuarios.error;
        if (!activo) return;

        const lista = ((respuestaUsuarios.data || []) as UsuarioToast[]).filter(
          (u) => (u.email || '').trim() !== ''
        );
        setUsuarios(lista);
        setConfig(configGuardada);
        setOriginal(configGuardada);
      } catch (err: any) {
        if (!activo) return;
        console.error('Error al cargar notificaciones emergentes:', err);
        setError(err?.message || 'No se pudo cargar la información.');
      } finally {
        if (activo) setCargando(false);
      }
    };

    void cargar();

    return () => {
      activo = false;
    };
  }, []);

  const cambiosPendientes = useMemo(
    () => JSON.stringify(config) !== JSON.stringify(original),
    [config, original]
  );

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return usuarios;
    return usuarios.filter(
      (u) =>
        (u.nombre || '').toLowerCase().includes(texto) ||
        (u.email || '').toLowerCase().includes(texto)
    );
  }, [usuarios, busqueda]);

  const totalPersonalizados = Object.keys(config).length;

  const aplicarCambio = (usuario: UsuarioToast, cambios: Partial<ConfigToastUsuario>) => {
    const clave = normalizarEmailToast(usuario.email);
    setConfig((prev) => {
      const actual = prev[clave] ?? estadoEfectivo(usuario, prev);
      const nuevo: ConfigToastUsuario = {
        habilitadas: cambios.habilitadas ?? actual.habilitadas,
        soloTlc: cambios.soloTlc ?? actual.soloTlc,
      };
      if (!nuevo.habilitadas) nuevo.soloTlc = false;
      return { ...prev, [clave]: nuevo };
    });
    setMensaje(null);
  };

  const restablecerUsuario = (usuario: UsuarioToast) => {
    const clave = normalizarEmailToast(usuario.email);
    setConfig((prev) => {
      const copia = { ...prev };
      delete copia[clave];
      return copia;
    });
    setMensaje(null);
  };

  const guardar = async () => {
    try {
      setGuardando(true);
      setMensaje(null);
      await guardarConfigToasts(config);
      setOriginal(config);
      setMensaje({ tipo: 'ok', texto: 'Configuración guardada. Los cambios ya están vigentes.' });
    } catch (err: any) {
      console.error('Error al guardar notificaciones emergentes:', err);
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo guardar la configuración.',
      });
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <div className="text-center py-12">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
        <p className="mt-4 text-gray-600">Cargando preferencias de notificaciones...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center">
        <i className="ri-error-warning-line text-3xl text-red-600"></i>
        <h3 className="text-base font-semibold text-red-900 mt-2">No se pudo cargar la configuración</h3>
        <p className="text-sm text-red-700 mt-1">{error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-gray-900">Notificaciones Emergentes</h2>
        <p className="text-sm text-gray-500 mt-1 max-w-3xl">
          Active o desactive los avisos flotantes que aparecen en la esquina de la pantalla.
          El historial de la campanita no se ve afectado: aquí solo se controla el aviso
          emergente.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-teal-50 border border-teal-200">
          <div className="flex items-center gap-2 mb-1">
            <i className="ri-notification-3-line text-teal-700"></i>
            <span className="text-sm font-semibold text-teal-900">Avisos activos</span>
          </div>
          <p className="text-xs text-teal-800">
            El usuario recibe todos los avisos emergentes que le correspondan.
          </p>
        </div>
        <div className="p-4 rounded-xl bg-sky-50 border border-sky-200">
          <div className="flex items-center gap-2 mb-1">
            <i className="ri-shield-check-line text-sky-700"></i>
            <span className="text-sm font-semibold text-sky-900">Solo Control TLC</span>
          </div>
          <p className="text-xs text-sky-800">
            Solo aparece el aviso emergente cuando hay POs con documentos faltantes de TLC.
          </p>
        </div>
        <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
          <div className="flex items-center gap-2 mb-1">
            <i className="ri-notification-off-line text-gray-700"></i>
            <span className="text-sm font-semibold text-gray-900">Avisos apagados</span>
          </div>
          <p className="text-xs text-gray-700">
            No aparece ningún aviso emergente; la campanita sigue funcionando igual.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="relative w-full sm:max-w-md">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm"></i>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o correo"
            className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500 whitespace-nowrap">
          <i className="ri-user-settings-line"></i>
          {totalPersonalizados} usuario(s) con preferencia guardada
        </div>
      </div>

      {mensaje && (
        <div
          className={`mb-4 rounded-lg p-3 flex items-start gap-2 border ${
            mensaje.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <i
            className={`${
              mensaje.tipo === 'ok' ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'
            } mt-0.5 flex-shrink-0`}
          ></i>
          <p className="text-sm">{mensaje.texto}</p>
        </div>
      )}

      <div className="border border-gray-200 rounded-xl overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-3 bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase tracking-wider">
          <div className="col-span-5">Usuario</div>
          <div className="col-span-2 text-center">Emergentes</div>
          <div className="col-span-2 text-center">Solo TLC</div>
          <div className="col-span-3 text-right">Origen</div>
        </div>

        <div className="divide-y divide-gray-100">
          {filtrados.map((usuario) => {
            const clave = normalizarEmailToast(usuario.email);
            const tienePreferencia = Boolean(config[clave]);
            const estado = estadoEfectivo(usuario, config);
            const activo = usuario.estado === 'Activo';

            return (
              <div
                key={usuario.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 md:items-center px-4 py-3.5 hover:bg-gray-50"
              >
                <div className="col-span-5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-gray-900 truncate">
                      {usuario.nombre || 'Sin nombre'}
                    </span>
                    {!activo && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 whitespace-nowrap">
                        Inactivo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 truncate">{usuario.email}</p>
                  {usuario.rol && (
                    <p className="text-[11px] text-gray-400 truncate mt-0.5">{usuario.rol}</p>
                  )}
                </div>

                <div className="col-span-2 flex md:justify-center items-center gap-2">
                  <span className="md:hidden text-xs font-medium text-gray-500">Emergentes</span>
                  <Interruptor
                    activo={estado.habilitadas}
                    etiqueta={`Activar avisos emergentes para ${usuario.email}`}
                    onCambiar={() => aplicarCambio(usuario, { habilitadas: !estado.habilitadas })}
                  />
                </div>

                <div className="col-span-2 flex md:justify-center items-center gap-2">
                  <span className="md:hidden text-xs font-medium text-gray-500">Solo TLC</span>
                  <Interruptor
                    activo={estado.soloTlc}
                    deshabilitado={!estado.habilitadas}
                    etiqueta={`Recibir solo avisos de Control TLC para ${usuario.email}`}
                    onCambiar={() => aplicarCambio(usuario, { soloTlc: !estado.soloTlc })}
                  />
                </div>

                <div className="col-span-3 flex md:justify-end items-center gap-2">
                  {tienePreferencia ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-100 whitespace-nowrap">
                      <i className="ri-user-settings-line"></i>
                      Personalizado
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 whitespace-nowrap"
                      title="Se aplican las reglas generales del sistema"
                    >
                      <i className="ri-settings-3-line"></i>
                      Reglas del sistema
                    </span>
                  )}
                  {tienePreferencia && (
                    <button
                      type="button"
                      onClick={() => restablecerUsuario(usuario)}
                      className="p-1.5 text-gray-500 hover:bg-gray-100 rounded cursor-pointer"
                      title="Volver a las reglas del sistema"
                    >
                      <i className="ri-arrow-go-back-line text-base"></i>
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {filtrados.length === 0 && (
            <div className="text-center py-10">
              <i className="ri-user-search-line text-4xl text-gray-300 mb-2"></i>
              <p className="text-sm text-gray-500">No se encontraron usuarios</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs text-gray-500 flex items-start gap-1.5 max-w-xl">
          <i className="ri-information-line mt-0.5"></i>
          Los cambios se aplican a cada usuario en su próxima consulta de notificaciones, sin
          necesidad de reiniciar la sesión.
        </p>
        <button
          type="button"
          onClick={guardar}
          disabled={guardando || !cambiosPendientes}
          className="px-6 py-2.5 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {guardando ? (
            <>
              <i className="ri-loader-4-line animate-spin mr-2"></i>
              Guardando...
            </>
          ) : (
            <>
              <i className="ri-save-line mr-2"></i>
              Guardar cambios
            </>
          )}
        </button>
      </div>
    </div>
  );
}