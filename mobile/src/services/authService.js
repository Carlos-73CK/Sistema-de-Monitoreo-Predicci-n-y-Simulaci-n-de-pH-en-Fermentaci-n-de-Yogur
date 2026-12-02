import api, { isNetworkError } from './api';
import storage from '../utils/storage';

const SAVED_PROFILES_KEY = '@prediyogur_saved_profiles';
/**
 * Servicio de Autenticación Universal — PrediYogur
 * Autentica siempre contra el servidor backend Express (JWT + bcrypt) sin almacenar
 * contraseñas en texto plano en el cliente ni en localStorage/AsyncStorage.
 */
export const authService = {
  /**
   * Inicia sesión con credenciales de usuario
   * @param {string} identificador (correo institucional o nombre de usuario)
   * @param {string} password
   * @returns {Promise<{ token: string, user: Object }>}
   */
  login: async (identificador, password) => {
    const cleanId = String(identificador || '').trim();
    const cleanPass = String(password || '');

    const response = await api.post('/auth/login', {
      identificador: cleanId,
      email: cleanId,
      password: cleanPass,
    });
    return response.data;
  },

  /**
   * Registra un nuevo usuario en la plataforma
   */
  register: async (datosUsuario) => {
    const response = await api.post('/auth/register', datosUsuario);
    return response.data;
  },

  /**
   * Solicita token o enlace temporal de recuperación de contraseña
   */
  forgotPassword: async (email) => {
    const cleanEmail = String(email || '').trim();
    const response = await api.post('/auth/forgot-password', {
      email: cleanEmail,
      identificador: cleanEmail,
    });
    return response.data;
  },

  /**
   * Restablece la contraseña utilizando el token de recuperación
   */
  resetPassword: async ({ token, password, confirmPassword }) => {
    const response = await api.post('/auth/reset-password', {
      token: String(token || '').trim(),
      password,
      confirmPassword,
    });
    return response.data;
  },

  /**
   * Obtiene el perfil del usuario autenticado actual
   */
  getPerfil: async () => {
    try {
      const response = await api.get('/auth/perfil');
      return response.data;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      const rawUser = await storage.getItem('@prediyogur_user');
      return { success: true, data: { user: rawUser ? JSON.parse(rawUser) : null } };
    }
  },

  /**
   * Verifica la conectividad real con el servidor backend (retorna booleano sin lanzar excepción)
   */
  checkHealth: async () => {
    try {
      const response = await api.get('/health', { timeout: 5000 });
      return Boolean(response?.data?.status === 'ok');
    } catch (_) {
      return false;
    }
  },

  /**
   * Obtiene la lista de usuarios registrados (solo roles autorizados)
   */
  getUsuariosDisponibles: async () => {
    const response = await api.get('/auth/usuarios');
    return response.data;
  },

  /**
   * Obtiene los perfiles guardados localmente en este dispositivo para autocompletado (sin contraseñas)
   */
  getSavedProfiles: async () => {
    try {
      const raw = await storage.getItem(SAVED_PROFILES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      // Depurar cualquier contraseña heredada de versiones anteriores
      let hadLegacyPass = false;
      const sanitized = parsed.map((p) => {
        if (p && 'password' in p) {
          hadLegacyPass = true;
          const { password: _omit, ...rest } = p;
          return rest;
        }
        return p;
      });
      if (hadLegacyPass) {
        await storage.setItem(SAVED_PROFILES_KEY, JSON.stringify(sanitized));
      }
      return sanitized;
    } catch (e) {
      return [];
    }
  },

  /**
   * Guarda localmente metadatos de perfil y su JWT firmado (nunca la contraseña) para inicio con 1 clic en este dispositivo
   */
  saveRememberedProfile: async ({
    nombre,
    apellidos = '',
    username = '',
    email,
    rol = 'investigador',
    sessionToken = null,
  }) => {
    if (!email) return [];
    const cleanEmail = String(email).trim().toLowerCase();
    const actual = await authService.getSavedProfiles();
    const existente = actual.find((p) => String(p.email || '').toLowerCase() === cleanEmail);
    const filtrados = actual.filter((p) => String(p.email || '').toLowerCase() !== cleanEmail);
    const nuevo = {
      nombre: nombre || existente?.nombre || cleanEmail.split('@')[0],
      apellidos: apellidos || existente?.apellidos || '',
      username: username || existente?.username || '',
      email: cleanEmail,
      rol: rol || existente?.rol || 'investigador',
      sessionToken: sessionToken || existente?.sessionToken || null,
      guardadoEn: new Date().toISOString(),
    };
    const lista = [nuevo, ...filtrados].slice(0, 8);
    await storage.setItem(SAVED_PROFILES_KEY, JSON.stringify(lista));
    return lista;
  },

  /**
   * Reanuda una sesión con 1 clic validando el JWT almacenado localmente contra /auth/perfil (sin guardar contraseñas)
   */
  resumeSavedProfile: async (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const actual = await authService.getSavedProfiles();
    const perfil = actual.find((p) => String(p.email || '').toLowerCase() === cleanEmail);
    if (!perfil || !perfil.sessionToken) {
      return { ok: false, reason: 'NO_TOKEN', profile: perfil || null };
    }
    try {
      const response = await api.get('/auth/perfil', {
        headers: { Authorization: `Bearer ${perfil.sessionToken}` },
        skipAuthRedirect: true,
      });
      const verifiedUser = response?.data?.data?.user || {
        nombre: perfil.nombre,
        apellidos: perfil.apellidos,
        username: perfil.username,
        email: perfil.email,
        rol: perfil.rol,
      };
      return {
        ok: true,
        token: perfil.sessionToken,
        user: verifiedUser,
      };
    } catch (error) {
      if (error?.response?.status === 401) {
        const actualizados = actual.map((p) =>
          String(p.email || '').toLowerCase() === cleanEmail ? { ...p, sessionToken: null } : p
        );
        await storage.setItem(SAVED_PROFILES_KEY, JSON.stringify(actualizados));
        return { ok: false, reason: 'EXPIRED', profile: perfil, updatedProfiles: actualizados };
      }
      throw error;
    }
  },

  /**
   * Olvida un perfil guardado localmente en este dispositivo
   */
  removeSavedProfile: async (email) => {
    if (!email) return [];
    const cleanEmail = String(email).trim().toLowerCase();
    const actual = await authService.getSavedProfiles();
    const filtrados = actual.filter((p) => String(p.email || '').toLowerCase() !== cleanEmail);
    await storage.setItem(SAVED_PROFILES_KEY, JSON.stringify(filtrados));
    return filtrados;
  },
};

export default authService;
