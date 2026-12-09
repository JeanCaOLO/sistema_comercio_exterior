// ============================================================
// Administración de usuarios (crear / eliminar / cambiar contraseña)
// Se ejecuta en el backend porque requiere la llave de servicio de
// Supabase, que nunca puede viajar al navegador.
// Solo un usuario con rol "Administrador" puede ejecutar estas acciones.
// ============================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respuesta(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizarRol(valor: string | null | undefined): string {
  return String(valor ?? '').trim().toLowerCase();
}

// Convierte un nombre de rol a una clave tipo "gestor_dropship".
function claveRol(valor: string | null | undefined): string {
  return normalizarRol(valor).replace(/\s+/g, '_');
}

function esRolAdministrador(valor: string | null | undefined): boolean {
  const rol = normalizarRol(valor);
  return rol === 'administrador' || rol === 'admin';
}

// Junta todos los nombres de rol del usuario (campo rol + tabla usuario_roles).
function recolectarRoles(rolTexto: string | null | undefined, relaciones: unknown): string[] {
  const nombres: string[] = [];
  if (rolTexto) {
    String(rolTexto)
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)
      .forEach((r) => nombres.push(r));
  }
  if (Array.isArray(relaciones)) {
    relaciones.forEach((rel) => {
      const nombre = (rel as { roles?: { nombre?: string } | null })?.roles?.nombre;
      if (nombre) nombres.push(String(nombre));
    });
  }
  return nombres;
}

