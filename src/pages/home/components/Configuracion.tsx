import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { cargarRutas, guardarRutas, type RutaLogistica } from '../../../lib/rutas';
import { obtenerEmailsUsuarios } from '../../../lib/usuarios';
import MatrizPermisos from './MatrizPermisos';
import NotificacionesToastConfig from './configuracion/NotificacionesToastConfig';

interface ConfiguracionProps {
  onPermisosActualizados?: (matriz: Record<string, string[]>) => void;
}

// La respuesta de una función de Supabase con error no trae el mensaje del
// servidor en `message`, sino en el cuerpo de la respuesta. Este ayudante
// recupera ese texto para mostrar la causa real al usuario.
async function describirErrorFuncion(error: unknown): Promise<string> {
  const contexto = (error as { context?: Response })?.context;

  if (contexto && typeof contexto.json === 'function') {
    try {
      const cuerpo = await contexto.clone().json();
      const mensaje =
        (cuerpo as any)?.error ??
        (cuerpo as any)?.message ??
        (cuerpo as any)?.meta?.message;
      if (typeof mensaje === 'string' && mensaje.trim()) return mensaje;
    } catch {
      // Si no es JSON, probamos como texto plano más abajo.
    }

    try {
      const texto = await contexto.clone().text();
      if (texto && texto.trim()) return texto.trim();
    } catch {
      // Sin cuerpo legible.
    }
  }

  const nombreError = (error as { name?: string })?.name ?? '';
  if (nombreError === 'FunctionsFetchError') {
    return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
  }

  const mensaje = (error as { message?: string })?.message;
  if (mensaje && mensaje.trim()) {
    if (/failed to send a request|failed to fetch|networkerror|load failed/i.test(mensaje)) {
      return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
    }
    return mensaje.trim();
  }

  return 'No se pudo completar la operación';
}

