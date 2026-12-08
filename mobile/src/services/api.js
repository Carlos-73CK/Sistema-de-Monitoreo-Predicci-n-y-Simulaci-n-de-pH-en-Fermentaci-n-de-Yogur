import axios from 'axios';
import { Platform } from 'react-native';
import storage from '../utils/storage';

export const API_URL_KEY = '@prediyogur_api_url';
const API_V2_CLOUD_MIGRATED_KEY = '@prediyogur_api_v2_cloud';
export const DEFAULT_HOST_IP = '10.0.2.2'; // Emulador Android para pruebas locales opcionales
export const DEFAULT_VERCEL_API_URL = 'https://prediyogur-uleam.vercel.app/api';

const ENV_API_URL =
  typeof process !== 'undefined' && process.env
    ? String(process.env.EXPO_PUBLIC_API_URL || process.env.REACT_APP_API_URL || '').trim().replace(/\/+$/, '')
    : '';

export const PRODUCTION_API_URL = ENV_API_URL
  ? (ENV_API_URL.endsWith('/api') ? ENV_API_URL : `${ENV_API_URL}/api`)
  : DEFAULT_VERCEL_API_URL;

let activeBaseUrl = null;
let v2MigrationPromise = null;

const ensureV2CloudMigration = () => {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (!v2MigrationPromise) {
    v2MigrationPromise = (async () => {
      try {
        const migrated = await storage.getItem(API_V2_CLOUD_MIGRATED_KEY);
        if (!migrated) {
          const saved = await storage.getItem(API_URL_KEY);
          if (
            saved &&
            /^http:\/\/(192\.168\.|10\.0\.2\.2|localhost|127\.0\.0\.1)/i.test(saved.trim())
          ) {
            await storage.removeItem(API_URL_KEY);
            activeBaseUrl = null;
          }
          await storage.setItem(API_V2_CLOUD_MIGRATED_KEY, '1');
        }
      } catch (_) {}
    })();
  }
  return v2MigrationPromise;
};
let inMemoryAuthToken = null;
let unauthorizedHandler = null;

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
};

export const setAuthToken = (token) => {
  inMemoryAuthToken = token ? String(token).trim() : null;
};

export const clearAuthToken = () => {
  inMemoryAuthToken = null;
};

/**
 * Detección dinámica y configurable de la URL del Backend (Express / Serverless Vercel)
 */
export const getBaseUrl = () => {
  if (activeBaseUrl) {
    return activeBaseUrl;
  }
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location) {
      const { protocol, hostname, port, origin } = window.location;
      const devPorts = new Set(['5173', '8081', '19006', '3000']);
      if (hostname && devPorts.has(String(port))) {
        return `${protocol || 'http:'}//${hostname}:5000/api`;
      }
      if (origin && origin !== 'null') {
        return `${origin}/api`;
      }
    }
    return 'http://localhost:5000/api';
  }
  if (Platform.OS === 'android') {
    // En Android móvil usa la URL de producción si fue inyectada en build, o la IP local Wi-Fi de desarrollo
    return PRODUCTION_API_URL || `http://${DEFAULT_HOST_IP}:5000/api`;
  }
  return 'http://localhost:5000/api';
};

export const setCustomBaseUrl = async (newUrl) => {
  if (!newUrl) {
    await storage.removeItem(API_URL_KEY);
    activeBaseUrl = null;
  } else {
    let clean = newUrl.trim().replace(/\/+$/, '');
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = clean.includes('.vercel.app') ? 'https://' + clean : 'http://' + clean;
    }
    if (!clean.endsWith('/api')) {
      clean = `${clean}/api`;
    }
    await storage.setItem(API_URL_KEY, clean);
    activeBaseUrl = clean;
  }
  api.defaults.baseURL = activeBaseUrl || getBaseUrl();
  return api.defaults.baseURL;
};

export const getSavedBaseUrl = async () => {
  try {
    await ensureV2CloudMigration();
    const saved = await storage.getItem(API_URL_KEY);
    if (saved && saved.trim()) {
      activeBaseUrl = saved.trim();
      return activeBaseUrl;
    }
  } catch (e) {}
  return getBaseUrl();
};

export const DEFAULT_BASE_URL = getBaseUrl();

const api = axios.create({
  baseURL: DEFAULT_BASE_URL,
  timeout: 12000, // 12 segundos para soportar consultas remotas (Neon/Cloud) en redes móviles
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor de peticiones: inyecta URL personalizada y token JWT
api.interceptors.request.use(
  async (config) => {
    try {
      await ensureV2CloudMigration();
      const customUrl = await storage.getItem(API_URL_KEY);
      if (customUrl && customUrl.trim()) {
        config.baseURL = customUrl.trim();
      } else {
        config.baseURL = getBaseUrl();
      }
      const token = inMemoryAuthToken || (await storage.getItem('@prediyogur_token'));
      if (token && !config.headers?.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.warn('[API] Error al recuperar configuración de almacenamiento:', error);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor de respuestas: captura errores globales (como 401 sesión expirada)
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url || '');
    const esLoginORegistro = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/register');
    if (status === 401 && !esLoginORegistro && !error?.config?.skipAuthRedirect) {
      console.warn('[API] Sesión no autorizada o expirada (401). Cerrando sesión local.');
      inMemoryAuthToken = null;
      if (unauthorizedHandler) {
        try {
          await unauthorizedHandler();
        } catch (_) {}
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Determina si el error fue por falta de conexión al servidor (servidor apagado, timeout o red caída)
 */
export const isNetworkError = (error) => {
  if (!error) return false;
  if (!error.response) return true;
  if (error.code === 'ECONNABORTED' || error.message?.includes('Network Error') || error.message?.includes('timeout')) {
    return true;
  }
  return false;
};

export default api;
