import { useState, useRef, useCallback, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { cargarRutasActivas, type RutaLogistica } from '../../../lib/rutas';
import { crearNotificacion, notificarCargaCAA } from '../../../lib/notificaciones';
import { hoyLocal } from '../../../lib/fechas';
import { useAuth } from '../../../contexts/AuthContext';
import { useSoloLectura } from '@/hooks/useSoloLectura';
import { useAutocorrector } from '@/hooks/useAutocorrector';
import { parsePOs, normalizarPO } from '@/lib/documentos';
import type { DocEntry } from '@/lib/documentos';
import { subirDocumento } from '@/lib/storageDocumentos';
import { sincronizarDocumentosBandeja } from '@/lib/ragaBandeja';

const USUARIOS_CARGA_CAA = ['lchavala', 'smcdonald', 'mpaniagua'];

interface ArchivoSeleccionado {
  id: string;
  file: File;
  esFactura: boolean;
  esPackingList: boolean;
}

interface POItem {
  id: string;
  value: string;
}

interface SolicitudCreada {
  pos: string[];
  id: string;
  modulo: string;
}

export default function CargaDocumentosCAA() {
  const { perfil } = useAuth();
  const soloLectura = useSoloLectura();
  const { corregir } = useAutocorrector();
  const [tipoModulo, setTipoModulo] = useState<'dropship' | 'zf' | null>(null);
  const [tipoRuta, setTipoRuta] = useState<string>('');
  const [blCargado, setBlCargado] = useState(false);
  const [numeroBl, setNumeroBl] = useState('');
  const [numeroContenedor, setNumeroContenedor] = useState('');
  const [tcCargado, setTcCargado] = useState(false);
  const [aplicaTLC, setAplicaTLC] = useState(false);
  const [files, setFiles] = useState<ArchivoSeleccionado[]>([]);
  const [pos, setPos] = useState<POItem[]>([{ id: crypto.randomUUID(), value: '' }]);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [solicitudesCreadas, setSolicitudesCreadas] = useState<SolicitudCreada[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [comentario, setComentario] = useState('');
  const [autorizado, setAutorizado] = useState<boolean>(true);
  const [rutas, setRutas] = useState<RutaLogistica[]>([]);

  useEffect(() => {
    const verificarAutorizacion = async () => {
      // Los administradores siempre tienen acceso a Carga CAA
      const esAdministrador = perfil?.roles?.includes('Administrador') ?? false;
      if (esAdministrador) {
        setAutorizado(true);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (user?.email) {
        const email = user.email.toLowerCase();
        const esAutorizado = USUARIOS_CARGA_CAA.some(u => 
          email.startsWith(u.toLowerCase() + '@') || email === u.toLowerCase()
        );
        setAutorizado(esAutorizado);
      } else {
        setAutorizado(false);
      }
    };
    verificarAutorizacion();
  }, [perfil]);

  useEffect(() => {
    const cargar = () => { cargarRutasActivas().then(setRutas); };
    cargar();
    // Refresca el selector cuando se guardan cambios en Configuración → Rutas
    window.addEventListener('rutasActualizadas', cargar);
    return () => window.removeEventListener('rutasActualizadas', cargar);
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer.files).filter(f => {
      const ext = f.name.split('.').pop()?.toLowerCase();
      return ['pdf', 'xlsx', 'xls', 'xlsm', 'csv', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext || '');
    });
    setFiles(prev => [
      ...prev,
      ...droppedFiles.map((f) => ({ id: crypto.randomUUID(), file: f, esFactura: false, esPackingList: false })),
    ]);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selected = Array.from(e.target.files).filter(f => {
        const ext = f.name.split('.').pop()?.toLowerCase();
        return ['pdf', 'xlsx', 'xls', 'xlsm', 'csv', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext || '');
      });
      setFiles(prev => [
        ...prev,
        ...selected.map((f) => ({ id: crypto.randomUUID(), file: f, esFactura: false, esPackingList: false })),
      ]);
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const toggleFactura = (id: string) => {
    setFiles(prev => prev.map(f => (f.id === id ? { ...f, esFactura: !f.esFactura } : f)));
  };

  const togglePackingList = (id: string) => {
    setFiles(prev => prev.map(f => (f.id === id ? { ...f, esPackingList: !f.esPackingList } : f)));
  };

  const addPO = () => {
    setPos(prev => [...prev, { id: crypto.randomUUID(), value: '' }]);
  };

  const updatePO = (id: string, value: string) => {
    setPos(prev => prev.map(po => po.id === id ? { ...po, value } : po));
  };

  const removePO = (id: string) => {
    if (pos.length === 1) return;
    setPos(prev => prev.filter(po => po.id !== id));
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') return { icon: 'ri-file-pdf-line', color: 'text-red-500', bg: 'bg-red-50' };
    if (['xlsx', 'xls', 'xlsm'].includes(ext || '')) return { icon: 'ri-file-excel-line', color: 'text-green-500', bg: 'bg-green-50' };
    if (ext === 'csv') return { icon: 'ri-file-text-line', color: 'text-teal-500', bg: 'bg-teal-50' };
    if (['doc', 'docx'].includes(ext || '')) return { icon: 'ri-file-word-line', color: 'text-sky-500', bg: 'bg-sky-50' };
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext || '')) return { icon: 'ri-image-line', color: 'text-orange-500', bg: 'bg-orange-50' };
    return { icon: 'ri-file-line', color: 'text-gray-500', bg: 'bg-gray-50' };
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const sanitizeFileName = (name: string): string => {
    const dotIndex = name.lastIndexOf('.');
    const base = dotIndex > 0 ? name.substring(0, dotIndex) : name;
    const ext = dotIndex > 0 ? name.substring(dotIndex) : '';
    const sanitized = base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // quita acentos
      .replace(/[^a-zA-Z0-9_-]/g, '_') // reemplaza espacios y caracteres especiales
      .replace(/_+/g, '_')              // colapsa guiones bajos múltiples
      .replace(/^_|_$/g, '');           // quita guiones al inicio/final
    return sanitized + ext;
  };

  const handleSubmit = async () => {
    setError(null);
    const posValidas = pos.map(p => p.value.trim()).filter(v => v !== '');

    if (!tipoModulo) {
      setError('Selecciona el tipo de módulo (Dropship o ZF).');
      return;
    }
    if (!tipoRuta) {
      setError('Selecciona la ruta logística.');
      return;
    }
    if (files.length === 0) {
      setError('Debes adjuntar al menos un documento.');
      return;
    }
    if (posValidas.length === 0) {
      setError('Debes ingresar al menos una PO.');
      return;
    }

    setSubmitting(true);

    try {
      // ─── VALIDACIÓN: ninguna PO puede repetirse (ni en el formulario ni ya existente) ───

      // 1) Duplicados DENTRO del mismo formulario (comparación exacta, normalizada)
      const normFormulario = posValidas.map(normalizarPO);
      const repetidasInternas = [...new Set(
        posValidas.filter((_, i) => normFormulario.indexOf(normFormulario[i]) !== i)
      )];
      if (repetidasInternas.length > 0) {
        setError(
          `${repetidasInternas.length > 1 ? 'Estas POs están repetidas' : 'Esta PO está repetida'} en el formulario: ${repetidasInternas.join(', ')}. Quita las repetidas para continuar.`
        );
        setSubmitting(false);
        return;
      }

      // 2) Verificar si alguna PO ya existe en documentos_caa O expedientes.
      //    Filtramos en el servidor con ILIKE (trae solo candidatas) y luego hacemos
      //    comparación EXACTA por PO completa (no por substring).
      const posDuplicadas: string[] = [];

      try {
        const orFilter = posValidas
          .map(po => `po_tiquetera.ilike.%${po}%`)
          .join(',');

        const [resCAA, resExp] = await Promise.all([
          supabase.from('documentos_caa').select('po_tiquetera').or(orFilter),
          supabase.from('expedientes').select('po_tiquetera').or(orFilter),
        ]);

        // Fail-closed: si la verificación falla, NO dejamos continuar
        // (antes solo se logueaba el error y se permitía el insert → duplicados).
        if (resCAA.error || resExp.error) {
          console.error('Validación PO - Error documentos_caa:', resCAA.error);
          console.error('Validación PO - Error expedientes:', resExp.error);
          setError('No se pudo verificar si las POs ya existen. Revisa tu conexión e intenta de nuevo.');
          setSubmitting(false);
          return;
        }

        // Set de POs ya existentes — cada fila puede traer varias unidas con " / "
        const existentes = new Set<string>();
        for (const fila of [...(resCAA.data || []), ...(resExp.data || [])]) {
          for (const po of parsePOs(fila.po_tiquetera)) {
            existentes.add(normalizarPO(po));
          }
        }

        for (const poVal of posValidas) {
          if (existentes.has(normalizarPO(poVal))) posDuplicadas.push(poVal);
        }
      } catch (fetchErr: any) {
        console.error('Validación PO - Error:', fetchErr);
        setError('Error de conexión al validar las POs. Revisa tu conexión e intenta de nuevo.');
        setSubmitting(false);
        return;
      }

      if (posDuplicadas.length > 0) {
        setError(
          `La${posDuplicadas.length > 1 ? 's' : ''} siguiente${posDuplicadas.length > 1 ? 's' : ''} PO${posDuplicadas.length > 1 ? 's' : ''} ya existe${posDuplicadas.length > 1 ? 'n' : ''} asociada${posDuplicadas.length > 1 ? 's' : ''} a documentos: ${posDuplicadas.join(', ')}. No se puede duplicar.`
        );
        setSubmitting(false);
        return;
      }
      // ─── FIN VALIDACIÓN ───

      // Obtener usuario actual
      const { data: { user } } = await supabase.auth.getUser();
      let nombreUsuario = 'Sistema';

      if (user?.email) {
        const { data: usuarioData } = await supabase
          .from('usuarios')
          .select('nombre')
          .eq('email', user.email)
          .maybeSingle();
        if (usuarioData) nombreUsuario = usuarioData.nombre;
      }

      // Subir archivos a Storage de a UNO. En paralelo se saturan las conexiones
      // del navegador y la verificación de la subida nunca puede completarse.
      const entradasDocumentos: DocEntry[] = [];
      for (const item of files) {
        // eslint-disable-next-line no-await-in-loop
        const url = await subirDocumento(item.file, { carpeta: 'caa' });
        if (!url) continue;
        const tipo = item.esFactura ? 'factura' : item.esPackingList ? 'packing_list' : null;
        entradasDocumentos.push({ url, tipo } as DocEntry);
      }

      // Guardar en Documentación — NO se crea ticket aún
      const ahora = new Date().toISOString();
      const hoy = hoyLocal();
      const posCombinadas = posValidas.join(' / ');

      const { data: docCAA, error: insertError } = await supabase
        .from('documentos_caa')
        .insert([{
          po_tiquetera: posCombinadas,
          tipo_po: tipoRuta,
          solicitante: nombreUsuario,
          fecha_solicitud: hoy,
          prioridad: 'Media',
          prioridad_urgente: false,
          motivo_urgencia: null,
          dificultad: 'Media',
          tiempo_minutos: 0,
          dias_entrega: 0,
          fecha_requerimiento: hoy,
          exp_id: 'Por Asignar',
          doc: entradasDocumentos,
          lineas_oc: 0,
          bl_cargado: blCargado,
          packing_list_cargado: files.some(f => f.esPackingList),
          numero_bl: numeroBl.trim() || null,
          numero_contenedor: numeroContenedor.trim() || null,
          tc_cargado: tcCargado,
          aplica_tlc: aplicaTLC,
          fecha_creacion_expediente: hoy,
          estado_expediente: 'Documentación',
          responsable_creacion: nombreUsuario,
          instrucciones_adicionales: comentario.trim() || null,
          tipo_modulo: tipoModulo,
          created_at: ahora
        }])
        .select()
        .single();

      if (insertError) throw new Error(`Error al guardar en Documentación: ${insertError.message}`);

      // ─── AUDITORÍA: Registrar creación inicial en documento_modificaciones ───
      try {
        await supabase.from('documento_modificaciones').insert([{
          registro_id: docCAA.id,
          tabla_origen: 'documentos_caa',
          exp_id: 'Por Asignar',
          po_tiquetera: posCombinadas,
          usuario: nombreUsuario,
          usuario_email: user?.email || '',
          accion: `Creó el registro con ${entradasDocumentos.length} documento(s)`,
          detalle: {
            tipo: 'creacion_inicial',
            modulo: tipoModulo,
            ruta: tipoRuta,
            bl_cargado: blCargado,
            numero_bl: numeroBl.trim() || null,
            numero_contenedor: numeroContenedor.trim() || null,
            packing_list_cargado: files.some(f => f.esPackingList),
            tc_cargado: tcCargado,
            aplica_tlc: aplicaTLC,
            total_documentos: entradasDocumentos.length,
          },
          documentos_anteriores: [],
          documentos_nuevos: entradasDocumentos,
        }]);
      } catch (auditErr: any) {
        console.error('[Auditoría] Error al registrar creación en documento_modificaciones:', auditErr.message || auditErr);
      }
      // ─── FIN AUDITORÍA ───

      // === Etapa y ETD desde Raga ===
      // Apenas la fila entra a la bandeja se piden los dos datos, sin esperar
      // el barrido de las 2 horas. El envío no bloquea el guardado.
      void sincronizarDocumentosBandeja([docCAA.id]).then((res) => {
        if (!res.ok) {
          console.warn('[Bandeja] No se pudo obtener Etapa/ETD desde Raga:', res.error);
        }
      });

      // === Notificación ===
      crearNotificacion({
        poTiquetera: posCombinadas,
        solicitante: nombreUsuario,
        responsable: nombreUsuario,
        usuarioGenero: nombreUsuario,
        tipo: 'documento_agregado',
        mensaje: `${nombreUsuario} subió ${entradasDocumentos.length} documento(s) a Repositorio Docs para las POs: ${posValidas.slice(0, 3).join(', ')}${posValidas.length > 3 ? ' y más' : ''} (${tipoModulo === 'dropship' ? 'Dropship' : 'ZF'})`,
        icono: 'ri-file-upload-line',
      });

      // === Notificación por ruta logística ===
      notificarCargaCAA({
        ruta: tipoRuta,
        poTiquetera: posCombinadas,
        usuarioGenero: nombreUsuario,
        tipoModulo: tipoModulo,
        totalDocumentos: entradasDocumentos.length,
      });

      setSolicitudesCreadas([{ pos: posValidas, id: docCAA.id, modulo: tipoModulo }]);
      // Reset form
      setFiles([]);
      setPos([{ id: crypto.randomUUID(), value: '' }]);
      setTipoModulo(null);
      setTipoRuta('');
      setBlCargado(false);
      setNumeroBl('');
      setNumeroContenedor('');
      setTcCargado(false);
      setAplicaTLC(false);
      setComentario('');
    } catch (err: any) {
      setError(err.message || 'Error al crear las solicitudes.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setSolicitudesCreadas([]);
    setError(null);
  };

  if (soloLectura) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 flex items-center justify-center bg-teal-100 rounded-lg">
              <i className="ri-file-upload-line text-teal-700 text-xl"></i>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Carga de Documentos CAA</h1>
              <p className="text-gray-500 text-sm">Sube documentos y asócialos a POs — se crearán solicitudes automáticamente en el Kanban</p>
            </div>
          </div>
        </div>
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-6">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 flex items-center justify-center bg-sky-100 rounded-full flex-shrink-0">
              <i className="ri-eye-line text-sky-700 text-2xl"></i>
            </div>
            <div>
              <h3 className="text-sky-900 font-bold text-lg mb-1">Modo consulta</h3>
              <p className="text-sky-800 text-sm">
                Tu rol permite únicamente visualizar la información. La carga de documentos y de POs está deshabilitada.
              </p>
              <p className="text-sky-700 text-xs mt-1">
                Puedes revisar los documentos ya cargados desde <strong>Bandeja</strong> o <strong>Repositorio Docs</strong>.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!autorizado) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 flex items-center justify-center bg-teal-100 rounded-lg">
              <i className="ri-file-upload-line text-teal-700 text-xl"></i>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Carga de Documentos CAA</h1>
              <p className="text-gray-500 text-sm">Sube documentos y asócialos a POs — se crearán solicitudes automáticamente en el Kanban</p>
            </div>
          </div>
        </div>
        <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-6">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 flex items-center justify-center bg-red-100 rounded-full flex-shrink-0">
              <i className="ri-lock-2-line text-red-600 text-2xl"></i>
            </div>
            <div>
              <h3 className="text-red-800 font-bold text-lg mb-1">Acceso restringido</h3>
              <p className="text-red-700 text-sm">
                Solo los usuarios autorizados pueden cargar documentos desde Carga CAA: <strong>lchavala, smcdonald, mpaniagua</strong> y los <strong>administradores</strong>.
              </p>
              <p className="text-red-600 text-xs mt-1">
                Si necesitas acceso, contacta al administrador del sistema.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 flex items-center justify-center bg-teal-100 rounded-lg">
            <i className="ri-file-upload-line text-teal-700 text-xl"></i>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Carga de Documentos CAA</h1>
            <p className="text-gray-500 text-sm">Sube documentos y asócialos a POs — se crearán solicitudes automáticamente en el Kanban</p>
          </div>
        </div>
      </div>

      {/* Éxito */}
      {solicitudesCreadas.length > 0 && (
        <div className="mb-6 bg-green-50 border border-green-200 rounded-xl p-6">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 flex items-center justify-center bg-green-100 rounded-full flex-shrink-0">
              <i className="ri-checkbox-circle-line text-green-600 text-2xl"></i>
            </div>
            <div className="flex-1">
              <h3 className="text-green-800 font-bold text-lg mb-2">¡Documentos guardados!</h3>
              <p className="text-green-700 text-sm mb-4">
                Los documentos y POs se guardaron en el módulo <strong>"Documentación"</strong>.{' '}
                Desde allí podrás seleccionarlos y <strong>generar el ticket</strong> que creará el expediente en el Kanban de{' '}
                <strong>{solicitudesCreadas[0]?.modulo === 'dropship' ? 'Dropship' : 'ZF'}</strong> cuando estés listo.
              </p>
              <p className="text-green-700 text-xs mb-4 flex items-center gap-1.5">
                <i className="ri-refresh-line"></i>
                La Etapa y el ETD se están consultando en Raga y aparecerán en la bandeja en unos segundos.
              </p>
              <div className="bg-white rounded-lg p-4 border border-green-200">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`text-xs font-bold px-2 py-1 rounded-full ${solicitudesCreadas[0]?.modulo === 'dropship' ? 'bg-teal-100 text-teal-700' : 'bg-sky-100 text-sky-700'}`}>
                    {solicitudesCreadas[0]?.modulo === 'dropship' ? 'Dropship' : 'ZF'}
                  </span>
                  <span className="text-xs text-gray-400">ID: {solicitudesCreadas[0]?.id.slice(0, 8)}...</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {solicitudesCreadas[0]?.pos.map((p, i) => (
                    <span key={i} className="text-sm font-semibold bg-green-50 text-green-800 px-3 py-1 rounded-full border border-green-200">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
              <button
                onClick={resetForm}
                className="mt-4 px-5 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-add-line mr-2"></i>
                Cargar más documentos
              </button>
              <button
                onClick={() => {
                  const event = new CustomEvent('navigateTo', { detail: { view: 'documentacion' } });
                  window.dispatchEvent(event);
                }}
                className="mt-4 ml-3 px-5 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-folder-open-line mr-2"></i>
                Ir a Documentación
              </button>
            </div>
          </div>
        </div>
      )}

      {solicitudesCreadas.length === 0 && (
        <div className="space-y-6">
          {/* Paso 1: Tipo de módulo */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-6 h-6 flex items-center justify-center bg-teal-600 text-white rounded-full text-xs font-bold flex-shrink-0">1</span>
              <h2 className="text-base font-bold text-gray-900">Selecciona el tipo de módulo</h2>
            </div>
            <div className="grid grid-cols-2 gap-4 mb-5">
              <button
                type="button"
                onClick={() => { setTipoModulo('dropship'); setTipoRuta(''); }}
                className={`relative p-5 rounded-xl border-2 transition-all cursor-pointer text-left ${
                  tipoModulo === 'dropship'
                    ? 'border-teal-500 bg-teal-50'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                {tipoModulo === 'dropship' && (
                  <div className="absolute top-3 right-3 w-5 h-5 flex items-center justify-center bg-teal-500 rounded-full">
                    <i className="ri-check-line text-white text-xs"></i>
                  </div>
                )}
                <div className={`w-10 h-10 flex items-center justify-center rounded-lg mb-3 ${tipoModulo === 'dropship' ? 'bg-teal-100' : 'bg-gray-100'}`}>
                  <i className={`ri-ship-line text-xl ${tipoModulo === 'dropship' ? 'text-teal-700' : 'text-gray-500'}`}></i>
                </div>
                <h3 className={`font-bold text-sm ${tipoModulo === 'dropship' ? 'text-teal-800' : 'text-gray-800'}`}>Dropship</h3>
                <p className={`text-xs mt-1 ${tipoModulo === 'dropship' ? 'text-teal-600' : 'text-gray-500'}`}>
                  Expedientes del flujo Dropship
                </p>
              </button>

              <button
                type="button"
                onClick={() => { setTipoModulo('zf'); setTipoRuta(''); }}
                className={`relative p-5 rounded-xl border-2 transition-all cursor-pointer text-left ${
                  tipoModulo === 'zf'
                    ? 'border-sky-500 bg-sky-50'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                {tipoModulo === 'zf' && (
                  <div className="absolute top-3 right-3 w-5 h-5 flex items-center justify-center bg-sky-500 rounded-full">
                    <i className="ri-check-line text-white text-xs"></i>
                  </div>
                )}
                <div className={`w-10 h-10 flex items-center justify-center rounded-lg mb-3 ${tipoModulo === 'zf' ? 'bg-sky-100' : 'bg-gray-100'}`}>
                  <i className={`ri-building-line text-xl ${tipoModulo === 'zf' ? 'text-sky-700' : 'text-gray-500'}`}></i>
                </div>
                <h3 className={`font-bold text-sm ${tipoModulo === 'zf' ? 'text-sky-800' : 'text-gray-800'}`}>Zona Franca (ZF)</h3>
                <p className={`text-xs mt-1 ${tipoModulo === 'zf' ? 'text-sky-600' : 'text-gray-500'}`}>
                  Expedientes del flujo ZF
                </p>
              </button>
            </div>

            {/* Ruta Logística */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Ruta Logística <span className="text-red-400">*</span>
              </label>
              {!tipoModulo ? (
                <div className="py-6 px-4 bg-gray-50 rounded-lg border border-dashed border-gray-300 text-center">
                  <i className="ri-arrow-up-line text-gray-400 text-2xl block mb-2"></i>
                  <p className="text-sm text-gray-400">Selecciona primero el tipo de módulo para ver las rutas disponibles</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {rutas
                    .filter(ruta => ruta.modulo === tipoModulo)
                    .map(ruta => (
                      <button
                        key={ruta.id}
                        type="button"
                        onClick={() => setTipoRuta(ruta.key)}
                        title={ruta.label}
                        className={`py-2 px-3 rounded-lg border-2 text-xs font-semibold transition-all cursor-pointer text-left leading-tight ${
                          tipoRuta === ruta.key
                            ? 'border-teal-500 bg-teal-50 text-teal-700'
                            : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                        }`}
                      >
                        {ruta.label}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Paso 2: Documentos */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-6 h-6 flex items-center justify-center bg-teal-600 text-white rounded-full text-xs font-bold flex-shrink-0">2</span>
              <h2 className="text-base font-bold text-gray-900">Adjunta los documentos CAA</h2>
              <span className="text-xs text-gray-400">(PDF, Excel, CSV, Word e imágenes)</span>
            </div>

            {/* Checkbox BL */}
            <div className="flex items-center gap-3 mb-4 bg-blue-50 border border-blue-200 rounded-lg p-3">
              <button
                type="button"
                onClick={() => setBlCargado(!blCargado)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                  blCargado ? 'bg-blue-600' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    blCargado ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
              <div className="flex-1">
                <label className="text-sm font-semibold text-blue-800 cursor-pointer" onClick={() => setBlCargado(!blCargado)}>
                  ¿El documento cargado es un BL (Bill of Lading)?
                </label>
                <p className="text-xs text-blue-600 mt-0.5">Marca esta opción si adjuntaste el Bill of Lading</p>
              </div>
            </div>

            {/* Números de BL y Contenedor — solo lectura: los alimenta el sistema de carga */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  N° de BL <span className="font-normal text-gray-400">(automático)</span>
                </label>
                <div className="flex items-center gap-2 w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                  <i className="ri-lock-line text-gray-400 text-sm"></i>
                  <span className="text-sm text-gray-500 font-mono">{numeroBl || 'Pendiente de sincronizar'}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  N° de Contenedor <span className="font-normal text-gray-400">(automático)</span>
                </label>
                <div className="flex items-center gap-2 w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                  <i className="ri-lock-line text-gray-400 text-sm"></i>
                  <span className="text-sm text-gray-500 font-mono">{numeroContenedor || 'Pendiente de sincronizar'}</span>
                </div>
              </div>
            </div>
            <p className="text-xs text-gray-500 flex items-center gap-1.5 mb-4">
              <i className="ri-information-line"></i>
              El N° de BL y el N° de contenedor llegan desde el sistema de carga. Aquí solo se consultan.
            </p>

            {/* Checkbox TC - Tránsito Corto */}
            <div className="flex items-center gap-3 mb-4 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <button
                type="button"
                onClick={() => setTcCargado(!tcCargado)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                  tcCargado ? 'bg-amber-500' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    tcCargado ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
              <div className="flex-1">
                <label className="text-sm font-semibold text-amber-800 cursor-pointer" onClick={() => setTcCargado(!tcCargado)}>
                  ¿Esta documentación y POs son de Tránsito Corto (TC)?
                </label>
                <p className="text-xs text-amber-600 mt-0.5">Marca esta opción si el envío es de tránsito corto</p>
              </div>
            </div>

            {/* Checkbox TLC - Tratado de Libre Comercio */}
            <div className="flex items-center gap-3 mb-4 bg-green-50 border border-green-200 rounded-lg p-3">
              <button
                type="button"
                onClick={() => setAplicaTLC(!aplicaTLC)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                  aplicaTLC ? 'bg-green-600' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    aplicaTLC ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
              <div className="flex-1">
                <label className="text-sm font-semibold text-green-800 cursor-pointer" onClick={() => setAplicaTLC(!aplicaTLC)}>
                  ¿Aplica TLC (Tratado de Libre Comercio)?
                </label>
                <p className="text-xs text-green-600 mt-0.5">Marca esta opción si la documentación aplica para TLC</p>
              </div>
            </div>

            {/* Zona de drag & drop */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-teal-500 bg-teal-50'
                  : 'border-gray-300 hover:border-teal-400 hover:bg-gray-50'
              }`}
            >
              <div className={`w-14 h-14 flex items-center justify-center rounded-full mb-3 ${isDragging ? 'bg-teal-100' : 'bg-gray-100'}`}>
                <i className={`ri-upload-cloud-2-line text-3xl ${isDragging ? 'text-teal-600' : 'text-gray-400'}`}></i>
              </div>
              <p className={`font-medium text-sm ${isDragging ? 'text-teal-700' : 'text-gray-600'}`}>
                {isDragging ? 'Suelta los archivos aquí' : 'Arrastra archivos o haz click para seleccionar'}
              </p>
              <p className="text-xs text-gray-400 mt-1">PDF · Excel · CSV · Word · Imágenes</p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.xlsx,.xls,.xlsm,.csv,.doc,.docx,.png,.jpg,.jpeg,.webp,.gif,.bmp"
                onChange={handleFileSelect}
                className="hidden"
              />
            </div>

            {/* Lista de archivos */}
            {files.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                  {files.length} archivo(s) seleccionado(s)
                  {files.some(f => f.esFactura) && (
                    <span className="ml-2 text-amber-600">· {files.filter(f => f.esFactura).length} marcado(s) como factura</span>
                  )}
                  {files.some(f => f.esPackingList) && (
                    <span className="ml-2 text-teal-600">· {files.filter(f => f.esPackingList).length} marcado(s) como packing list</span>
                  )}
                </p>
                {files.map((item, index) => {
                  const { icon, color, bg } = getFileIcon(item.file.name);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                        item.esFactura ? 'bg-amber-50 border-amber-300' : 'bg-gray-50 border-gray-200'
                      }`}
                    >
                      <div className={`w-8 h-8 flex items-center justify-center rounded-lg ${bg} flex-shrink-0`}>
                        <i className={`${icon} ${color} text-lg`}></i>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{item.file.name}</p>
                        <p className="text-xs text-gray-400">{formatFileSize(item.file.size)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFactura(item.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex-shrink-0 whitespace-nowrap ${
                          item.esFactura
                            ? 'bg-amber-600 text-white hover:bg-amber-700'
                            : 'bg-white border border-gray-300 text-gray-600 hover:border-amber-400 hover:text-amber-700'
                        }`}
                        title={item.esFactura ? 'Quitar marca de factura' : 'Marcar como factura'}
                      >
                        <i className={item.esFactura ? 'ri-checkbox-circle-fill' : 'ri-bill-line'}></i>
                        Es factura
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePackingList(item.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex-shrink-0 whitespace-nowrap ${
                          item.esPackingList
                            ? 'bg-teal-600 text-white hover:bg-teal-700'
                            : 'bg-white border border-gray-300 text-gray-600 hover:border-teal-400 hover:text-teal-700'
                        }`}
                        title={item.esPackingList ? 'Quitar marca de packing list' : 'Marcar como packing list'}
                      >
                        <i className={item.esPackingList ? 'ri-checkbox-circle-fill' : 'ri-file-list-3-line'}></i>
                        Packing list
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFile(index)}
                        className="w-7 h-7 flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors cursor-pointer flex-shrink-0"
                      >
                        <i className="ri-close-line text-lg"></i>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Paso 3: POs */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 flex items-center justify-center bg-teal-600 text-white rounded-full text-xs font-bold flex-shrink-0">3</span>
                <h2 className="text-base font-bold text-gray-900">POs asociadas</h2>
                <span className="text-xs text-gray-400">(todas las POs van en el mismo expediente)</span>
              </div>
              <button
                type="button"
                onClick={addPO}
                className="flex items-center gap-1.5 px-3 py-1.5 text-teal-700 bg-teal-50 rounded-lg text-sm font-medium hover:bg-teal-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-add-line text-base"></i>
                Agregar PO
              </button>
            </div>

            <div className="space-y-3">
              {pos.map((po, index) => (
                <div key={po.id} className="flex items-center gap-3">
                  <div className="flex-shrink-0 w-7 h-7 flex items-center justify-center bg-gray-100 rounded-full text-xs font-bold text-gray-500">
                    {index + 1}
                  </div>
                  <input
                    type="text"
                    value={po.value}
                    onChange={(e) => updatePO(po.id, e.target.value)}
                    placeholder="Ej: PO-2024-00123"
                    className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                  {pos.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePO(po.id)}
                      className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer flex-shrink-0"
                    >
                      <i className="ri-delete-bin-line text-lg"></i>
                    </button>
                  )}
                </div>
              ))}
            </div>

            <p className="text-xs text-gray-400 mt-3 flex items-center gap-1">
              <i className="ri-information-line"></i>
              Los documentos se guardarán en <strong className="text-gray-600">Documentación</strong>. Luego podrás seleccionarlos y enviarlos como ticket al módulo que elijas (Dropship o ZF).
            </p>
          </div>

          {/* Comentario */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-6 h-6 flex items-center justify-center bg-gray-400 text-white rounded-full text-xs font-bold flex-shrink-0">
                <i className="ri-chat-1-line"></i>
              </div>
              <h2 className="text-base font-bold text-gray-900">Comentario</h2>
              <span className="text-xs text-gray-400">(opcional)</span>
            </div>
            <textarea
              value={comentario}
              onChange={(e) => {
                setComentario(e.target.value);
                corregir(e.target, setComentario);
              }}
              placeholder="Agrega notas, instrucciones adicionales o cualquier información relevante para este documento..."
              maxLength={500}
              rows={3}
              spellCheck="true"
              lang="es"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent resize-none"
            />
            <div className="flex justify-between items-center mt-1.5">
              <p className="text-xs text-gray-400">
                <i className="ri-information-line mr-1"></i>
                Este comentario se guardará junto con los documentos en el módulo de Documentación
              </p>
              <span className={`text-xs font-medium ${comentario.length > 450 ? 'text-amber-600' : 'text-gray-400'}`}>
                {comentario.length}/500
              </span>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
              <i className="ri-error-warning-line text-red-500 text-xl flex-shrink-0 mt-0.5"></i>
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          )}

          {/* Resumen + Submit */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-sm font-bold text-gray-700 mb-4">Resumen de la solicitud</h3>
            <div className="grid grid-cols-4 gap-3 mb-6">
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${tipoModulo ? (tipoModulo === 'dropship' ? 'text-teal-600' : 'text-sky-600') : 'text-gray-400'}`}>
                  {tipoModulo ? (tipoModulo === 'dropship' ? 'Dropship' : 'ZF') : '—'}
                </div>
                <p className="text-xs text-gray-500">Módulo</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${tipoRuta ? 'text-teal-600' : 'text-gray-400'}`}>
                  {tipoRuta || '—'}
                </div>
                <p className="text-xs text-gray-500">Ruta</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${files.length > 0 ? 'text-teal-600' : 'text-gray-400'}`}>
                  {files.length}
                </div>
                <p className="text-xs text-gray-500">Documento(s)</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${pos.filter(p => p.value.trim()).length > 0 ? 'text-teal-600' : 'text-gray-400'}`}>
                  {pos.filter(p => p.value.trim()).length}
                </div>
                <p className="text-xs text-gray-500">PO(s)</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${blCargado ? 'text-blue-600' : 'text-gray-400'}`}>
                  {blCargado ? 'Sí' : 'No'}
                </div>
                <p className="text-xs text-gray-500">BL</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${files.some(f => f.esPackingList) ? 'text-teal-600' : 'text-gray-400'}`}>
                  {files.some(f => f.esPackingList) ? 'Sí' : 'No'}
                </div>
                <p className="text-xs text-gray-500">Packing List</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${tcCargado ? 'text-amber-600' : 'text-gray-400'}`}>
                  {tcCargado ? 'Sí' : 'No'}
                </div>
                <p className="text-xs text-gray-500">TC</p>
              </div>
              <div className="text-center p-4 bg-gray-50 rounded-xl">
                <div className={`text-lg font-bold mb-1 ${aplicaTLC ? 'text-green-600' : 'text-gray-400'}`}>
                  {aplicaTLC ? 'Sí' : 'No'}
                </div>
                <p className="text-xs text-gray-500">TLC</p>
              </div>
              <div className="text-center p-4 bg-amber-50 rounded-xl border border-amber-200">
                <div className="text-lg font-bold mb-1 text-amber-600">
                  <i className="ri-folder-open-line"></i>
                </div>
                <p className="text-xs text-amber-700">Documentación</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full py-3.5 bg-amber-600 text-white rounded-xl font-semibold text-sm hover:bg-amber-700 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin flex-shrink-0"></div>
                  Guardando en Documentación...
                </>
              ) : (
                <>
                  <i className="ri-folder-open-line text-lg"></i>
                  Guardar en Documentación
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}