export default function Configuracion({ onPermisosActualizados }: ConfiguracionProps) {
  const [activeTab, setActiveTab] = useState('usuarios');
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [formData, setFormData] = useState({
    nombre: '',
    email: '',
    password: '',
    roles: [] as string[],
    departamento: '',
    estado: 'Activo'
  });
  const { perfil } = useAuth();
  const [errorUsuario, setErrorUsuario] = useState('');
  const [creandoUsuario, setCreandoUsuario] = useState(false);

  // Estados para notificaciones de Arribo de Carga
  const [correosNotificacion, setCorreosNotificacion] = useState<string[]>([]);
  const [nuevoCorreo, setNuevoCorreo] = useState('');
  const [loadingCorreos, setLoadingCorreos] = useState(false);
  const [savingCorreos, setSavingCorreos] = useState(false);

  // Estados para la configuración general
  const [configGeneral, setConfigGeneral] = useState({
    nombreEmpresa: '',
    diasAlertaVencimiento: '3',
    tiempoBaja: '30',
    tiempoMedia: '60',
    tiempoAlta: '120'
  });
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Estados para el CRUD de rutas logísticas
  const [rutasConfig, setRutasConfig] = useState<RutaLogistica[]>([]);
  const [loadingRutas, setLoadingRutas] = useState(false);
  const [savingRutas, setSavingRutas] = useState(false);
  const [showRutaModal, setShowRutaModal] = useState(false);
  const [editingRuta, setEditingRuta] = useState<RutaLogistica | null>(null);
  const [nuevoEmailRuta, setNuevoEmailRuta] = useState('');
  const [rutaError, setRutaError] = useState('');
  const [rutaForm, setRutaForm] = useState({
    key: '',
    label: '',
    modulo: 'dropship' as 'dropship' | 'zf',
    emails: [] as string[],
    activa: true,
  });

  // Correos de usuarios registrados (en minúsculas). Sirve para avisar cuando
  // un correo configurado en una ruta NO corresponde a ningún usuario, ya que
  // en ese caso la notificación interna (campanita) nunca le llega.
  const [emailsRegistrados, setEmailsRegistrados] = useState<Set<string>>(new Set());
  const [emailsRegistradosCargado, setEmailsRegistradosCargado] = useState(false);

  // Roles disponibles
  const rolesDisponibles = [
    { 
      id: 'administrador', 
      nombre: 'Administrador', 
      descripcion: 'Acceso completo al sistema',
      color: 'bg-purple-100 text-purple-800 border-purple-300'
    },
    { 
      id: 'gestor_dropship', 
      nombre: 'Gestor Dropship', 
      descripcion: 'Gestión de expedientes Dropship',
      color: 'bg-blue-100 text-blue-800 border-blue-300'
    },
    { 
      id: 'gestor_zf', 
      nombre: 'Gestor ZF', 
      descripcion: 'Gestión de expedientes ZF',
      color: 'bg-green-100 text-green-800 border-green-300'
    },
    { 
      id: 'bodega', 
      nombre: 'Bodega', 
      descripcion: 'Gestión de recepción y almacenamiento',
      color: 'bg-orange-100 text-orange-800 border-orange-300'
    },
    { 
      id: 'documentos', 
      nombre: 'Documentos', 
      descripcion: 'Dashboard, Lista de Expedientes, CCA, Repositorio Docs y Facturas',
      color: 'bg-teal-100 text-teal-800 border-teal-300'
    },
    { 
      id: 'expedientes', 
      nombre: 'Expedientes', 
      descripcion: 'Gestión de Dropship, ZF, Lista de Expedientes y Repositorio Docs',
      color: 'bg-indigo-100 text-indigo-800 border-indigo-300'
    },
    { 
      id: 'cliente', 
      nombre: 'Cliente', 
      descripcion: 'Solo el módulo BL y Contenedor (Agentes de Carga)',
      color: 'bg-amber-100 text-amber-800 border-amber-300'
    }
  ];

  useEffect(() => {
    if (activeTab === 'usuarios') {
      cargarUsuarios();
    } else if (activeTab === 'general') {
      cargarCorreosNotificacion();
      cargarConfigGeneral();
    } else if (activeTab === 'rutas') {
      cargarRutasConfig();
    }
  }, [activeTab]);

  const cargarCorreosNotificacion = async () => {
    try {
      setLoadingCorreos(true);
      const { data, error } = await supabase
        .from('configuracion_sistema')
        .select('valor')
        .eq('clave', 'correos_notificacion_arribo_carga')
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (data && data.valor) {
        setCorreosNotificacion(data.valor as string[]);
      } else {
        setCorreosNotificacion([]);
      }
    } catch (error) {
      console.error('Error al cargar correos de notificación:', error);
      setCorreosNotificacion([]);
    } finally {
      setLoadingCorreos(false);
    }
  };

  const agregarCorreo = () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!nuevoCorreo.trim()) {
      alert('Por favor ingrese un correo electrónico');
      return;
    }
    if (!emailRegex.test(nuevoCorreo)) {
      alert('Por favor ingrese un correo electrónico válido');
      return;
    }
    if (correosNotificacion.includes(nuevoCorreo)) {
      alert('Este correo ya está en la lista');
      return;
    }
    setCorreosNotificacion([...correosNotificacion, nuevoCorreo]);
    setNuevoCorreo('');
  };

  const eliminarCorreo = (correo: string) => {
    setCorreosNotificacion(correosNotificacion.filter(c => c !== correo));
  };

  const cargarConfigGeneral = async () => {
    try {
      const { data, error } = await supabase
        .from('configuracion_sistema')
        .select('valor')
        .eq('clave', 'configuracion_general')
        .maybeSingle();

      if (error) throw error;

      if (data && data.valor && typeof data.valor === 'object') {
        const v = data.valor as any;
        setConfigGeneral({
          nombreEmpresa: v.nombreEmpresa ?? '',
          diasAlertaVencimiento: v.diasAlertaVencimiento ?? '3',
          tiempoBaja: v.tiempoBaja ?? '30',
          tiempoMedia: v.tiempoMedia ?? '60',
          tiempoAlta: v.tiempoAlta ?? '120'
        });
      }
    } catch (error) {
      console.error('Error al cargar configuración general:', error);
    }
  };

  const guardarConfigGeneral = async () => {
    try {
      setSavingGeneral(true);

      const { data: existente } = await supabase
        .from('configuracion_sistema')
        .select('id')
        .eq('clave', 'configuracion_general')
        .maybeSingle();

      if (existente) {
        const { error } = await supabase
          .from('configuracion_sistema')
          .update({
            valor: configGeneral,
            updated_at: new Date().toISOString()
          })
          .eq('clave', 'configuracion_general');

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('configuracion_sistema')
          .insert([{
            clave: 'configuracion_general',
            valor: configGeneral,
            descripcion: 'Configuración general del sistema'
          }]);

        if (error) throw error;
      }

      alert('Configuración guardada correctamente');
    } catch (error: any) {
      console.error('Error al guardar configuración general:', error);
      alert('Error al guardar: ' + (error?.message || 'error desconocido'));
    } finally {
      setSavingGeneral(false);
    }
  };

  const guardarCorreosNotificacion = async () => {
    try {
      setSavingCorreos(true);
      
      // Verificar si existe el registro
      const { data: existente } = await supabase
        .from('configuracion_sistema')
        .select('id')
        .eq('clave', 'correos_notificacion_arribo_carga')
        .single();

      if (existente) {
        // Actualizar
        const { error } = await supabase
          .from('configuracion_sistema')
          .update({ 
            valor: correosNotificacion,
            updated_at: new Date().toISOString()
          })
          .eq('clave', 'correos_notificacion_arribo_carga');

        if (error) throw error;
      } else {
        // Insertar
        const { error } = await supabase
          .from('configuracion_sistema')
          .insert([{
            clave: 'correos_notificacion_arribo_carga',
            valor: correosNotificacion,
            descripcion: 'Lista de correos que reciben notificación cuando un expediente ZF pasa a Arribo de Carga'
          }]);

        if (error) throw error;
      }

      alert('Correos de notificación guardados correctamente');
    } catch (error: any) {
      console.error('Error al guardar correos:', error);
      alert('Error al guardar correos: ' + error.message);
    } finally {
      setSavingCorreos(false);
    }
  };

  // ─── CRUD de rutas logísticas ───
  const cargarRutasConfig = async () => {
    try {
      setLoadingRutas(true);
      const data = await cargarRutas(true);
      setRutasConfig(data);
      // Cargamos los correos registrados para poder marcar los que no existen como usuario.
      cargarEmailsRegistrados();
    } catch (error) {
      console.error('Error al cargar rutas:', error);
    } finally {
      setLoadingRutas(false);
    }
  };

  // Carga el conjunto de correos que sí corresponden a usuarios registrados.
  const cargarEmailsRegistrados = async () => {
    try {
      const set = await obtenerEmailsUsuarios();
      setEmailsRegistrados(set);
      setEmailsRegistradosCargado(true);
    } catch (error) {
      console.error('Error al cargar correos registrados:', error);
      setEmailsRegistradosCargado(false);
    }
  };

  // Determina si un correo corresponde a un usuario registrado.
  // Si todavía no se pudo cargar la lista, no marcamos falsos negativos.
  const esEmailRegistrado = (email: string): boolean => {
    if (!emailsRegistradosCargado) return true;
    return emailsRegistrados.has(email.trim().toLowerCase());
  };

  const abrirNuevaRuta = () => {
    setEditingRuta(null);
    setRutaError('');
    setNuevoEmailRuta('');
    setRutaForm({ key: '', label: '', modulo: 'dropship', emails: [], activa: true });
    setShowRutaModal(true);
    cargarEmailsRegistrados();
  };

  const abrirEditarRuta = (ruta: RutaLogistica) => {
    setEditingRuta(ruta);
    setRutaError('');
    setNuevoEmailRuta('');
    setRutaForm({
      key: ruta.key,
      label: ruta.label,
      modulo: ruta.modulo,
      emails: [...ruta.emails],
      activa: ruta.activa !== false,
    });
    setShowRutaModal(true);
    cargarEmailsRegistrados();
  };

  const agregarEmailRuta = () => {
    const email = nuevoEmailRuta.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) return;
    if (!emailRegex.test(email)) {
      setRutaError('Ingrese un correo electrónico válido');
      return;
    }
    if (rutaForm.emails.includes(email)) {
      setRutaError('Ese correo ya está en la lista');
      return;
    }
    setRutaError('');
    setRutaForm((prev) => ({ ...prev, emails: [...prev.emails, email] }));
    setNuevoEmailRuta('');
  };

  const eliminarEmailRuta = (email: string) => {
    setRutaForm((prev) => ({ ...prev, emails: prev.emails.filter((e) => e !== email) }));
  };

  const guardarRuta = async () => {
    const key = rutaForm.key.trim();
    const label = rutaForm.label.trim();

    if (!key || !label) {
      setRutaError('El nombre corto y la descripción son obligatorios');
      return;
    }

    const duplicado = rutasConfig.some(
      (r) => r.key.trim().toLowerCase() === key.toLowerCase() && r.id !== editingRuta?.id
    );
    if (duplicado) {
      setRutaError('Ya existe una ruta con ese nombre corto');
      return;
    }

    let nuevaLista: RutaLogistica[];
    if (editingRuta) {
      nuevaLista = rutasConfig.map((r) =>
        r.id === editingRuta.id
          ? {
              ...r,
              key,
              label,
              modulo: rutaForm.modulo,
              emails: rutaForm.emails,
              activa: rutaForm.activa,
            }
          : r
      );
    } else {
      nuevaLista = [
        ...rutasConfig,
        {
          id: `ruta-${crypto.randomUUID()}`,
          key,
          label,
          modulo: rutaForm.modulo,
          emails: rutaForm.emails,
          activa: rutaForm.activa,
        },
      ];
    }

    try {
      setSavingRutas(true);
      await guardarRutas(nuevaLista);
      setRutasConfig(nuevaLista);
      setShowRutaModal(false);
      setEditingRuta(null);
    } catch (error: any) {
      setRutaError('Error al guardar: ' + (error?.message || 'error desconocido'));
    } finally {
      setSavingRutas(false);
    }
  };

  const eliminarRuta = async (ruta: RutaLogistica) => {
    if (!confirm(`¿Eliminar la ruta "${ruta.label}"? Los expedientes existentes conservarán su valor actual.`)) return;
    const nuevaLista = rutasConfig.filter((r) => r.id !== ruta.id);
    try {
      setSavingRutas(true);
      await guardarRutas(nuevaLista);
      setRutasConfig(nuevaLista);
    } catch (error: any) {
      alert('Error al eliminar la ruta: ' + (error?.message || 'error desconocido'));
    } finally {
      setSavingRutas(false);
    }
  };

  const toggleActivaRuta = async (ruta: RutaLogistica) => {
    const nuevaLista = rutasConfig.map((r) =>
      r.id === ruta.id ? { ...r, activa: !(r.activa !== false) } : r
    );
    try {
      setSavingRutas(true);
      await guardarRutas(nuevaLista);
      setRutasConfig(nuevaLista);
    } catch (error: any) {
      alert('Error al actualizar la ruta: ' + (error?.message || 'error desconocido'));
    } finally {
      setSavingRutas(false);
    }
  };

  const cargarUsuarios = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('usuarios')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setUsuarios(data || []);
    } catch (error) {
      console.error('Error al cargar usuarios:', error);
    } finally {
      setLoading(false);
    }
  };

  // Convierte nombres o ids de rol al id interno del formulario.
  const rolesAIds = (valores: string[]): string[] =>
    valores
      .map((valor) => {
        const v = valor.trim().toLowerCase();
        const porId = rolesDisponibles.find((r) => r.id === v);
        if (porId) return porId.id;
        const porNombre = rolesDisponibles.find((r) => r.nombre.toLowerCase() === v);
        return porNombre ? porNombre.id : null;
      })
      .filter((v): v is string => Boolean(v));

  const toggleRole = (roleId: string) => {
    setFormData(prev => {
      const roles = prev.roles.includes(roleId)
        ? prev.roles.filter(r => r !== roleId)
        : [...prev.roles, roleId];
      return { ...prev, roles };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (formData.roles.length === 0) {
      alert('Debe seleccionar al menos un rol');
      return;
    }

    setErrorUsuario('');

    try {
      const rolesString = formData.roles.join(',');
      const nombresRolesSel = formData.roles
        .map((roleId) => rolesDisponibles.find((r) => r.id === roleId)?.nombre)
        .filter((nombre): nombre is string => Boolean(nombre));
      const rolesParaGuardar = nombresRolesSel.length > 0 ? nombresRolesSel.join(',') : rolesString;

      if (editingUser) {
        // Actualizar usuario existente
        const { error } = await supabase
          .from('usuarios')
          .update({
            nombre: formData.nombre,
            rol: rolesParaGuardar,
            departamento: formData.departamento,
            estado: formData.estado
          })
          .eq('id', editingUser.id);

        if (error) throw error;

        // Sincronizar usuario_roles: borrar existentes y crear nuevos
        await supabase.from('usuario_roles').delete().eq('usuario_id', editingUser.id);
        
        const rolesInserts = formData.roles.map(roleId => {
          const roleNombre = rolesDisponibles.find(r => r.id === roleId)?.nombre;
          return roleNombre ? { usuario_id: editingUser.id, rol_nombre: roleNombre } : null;
        }).filter(Boolean);

        if (rolesInserts.length > 0) {
          // Obtener IDs de la tabla roles
          const { data: rolesData } = await supabase.from('roles').select('id, nombre');
          const rolMap: Record<string, string> = {};
          (rolesData || []).forEach((r: any) => { rolMap[r.nombre] = r.id; });

          const insertsConId = rolesInserts
            .map((ri: any) => ({ usuario_id: ri.usuario_id, rol_id: rolMap[ri.rol_nombre] }))
            .filter((ri: any) => ri.rol_id);

          if (insertsConId.length > 0) {
            await supabase.from('usuario_roles').insert(insertsConId);
          }
        }
      } else {
        // Crear nuevo usuario con Supabase Auth
        if (!formData.password || formData.password.length < 6) {
          alert('La contraseña debe tener al menos 6 caracteres');
          return;
        }

        // El backend crea la cuenta de acceso, el perfil y los roles de una sola
        // vez. Así no dependemos de los permisos del navegador ni de dos pasos.
        setCreandoUsuario(true);

        const { data: respuestaCreacion, error: errorCreacion } = await supabase.functions.invoke(
          'admin-usuarios',
          {
            body: {
              accion: 'crear',
              email: formData.email.trim().toLowerCase(),
              password: formData.password,
              nombre: formData.nombre,
              rol: rolesParaGuardar,
              roles: nombresRolesSel,
              departamento: formData.departamento,
              estado: formData.estado,
            },
          }
        );

        if (errorCreacion) {
          throw new Error(await describirErrorFuncion(errorCreacion));
        }
        if (respuestaCreacion?.error) {
          throw new Error(respuestaCreacion.error);
        }
        if (!respuestaCreacion?.id) {
          throw new Error('El servidor no devolvió el identificador del nuevo usuario');
        }
        if (respuestaCreacion?.advertencia) {
          console.warn('Aviso al crear usuario:', respuestaCreacion.advertencia);
        }

        // Comprobamos que el perfil realmente quedó guardado.
        const { data: perfilCreado, error: errorVerificacion } = await supabase
          .from('usuarios')
          .select('id')
          .eq('id', respuestaCreacion.id)
          .maybeSingle();

        if (errorVerificacion) {
          throw new Error(
            `La cuenta se creó, pero no se pudo verificar el perfil: ${errorVerificacion.message}`
          );
        }
        if (!perfilCreado) {
          throw new Error(
            'La cuenta de acceso se creó, pero el perfil no quedó guardado. Vuelve a intentarlo con el mismo correo: el sistema reutilizará esa cuenta.'
          );
        }
      }

      setShowModal(false);
      setEditingUser(null);
      setFormData({
        nombre: '',
        email: '',
        password: '',
        roles: [],
        departamento: '',
        estado: 'Activo'
      });
      cargarUsuarios();
    } catch (error: any) {
      console.error('Error al guardar usuario:', error);
      setErrorUsuario(error?.message || 'No se pudo guardar el usuario');
    } finally {
      setCreandoUsuario(false);
    }
  };

  const handleEdit = async (usuario: any) => {
    setEditingUser(usuario);
    setErrorUsuario('');
    
    // Obtener roles desde usuario_roles (nueva estructura)
    let rolesArray: string[] = [];
    
    try {
      const { data: rolesData, error: rolesError } = await supabase
        .from('usuario_roles')
        .select('rol_id, roles!inner(nombre)')
        .eq('usuario_id', usuario.id);

      if (!rolesError && rolesData && rolesData.length > 0) {
        // Mapear nombres de roles a IDs del formulario
        const nombreToId: Record<string, string> = {};
        rolesDisponibles.forEach(r => { nombreToId[r.nombre] = r.id; });
        rolesArray = rolesData
          .map((r: any) => nombreToId[r.roles.nombre])
          .filter(Boolean);
      }
    } catch (e) {
      console.warn('Error consultando usuario_roles, usando fallback:', e);
    }

    // Fallback: parsear del campo rol
    if (rolesArray.length === 0 && usuario.rol) {
      const partes = usuario.rol.includes(',')
        ? usuario.rol.split(',').map((r: string) => r.trim())
        : [usuario.rol];
      rolesArray = rolesAIds(partes);
    }

    setFormData({
      nombre: usuario.nombre,
      email: usuario.email,
      password: '',
      roles: rolesArray,
      departamento: usuario.departamento || '',
      estado: usuario.estado
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Está seguro de eliminar este usuario? Esta acción no se puede deshacer.')) return;

    try {
      // El backend elimina la cuenta de acceso, el perfil y sus roles.
      const { data: respuestaEliminacion, error: errorEliminacion } = await supabase.functions.invoke(
        'admin-usuarios',
        { body: { accion: 'eliminar', usuario_id: id } }
      );

      if (errorEliminacion) {
        throw new Error(await describirErrorFuncion(errorEliminacion));
      }
      if (respuestaEliminacion?.error) {
        throw new Error(respuestaEliminacion.error);
      }

      cargarUsuarios();
    } catch (error: any) {
      console.error('Error al eliminar usuario:', error);
      alert('Error al eliminar usuario: ' + error.message);
    }
  };

  const toggleEstado = async (usuario: any) => {
    try {
      const nuevoEstado = usuario.estado === 'Activo' ? 'Inactivo' : 'Activo';
      const { error } = await supabase
        .from('usuarios')
        .update({ estado: nuevoEstado })
        .eq('id', usuario.id);

      if (error) throw error;
      cargarUsuarios();
    } catch (error: any) {
      console.error('Error al cambiar estado:', error);
      alert('Error al cambiar estado: ' + error.message);
    }
  };

  // Función para obtener los roles de un usuario
  const obtenerRolesUsuario = (rolString: string): string[] => {
    if (!rolString) return [];
    const partes = rolString.includes(',')
      ? rolString.split(',').map((r) => r.trim())
      : [rolString.trim()];
    return partes.filter(Boolean).map((valor) => {
      const porId = rolesDisponibles.find((r) => r.id === valor.toLowerCase());
      if (porId) return porId.nombre;
      const porNombre = rolesDisponibles.find((r) => r.nombre.toLowerCase() === valor.toLowerCase());
      return porNombre ? porNombre.nombre : valor;
    });
  };

  // Verificar si el usuario actual es administrador
  const esAdministrador = perfil?.roles?.includes('Administrador') ?? false;

  // Correos del formulario de ruta que NO están registrados como usuario.
  const emailsRutaSinRegistrar = emailsRegistradosCargado
    ? rutaForm.emails.filter((e) => !emailsRegistrados.has(e.trim().toLowerCase()))
    : [];

  if (!esAdministrador && activeTab === 'usuarios') {
    return (
      <div className="p-8">
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center">
          <i className="ri-error-warning-line text-4xl text-amber-600 mb-3"></i>
          <h3 className="text-lg font-semibold text-amber-900 mb-2">Acceso Restringido</h3>
          <p className="text-amber-700">Solo los administradores pueden gestionar usuarios</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Configuración del Sistema</h1>
        <p className="text-gray-500 mt-2">Administre usuarios y configuraciones generales</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="border-b border-gray-200">
          <div className="flex gap-1 p-2">
            <button
              onClick={() => setActiveTab('usuarios')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'usuarios'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-user-line mr-2"></i>
              Usuarios
            </button>
            <button
              onClick={() => setActiveTab('general')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'general'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-settings-3-line mr-2"></i>
              General
            </button>
            <button
              onClick={() => setActiveTab('rutas')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'rutas'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-route-line mr-2"></i>
              Rutas
            </button>
            <button
              onClick={() => setActiveTab('notificaciones')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'notificaciones'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-notification-3-line mr-2"></i>
              Notificaciones
            </button>
            <button
              onClick={() => setActiveTab('datos')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'datos'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-database-2-line mr-2"></i>
              Datos
            </button>
            <button
              onClick={() => setActiveTab('roles')}
              className={`px-6 py-3 rounded-lg font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'roles'
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <i className="ri-shield-check-line mr-2"></i>
              Roles
            </button>
          </div>
        </div>

        <div className="p-6">
          {activeTab === 'usuarios' && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold text-gray-900">Gestión de Usuarios</h2>
                <button
                  onClick={() => {
                    setEditingUser(null);
                    setErrorUsuario('');
                    setFormData({
                      nombre: '',
                      email: '',
                      password: '',
                      roles: [],
                      departamento: '',
                      estado: 'Activo'
                    });
                    setShowModal(true);
                  }}
                  className="px-4 py-2 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-add-line mr-2"></i>
                  Agregar Usuario
                </button>
              </div>

              {loading ? (
                <div className="text-center py-12">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                  <p className="mt-4 text-gray-600">Cargando usuarios...</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Nombre</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Email</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Roles</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Departamento</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Estado</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usuarios.map((usuario) => {
                        const rolesUsuario = obtenerRolesUsuario(usuario.rol);
                        return (
                          <tr key={usuario.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-3 px-4 text-sm text-gray-900">{usuario.nombre}</td>
                            <td className="py-3 px-4 text-sm text-gray-600">{usuario.email}</td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap gap-1">
                                {rolesUsuario.map((rol) => (
                                  <span
                                    key={rol}
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                      rol === 'Administrador' ? 'bg-purple-100 text-purple-800' :
                                      rol === 'Gestor Dropship' ? 'bg-blue-100 text-blue-800' :
                                      rol === 'Gestor ZF' ? 'bg-green-100 text-green-800' :
                                      rol === 'Bodega' ? 'bg-orange-100 text-orange-800' :
                                      rol === 'Documentos' ? 'bg-teal-100 text-teal-800' :
                                      rol === 'Expedientes' ? 'bg-indigo-100 text-indigo-800' :
                                      rol === 'Cliente' ? 'bg-amber-100 text-amber-800' :
                                      'bg-gray-100 text-gray-800'
                                    }`}
                                  >
                                    {rol}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-sm text-gray-600">{usuario.departamento || '-'}</td>
                            <td className="py-3 px-4">
                              <button
                                onClick={() => toggleEstado(usuario)}
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer ${
                                  usuario.estado === 'Activo' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {usuario.estado}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => handleEdit(usuario)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Editar"
                                >
                                  <i className="ri-edit-line text-lg"></i>
                                </button>
                                <button
                                  onClick={() => handleDelete(usuario.id)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  title="Eliminar"
                                >
                                  <i className="ri-delete-bin-line text-lg"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'general' && (
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-6">Configuración General</h2>
              
              {/* Sección de Notificaciones de Arribo de Carga */}
              <div className="mb-8 p-6 bg-gradient-to-br from-teal-50 to-cyan-50 border border-teal-200 rounded-xl">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 flex items-center justify-center bg-teal-600 rounded-lg flex-shrink-0">
                    <i className="ri-mail-send-line text-white text-xl"></i>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold text-gray-900 mb-1">
                      Notificaciones de Arribo de Carga (ZF)
                    </h3>
                    <p className="text-sm text-gray-600">
                      Configure los correos electrónicos que recibirán notificaciones automáticas cuando un expediente ZF cambie al estado "Arribo de Carga"
                    </p>
                  </div>
                </div>

                {loadingCorreos ? (
                  <div className="text-center py-8">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                    <p className="mt-2 text-sm text-gray-600">Cargando configuración...</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex gap-3">
                      <input
                        type="email"
                        value={nuevoCorreo}
                        onChange={(e) => setNuevoCorreo(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && agregarCorreo()}
                        placeholder="ejemplo@empresa.com"
                        className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                      />
                      <button
                        onClick={agregarCorreo}
                        className="px-6 py-2.5 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <i className="ri-add-line mr-2"></i>
                        Agregar
                      </button>
                    </div>

                    {correosNotificacion.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-gray-700 mb-2">
                          Correos configurados ({correosNotificacion.length}):
                        </p>
                        {correosNotificacion.map((correo, index) => (
                          <div
                            key={index}
                            className="flex items-center justify-between bg-white px-4 py-3 rounded-lg border border-gray-200"
                          >
                            <div className="flex items-center gap-3">
                              <i className="ri-mail-line text-teal-600"></i>
                              <span className="text-sm text-gray-900">{correo}</span>
                            </div>
                            <button
                              onClick={() => eliminarCorreo(correo)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              title="Eliminar"
                            >
                              <i className="ri-delete-bin-line text-lg"></i>
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-6 bg-white rounded-lg border border-gray-200">
                        <i className="ri-mail-line text-4xl text-gray-300 mb-2"></i>
                        <p className="text-sm text-gray-500">No hay correos configurados</p>
                      </div>
                    )}

                    <button
                      onClick={guardarCorreosNotificacion}
                      disabled={savingCorreos}
                      className="w-full px-6 py-3 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {savingCorreos ? (
                        <>
                          <i className="ri-loader-4-line animate-spin mr-2"></i>
                          Guardando...
                        </>
                      ) : (
                        <>
                          <i className="ri-save-line mr-2"></i>
                          Guardar Configuración
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-6 max-w-2xl">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Nombre de la Empresa
                  </label>
                  <input
                    type="text"
                    value={configGeneral.nombreEmpresa}
                    onChange={(e) => setConfigGeneral({ ...configGeneral, nombreEmpresa: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Días de Alerta de Vencimiento
                  </label>
                  <input
                    type="number"
                    value={configGeneral.diasAlertaVencimiento}
                    onChange={(e) => setConfigGeneral({ ...configGeneral, diasAlertaVencimiento: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Tiempo Estimado - Dificultad Baja (minutos)
                  </label>
                  <input
                    type="number"
                    value={configGeneral.tiempoBaja}
                    onChange={(e) => setConfigGeneral({ ...configGeneral, tiempoBaja: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Tiempo Estimado - Dificultad Media (minutos)
                  </label>
                  <input
                    type="number"
                    value={configGeneral.tiempoMedia}
                    onChange={(e) => setConfigGeneral({ ...configGeneral, tiempoMedia: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Tiempo Estimado - Dificultad Alta (minutos)
                  </label>
                  <input
                    type="number"
                    value={configGeneral.tiempoAlta}
                    onChange={(e) => setConfigGeneral({ ...configGeneral, tiempoAlta: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <button
                  onClick={guardarConfigGeneral}
                  disabled={savingGeneral}
                  className="px-6 py-2.5 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingGeneral ? (
                    <>
                      <i className="ri-loader-4-line animate-spin mr-2"></i>
                      Guardando...
                    </>
                  ) : (
                    <>
                      <i className="ri-save-line mr-2"></i>
                      Guardar Cambios
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'rutas' && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">Rutas Logísticas</h2>
                  <p className="text-sm text-gray-500 mt-1">
                    Crea, edita y desactiva las rutas disponibles en todo el sistema. Los cambios se reflejan en el formulario de expedientes, la edición de tickets y la Carga CAA.
                  </p>
                </div>
                <button
                  onClick={abrirNuevaRuta}
                  className="px-4 py-2 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-add-line mr-2"></i>
                  Nueva Ruta
                </button>
              </div>

              {loadingRutas ? (
                <div className="text-center py-12">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                  <p className="mt-4 text-gray-600">Cargando rutas...</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Nombre corto</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Descripción</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Módulo</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Correos de notificación</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Estado</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rutasConfig.map((ruta) => {
                        const activa = ruta.activa !== false;
                        return (
                          <tr key={ruta.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-3 px-4 text-sm font-medium text-gray-900 whitespace-nowrap">{ruta.key}</td>
                            <td className="py-3 px-4 text-sm text-gray-600">{ruta.label}</td>
                            <td className="py-3 px-4">
                              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                ruta.modulo === 'zf' ? 'bg-sky-100 text-sky-800' : 'bg-teal-100 text-teal-800'
                              }`}>
                                {ruta.modulo === 'zf' ? 'ZF' : 'Dropship'}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              {ruta.emails.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {ruta.emails.map((email) => {
                                    const registrado = esEmailRegistrado(email);
                                    return (
                                      <span
                                        key={email}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                          registrado ? 'bg-gray-100 text-gray-700' : 'bg-red-100 text-red-700'
                                        }`}
                                        title={registrado ? 'Usuario registrado' : 'Este correo no corresponde a un usuario registrado: no recibirá la notificación'}
                                      >
                                        {!registrado && <i className="ri-error-warning-line"></i>}
                                        {email}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span className="text-xs text-gray-400">Sin correos</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                onClick={() => toggleActivaRuta(ruta)}
                                disabled={savingRutas}
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                  activa ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {activa ? 'Activa' : 'Inactiva'}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => abrirEditarRuta(ruta)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Editar"
                                >
                                  <i className="ri-edit-line text-lg"></i>
                                </button>
                                <button
                                  onClick={() => eliminarRuta(ruta)}
                                  disabled={savingRutas}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer disabled:opacity-50"
                                  title="Eliminar"
                                >
                                  <i className="ri-delete-bin-line text-lg"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {rutasConfig.length === 0 && (
                    <div className="text-center py-10">
                      <i className="ri-route-line text-4xl text-gray-300 mb-2"></i>
                      <p className="text-sm text-gray-500">No hay rutas configuradas</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'notificaciones' && <NotificacionesToastConfig />}

          {activeTab === 'datos' && (
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-6">Gestión de Datos</h2>
              <div className="space-y-4 max-w-2xl">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <div className="flex items-start gap-3">
                    <i className="ri-information-line text-blue-600 text-xl mt-0.5"></i>
                    <div>
                      <h3 className="font-semibold text-blue-900 mb-1">Respaldo de Datos</h3>
                      <p className="text-sm text-blue-700 mb-3">
                        Cree una copia de seguridad de todos los expedientes y configuraciones
                      </p>
                      <button className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer">
                        <i className="ri-download-line mr-2"></i>
                        Descargar Respaldo
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="flex items-start gap-3">
                    <i className="ri-alert-line text-amber-600 text-xl mt-0.5"></i>
                    <div>
                      <h3 className="font-semibold text-amber-900 mb-1">Limpiar Datos Antiguos</h3>
                      <p className="text-sm text-amber-700 mb-3">
                        Eliminar expedientes con más de 2 años de antigüedad
                      </p>
                      <button className="px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 transition-colors whitespace-nowrap cursor-pointer">
                        <i className="ri-delete-bin-line mr-2"></i>
                        Limpiar Datos
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'roles' && (
            <MatrizPermisos onPermisosActualizados={onPermisosActualizados} />
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">
              {editingUser ? 'Editar Usuario' : 'Agregar Usuario'}
            </h3>
            {errorUsuario && (
              <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                <i className="ri-error-warning-line text-red-600 mt-0.5"></i>
                <p className="text-sm text-red-700">{errorUsuario}</p>
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Nombre <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.nombre}
                  onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                  required
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                  disabled={!!editingUser}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm disabled:bg-gray-100"
                />
                {editingUser && (
                  <p className="text-xs text-gray-500 mt-1">El email no se puede modificar</p>
                )}
              </div>
              {!editingUser && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Contraseña <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    required={!editingUser}
                    minLength={6}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                    placeholder="Mínimo 6 caracteres"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  Roles <span className="text-red-500">*</span>
                </label>
                <div className="space-y-3">
                  {rolesDisponibles.map((rol) => (
                    <div
                      key={rol.id}
                      onClick={() => toggleRole(rol.id)}
                      className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
                        formData.roles.includes(rol.id)
                          ? 'border-teal-500 bg-teal-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center ${
                          formData.roles.includes(rol.id)
                            ? 'border-teal-500 bg-teal-500'
                            : 'border-gray-300'
                        }`}>
                          {formData.roles.includes(rol.id) && (
                            <i className="ri-check-line text-white text-sm"></i>
                          )}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900">{rol.nombre}</span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              rol.id === 'administrador' ? 'bg-purple-100 text-purple-800' :
                              rol.id === 'gestor_dropship' ? 'bg-blue-100 text-blue-800' :
                              rol.id === 'gestor_zf' ? 'bg-green-100 text-green-800' :
                              rol.id === 'bodega' ? 'bg-orange-100 text-orange-800' :
                              rol.id === 'documentos' ? 'bg-teal-100 text-teal-800' :
                              rol.id === 'expedientes' ? 'bg-indigo-100 text-indigo-800' :
                              rol.id === 'cliente' ? 'bg-amber-100 text-amber-800' :
                              'bg-teal-100 text-teal-800'
                            }`}>
                              {rol.id}
                            </span>
                          </div>
                          <p className="text-sm text-gray-600 mt-1">{rol.descripcion}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {formData.roles.length === 0 && (
                  <p className="text-xs text-red-500 mt-2">Debe seleccionar al menos un rol</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Departamento
                </label>
                <input
                  type="text"
                  value={formData.departamento}
                  onChange={(e) => setFormData({ ...formData, departamento: e.target.value })}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Estado
                </label>
                <select
                  value={formData.estado}
                  onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm cursor-pointer"
                >
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setEditingUser(null);
                    setErrorUsuario('');
                  }}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creandoUsuario}
                  className="px-6 py-2 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {creandoUsuario ? 'Guardando...' : editingUser ? 'Actualizar' : 'Crear'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showRutaModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-semibold text-gray-900 mb-4">
              {editingRuta ? 'Editar Ruta Logística' : 'Nueva Ruta Logística'}
            </h3>

            {rutaError && (
              <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2">
                <i className="ri-error-warning-line text-red-600"></i>
                <p className="text-sm text-red-700">{rutaError}</p>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Nombre corto <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={rutaForm.key}
                  onChange={(e) => setRutaForm({ ...rutaForm, key: e.target.value })}
                  placeholder="Ej: Directo CR - EPA CR"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">Es el valor que se guarda en cada expediente. Debe ser único.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Descripción <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={rutaForm.label}
                  onChange={(e) => setRutaForm({ ...rutaForm, label: e.target.value })}
                  placeholder="Ej: Directo CR - FERRETERIA EPA, S.A."
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">Es el texto que se muestra en los selectores del sistema.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Módulo</label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setRutaForm({ ...rutaForm, modulo: 'dropship' })}
                    className={`flex-1 py-2.5 rounded-lg border-2 text-sm font-medium transition-colors cursor-pointer ${
                      rutaForm.modulo === 'dropship'
                        ? 'border-teal-500 bg-teal-50 text-teal-700'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    }`}
                  >
                    <i className="ri-ship-line mr-2"></i>
                    Dropship
                  </button>
                  <button
                    type="button"
                    onClick={() => setRutaForm({ ...rutaForm, modulo: 'zf' })}
                    className={`flex-1 py-2.5 rounded-lg border-2 text-sm font-medium transition-colors cursor-pointer ${
                      rutaForm.modulo === 'zf'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    }`}
                  >
                    <i className="ri-building-line mr-2"></i>
                    Zona Franca (ZF)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Correos de notificación (Carga CAA)
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Debe ser el correo con el que <strong>inicia sesión el usuario</strong>. Si el correo no está registrado, la notificación de la campanita no le llega.
                </p>
                <div className="flex gap-3">
                  <input
                    type="email"
                    value={nuevoEmailRuta}
                    onChange={(e) => setNuevoEmailRuta(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), agregarEmailRuta())}
                    placeholder="ejemplo@empresa.com"
                    className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                  <button
                    type="button"
                    onClick={agregarEmailRuta}
                    className="px-5 py-2.5 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <i className="ri-add-line mr-1"></i>
                    Agregar
                  </button>
                </div>
                {rutaForm.emails.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {rutaForm.emails.map((email) => {
                      const registrado = esEmailRegistrado(email);
                      return (
                        <div
                          key={email}
                          className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                            registrado ? 'bg-gray-50 border-gray-200' : 'bg-red-50 border-red-200'
                          }`}
                        >
                          <span className="text-sm text-gray-800 flex items-center gap-2 min-w-0">
                            <i className="ri-mail-line text-teal-600"></i>
                            <span className="truncate">{email}</span>
                            {!registrado && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 whitespace-nowrap flex-shrink-0">
                                <i className="ri-error-warning-line"></i>
                                No registrado
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => eliminarEmailRuta(email)}
                            className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer flex-shrink-0"
                          >
                            <i className="ri-close-line"></i>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {emailsRutaSinRegistrar.length > 0 && (
                  <div className="mt-3 bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
                    <i className="ri-error-warning-line text-amber-600 mt-0.5 flex-shrink-0"></i>
                    <p className="text-xs text-amber-800">
                      {emailsRutaSinRegistrar.length === 1
                        ? 'El correo marcado como "No registrado" no corresponde a ningún usuario del sistema, así que no recibirá la notificación en la campanita. Verifica que sea el correo con el que inicia sesión el usuario.'
                        : `${emailsRutaSinRegistrar.length} correos no corresponden a usuarios del sistema y no recibirán notificaciones en la campanita. Verifica que sean los correos con los que inician sesión.`}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setRutaForm({ ...rutaForm, activa: !rutaForm.activa })}
                  className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors cursor-pointer ${
                    rutaForm.activa ? 'bg-green-500' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      rutaForm.activa ? 'translate-x-8' : 'translate-x-1'
                    }`}
                  />
                </button>
                <span className="text-sm text-gray-700">
                  {rutaForm.activa ? 'Ruta activa (visible en el sistema)' : 'Ruta inactiva (oculta en los selectores)'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-6">
              <button
                type="button"
                onClick={() => {
                  setShowRutaModal(false);
                  setEditingRuta(null);
                }}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={guardarRuta}
                disabled={savingRutas}
                className="px-6 py-2 bg-teal-600 text-white rounded-lg font-medium hover:bg-teal-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingRutas ? 'Guardando...' : editingRuta ? 'Actualizar' : 'Crear'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
