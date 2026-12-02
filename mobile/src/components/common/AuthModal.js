import React, { useState, useContext, useEffect, useRef } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import authService from '../../services/authService';
import { scrollToTop } from '../../utils/scrollHelper';
import ScientificIcon from './ScientificIcons';
import theme from '../../styles/theme';

const STRICT_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function AuthModal({ visible, initialTab, onClose }) {
  const { user, userToken, login, logout } = useContext(AuthContext);
  const modalScrollRef = useRef(null);
  const closeTimerRef = useRef(null);

  // Determinar pestaña inicial según si está autenticado
  const defaultTab = initialTab || (userToken ? 'perfil' : 'login');
  const [tab, setTab] = useState(defaultTab);

  // Formulario Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginRememberOneClick, setLoginRememberOneClick] = useState(false);

  // Perfiles recordados localmente en ESTE dispositivo (opt-in)
  const [savedProfiles, setSavedProfiles] = useState([]);

  // Formulario Registro
  const [regNombre, setRegNombre] = useState('');
  const [regApellidos, setRegApellidos] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRol, setRegRol] = useState('estudiante');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regAceptaTerminos, setRegAceptaTerminos] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regRememberOneClick, setRegRememberOneClick] = useState(false);
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState('');
  const [regLoading, setRegLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      setTab(initialTab || (userToken ? 'perfil' : 'login'));
      setLoginError('');
      setRegError('');
      setRegSuccess('');
      authService.getSavedProfiles().then(setSavedProfiles).catch(() => {});
    }
  }, [visible, initialTab, userToken]);

  const handleRemoveSaved = async (email) => {
    const actualizados = await authService.removeSavedProfile(email);
    setSavedProfiles(actualizados);
  };

  // Inicio rápido con 1 clic validando el JWT almacenado localmente (sin contraseñas guardadas)
  const handleQuickLogin = async (prof) => {
    if (!prof?.email || loginLoading) return;
    try {
      setLoginLoading(true);
      setLoginError('');
      const resumed = await authService.resumeSavedProfile(prof.email);
      if (resumed.ok && resumed.token) {
        await login(resumed.token, resumed.user, true);
        if (onClose) onClose();
        return;
      }
      if (resumed.updatedProfiles) {
        setSavedProfiles(resumed.updatedProfiles);
      }
      setLoginEmail(prof.email);
      setLoginPassword('');
      setLoginError('ℹ️ Ingrese su contraseña una vez para reactivar el inicio con un solo clic.');
      scrollToTop(modalScrollRef);
    } catch (_) {
      setLoginEmail(prof.email);
      setLoginPassword('');
      setLoginError('⚠️ No se pudo validar la sesión rápida. Ingrese su contraseña.');
      scrollToTop(modalScrollRef);
    } finally {
      setLoginLoading(false);
    }
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const executeLogin = async (emailToUse, passwordToUse, skipSaveFlag = false) => {
    const email = (emailToUse || loginEmail).trim();
    const pass = passwordToUse || loginPassword;

    if (!email || !pass) {
      setLoginError('⚠️ Ingrese su correo electrónico (o usuario) y contraseña.');
      scrollToTop(modalScrollRef);
      return;
    }

    try {
      setLoginLoading(true);
      setLoginError('');

      const res = await authService.login(email, pass);
      if (res && res.data) {
        const cleanEmail = String(res.data.user?.email || email).trim().toLowerCase();
        const yaEstabaGuardada = savedProfiles.some(
          (p) => String(p.email || '').trim().toLowerCase() === cleanEmail
        );
        if (!skipSaveFlag && (loginRememberOneClick || yaEstabaGuardada)) {
          const updated = await authService.saveRememberedProfile({
            nombre: res.data.user?.nombre,
            apellidos: res.data.user?.apellidos,
            username: res.data.user?.username,
            email: res.data.user?.email || email,
            rol: res.data.user?.rol || 'investigador',
            sessionToken: res.data.token,
          });
          setSavedProfiles(updated);
        }
        await login(res.data.token, res.data.user);
        if (onClose) onClose();
      } else {
        setLoginError('⚠️ ' + (res?.message || 'Error al iniciar sesión.'));
        scrollToTop(modalScrollRef);
      }
    } catch (err) {
      console.warn('[AuthModal] Error login:', err);
      const msg = err.response?.data?.message || 'Credenciales inválidas o servidor no disponible.';
      setLoginError('⚠️ ' + msg);
      scrollToTop(modalScrollRef);
    } finally {
      setLoginLoading(false);
    }
  };

  const executeRegister = async () => {
    setRegError('');
    setRegSuccess('');

    const nombres = regNombre.trim();
    const apellidos = regApellidos.trim();
    const username = regUsername.trim().toLowerCase();
    const email = regEmail.trim().toLowerCase();
    const password = regPassword;
    const confirm = regConfirmPassword;

    if (!nombres || nombres.length < 2) {
      setRegError('⚠️ Ingrese sus nombres (mínimo 2 caracteres).');
      scrollToTop(modalScrollRef);
      return;
    }

    if (!apellidos || apellidos.length < 2) {
      setRegError('⚠️ Ingrese sus apellidos (mínimo 2 caracteres).');
      scrollToTop(modalScrollRef);
      return;
    }

    if (!username || username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
      setRegError('⚠️ Ingrese un nombre de usuario válido (3 a 30 caracteres alfanuméricos, puntos o guiones).');
      scrollToTop(modalScrollRef);
      return;
    }

    if (!STRICT_EMAIL_REGEX.test(email) || email.includes('..')) {
      setRegError('⚠️ Ingrese un correo electrónico válido (ej: usuario@uleam.edu.ec).');
      scrollToTop(modalScrollRef);
      return;
    }

    if (password.length < 6) {
      setRegError('⚠️ La contraseña debe tener al menos 6 caracteres.');
      scrollToTop(modalScrollRef);
      return;
    }

    if (password !== confirm) {
      setRegError('⚠️ Las contraseñas no coinciden.');
      scrollToTop(modalScrollRef);
      return;
    }

    if (!regAceptaTerminos) {
      setRegError('⚠️ Debe aceptar el aviso de privacidad conforme a la LOPDP (Ecuador).');
      scrollToTop(modalScrollRef);
      return;
    }

    try {
      setRegLoading(true);
      const res = await authService.register({
        nombre: nombres,
        nombres,
        apellidos,
        username,
        email,
        password,
        confirmPassword: confirm,
        rol: regRol,
        aceptaTerminos: true,
      });

      if (res && res.data) {
        if (regRememberOneClick) {
          const updated = await authService.saveRememberedProfile({
            nombre: res.data.user?.nombre || nombres,
            apellidos: res.data.user?.apellidos || apellidos,
            username: res.data.user?.username || username,
            email: res.data.user?.email || email,
            rol: res.data.user?.rol || regRol,
            sessionToken: res.data.token,
          });
          setSavedProfiles(updated);
        }
        setRegSuccess('¡Cuenta creada exitosamente! Conectando...');
        scrollToTop(modalScrollRef);
        await login(res.data.token, res.data.user);
        closeTimerRef.current = setTimeout(() => {
          if (onClose) onClose();
        }, 600);
      } else {
        setRegError('⚠️ ' + (res?.message || 'Error al registrar cuenta.'));
        scrollToTop(modalScrollRef);
      }
    } catch (err) {
      console.warn('[AuthModal] Error registro:', err);
      const msg = err.response?.data?.message || 'No fue posible registrar la cuenta.';
      setRegError('⚠️ ' + msg);
      scrollToTop(modalScrollRef);
    } finally {
      setRegLoading(false);
    }
  };

  const getRolBadgeColor = (rol) => {
    switch (rol) {
      case 'docente':
        return { bg: '#FEF3C7', text: '#B45309', label: 'DOCENTE INVESTIGADOR' };
      case 'estudiante':
        return { bg: '#E0F2FE', text: '#0369A1', label: 'ESTUDIANTE / TESISTA' };
      case 'investigador':
      default:
        return { bg: '#DCFCE7', text: '#15803D', label: 'INVESTIGADOR TITULAR' };
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* Header del Modal con botón cerrar */}
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Acceso a PrediYogur</Text>
              <Text style={styles.modalSubtitle}>Gestión y Aislamiento de Muestras Experimentales</Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          {/* Selector de Pestañas con Iconos Vectoriales */}
          <View style={styles.tabsContainer}>
            {userToken && (
              <Pressable
                style={[styles.tabButton, tab === 'perfil' && styles.tabButtonActive]}
                onPress={() => setTab('perfil')}
              >
                <ScientificIcon
                  name="user"
                  size={13}
                  color={tab === 'perfil' ? '#0284C7' : '#64748B'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.tabText, tab === 'perfil' && styles.tabTextActivePrimary]}>
                  Mi Perfil
                </Text>
              </Pressable>
            )}

            <Pressable
              style={[styles.tabButton, tab === 'login' && styles.tabButtonActive]}
              onPress={() => {
                setTab('login');
                setLoginError('');
              }}
            >
              <ScientificIcon
                name={userToken ? 'spark' : 'user'}
                size={13}
                color={tab === 'login' ? '#0284C7' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.tabText, tab === 'login' && styles.tabTextActivePrimary]}>
                {userToken ? 'Cambiar Cuenta' : 'Iniciar Sesión'}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.tabButton, tab === 'register' && styles.tabButtonActive]}
              onPress={() => {
                setTab('register');
                setRegError('');
                setRegSuccess('');
              }}
            >
              <ScientificIcon
                name="plus"
                size={13}
                color={tab === 'register' ? '#059669' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.tabText, tab === 'register' && styles.tabTextActiveSuccess]}>
                Crear Cuenta
              </Text>
            </Pressable>
          </View>

          <ScrollView ref={modalScrollRef} style={styles.modalBody} showsVerticalScrollIndicator={false}>
            {/* ================= PANEL 0: MI PERFIL (SI ESTÁ AUTENTICADO) ================= */}
            {tab === 'perfil' && userToken && user && (
              <View style={styles.tabContent}>
                <View style={styles.profileCard}>
                  <View style={styles.profileCardHeader}>
                    <View style={styles.profileAvatarLarge}>
                      <ScientificIcon name="user" size={32} color="#0284C7" />
                    </View>
                    <View style={styles.profileDetails}>
                      <Text style={styles.profileFullName}>{user.nombre}</Text>
                      <Text style={styles.profileEmailText}>{user.email}</Text>
                      <View
                        style={[
                          styles.rolePillBadge,
                          { backgroundColor: getRolBadgeColor(user.rol).bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rolePillBadgeText,
                            { color: getRolBadgeColor(user.rol).text },
                          ]}
                        >
                          {getRolBadgeColor(user.rol).label}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.isolationNotice}>
                    <Text style={styles.isolationNoticeTitle}>
                      Aislamiento de Ensayos & Muestras:
                    </Text>
                    <Text style={styles.isolationNoticeText}>
                      Tus cinéticas de fermentación, lecturas de pH y simulaciones "What-If" se
                      almacenan vinculadas a tu cuenta y sincronizadas entre la web y la app móvil.
                    </Text>
                  </View>

                  <View style={styles.profileCardActions}>
                    <Pressable
                      style={styles.switchAccountBtn}
                      onPress={() => setTab('login')}
                    >
                      <ScientificIcon name="user" size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.switchAccountBtnText}>Cambiar a Otra Cuenta</Text>
                    </Pressable>

                    <Pressable
                      style={styles.logoutCardBtn}
                      onPress={async () => {
                        await logout();
                        if (onClose) onClose();
                      }}
                    >
                      <Text style={styles.logoutCardBtnText}>Cerrar Sesión</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            )}

            {/* ================= PANEL 1: INICIAR SESIÓN / CAMBIAR CUENTA ================= */}
            {tab === 'login' && (
              <View style={styles.tabContent}>
                {/* Cuentas Recordadas Localmente (Solo en ESTE dispositivo, con opt-in del usuario) */}
                {savedProfiles.length > 0 ? (
                  <View style={styles.quickAccountsCard}>
                    <View style={styles.qaHeaderRow}>
                      <ScientificIcon name="spark" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                      <Text style={styles.quickAccountsTitle}>
                        Iniciar con un solo clic (en este dispositivo):
                      </Text>
                    </View>
                    <View style={styles.quickChipsRow}>
                      {savedProfiles.map((prof) => (
                        <View key={prof.email} style={styles.savedChipRow}>
                          <Pressable
                            style={[styles.quickChip, { flex: 1 }]}
                            onPress={() => handleQuickLogin(prof)}
                            disabled={loginLoading}
                          >
                            <ScientificIcon name="user" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.quickChipText} numberOfLines={1}>
                                {prof.nombre || prof.email}
                              </Text>
                              <Text style={styles.savedChipSub} numberOfLines={1}>
                                {prof.email}
                              </Text>
                            </View>
                          </Pressable>
                          <Pressable
                            style={styles.removeSavedBtn}
                            onPress={() => handleRemoveSaved(prof.email)}
                            accessibilityLabel={`Olvidar cuenta ${prof.email}`}
                          >
                            <Text style={styles.removeSavedText}>✕</Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <View style={styles.quickAccountsCard}>
                    <View style={styles.qaHeaderRow}>
                      <ScientificIcon name="microscope" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                      <Text style={styles.quickAccountsTitle}>
                        Acceso Institucional Seguro (ULEAM):
                      </Text>
                    </View>
                    <Text style={styles.quickChipText}>
                      Ingresa con tu correo electrónico o nombre de usuario y tu contraseña personal.
                    </Text>
                  </View>
                )}

                {/* Banner de error */}
                {loginError ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>{loginError}</Text>
                  </View>
                ) : null}

                {/* Formulario */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Correo electrónico institucional o usuario</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="usuario@uleam.edu.ec"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={loginEmail}
                    onChangeText={setLoginEmail}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.inputLabel}>Contraseña</Text>
                    <Pressable onPress={() => setShowLoginPassword(!showLoginPassword)}>
                      <Text style={styles.eyeToggleText}>
                        {showLoginPassword ? '🙈 Ocultar' : '👁️ Mostrar'}
                      </Text>
                    </Pressable>
                  </View>
                  <TextInput
                    style={styles.textInput}
                    placeholder="••••••••"
                    placeholderTextColor={theme.colors.textMuted}
                    secureTextEntry={!showLoginPassword}
                    value={loginPassword}
                    onChangeText={setLoginPassword}
                  />
                </View>

                <Pressable
                  style={styles.oneClickRow}
                  onPress={() => setLoginRememberOneClick(!loginRememberOneClick)}
                >
                  <View style={[styles.oneClickBox, loginRememberOneClick && styles.oneClickBoxActive]}>
                    {loginRememberOneClick ? <ScientificIcon name="check" size={11} color="#FFFFFF" /> : null}
                  </View>
                  <Text style={styles.oneClickLabel}>
                    Recordar para iniciar con un solo clic (en este dispositivo)
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.submitBtn, styles.submitBtnLogin, loginLoading && styles.btnDisabled]}
                  onPress={() => executeLogin()}
                  disabled={loginLoading}
                >
                  {loginLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {userToken ? '🔄 Cambiar a Esta Cuenta' : '🚀 Iniciar Sesión en PrediYogur'}
                    </Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* ================= PANEL 2: REGISTRO NUEVO ================= */}
            {tab === 'register' && (
              <View style={styles.tabContent}>
                {regError ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>{regError}</Text>
                  </View>
                ) : null}

                {regSuccess ? (
                  <View style={styles.successBanner}>
                    <Text style={styles.successBannerText}>{regSuccess}</Text>
                  </View>
                ) : null}

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Nombres</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ej. Juan Alberto"
                    placeholderTextColor={theme.colors.textMuted}
                    value={regNombre}
                    onChangeText={setRegNombre}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Apellidos</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ej. Murillo Delgado"
                    placeholderTextColor={theme.colors.textMuted}
                    value={regApellidos}
                    onChangeText={setRegApellidos}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Nombre de usuario único</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ej. juan.murillo"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="none"
                    value={regUsername}
                    onChangeText={setRegUsername}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Correo electrónico institucional</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="usuario@uleam.edu.ec"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={regEmail}
                    onChangeText={setRegEmail}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Rol académico en el laboratorio</Text>
                  <View style={styles.rolesRow}>
                    {[
                      { id: 'estudiante', label: '🎓 Estudiante' },
                      { id: 'investigador', label: '🔬 Investigador' },
                      { id: 'docente', label: '👨‍🏫 Docente' },
                    ].map((op) => (
                      <Pressable
                        key={op.id}
                        style={[styles.rolePill, regRol === op.id && styles.rolePillActive]}
                        onPress={() => setRegRol(op.id)}
                      >
                        <Text style={[styles.rolePillText, regRol === op.id && styles.rolePillTextActive]}>
                          {op.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.inputLabel}>Contraseña (mínimo 6 caracteres)</Text>
                    <Pressable onPress={() => setShowRegPassword(!showRegPassword)}>
                      <Text style={styles.eyeToggleText}>
                        {showRegPassword ? '🙈 Ocultar' : '👁️ Mostrar'}
                      </Text>
                    </Pressable>
                  </View>
                  <TextInput
                    style={styles.textInput}
                    placeholder="••••••••"
                    placeholderTextColor={theme.colors.textMuted}
                    secureTextEntry={!showRegPassword}
                    value={regPassword}
                    onChangeText={setRegPassword}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Confirmar contraseña</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Repita su contraseña"
                    placeholderTextColor={theme.colors.textMuted}
                    secureTextEntry={!showRegPassword}
                    value={regConfirmPassword}
                    onChangeText={setRegConfirmPassword}
                  />
                </View>

                <Pressable
                  style={styles.termsRow}
                  onPress={() => setRegAceptaTerminos(!regAceptaTerminos)}
                >
                  <View style={[styles.checkbox, regAceptaTerminos && styles.checkboxActive]}>
                    {regAceptaTerminos ? (
                      <ScientificIcon name="check" size={11} color="#FFFFFF" />
                    ) : null}
                  </View>
                  <Text style={styles.termsText}>
                    Acepto el aviso de privacidad y tratamiento académico de datos conforme a la LOPDP (Ecuador).
                  </Text>
                </Pressable>

                <Pressable
                  style={styles.oneClickRow}
                  onPress={() => setRegRememberOneClick(!regRememberOneClick)}
                >
                  <View style={[styles.oneClickBox, regRememberOneClick && styles.oneClickBoxActive]}>
                    {regRememberOneClick ? <ScientificIcon name="check" size={11} color="#FFFFFF" /> : null}
                  </View>
                  <Text style={styles.oneClickLabel}>
                    Recordar para iniciar con un solo clic (en este dispositivo)
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.submitBtn, styles.submitBtnReg, regLoading && styles.btnDisabled]}
                  onPress={executeRegister}
                  disabled={regLoading}
                >
                  {regLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitBtnText}>✨ Crear Mi Cuenta y Comenzar</Text>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.md,
  },
  modalContainer: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    ...theme.shadows.card,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSoft,
    backgroundColor: theme.colors.surfaceMuted,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 9999,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  closeBtnText: {
    fontSize: 16,
    color: theme.colors.textMuted,
    fontWeight: '700',
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    padding: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    borderRadius: theme.radii.sm,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.surface,
    ...theme.shadows.card,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.textMuted,
  },
  tabTextActivePrimary: {
    color: theme.colors.primary,
  },
  tabTextActiveSuccess: {
    color: '#059669',
  },
  modalBody: {
    padding: theme.spacing.lg,
  },
  tabContent: {
    paddingBottom: theme.spacing.lg,
  },
  profileCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: theme.radii.md,
    borderColor: '#E2E8F0',
    borderWidth: 1,
    padding: theme.spacing.md,
  },
  profileCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  profileAvatarLarge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarEmoji: {
    fontSize: 28,
  },
  profileDetails: {
    flex: 1,
  },
  profileFullName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  profileEmailText: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  rolePillBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 5,
  },
  rolePillBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  isolationNotice: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 6,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  isolationNoticeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E40AF',
    marginBottom: 2,
  },
  isolationNoticeText: {
    fontSize: 11,
    color: '#3B82F6',
    lineHeight: 16,
  },
  profileCardActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  switchAccountBtn: {
    flex: 1,
    backgroundColor: '#0284C7',
    paddingVertical: 9,
    borderRadius: theme.radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchAccountBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  logoutCardBtn: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171',
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: theme.radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutCardBtnText: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '700',
  },
  quickAccountsCard: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  qaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  quickAccountsTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0369A1',
  },
  quickChipsRow: {
    gap: 6,
  },
  quickChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#38BDF8',
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorBannerText: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '600',
  },
  successBanner: {
    backgroundColor: '#DCFCE7',
    borderColor: '#4ADE80',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  successBannerText: {
    color: '#166534',
    fontSize: 12,
    fontWeight: '700',
  },
  inputGroup: {
    marginBottom: theme.spacing.md,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 4,
  },
  eyeToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  textInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    color: theme.colors.text,
    backgroundColor: '#FAFAFA',
  },
  rolesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  rolePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceMuted,
    alignItems: 'center',
  },
  rolePillActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.textMuted,
  },
  rolePillTextActive: {
    color: '#FFFFFF',
  },
  roleInfoBox: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: theme.radii.sm,
    padding: 10,
    marginBottom: theme.spacing.md,
  },
  roleInfoText: {
    fontSize: 11.5,
    color: '#0369A1',
    fontWeight: '600',
    lineHeight: 16,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 4,
    marginBottom: 12,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 1,
  },
  checkboxActive: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  termsText: {
    flex: 1,
    fontSize: 11.5,
    color: '#475569',
    lineHeight: 16,
  },
  submitBtn: {
    height: 46,
    borderRadius: theme.radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: theme.spacing.md,
    ...theme.shadows.card,
  },
  submitBtnLogin: {
    backgroundColor: theme.colors.primary,
  },
  submitBtnReg: {
    backgroundColor: '#059669',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  savedChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savedChipSub: {
    fontSize: 10.5,
    color: '#475569',
  },
  removeSavedBtn: {
    width: 28,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeSavedText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B91C1C',
  },
  oneClickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 8,
  },
  oneClickBox: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  oneClickBoxActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  oneClickLabel: {
    flex: 1,
    fontSize: 11.5,
    color: '#334155',
    fontWeight: '600',
  },
});
