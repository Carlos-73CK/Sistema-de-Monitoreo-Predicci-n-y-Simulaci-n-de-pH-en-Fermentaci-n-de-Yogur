import React, { useContext, useState, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import authService from '../services/authService';
import { getBaseUrl, getSavedBaseUrl, setCustomBaseUrl, DEFAULT_HOST_IP } from '../services/api';
import { scrollToTop } from '../utils/scrollHelper';
import FooterBar from '../components/common/FooterBar';
import ScientificIcon from '../components/common/ScientificIcons';
import theme from '../styles/theme';

export default function LoginScreen({ navigation }) {
  const { login } = useContext(AuthContext);
  const [identificador, setIdentificador] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recordarSesion, setRecordarSesion] = useState(true);
  const [recordarUnClic, setRecordarUnClic] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const scrollViewRef = useRef(null);

  const mostrarErrorLogin = (msg) => {
    setErrorMsg(msg);
    scrollToTop(scrollViewRef);
  };

  // Estado para modal de configuración de IP del servidor
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState('');
  const [currentServerUrl, setCurrentServerUrl] = useState('');
  const [serverStatusMsg, setServerStatusMsg] = useState('');
  const [serverOnline, setServerOnline] = useState(null); // null = verificando, true = online, false = offline

  const verifyServerHealth = async () => {
    setServerOnline(null);
    const ok = await authService.checkHealth();
    setServerOnline(ok);
  };

  useEffect(() => {
    const loadUrl = async () => {
      const url = await getSavedBaseUrl();
      setCurrentServerUrl(url);
      setServerUrlInput(url);
      await verifyServerHealth();
    };
    loadUrl();
    authService.getSavedProfiles().then(setSavedProfiles).catch(() => {});
  }, []);

  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('focus', () => {
      authService.getSavedProfiles().then(setSavedProfiles).catch(() => {});
    });
    return unsubscribe;
  }, [navigation]);

  const handleRemoveSavedProfile = async (email) => {
    const updated = await authService.removeSavedProfile(email);
    setSavedProfiles(updated);
  };

  const handleSaveServerUrl = async (urlToSave) => {
    const saved = await setCustomBaseUrl(urlToSave);
    setCurrentServerUrl(saved);
    setServerUrlInput(saved);
    const ok = await authService.checkHealth();
    setServerOnline(ok);
    setServerStatusMsg(ok ? '✓ Servidor conectado correctamente.' : '⚠️ URL guardada, pero el servidor no respondió.');
    setTimeout(() => {
      setShowServerModal(false);
      setServerStatusMsg('');
    }, 900);
  };

  const quickFillEmail = (userId) => {
    setIdentificador(userId);
    setPassword('');
    setErrorMsg('');
  };

  const doLogin = async (overrideId, overridePassword, skipSaveFlag = false) => {
    const idToUse = (overrideId !== undefined ? overrideId : identificador).trim();
    const passToUse = overridePassword !== undefined ? overridePassword : password;

    if (!idToUse || !passToUse) {
      mostrarErrorLogin('⚠️ Ingrese su correo institucional (o nombre de usuario) y contraseña.');
      return;
    }

    try {
      setCargando(true);
      setErrorMsg('');

      const res = await authService.login(idToUse, passToUse);
      if (res && res.data) {
        if (!skipSaveFlag && recordarUnClic) {
          const updated = await authService.saveRememberedProfile({
            nombre: res.data.user?.nombre,
            apellidos: res.data.user?.apellidos,
            username: res.data.user?.username,
            email: res.data.user?.email || idToUse,
            rol: res.data.user?.rol || 'investigador',
          });
          setSavedProfiles(updated);
        }
        await login(res.data.token, res.data.user, recordarSesion);
      } else {
        mostrarErrorLogin('⚠️ ' + (res?.message || 'Error al iniciar sesión.'));
      }
    } catch (error) {
      console.warn('[LoginScreen] Error:', error);
      const serverMsg = error.response?.data?.message;
      if (serverMsg) {
        mostrarErrorLogin('⚠️ ' + serverMsg);
      } else {
        mostrarErrorLogin('⚠️ No se pudo conectar con el servidor backend. Verifique su conexión de red.');
      }
    } finally {
      setCargando(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.formWrapper}>
          {/* Header Institucional */}
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <View style={styles.flaskBadge}>
                <ScientificIcon name="flask" size={26} color="#0284C7" />
              </View>
              <View>
                <Text style={styles.eyebrow}>Plataforma Científica ULEAM</Text>
                <Text style={styles.title}>PrediYogur</Text>
              </View>
            </View>
            <Text style={styles.subtitle}>
              Modelado Biofísico No Lineal (Hill) y Monitoreo de Fermentación Láctea con Inóculo Chivería.
            </Text>

            {/* Pastilla de Conexión y Estado Real del Servidor */}
            <Pressable
              style={styles.serverBadgeRow}
              onPress={() => setShowServerModal(true)}
            >
              <View style={styles.serverBadgeLeft}>
                <View
                  style={[
                    styles.onlineDot,
                    {
                      backgroundColor:
                        serverOnline === true
                          ? '#10B981'
                          : serverOnline === false
                          ? '#EF4444'
                          : '#F59E0B',
                    },
                  ]}
                />
                <Text style={styles.serverBadgeText}>
                  {serverOnline === true
                    ? 'Conectado: '
                    : serverOnline === false
                    ? 'Sin conexión: '
                    : 'Verificando: '}
                  {currentServerUrl ? currentServerUrl.replace('/api', '') : getBaseUrl().replace('/api', '')}
                </Text>
              </View>
              <Text style={styles.serverBadgeAction}>[⚙️ Configurar]</Text>
            </Pressable>
          </View>

          {/* Cuentas recordadas en este dispositivo (autocompletado seguro sin contraseña guardada) */}
          {savedProfiles.length > 0 && (
            <View style={styles.quickAccessCard}>
              <View style={styles.qaHeaderRow}>
                <ScientificIcon name="spark" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                <Text style={styles.quickAccessTitle}>Cuentas recordadas en este dispositivo (autocompletar):</Text>
              </View>
              <View style={styles.quickButtonsCol}>
                {savedProfiles.map((prof) => (
                  <View key={prof.email} style={styles.savedAccountRow}>
                    <Pressable
                      style={[styles.quickButton, { flex: 1 }]}
                      onPress={() => quickFillEmail(prof.email)}
                      disabled={cargando}
                    >
                      <ScientificIcon name="user" size={15} color="#0369A1" style={{ marginRight: 8 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.quickButtonText} numberOfLines={1}>
                          {prof.nombre || prof.email}
                        </Text>
                        <Text style={styles.savedAccountSub} numberOfLines={1}>
                          {prof.email}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      style={styles.savedAccountForgetBtn}
                      onPress={() => handleRemoveSavedProfile(prof.email)}
                      accessibilityLabel={`Olvidar cuenta ${prof.email}`}
                    >
                      <Text style={styles.savedAccountForgetText}>✕</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Tarjeta de Correos Institucionales de Referencia (sin contraseñas embebidas) */}
          <View style={styles.quickAccessCard}>
            <View style={styles.qaHeaderRow}>
              <ScientificIcon name="spark" size={14} color="#0369A1" style={{ marginRight: 6 }} />
              <Text style={styles.quickAccessTitle}>Correos de Laboratorio (autocompletar usuario):</Text>
            </View>
            <View style={styles.quickButtonsCol}>
              <Pressable
                style={styles.quickButton}
                onPress={() => quickFillEmail('dr.santacruz@uleam.edu.ec')}
                disabled={cargando}
              >
                <ScientificIcon name="microscope" size={15} color="#0369A1" style={{ marginRight: 8 }} />
                <Text style={styles.quickButtonText}>
                  Dr. Stalin Santacruz — dr.santacruz@uleam.edu.ec
                </Text>
              </Pressable>

              <Pressable
                style={styles.quickButton}
                onPress={() => quickFillEmail('carlos.delgado@uleam.edu.ec')}
                disabled={cargando}
              >
                <ScientificIcon name="user" size={15} color="#0369A1" style={{ marginRight: 8 }} />
                <Text style={styles.quickButtonText}>
                  Carlos Delgado — carlos.delgado@uleam.edu.ec
                </Text>
              </Pressable>

              <Pressable
                style={styles.quickButton}
                onPress={() => quickFillEmail('estudiante@uleam.edu.ec')}
                disabled={cargando}
              >
                <ScientificIcon name="dna" size={15} color="#0369A1" style={{ marginRight: 8 }} />
                <Text style={styles.quickButtonText}>
                  Estudiante ULEAM — estudiante@uleam.edu.ec
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Tarjeta del Formulario */}
          <View style={styles.formCard}>
            <Text style={styles.cardTitle}>Iniciar Sesión</Text>

            {/* Mensaje de Error */}
            {errorMsg ? (
              <View style={styles.errorBox}>
                <ScientificIcon name="alert" size={14} color="#B91C1C" style={{ marginRight: 6 }} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Correo institucional o Nombre de usuario</Text>
              <TextInput
                style={styles.input}
                placeholder="usuario@uleam.edu.ec"
                placeholderTextColor={theme.colors.textMuted}
                autoCapitalize="none"
                value={identificador}
                onChangeText={(t) => {
                  setIdentificador(t);
                  setErrorMsg('');
                }}
              />
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Contraseña</Text>
                <Pressable onPress={() => setShowPassword(!showPassword)}>
                  <Text style={styles.toggleEye}>{showPassword ? 'Ocultar' : 'Mostrar'}</Text>
                </Pressable>
              </View>
              <TextInput
                style={styles.input}
                placeholder="••••••••••••"
                placeholderTextColor={theme.colors.textMuted}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  setErrorMsg('');
                }}
              />
            </View>

            {/* Opciones de Recordar Sesión y Recuperación de Contraseña */}
            <View style={styles.optionsRow}>
              <Pressable
                style={styles.rememberRow}
                onPress={() => setRecordarSesion(!recordarSesion)}
              >
                <View style={[styles.checkbox, recordarSesion && styles.checkboxActive]}>
                  {recordarSesion ? (
                    <ScientificIcon name="check" size={12} color="#FFFFFF" />
                  ) : null}
                </View>
                <Text style={styles.rememberText}>Mantener sesión activa</Text>
              </Pressable>

              <Pressable onPress={() => navigation.navigate('RecuperarPassword')}>
                <Text style={styles.forgotPassLink}>¿Olvidaste tu contraseña?</Text>
              </Pressable>
            </View>

            <Pressable
              style={styles.oneClickOptInRow}
              onPress={() => setRecordarUnClic(!recordarUnClic)}
            >
              <View style={[styles.checkbox, recordarUnClic && styles.checkboxActive]}>
                {recordarUnClic ? (
                  <ScientificIcon name="check" size={12} color="#FFFFFF" />
                ) : null}
              </View>
              <Text style={styles.oneClickOptInText}>
                Recordar mi correo en este dispositivo (autocompletado seguro, sin guardar contraseña)
              </Text>
            </Pressable>

            <Pressable
              style={[styles.button, styles.primaryButton, cargando && styles.buttonDisabled]}
              onPress={() => doLogin()}
              disabled={cargando}
            >
              {cargando ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.btnRowFlex}>
                  <ScientificIcon name="check" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryButtonText}>Iniciar Sesión en PrediYogur</Text>
                </View>
              )}
            </Pressable>
          </View>

          {/* Pie de pantalla */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>¿No tienes una cuenta institucional?</Text>
            <Pressable onPress={() => navigation.navigate('Registro')}>
              <Text style={styles.registerLink}>Crear cuenta nueva</Text>
            </Pressable>
          </View>
        </View>

        {/* Footer a ancho completo */}
        <FooterBar />
      </ScrollView>

      {/* Modal de Configuración del Servidor Backend */}
      <Modal
        visible={showServerModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowServerModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <ScientificIcon name="spark" size={18} color="#0284C7" style={{ marginRight: 8 }} />
              <Text style={styles.modalTitle}>Configurar Servidor Backend</Text>
            </View>

            <Text style={styles.modalDesc}>
              En Vercel y navegador web la conexión se detecta automáticamente en el mismo dominio. Usa esta opción solo si necesitas apuntar manualmente a un servidor local o IP Wi-Fi (ej. en teléfono físico).
            </Text>

            {serverStatusMsg ? (
              <View style={styles.serverStatusBox}>
                <Text style={styles.serverStatusText}>{serverStatusMsg}</Text>
              </View>
            ) : null}

            <Text style={styles.inputLabelModal}>URL del Backend (/api):</Text>
            <TextInput
              style={styles.modalInput}
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
              placeholder={getBaseUrl()}
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
            />

            <View style={[styles.quickIpRow, { flexWrap: 'wrap' }]}>
              <Pressable
                style={[styles.quickIpBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                onPress={() => handleSaveServerUrl(null)}
              >
                <Text style={[styles.quickIpText, { color: '#1D4ED8' }]}>Automático (Actual / Vercel)</Text>
              </Pressable>
              <Pressable
                style={styles.quickIpBtn}
                onPress={() => setServerUrlInput('http://localhost:5000/api')}
              >
                <Text style={styles.quickIpText}>Local (localhost)</Text>
              </Pressable>
              <Pressable
                style={styles.quickIpBtn}
                onPress={() => setServerUrlInput(`http://${DEFAULT_HOST_IP}:5000/api`)}
              >
                <Text style={styles.quickIpText}>Emulador ({DEFAULT_HOST_IP})</Text>
              </Pressable>
            </View>

            <View style={styles.modalActionsRow}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setShowServerModal(false)}
              >
                <Text style={styles.modalCancelText}>Cerrar</Text>
              </Pressable>
              <Pressable
                style={styles.modalSaveBtn}
                onPress={() => handleSaveServerUrl(serverUrlInput)}
              >
                <Text style={styles.modalSaveText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  optionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
    marginTop: 2,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  },
  checkboxActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  rememberText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  forgotPassLink: {
    fontSize: 13,
    color: '#0284C7',
    fontWeight: '600',
  },
  screen: {
    flex: 1,
    width: '100%',
    backgroundColor: theme.colors.background,
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
  content: {
    flexGrow: 1,
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingBottom: 0,
  },
  topNavRow: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  backHomeBtn: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1.5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
  },
  backHomeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  formWrapper: {
    padding: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    marginBottom: theme.spacing.lg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  flaskBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  eyebrow: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    textTransform: 'uppercase',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    ...theme.typography.title,
    color: theme.colors.text,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textMuted,
    marginTop: theme.spacing.xs,
    lineHeight: 20,
  },
  quickAccessCard: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  qaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  quickAccessTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0369A1',
  },
  quickButtonsCol: {
    gap: 6,
  },
  quickButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#7DD3FC',
    borderWidth: 1,
    borderRadius: theme.radii.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    ...theme.shadows.card,
  },
  quickButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  formCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    padding: theme.spacing.lg,
    ...theme.shadows.card,
  },
  cardTitle: {
    ...theme.typography.subtitle,
    color: theme.colors.text,
    fontWeight: '800',
    fontSize: 18,
    marginBottom: theme.spacing.md,
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '600',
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
  label: {
    ...theme.typography.caption,
    color: theme.colors.text,
    fontWeight: '700',
    marginBottom: 4,
  },
  toggleEye: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
    ...theme.typography.body,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
  },
  button: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radii.md,
    marginTop: theme.spacing.md,
    ...theme.shadows.card,
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    ...theme.typography.body,
    color: theme.colors.surface,
    fontWeight: '800',
  },
  btnRowFlex: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xl,
    flexWrap: 'wrap',
  },
  footerText: {
    ...theme.typography.body,
    color: theme.colors.textMuted,
  },
  registerLink: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  serverBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 10,
  },
  serverBadgeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  serverBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0369A1',
  },
  serverBadgeAction: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 12,
  },
  serverStatusBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 8,
    borderRadius: 6,
    marginBottom: 10,
  },
  serverStatusText: {
    fontSize: 12,
    color: '#065F46',
    fontWeight: '600',
  },
  inputLabelModal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 4,
  },
  modalInput: {
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
  },
  quickIpRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  quickIpBtn: {
    flex: 1,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 6,
    paddingVertical: 6,
    alignItems: 'center',
  },
  quickIpText: {
    fontSize: 11,
    color: '#1D4ED8',
    fontWeight: '600',
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  modalCancelText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  modalSaveBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 6,
  },
  modalSaveText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  savedAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  savedAccountSub: {
    fontSize: 10.5,
    color: '#475569',
  },
  savedAccountForgetBtn: {
    width: 30,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedAccountForgetText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '800',
  },
  oneClickOptInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  oneClickOptInText: {
    flex: 1,
    fontSize: 12,
    color: '#334155',
    fontWeight: '600',
  },
});