// Busca una cuenta de acceso (auth.users) por correo, recorriendo páginas.
async function buscarCuentaPorEmail(
  admin: any,
  email: string,
): Promise<{ user: { id: string; email?: string } | null; error?: string }> {
  const porPagina = 200;
  try {
    for (let page = 1; page <= 25; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: porPagina });
      if (error) return { user: null, error: error.message };
      const usuarios = (data?.users ?? []) as { id: string; email?: string }[];
      const encontrado = usuarios.find(
        (u) => String(u.email ?? '').trim().toLowerCase() === email,
      );
      if (encontrado) return { user: encontrado };
      if (usuarios.length < porPagina) break;
    }
    return { user: null };
  } catch (e) {
    return { user: null, error: e instanceof Error ? e.message : 'Error al buscar la cuenta' };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return respuesta({ error: 'Método no permitido' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey =
      Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');

    if (!supabaseUrl || !serviceKey || !anonKey) {
      return respuesta({ error: 'Falta configuración del servidor' }, 500);
    }

    // 1) Verificamos quién llama usando el token de su sesión.
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.toLowerCase().startsWith('bearer ')) {
      return respuesta({ error: 'No autenticado. Vuelva a iniciar sesión.' }, 401);
    }
    const token = authHeader.slice(7).trim();

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData?.user) {
      return respuesta({ error: 'Sesión inválida o expirada. Vuelva a iniciar sesión.' }, 401);
    }

    const llamadorId = userData.user.id;

    // 2) Cliente privilegiado (solo para operaciones de administración).
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 3) Comprobamos que el llamador sea administrador (campo rol o usuario_roles).
    // Algunos perfiles históricos se guardaron con un id distinto al de la cuenta
    // de acceso, por eso buscamos por id y, si no aparece, por correo.
    const correoLlamador = String(userData.user.email ?? '').trim().toLowerCase();

    const { data: perfilPorId, error: perfilError } = await admin
      .from('usuarios')
      .select('id, rol, estado')
      .eq('id', llamadorId)
      .maybeSingle();

    if (perfilError) {
      return respuesta({ error: `No se pudo verificar el perfil: ${perfilError.message}` }, 500);
    }

    let perfil = perfilPorId ?? null;

    if (!perfil && correoLlamador) {
      const { data: perfilesPorCorreo, error: errorPorCorreo } = await admin
        .from('usuarios')
        .select('id, rol, estado')
        .ilike('email', correoLlamador);

      if (errorPorCorreo) {
        return respuesta(
          { error: `No se pudo verificar el perfil: ${errorPorCorreo.message}` },
          500,
        );
      }
      perfil = perfilesPorCorreo && perfilesPorCorreo.length > 0 ? perfilesPorCorreo[0] : null;
    }

    const idsPerfil = Array.from(
      new Set([llamadorId, perfil?.id].filter((v): v is string => Boolean(v))),
    );

    const { data: rolesLlamador, error: errorRolesLlamador } = await admin
      .from('usuario_roles')
      .select('roles!inner(nombre)')
      .in('usuario_id', idsPerfil);

    if (errorRolesLlamador) {
      console.warn('No se pudieron leer los roles del llamador:', errorRolesLlamador.message);
    }

    const rolesDelLlamador = recolectarRoles(perfil?.rol ?? null, rolesLlamador ?? []);
    const esAdmin = rolesDelLlamador.some((r) => esRolAdministrador(r));

    if (!esAdmin) {
      return respuesta({ error: 'Solo un administrador puede gestionar usuarios' }, 403);
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return respuesta({ error: 'Cuerpo de la solicitud inválido' }, 400);
    }

    const datos = body as Record<string, any>;
    const accion = datos.accion;

    // ── Crear usuario (cuenta de acceso + perfil + roles, todo en el servidor) ──
    if (accion === 'crear') {
      const email = String(datos.email ?? '').trim().toLowerCase();
      const password = String(datos.password ?? '');
      const nombre = String(datos.nombre ?? '').trim();
      const departamento = String(datos.departamento ?? '').trim();
      const estado = String(datos.estado ?? 'Activo').trim() || 'Activo';

      const recibidos: string[] = Array.isArray(datos.roles)
        ? (datos.roles as unknown[]).map((r) => String(r).trim()).filter(Boolean)
        : String(datos.rol ?? '')
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean);

      const regexEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!regexEmail.test(email)) {
        return respuesta({ error: 'El correo electrónico no es válido' }, 400);
      }
      if (password.length < 6) {
        return respuesta({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
      }
      if (recibidos.length === 0) {
        return respuesta({ error: 'Debe seleccionar al menos un rol' }, 400);
      }
      if (!nombre) {
        return respuesta({ error: 'El nombre es obligatorio' }, 400);
      }

      // Catálogo de roles: permite aceptar tanto el nombre visible como el id corto.
      const { data: catalogoRoles, error: errorCatalogo } = await admin
        .from('roles')
        .select('id, nombre');

      if (errorCatalogo) {
        return respuesta(
          { error: `No se pudo leer el catálogo de roles: ${errorCatalogo.message}` },
          500,
        );
      }

      const porNombre = new Map<string, string>();
      const porClave = new Map<string, string>();
      const porId = new Map<string, string>();
      (catalogoRoles ?? []).forEach((r: any) => {
        const nombreRol = String(r.nombre);
        porNombre.set(normalizarRol(nombreRol), nombreRol);
        porClave.set(claveRol(nombreRol), nombreRol);
        porId.set(normalizarRol(r.id), nombreRol);
      });

      const rolesNormalizados: string[] = [];
      recibidos.forEach((valor) => {
        const encontrado =
          porNombre.get(normalizarRol(valor)) ??
          porClave.get(claveRol(valor)) ??
          porId.get(normalizarRol(valor));
        if (encontrado && !rolesNormalizados.includes(encontrado)) {
          rolesNormalizados.push(encontrado);
        }
      });

      if (rolesNormalizados.length === 0) {
        return respuesta(
          { error: 'Ninguno de los roles enviados existe en el catálogo de roles' },
          400,
        );
      }

      // ¿Ya existe un perfil con ese correo?
      const { data: perfilesExistentes, error: errorPerfilExistente } = await admin
        .from('usuarios')
        .select('id')
        .ilike('email', email);

      if (errorPerfilExistente) {
        return respuesta(
          { error: `No se pudo verificar el correo: ${errorPerfilExistente.message}` },
          500,
        );
      }

      if (perfilesExistentes && perfilesExistentes.length > 0) {
        return respuesta({ error: 'Ya existe un usuario con ese correo electrónico' }, 409);
      }

      // ¿Existe ya una cuenta de acceso con ese correo (intento anterior a medias)?
      const { user: cuentaExistente, error: errorBusquedaCuenta } = await buscarCuentaPorEmail(
        admin,
        email,
      );

      if (errorBusquedaCuenta) {
        return respuesta(
          { error: `No se pudo verificar la cuenta de acceso: ${errorBusquedaCuenta}` },
          500,
        );
      }

      const metadatos = {
        nombre,
        rol: rolesNormalizados.join(','),
      };

      let nuevoId = '';
      let reutilizada = false;

      if (cuentaExistente) {
        // La cuenta ya existía (por ejemplo de un intento fallido anterior):
        // se reutiliza, se actualiza la contraseña y se continúa con el perfil.
        const { error: errorActualizacion } = await admin.auth.admin.updateUserById(
          cuentaExistente.id,
          {
            password,
            email_confirm: true,
            user_metadata: metadatos,
          },
        );

        if (errorActualizacion) {
          const mensaje = errorActualizacion.message || 'No se pudo actualizar la cuenta de acceso';
          return respuesta({ error: `No se pudo actualizar la cuenta: ${mensaje}` }, 400);
        }

        nuevoId = cuentaExistente.id;
        reutilizada = true;
      } else {
        const { data: creado, error: errorCreacion } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: metadatos,
        });

        if (errorCreacion) {
          const mensaje = errorCreacion.message || 'No se pudo crear la cuenta de acceso';
          if (/already|registered|exists|duplicate/i.test(mensaje)) {
            return respuesta({ error: 'Ya existe una cuenta con ese correo electrónico' }, 409);
          }
          if (/password/i.test(mensaje)) {
            return respuesta({ error: `Contraseña rechazada: ${mensaje}` }, 400);
          }
          return respuesta({ error: `No se pudo crear la cuenta de acceso: ${mensaje}` }, 400);
        }

        const idCreado = creado?.user?.id;
        if (!idCreado) {
          return respuesta(
            { error: 'El servidor no devolvió el identificador del nuevo usuario' },
            500,
          );
        }
        nuevoId = idCreado;
      }

      // Perfil en la tabla usuarios (con permisos elevados, evita bloqueos de RLS).
      const { error: errorPerfil } = await admin.from('usuarios').insert([
        {
          id: nuevoId,
          nombre,
          email,
          rol: rolesNormalizados.join(','),
          departamento: departamento || null,
          estado,
        },
      ]);

      if (errorPerfil) {
        // Si el perfil no se pudo guardar y la cuenta era nueva, se revierte para
        // no dejar cuentas de acceso huérfanas que impidan reintentar.
        if (!reutilizada) {
          try {
            await admin.auth.admin.deleteUser(nuevoId);
          } catch (_e) {
            // Si no se puede revertir, igual informamos el error real.
          }
        }
        return respuesta(
          { error: `No se pudo guardar el perfil del usuario: ${errorPerfil.message}` },
          500,
        );
      }

      // Relación usuario_roles (se resuelve por nombre de rol).
      let advertencia: string | undefined;
      try {
        await admin.from('usuario_roles').delete().eq('usuario_id', nuevoId);

        const mapaRoles = new Map<string, string>();
        (catalogoRoles ?? []).forEach((r: any) => {
          mapaRoles.set(normalizarRol(r.nombre), String(r.id));
        });

        const relaciones = rolesNormalizados
          .map((nombreRol) => {
            const rolId = mapaRoles.get(normalizarRol(nombreRol));
            return rolId ? { usuario_id: nuevoId, rol_id: rolId } : null;
          })
          .filter(Boolean) as { usuario_id: string; rol_id: string }[];

        if (relaciones.length > 0) {
          const { error: errorRoles } = await admin.from('usuario_roles').insert(relaciones);
          if (errorRoles) {
            advertencia = `El usuario se creó, pero no se pudieron asociar sus roles: ${errorRoles.message}`;
          }
        } else {
          advertencia = 'El usuario se creó, pero ninguno de los roles enviados existe en el catálogo de roles.';
        }
      } catch (e) {
        advertencia = `El usuario se creó, pero no se pudieron asociar sus roles: ${
          e instanceof Error ? e.message : 'error desconocido'
        }`;
      }

      return respuesta({ id: nuevoId, ...(advertencia ? { advertencia } : {}) });
    }

    // ── Eliminar usuario ──
    if (accion === 'eliminar') {
      const usuarioId = String(datos.usuario_id ?? '').trim();
      if (!usuarioId) {
        return respuesta({ error: 'Falta el identificador del usuario' }, 400);
      }
      if (usuarioId === llamadorId) {
        return respuesta({ error: 'No puede eliminar su propio usuario' }, 400);
      }

      // Borrar el perfil y sus roles antes de eliminar la cuenta de acceso.
      await admin.from('usuario_roles').delete().eq('usuario_id', usuarioId);
      await admin.from('usuarios').delete().eq('id', usuarioId);

      const { error } = await admin.auth.admin.deleteUser(usuarioId);
      if (error) {
        return respuesta({ error: error.message }, 400);
      }

      return respuesta({ ok: true });
    }

    // ── Cambiar contraseña ──
    if (accion === 'password') {
      const usuarioId = String(datos.usuario_id ?? '').trim();
      const password = String(datos.password ?? '');
      if (!usuarioId || password.length < 6) {
        return respuesta({ error: 'Usuario y contraseña (mínimo 6) son obligatorios' }, 400);
      }

      const { error } = await admin.auth.admin.updateUserById(usuarioId, { password });
      if (error) {
        return respuesta({ error: error.message }, 400);
      }

      return respuesta({ ok: true });
    }

    return respuesta({ error: 'Acción no válida' }, 400);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : 'Error inesperado';
    return respuesta({ error: mensaje }, 500);
  }
});