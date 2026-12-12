import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Linking,
  Modal,
  ScrollView,
} from 'react-native';

/**
 * Componente Institucional de Pie de Página (Footer ULEAM)
 * Diseñado conforme a la identidad visual de la Universidad Laica Eloy Alfaro de Manabí (ULEAM)
 * Ancho completo (100% estirado de izquierda a derecha), diseño horizontal en 3 columnas.
 */
export default function FooterBar() {
  const [mostrarGuia, setMostrarGuia] = useState(false);

  const handleOpenLink = (url) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.footerContainer}>
      {/* CUERPO PRINCIPAL DEL FOOTER (COLOR CARBÓN OSCURO - 3 COLUMNAS HORIZONTALES) */}
      <View style={styles.mainSection}>
        
        {/* COLUMNA 1: IDENTIDAD INSTITUCIONAL ULEAM */}
        <View style={styles.columnLeft}>
          <View style={styles.brandRow}>
            <View style={styles.sealBadge}>
              <Text style={styles.sealText}>U</Text>
            </View>
            <View style={styles.brandTextContainer}>
              <Text style={styles.brandTitle}>Uleam</Text>
              <Text style={styles.brandSubtitle}>UNIVERSIDAD LAICA</Text>
              <Text style={styles.brandSubtitle}>ELOY ALFARO DE MANABÍ</Text>
            </View>
          </View>
          <Text style={styles.facultyText}>
            Facultad de Ciencias de la Vida y Tecnologías
          </Text>
          <Text style={styles.subFacultyText}>
            Maestría en Alimentos & Laboratorio de Bromatología
          </Text>
          <View style={styles.tagBadge}>
            <Text style={styles.tagBadgeText}>🔬 Cátedra de Química de Alimentos</Text>
          </View>
        </View>

        {/* COLUMNA 2: EQUIPO DE DESARROLLO (ESTUDIANTES & DIRECCIÓN) */}
        <View style={styles.columnCenter}>
          <Text style={styles.columnHeaderRed}>Equipo de Desarrollo</Text>
          <Text style={styles.teamDescription}>
            Plataforma desarrollada como proyecto de titulación e investigación tecnológica:
          </Text>

          <View style={styles.membersList}>
            <View style={styles.memberItem}>
              <Text style={styles.memberBullet}>•</Text>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>Carlos Alberto Delgado Campuzano</Text>
                <Text style={styles.memberRole}>Director de Proyecto / Desarrollo Móvil & Universal</Text>
              </View>
            </View>

            <View style={styles.memberItem}>
              <Text style={styles.memberBullet}>•</Text>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>Alex Agustín Patiño Angulo</Text>
                <Text style={styles.memberRole}>Base de Datos (PostgreSQL & SQLite)</Text>
              </View>
            </View>

            <View style={styles.memberItem}>
              <Text style={styles.memberBullet}>•</Text>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>Juan Manuel Murillo Lozano</Text>
                <Text style={styles.memberRole}>Arquitectura Backend (Node.js & Express)</Text>
              </View>
            </View>

            <View style={styles.memberItem}>
              <Text style={styles.memberBullet}>•</Text>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>Jordan Alexis Meza Guerrero</Text>
                <Text style={styles.memberRole}>API REST & Servicios Bioestadísticos</Text>
              </View>
            </View>

            <View style={styles.memberItem}>
              <Text style={styles.memberBullet}>•</Text>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>Ginger Geomara Pérez Chiquito</Text>
                <Text style={styles.memberRole}>Frontend & Visualización de Datos Cinéticos</Text>
              </View>
            </View>
          </View>

          <View style={styles.advisorBox}>
            <Text style={styles.advisorLabel}>Dirección Científica y Metodológica:</Text>
            <Text style={styles.advisorName}>Dr. Stalin Gustavo Santacruz Terán</Text>
            <Text style={styles.advisorSub}>Docente Investigador ULEAM</Text>
          </View>

          <View style={[styles.advisorBox, styles.subjectAdvisorBox]}>
            <Text style={[styles.advisorLabel, styles.subjectAdvisorLabel]}>Docente de la Asignatura:</Text>
            <Text style={styles.advisorName}>Ing. Carlos Eduardo Anchundia Betancourt</Text>
            <Text style={styles.advisorSub}>Docente de Asignatura · ULEAM</Text>
          </View>
        </View>

        {/* COLUMNA 3: CONTACTA Y SÍGUENOS */}
        <View style={styles.columnRight}>
          <Text style={styles.columnHeaderRed}>Contacta</Text>
          <Text style={styles.contactItemText}>📍 Av. Circunvalación Vía a San Mateo</Text>
          <Text style={styles.contactItemText}>🏢 Campus Matriz Manta - Manabí - Ecuador</Text>
          
          <Pressable
            onPress={() => handleOpenLink('mailto:e1312274663@live.uleam.edu.ec')}
            style={styles.emailRow}
          >
            <Text style={styles.emailIcon}>✉</Text>
            <Text style={styles.emailText}>Correo: e1312274663@live.uleam.edu.ec</Text>
          </Pressable>
          <Text style={styles.supportText}>Soporte DIIT: incidencias.diit@uleam.edu.ec</Text>

          <Text style={[styles.columnHeaderRed, { marginTop: 18 }]}>Síguenos</Text>
          <View style={styles.socialRow}>
            <Pressable
              style={[styles.socialButton, styles.fbBg]}
              onPress={() => handleOpenLink('https://www.facebook.com/UleamEcuador/')}
              accessibilityLabel="Facebook ULEAM"
            >
              <Text style={styles.socialButtonText}>f</Text>
            </Pressable>

            <Pressable
              style={[styles.socialButton, styles.webBg]}
              onPress={() => handleOpenLink('https://www.uleam.edu.ec')}
              accessibilityLabel="Sitio Web Institucional ULEAM"
            >
              <Text style={styles.socialButtonText}>🌐</Text>
            </Pressable>
          </View>
        </View>

      </View>

      {/* BARRA INFERIOR DE COPYRIGHT (NEGRO COMPLETO) */}
      <View style={styles.copyrightBar}>
        <View style={styles.copyrightContent}>
          <Text style={styles.copyrightText}>
            Copyright © 2026, Todos los derechos reservados <Text style={styles.copyrightHighlight}>Uleam</Text> | Plataforma implementada por el Equipo de Titulación & Cátedra de Alimentos
          </Text>
          <Pressable
            style={styles.helpButton}
            onPress={() => setMostrarGuia(true)}
            accessibilityLabel="Guía y funcionamiento del sistema PrediYogur"
          >
            <Text style={styles.helpButtonText}>?</Text>
          </Pressable>
        </View>
      </View>

      {/* MODAL DE AYUDA Y GUÍA DE FUNCIONAMIENTO PREDIYOGUR */}
      <Modal
        visible={mostrarGuia}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setMostrarGuia(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleBlock}>
                <View style={styles.modalIconBadge}>
                  <Text style={styles.modalIconText}>📖</Text>
                </View>
                <View>
                  <Text style={styles.modalTitle}>Guía de Funcionamiento</Text>
                  <Text style={styles.modalSubtitle}>PrediYogur · Cátedra ULEAM Alimentos</Text>
                </View>
              </View>
              <Pressable
                style={styles.modalCloseBtn}
                onPress={() => setMostrarGuia(false)}
                accessibilityLabel="Cerrar guía"
              >
                <Text style={styles.modalCloseText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <View style={styles.guideAlert}>
                <Text style={styles.guideAlertTitle}>¿Qué es PrediYogur?</Text>
                <Text style={styles.guideAlertText}>
                  Es un sistema científico de monitoreo en tiempo real y modelado biofísico no lineal (Modelo Hill) para la fermentación láctica con inóculo Chivería, desarrollado bajo la dirección científica del <Text style={{ fontWeight: '700' }}>Dr. Stalin Santacruz Terán</Text>.
                </Text>
              </View>

              <Text style={styles.guideSectionTitle}>🧪 ¿Cómo usar el sistema paso a paso?</Text>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>1</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>Iniciar un Nuevo Ensayo</Text>
                  <Text style={styles.stepDesc}>
                    Ingresa en el menú a <Text style={styles.stepHighlight}>"Nuevo Ensayo"</Text> para configurar tu matriz (leche de vaca, avena, almendra, soya, etc.), la dosis de inóculo Chivería (ej. 7.5%) y la temperatura del baño termostático (ej. 42.0 °C).
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>2</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>Monitoreo en Vivo & Registro de Datos</Text>
                  <Text style={styles.stepDesc}>
                    En <Text style={styles.stepHighlight}>"Monitoreo en Vivo"</Text>, registra las mediciones de pH tomadas con el potenciómetro de laboratorio. Puedes ingresar los minutos transcurridos o pulsar <Text style={styles.stepHighlight}>"🕒 Usar Hora Actual"</Text> para calcular el tiempo automáticamente desde el inicio del lote.
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>3</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>Predicción Cinética por IA (Modelo Hill)</Text>
                  <Text style={styles.stepDesc}>
                    Con cada lectura ingresada, el modelo recalibra dinámicamente la trayectoria de acidificación y proyecta con precisión de minutos el momento exacto en que alcanzará el corte crítico de <Text style={styles.stepHighlight}>pH 4.50</Text>.
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>4</Text>
                </View>
                <View style={styles.stepContent}>
                  <Text style={styles.stepTitle}>Aislamiento de Muestras y Exportación</Text>
                  <Text style={styles.stepDesc}>
                    En <Text style={styles.stepHighlight}>"Ensayos Archivados"</Text>, consulta únicamente tus muestras con la pestaña <Text style={styles.stepHighlight}>"Mis Muestras"</Text> o revisa el histórico completo de la cátedra. Puedes exportar la curva y lecturas en formato <Text style={styles.stepHighlight}>CSV, JSON o reporte PDF</Text>.
                  </Text>
                </View>
              </View>

              <View style={styles.advisorFooterBox}>
                <Text style={styles.advisorFooterTitle}>Cátedra e Investigación</Text>
                <Text style={styles.advisorFooterText}>
                  Facultad de Ciencias de la Vida y Tecnologías · Universidad Laica Eloy Alfaro de Manabí (ULEAM).
                </Text>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                style={styles.modalPrimaryBtn}
                onPress={() => setMostrarGuia(false)}
              >
                <Text style={styles.modalPrimaryBtnText}>¡Entendido!</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  footerContainer: {
    backgroundColor: '#1E232A',
    width: '100%',
    marginTop: 48,
    borderTopWidth: 4,
    borderTopColor: '#DC2626', // Rojo institucional ULEAM
  },
  mainSection: {
    paddingVertical: 36,
    paddingHorizontal: 32,
    maxWidth: 1320,
    alignSelf: 'center',
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 32,
  },
  columnLeft: {
    flex: 1,
    minWidth: 260,
    maxWidth: 380,
  },
  columnCenter: {
    flex: 1.4,
    minWidth: 290,
    maxWidth: 480,
  },
  columnRight: {
    flex: 1,
    minWidth: 250,
    maxWidth: 340,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sealBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  sealText: {
    fontSize: 26,
    fontWeight: '900',
    color: '#1E3A8A',
  },
  brandTextContainer: {
    flexDirection: 'column',
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
  },
  facultyText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 8,
    marginBottom: 4,
  },
  subFacultyText: {
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 12,
  },
  tagBadge: {
    backgroundColor: '#0F172A',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#38BDF8',
    alignSelf: 'flex-start',
  },
  tagBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#38BDF8',
  },
  columnHeaderRed: {
    fontSize: 18,
    fontWeight: '800',
    color: '#EF4444', // Rojo ULEAM vibrante
    marginBottom: 12,
    letterSpacing: 0.3,
  },
  teamDescription: {
    fontSize: 12,
    color: '#CBD5E1',
    marginBottom: 12,
    lineHeight: 18,
  },
  membersList: {
    gap: 8,
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  memberInfo: {
    flex: 1,
  },
  memberBullet: {
    color: '#EF4444',
    fontSize: 16,
    lineHeight: 18,
    marginRight: 8,
  },
  memberName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  memberRole: {
    fontSize: 11,
    color: '#94A3B8',
  },
  advisorBox: {
    marginTop: 14,
    padding: 10,
    backgroundColor: '#111827',
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#10B981',
  },
  subjectAdvisorBox: {
    marginTop: 10,
    borderLeftColor: '#38BDF8',
  },
  advisorLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#A7F3D0',
    textTransform: 'uppercase',
  },
  subjectAdvisorLabel: {
    color: '#BAE6FD',
  },
  advisorName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  advisorSub: {
    fontSize: 10,
    color: '#94A3B8',
  },
  contactItemText: {
    fontSize: 12,
    color: '#CBD5E1',
    marginBottom: 6,
    lineHeight: 18,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  emailIcon: {
    fontSize: 14,
    color: '#EF4444',
    marginRight: 6,
  },
  emailText: {
    fontSize: 12,
    color: '#60A5FA',
    textDecorationLine: 'underline',
  },
  supportText: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  socialButton: {
    width: 38,
    height: 38,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fbBg: {
    backgroundColor: '#3B5998',
  },
  twBg: {
    backgroundColor: '#0284C7',
  },
  webBg: {
    backgroundColor: '#059669',
  },
  socialButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 18,
  },
  copyrightBar: {
    backgroundColor: '#0F1115',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: '#262C36',
    width: '100%',
  },
  copyrightContent: {
    maxWidth: 1320,
    alignSelf: 'center',
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  copyrightText: {
    fontSize: 11,
    color: '#94A3B8',
    flex: 1,
    marginRight: 12,
    lineHeight: 16,
  },
  copyrightHighlight: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  helpButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  helpButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 580,
    maxHeight: '85%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  modalTitleBlock: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  modalIconText: {
    fontSize: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseText: {
    fontSize: 15,
    color: '#475569',
    fontWeight: '700',
  },
  modalBody: {
    padding: 20,
  },
  guideAlert: {
    backgroundColor: '#EFF6FF',
    borderLeftWidth: 4,
    borderLeftColor: '#0284C7',
    borderRadius: 8,
    padding: 14,
    marginBottom: 16,
  },
  guideAlertTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0369A1',
    marginBottom: 4,
  },
  guideAlertText: {
    fontSize: 12,
    color: '#1E293B',
    lineHeight: 18,
  },
  guideSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  stepNumberBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#0284C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  stepNumberText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  stepContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  stepDesc: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  stepHighlight: {
    fontWeight: '700',
    color: '#0284C7',
  },
  advisorFooterBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    marginTop: 10,
    marginBottom: 8,
  },
  advisorFooterTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  advisorFooterText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'flex-end',
  },
  modalPrimaryBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 22,
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
