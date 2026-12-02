import React, { createContext, useState, useEffect, useCallback, useRef } from 'react';
import storage from '../utils/storage';
import authService from '../services/authService';
import { setAuthToken, clearAuthToken, setUnauthorizedHandler } from '../services/api';

export const AuthContext = createContext({
  userToken: null,
  user: null,
  isLoading: true,
  isAuthModalVisible: false,
  activeAuthTab: 'login',
  login: async () => {},
  logout: async () => {},
  openAuthModal: () => {},
  closeAuthModal: () => {},
  refreshPerfil: async () => {},
});

const TOKEN_KEY = '@prediyogur_token';
const USER_KEY = '@prediyogur_user';
const LOCAL_TRIALS_KEY = '@prediyogur_trials';

export const AuthProvider = ({ children }) => {
  const [userToken, setUserToken] = useState(null);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalVisible, setIsAuthModalVisible] = useState(false);
  const [activeAuthTab, setActiveAuthTab] = useState('login');
  const persistSessionRef = useRef(true);

  // Efecto inicial: Comprobar y validar sesión previa contra el backend
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const storedToken = await storage.getItem(TOKEN_KEY);
        const storedUser = await storage.getItem(USER_KEY);

        if (storedToken) {
          setAuthToken(storedToken);
          setUserToken(storedToken);
          if (storedUser) {
            try {
              setUser(JSON.parse(storedUser));
            } catch (e) {
              setUser(null);
            }
          }
          // Validar vigencia del token contra el backend si está en línea
          try {
            const res = await authService.getPerfil();
            if (res?.data?.user) {
              setUser(res.data.user);
              await storage.setItem(USER_KEY, JSON.stringify(res.data.user));
            }
          } catch (verifyErr) {
            if (verifyErr?.response?.status === 401) {
              clearAuthToken();
              await storage.multiRemove([TOKEN_KEY, USER_KEY]);
              setUserToken(null);
              setUser(null);
            }
          }
        } else {
          clearAuthToken();
          setUserToken(null);
          setUser(null);
        }
      } catch (error) {
        console.error('[AuthContext] Error al restaurar sesión:', error);
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  // Función para autenticar y guardar token/usuario (soporta rememberMe=false mediante token en memoria)
  const login = async (token, userData = null, rememberMe = true) => {
    try {
      persistSessionRef.current = Boolean(rememberMe);
      setAuthToken(token);
      if (rememberMe) {
        await storage.setItem(TOKEN_KEY, token);
        if (userData) {
          await storage.setItem(USER_KEY, JSON.stringify(userData));
        }
      } else {
        await storage.multiRemove([TOKEN_KEY, USER_KEY]);
      }
      setUserToken(token);
      setUser(userData);
      setIsAuthModalVisible(false);
    } catch (error) {
      console.error('[AuthContext] Error al almacenar credenciales de login:', error);
      throw error;
    }
  };

  // Función para cerrar sesión y limpiar storage (incluyendo caché local de ensayos para PCs compartidas)
  const logout = useCallback(async () => {
    try {
      persistSessionRef.current = false;
      clearAuthToken();
      await storage.multiRemove([TOKEN_KEY, USER_KEY, LOCAL_TRIALS_KEY]);
      setUserToken(null);
      setUser(null);
      setIsAuthModalVisible(false);
    } catch (error) {
      console.error('[AuthContext] Error al cerrar sesión:', error);
      throw error;
    }
  }, []);

  // Registrar cierre de sesión automático ante respuestas 401 del backend
  useEffect(() => {
    setUnauthorizedHandler(() => logout());
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Refrescar datos de perfil desde el servidor
  const refreshPerfil = useCallback(async () => {
    if (!userToken) return;
    try {
      const res = await authService.getPerfil();
      if (res && res.data && res.data.user) {
        setUser(res.data.user);
        if (persistSessionRef.current) {
          await storage.setItem(USER_KEY, JSON.stringify(res.data.user));
        }
      }
    } catch (err) {
      console.warn('[AuthContext] No se pudo refrescar el perfil:', err.message);
    }
  }, [userToken]);

  // Manejo de Modal de Autenticación
  const openAuthModal = (tab = 'login') => {
    setActiveAuthTab(tab);
    setIsAuthModalVisible(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalVisible(false);
  };

  return (
    <AuthContext.Provider
      value={{
        userToken,
        user,
        isLoading,
        isAuthModalVisible,
        activeAuthTab,
        login,
        logout,
        openAuthModal,
        closeAuthModal,
        refreshPerfil,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
