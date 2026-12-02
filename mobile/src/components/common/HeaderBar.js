import React, { useContext, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import theme from '../../styles/theme';
import ScientificIcon from './ScientificIcons';

export default function HeaderBar({ navigation, onOpenAuthModal, activeTab = 'Dashboard' }) {
  const { user, userToken, logout, openAuthModal } = useContext(AuthContext);
  const { width } = useWindowDimensions();

  // En pantallas móviles (< 860px), el menú inicia colapsado para maximizar el espacio útil
  const isMobile = width < 860;
  const [userToggled, setUserToggled] = useState(null);
  const isExpanded = userToggled !== null ? userToggled : !isMobile;

  const handleOpenAuth = (tab = 'login') => {
    if (onOpenAuthModal) {
      onOpenAuthModal(tab);
    } else {
      openAuthModal(tab);
    }
  };

  const navItems = [
    { name: 'Dashboard', label: 'Panel Científico', icon: 'home' },
    { name: 'NuevoEnsayo', label: 'Nuevo Ensayo', icon: 'plus' },
    { name: 'Simulacion', label: 'Simulación What-If', icon: 'spark' },
    { name: 'EnsayosArchivados', label: 'Ensayos Archivados', icon: 'archive' },
    { name: 'Monitoreo', label: 'Monitoreo en Vivo', icon: 'clock' },
    { name: 'Bioquimica', label: 'Bioquímica & pH', icon: 'dna' },
    { name: 'DemostradorVivo', label: 'Demostrador en Vivo', icon: 'ph' },
    { name: 'FeedbackLoop', label: 'Feedback Loop', icon: 'brain' },
    { name: 'MetricasModelo', label: 'Métricas R²=0.9782', icon: 'metrics' },
  ];

  const activeTabItem = navItems.find((tab) => tab.name === activeTab) || navItems[0];

  const handleNavPress = (tabName) => {
    if (navigation) {
      navigation.navigate(tabName);
    }
    // En móviles, colapsar automáticamente tras seleccionar pestaña para ver el contenido directo
    if (isMobile) {
      setUserToggled(false);
    }
  };

  return (
    <View style={styles.headerWrapper}>
      {/* 1. MODO COMPACTO / COLAPSADO (Solo barra delgada de título y estado) */}
      {!isExpanded ? (
        <View style={styles.compactHeaderBar}>
          <Pressable
            style={styles.compactBrandRow}
            onPress={() => setUserToggled(true)}
            accessibilityLabel="Desplegar menú"
          >
            <View style={styles.flaskIconContainerCompact}>
              <ScientificIcon name="flask" size={20} color="#38BDF8" />
            </View>
            <View style={styles.compactTitleGroup}>
              <Text style={styles.brandTitleCompact}>PrediYogur</Text>
              <View style={styles.activeTabTag}>
                <ScientificIcon
                  name={activeTabItem.icon}
                  size={12}
                  color="#38BDF8"
                  style={{ marginRight: 4 }}
                />
                <Text style={styles.activeTabTagText} numberOfLines={1}>
                  {activeTabItem.label}
                </Text>
              </View>
            </View>
          </Pressable>

          <View style={styles.compactRightControls}>
            {userToken && user ? (
              <View style={styles.compactUserBadge}>
                <ScientificIcon name="user" size={13} color="#60A5FA" style={{ marginRight: 4 }} />
                <Text style={styles.compactUserName} numberOfLines={1}>
                  {user.nombre?.split(' ')[0] || 'Investigador'}
                </Text>
              </View>
            ) : null}

            {/* Botón / Flechita de despliegue rápido */}
            <Pressable
              style={styles.toggleMenuBtn}
              onPress={() => setUserToggled(true)}
              accessibilityLabel="Desplegar menú completo"
            >
              <Text style={styles.toggleMenuBtnText}>☰</Text>
              <Text style={styles.toggleMenuArrow}>▼</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        /* 2. MODO EXPANDIDO (Encabezado completo con badges científicos y navegación) */
        <View style={styles.expandedContent}>
          {/* Botón superior izquierdo discreto y no invasivo para ocultar el menú */}
          <View style={styles.topLeftActionRow}>
            <Pressable
              style={styles.btnOcultarTopLeft}
              onPress={() => setUserToggled(false)}
              accessibilityRole="button"
              accessibilityLabel="Ocultar menú superior"
            >
              <Text style={styles.btnOcultarArrow}>▲</Text>
              <Text style={styles.btnOcultarText}>Ocultar menú</Text>
            </Pressable>
          </View>

          <View style={styles.headerTopBar}>
            <View style={styles.brandSection}>
              <View style={styles.brandTitleRow}>
                <View style={styles.flaskIconContainer}>
                  <ScientificIcon name="flask" size={28} color="#38BDF8" />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.brandTitleFlex}>
                    <Text style={styles.brandTitle}>PrediYogur</Text>
                    <View style={styles.brandBadge}>
                      <Text style={styles.brandBadgeText}>v1.6 · ULEAM</Text>
                    </View>
                  </View>
                  <Text style={styles.scientificSubtitle}>
                    Modelado Biofísico No Lineal (Hill) y Monitoreo de Fermentación Láctea con Inóculo Chivería
                  </Text>
                </View>
              </View>
            </View>

            {/* Badges Científicos y Sección de Usuario */}
            <View style={styles.rightSection}>
              <View style={styles.badgesWrapper}>
                <View style={[styles.badge, styles.badgeAuthor]}>
                  <ScientificIcon name="microscope" size={13} color="#CBD5E1" style={{ marginRight: 5 }} />
                  <Text style={styles.badgeAuthorText}>Dr. Stalin Gustavo Santacruz Terán</Text>
                </View>
                <View style={[styles.badge, styles.badgePrecision]}>
                  <ScientificIcon name="check" size={13} color="#34D399" style={{ marginRight: 5 }} />
                  <Text style={styles.badgePrecisionText}>R² = 0.9782 (Precisión)</Text>
                </View>
                <View style={[styles.badge, styles.badgeStorage]}>
                  <ScientificIcon name="archive" size={13} color="#38BDF8" style={{ marginRight: 5 }} />
                  <Text style={styles.badgeStorageText}>Base de Datos Autónoma</Text>
                </View>
              </View>

              {/* Pastilla de Usuario */}
              <View style={styles.userSection}>
                {userToken && user ? (
                  <View style={styles.userPill}>
                    <View style={styles.userInfo}>
                      <ScientificIcon name="user" size={14} color="#60A5FA" style={{ marginRight: 5 }} />
                      <Text style={styles.userName} numberOfLines={1}>
                        {user.nombre || 'Investigador'}
                      </Text>
                      <View style={styles.roleTag}>
                        <Text style={styles.roleTagText}>
                          {String(user.rol || 'investigador').toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    <Pressable
                      style={styles.switchButton}
                      onPress={() => handleOpenAuth('login')}
                      accessibilityLabel="Cambiar de usuario"
                    >
                      <Text style={styles.switchButtonText}>Cambiar</Text>
                    </Pressable>

                    <Pressable
                      style={styles.logoutButton}
                      onPress={logout}
                      accessibilityLabel="Cerrar sesión"
                    >
                      <Text style={styles.logoutButtonText}>Salir</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    style={styles.loginCtaButton}
                    onPress={() => handleOpenAuth('login')}
                  >
                    <ScientificIcon name="user" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.loginCtaText}>Iniciar Sesión / Registro</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          {/* Barra de Pestañas de Navegación Rápida con Iconos Vectoriales */}
          {navigation ? (
            <View style={styles.navTabsBar}>
              <View style={styles.navTabsScroll}>
                {navItems.map((tab) => {
                  const isActive = activeTab === tab.name;
                  return (
                    <Pressable
                      key={tab.name}
                      style={[styles.tabButton, isActive && styles.tabButtonActive]}
                      onPress={() => handleNavPress(tab.name)}
                    >
                      <ScientificIcon
                        name={tab.icon}
                        size={14}
                        color={isActive ? '#FFFFFF' : '#94A3B8'}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.tabButtonText, isActive && styles.tabButtonTextActive]}>
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerWrapper: {
    backgroundColor: '#0F172A',
    width: '100%',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
    zIndex: 100,
    ...(Platform.OS === 'web' ? { position: 'sticky', top: 0 } : {}),
  },

  /* --- Barra Compacta (Colapsada) --- */
  topLeftActionRow: {
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 2,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  btnOcultarTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    ...(Platform.OS === 'web' ? { cursor: 'pointer', userSelect: 'none' } : {}),
  },
  btnOcultarArrow: {
    fontSize: 9,
    color: '#38BDF8',
    fontWeight: '900',
  },
  btnOcultarText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#CBD5E1',
    letterSpacing: 0.2,
  },
  compactHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
  },
  compactBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  flaskIconContainerCompact: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1.2,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  brandTitleCompact: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  activeTabTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(2, 132, 199, 0.2)',
    borderColor: '#0284C7',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activeTabTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
  },
  compactRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactUserBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  compactUserName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E2E8F0',
    maxWidth: 80,
  },
  toggleMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0284C7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    shadowColor: '#0284C7',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  toggleMenuBtnText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '900',
  },
  toggleMenuArrow: {
    fontSize: 9,
    color: '#FFFFFF',
    fontWeight: '900',
  },

  /* --- Contenido Expandido --- */
  expandedContent: {
    width: '100%',
  },
  headerTopBar: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 14,
  },
  brandSection: {
    flex: 1,
    minWidth: 260,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  flaskIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTitleFlex: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  brandBadge: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  brandBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  scientificSubtitle: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 3,
    lineHeight: 15,
  },
  rightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  badgesWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  badge: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeAuthor: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  badgeAuthorText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#E2E8F0',
  },
  badgePrecision: {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  badgePrecisionText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#34D399',
  },
  badgeStorage: {
    backgroundColor: 'rgba(2, 132, 199, 0.18)',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  badgeStorageText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#38BDF8',
  },
  userSection: {
    marginLeft: 2,
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  userName: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  roleTag: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  roleTagText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
  },
  switchButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 5,
  },
  switchButtonText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
  logoutButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    borderColor: '#EF4444',
    borderWidth: 1,
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 5,
  },
  logoutButtonText: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '700',
  },
  loginCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0284C7',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  loginCtaText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  navTabsBar: {
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 16,
    width: '100%',
  },
  navTabsScroll: {
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    paddingVertical: 6,
  },
  tabButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabButtonActive: {
    backgroundColor: '#0284C7',
  },
  tabButtonText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  tabButtonTextActive: {
    color: '#FFFFFF',
  },

  /* --- Pestañita / Flechita Inferior (Pull-Tab) --- */
  pullTabWrapper: {
    width: '100%',
    alignItems: 'center',
    zIndex: 110,
  },
  pullTabButton: {
    backgroundColor: '#0284C7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 3.5,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 3,
    elevation: 4,
    ...(Platform.OS === 'web' ? { cursor: 'pointer', userSelect: 'none' } : {}),
  },
  pullTabButtonCollapsed: {
    backgroundColor: '#0284C7',
  },
  pullTabArrow: {
    fontSize: 9,
    color: '#FFFFFF',
    fontWeight: '900',
  },
  pullTabLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
