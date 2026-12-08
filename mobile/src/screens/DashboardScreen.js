import React, { useContext, useEffect, useMemo, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import CustomInput from '../components/common/CustomInput';
import MetricCard from '../components/common/MetricCard';
import StatusBadge from '../components/common/StatusBadge';
import KineticCurveChart from '../components/common/KineticCurveChart';
import RheologyMeter from '../components/common/RheologyMeter';
import ScientificIcon from '../components/common/ScientificIcons';
import ensayosService from '../services/ensayosService';
import simulationService from '../services/simulationService';
import theme, { getTemperatureColor } from '../styles/theme';

function formatElapsedHours(minutos) {
  const m = Math.max(0, Number(minutos) || 0);
  const h = Math.floor(m / 60);
  const rem = Math.round(m % 60);
  return `${String(h).padStart(2, '0')}:${String(rem).padStart(2, '0')} h`;
}

export default function DashboardScreen({ navigation }) {
  const { user, openAuthModal } = useContext(AuthContext);

  const [cargandoLote, setCargandoLote] = useState(true);
  const [loteActivo, setLoteActivo] = useState(null);
  const [totalMisLotes, setTotalMisLotes] = useState(0);
  const [phValue, setPhValue] = useState('');
  const [temperatureValue, setTemperatureValue] = useState('');

  const cargarLoteActivo = useCallback(async () => {
    try {
      setCargandoLote(true);
      const ensayos = await ensayosService.getEnsayos({
        usuarioEmail: user?.email,
        misEnsayos: Boolean(user?.email),
      });

      const lista = Array.isArray(ensayos) ? ensayos : [];
      setTotalMisLotes(lista.length);

      if (lista.length === 0) {
        setLoteActivo(null);
        setPhValue('');
        setTemperatureValue('');
        return;
      }

      // Priorizar el lote más reciente en curso; si todos están concluidos, mostrar el más reciente
      const enCurso = lista.find(
        (e) => !['completado', 'finalizado', 'archivado'].includes(String(e.estado || '').toLowerCase())
      );
      const elegido = enCurso || lista[0];

      let detalle = elegido;
      try {
        const full = await ensayosService.getEnsayoPorLoteId(elegido.lote_id);
        if (full) detalle = { ...elegido, ...full };
      } catch (_) {}

      setLoteActivo(detalle);

      const lecturas = Array.isArray(detalle.lecturas) ? detalle.lecturas : [];
      const ult = lecturas.length > 0 ? lecturas[lecturas.length - 1] : null;
      const phInit = ult ? Number(ult.ph) : 6.25;
      const tempInit = ult && ult.temperatura !== undefined
        ? Number(ult.temperatura)
        : Number(detalle.temperatura_c || 42.0);

      setPhValue(phInit.toFixed(2));
      setTemperatureValue(tempInit.toFixed(1));
    } catch (err) {
      console.warn('[Dashboard] No se pudo cargar el lote activo:', err.message);
      setLoteActivo(null);
    } finally {
      setCargandoLote(false);
    }
  }, [user]);

  useEffect(() => {
    cargarLoteActivo();
  }, [cargarLoteActivo]);

  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') return;
    const unsub = navigation.addListener('focus', () => {
      cargarLoteActivo();
    });
    return unsub;
  }, [navigation, cargarLoteActivo]);

  const temperature = Number(String(temperatureValue || '').replace(',', '.'));
  const ph = Number(String(phValue || '').replace(',', '.'));

  const batchStatus = useMemo(() => {
    if (!loteActivo) return 'inProgress';
    if (!Number.isNaN(temperature) && (temperature < 41 || temperature > 43)) {
      return 'thermalAlert';
    }
    if (!Number.isNaN(ph) && ph <= 4.5) {
      return 'optimalPh';
    }
    return 'inProgress';
  }, [loteActivo, ph, temperature]);

  const simulacionLote = useMemo(() => {
    if (!loteActivo) return null;
    return simulationService.simularAcidificacion({
      tipoSustrato: loteActivo.tipo_sustrato || 'vaca',
      tipoAzucar: loteActivo.tipo_azucar || 'lactosa',
      masaInoculoG: Number(loteActivo.masa_inoculo_g || 18.75),
      temperaturaC: Number(loteActivo.temperatura_c || 42.0),
      volumenMl: Number(loteActivo.volumen_ml || 250),
    });
  }, [loteActivo]);

  const lecturasActivas = Array.isArray(loteActivo?.lecturas) ? loteActivo.lecturas : [];
  const ultimaLectura = lecturasActivas.length > 0 ? lecturasActivas[lecturasActivas.length - 1] : null;
  const minutosTranscurridos = ultimaLectura
    ? Number(ultimaLectura.tiempo_minutos ?? ultimaLectura.minutos ?? 0)
    : 0;

  const curvaGrafico = useMemo(() => {
    if (Array.isArray(loteActivo?.curvaRecalibrada) && loteActivo.curvaRecalibrada.length > 0) {
      return loteActivo.curvaRecalibrada;
    }
    return simulacionLote?.puntos || [];
  }, [loteActivo, simulacionLote]);

  const tiempoCorteGrafico =
    loteActivo?.recalibracion?.tiempoCorteRecalibradoMinutos !== undefined
      ? loteActivo.recalibracion.tiempoCorteRecalibradoMinutos
      : (simulacionLote?.tiempoEstimadoCorteMinutos !== undefined ? simulacionLote.tiempoEstimadoCorteMinutos : 255);

  const viscosidadMostrar =
    Number(loteActivo?.viscosidad_final) ||
    Number(loteActivo?.prediccionViscosidad?.viscosidadMpaS) ||
    Number(simulacionLote?.viscosidadEstimadaMpaS) ||
    2639;

  const abrirMonitoreoLote = () => {
    if (loteActivo) {
      navigation.navigate('Monitoreo', {
        ensayo: {
          id: loteActivo.id,
          codigo: loteActivo.lote_id,
          loteId: loteActivo.lote_id,
          lote_id: loteActivo.lote_id,
          usuario_email: loteActivo.usuario_email,
          usuarioEmail: loteActivo.usuario_email,
          usuario_id: loteActivo.usuario_id,
          es_referencia_cientifica: Boolean(loteActivo.es_referencia_cientifica),
          tipoSustrato: loteActivo.tipo_sustrato,
          tipoAzucar: loteActivo.tipo_azucar,
          masaInoculoG: loteActivo.masa_inoculo_g,
          temperaturaObjetivo: loteActivo.temperatura_c,
          volumenMl: loteActivo.volumen_ml,
          investigador: loteActivo.investigador,
          estado: loteActivo.estado,
        },
      });
    } else {
      navigation.navigate('Monitoreo');
    }
  };

  const getRolLabel = (rol) => {
    switch (rol) {
      case 'docente':
        return 'Docente Investigador';
      case 'estudiante':
        return 'Estudiante Tesista';
      case 'admin':
      case 'administrador':
        return 'Administrador';
      case 'investigador':
      default:
        return 'Investigador de Laboratorio';
    }
  };

  return (
    <View style={styles.screen}>
      {/* Barra Superior Científica con Tabs Integradas */}
      <HeaderBar navigation={navigation} activeTab="Dashboard" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          {/* Banner de Perfil y Aislamiento de Muestras */}
          <View style={styles.profileBanner}>
            <View style={styles.profileBannerContent}>
              <View style={styles.profileAvatar}>
                <ScientificIcon name="user" size={24} color="#0284C7" />
              </View>
              <View style={styles.profileInfoBlock}>
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName}>{user?.nombre || 'Investigador ULEAM'}</Text>
                  <View style={styles.profileBadge}>
                    <Text style={styles.profileBadgeText}>
                      {getRolLabel(user?.rol)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.profileEmail}>
                  {user?.email || 'Sesión no iniciada (toca Cambiar para ingresar)'}
                </Text>
                <Text style={styles.profileHint}>
                  Tus ensayos, lecturas y cinéticas se sincronizan bajo tu perfil en SQLite y Neon ({totalMisLotes} {totalMisLotes === 1 ? 'lote' : 'lotes'}).
                </Text>
              </View>
            </View>

            <View style={styles.profileActions}>
              <Pressable
                style={styles.profileArchiveBtn}
                onPress={() => navigation.navigate('EnsayosArchivados')}
              >
                <ScientificIcon name="archive" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
                <Text style={styles.profileArchiveBtnText}>Mis Muestras</Text>
              </Pressable>
              <Pressable
                style={styles.profileSwitchBtn}
                onPress={() => openAuthModal('perfil')}
              >
                <ScientificIcon name="user" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
                <Text style={styles.profileSwitchBtnText}>Mi Perfil</Text>
              </Pressable>
            </View>
          </View>

          {cargandoLote ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color="#0284C7" />
              <Text style={styles.loadingText}>Cargando tu lote experimental activo...</Text>
            </View>
          ) : !loteActivo ? (
            /* ESTADO VACÍO REAL: el usuario aún no ha creado ningún ensayo */
            <View style={styles.emptyHeroPanel}>
              <View style={styles.batchEyebrowRow}>
                <ScientificIcon name="flask" size={16} color="#38BDF8" style={{ marginRight: 6 }} />
                <Text style={styles.batchHeroEyebrow}>Panel Científico PrediYogur</Text>
              </View>
              <Text style={styles.batchHeroCode}>Aún no tienes lotes activos</Text>
              <Text style={styles.batchHeroSub}>
                Simula un escenario "What-If" con la cinética de Hill o registra directamente un nuevo lote experimental para comenzar el monitoreo en vivo de pH y temperatura.
              </Text>
              <View style={[styles.quickActionsRow, { marginTop: 18 }]}>
                <Pressable
                  style={[styles.quickActionBtn, styles.qaPrimary]}
                  onPress={() => navigation.navigate('NuevoEnsayo')}
                >
                  <ScientificIcon name="plus" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.qaBtnTextWhite}>Crear Nuevo Ensayo</Text>
                </Pressable>
                <Pressable
                  style={[styles.quickActionBtn, styles.qaSim]}
                  onPress={() => navigation.navigate('Simulacion')}
                >
                  <ScientificIcon name="spark" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.qaBtnTextWhite}>Simulador What-If</Text>
                </Pressable>
                <Pressable
                  style={[styles.quickActionBtn, styles.qaArch]}
                  onPress={() => navigation.navigate('EnsayosArchivados')}
                >
                  <ScientificIcon name="archive" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.qaBtnTextWhite}>Ver Lotes de Laboratorio</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              {/* HERO BANNER: LOTE EXPERIMENTAL REAL DEL USUARIO */}
              <View style={styles.batchHeroPanel}>
                <View style={styles.batchHeroHeader}>
                  <View>
                    <View style={styles.batchEyebrowRow}>
                      <ScientificIcon name="flask" size={15} color="#38BDF8" style={{ marginRight: 6 }} />
                      <Text style={styles.batchHeroEyebrow}>
                        {['completado', 'finalizado'].includes(String(loteActivo.estado || '').toLowerCase())
                          ? 'Último Lote Concluido'
                          : 'Lote de Fermentación Activo'}
                      </Text>
                    </View>
                    <Text style={styles.batchHeroCode}>{loteActivo.lote_id}</Text>
                    <Text style={styles.batchHeroSub}>
                      Responsable: {loteActivo.investigador || user?.nombre || 'Investigador ULEAM'} • {lecturasActivas.length}{' '}
                      {lecturasActivas.length === 1 ? 'lectura registrada' : 'lecturas registradas'}
                    </Text>
                  </View>
                  <StatusBadge status={batchStatus} />
                </View>

                <View style={styles.batchMetaGrid}>
                  <InfoPill
                    label="Sustrato / Matriz"
                    value={String(loteActivo.tipo_sustrato || 'vaca').toUpperCase()}
                  />
                  <InfoPill
                    label="Carbohidrato"
                    value={String(loteActivo.tipo_azucar || 'lactosa').toUpperCase()}
                  />
                  <InfoPill
                    label="Inóculo"
                    value={`${loteActivo.masa_inoculo_g || 18.75} g (${Number(
                      loteActivo.porcentaje_inoculo ||
                        ((Number(loteActivo.masa_inoculo_g || 18.75) / Number(loteActivo.volumen_ml || 250)) * 100)
                    ).toFixed(1)}%)`}
                  />
                  <InfoPill
                    label="Temperatura Obj."
                    value={`${Number(loteActivo.temperatura_c || 42).toFixed(1)} °C`}
                  />
                  <InfoPill
                    label="Último Tiempo"
                    value={formatElapsedHours(minutosTranscurridos)}
                  />
                </View>
              </View>

              {/* LAYOUT DE ESCRITORIO EN 2 COLUMNAS */}
              <View style={styles.dashboardSplitGrid}>
                {/* COLUMNA IZQUIERDA: CONTROLES, MÉTRICAS Y VISCOSIDAD */}
                <View style={styles.splitLeftCol}>
                  <View style={styles.metricsGrid}>
                    <MetricCard
                      label="pH actual"
                      value={Number.isNaN(ph) ? '--' : ph.toFixed(2)}
                      helperText="Corte objetivo: pH 4.50"
                      status={!Number.isNaN(ph) && ph <= 4.5 ? 'success' : 'normal'}
                    />
                    <MetricCard
                      label="Temperatura"
                      value={Number.isNaN(temperature) ? '--' : temperature.toFixed(1)}
                      unit="°C"
                      helperText="Rango óptimo: 41 °C - 43 °C"
                      accentColor={getTemperatureColor(temperature)}
                    />
                    <MetricCard
                      label="Tiempo"
                      value={formatElapsedHours(minutosTranscurridos)}
                      helperText={`${minutosTranscurridos} min registrados`}
                      status="info"
                    />
                  </View>

                  {/* Panel de Verificación Rápida de Lecturas */}
                  <View style={styles.inputPanel}>
                    <Text style={styles.sectionTitle}>Verificación rápida de lectura</Text>
                    <Text style={styles.sectionSubtitle}>
                      Comprueba el estado de alerta térmica o corte de pH antes de registrar tu nueva medición en Monitoreo:
                    </Text>
                    <View style={styles.inputGrid}>
                      <CustomInput
                        label="pH medido"
                        metricType="ph"
                        value={phValue}
                        onChangeText={setPhValue}
                        placeholder="5.18"
                      />
                      <CustomInput
                        label="Temperatura del baño"
                        metricType="temperature"
                        value={temperatureValue}
                        onChangeText={setTemperatureValue}
                        placeholder="42.0"
                        unit="°C"
                      />
                    </View>
                    <Pressable style={styles.openMonitorBtn} onPress={abrirMonitoreoLote}>
                      <ScientificIcon name="clock" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.openMonitorBtnText}>
                        Registrar Lectura en Monitoreo ({loteActivo.lote_id})
                      </Text>
                    </Pressable>
                  </View>

                  {/* Escala Reológica de Firmeza del Gel */}
                  <RheologyMeter
                    viscosidadMpaS={viscosidadMostrar}
                    targetMpaS={2639}
                  />
                </View>

                {/* COLUMNA DERECHA: GRÁFICO CINÉTICO REAL E INTERACTIVO */}
                <View style={styles.splitRightCol}>
                  <KineticCurveChart
                    titulo={`Curva Cinética del Lote (${loteActivo.lote_id})`}
                    subtitulo={
                      simulacionLote?.efectoBuffer
                        ? 'Efecto buffer activo: meseta estabilizada entre pH 5.0 y 5.3'
                        : 'Interactiva: Pasa el mouse o toca los puntos para ver el avance hacia el corte pH 4.50'
                    }
                    tiempoCorteMinutos={tiempoCorteGrafico}
                    puntos={curvaGrafico}
                    lecturasReales={lecturasActivas}
                  />

                  {/* Accesos Rápidos de Laboratorio */}
                  <View style={styles.quickActionsCard}>
                    <View style={styles.qaHeaderRow}>
                      <ScientificIcon name="spark" size={16} color="#0369A1" style={{ marginRight: 6 }} />
                      <Text style={styles.quickActionsTitle}>Acciones Rápidas del Laboratorio:</Text>
                    </View>
                    <View style={styles.quickActionsRow}>
                      <Pressable
                        style={[styles.quickActionBtn, styles.qaPrimary]}
                        onPress={() => navigation.navigate('NuevoEnsayo')}
                      >
                        <ScientificIcon name="plus" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.qaBtnTextWhite}>Nuevo Ensayo</Text>
                      </Pressable>

                      <Pressable
                        style={[styles.quickActionBtn, styles.qaSim]}
                        onPress={() => navigation.navigate('Simulacion')}
                      >
                        <ScientificIcon name="spark" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.qaBtnTextWhite}>Simulación What-If</Text>
                      </Pressable>

                      <Pressable
                        style={[styles.quickActionBtn, styles.qaLive]}
                        onPress={abrirMonitoreoLote}
                      >
                        <ScientificIcon name="clock" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.qaBtnTextWhite}>Monitoreo en Vivo</Text>
                      </Pressable>

                      <Pressable
                        style={[styles.quickActionBtn, styles.qaArch]}
                        onPress={() => navigation.navigate('EnsayosArchivados')}
                      >
                        <ScientificIcon name="archive" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.qaBtnTextWhite}>Mis Muestras</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>
            </>
          )}

          {/* MÓDULOS CIENTÍFICOS Y PEDAGÓGICOS ULEAM */}
          <View style={styles.pedagogicalPanel}>
            <View style={styles.pedagogicalHeader}>
              <View style={styles.pedTitleRow}>
                <ScientificIcon name="microscope" size={20} color="#0284C7" style={{ marginRight: 8 }} />
                <Text style={styles.sectionTitle}>Cátedra & Módulos Científicos (Dr. Stalin Santacruz)</Text>
              </View>
              <Text style={styles.sectionSubtitle}>
                Herramientas formativas, bioquímica del gel, aprendizaje continuo y certificación bioestadística:
              </Text>
            </View>

            <View style={styles.pedagogicalGrid}>
              <Pressable
                style={styles.pedagogicalCard}
                onPress={() => navigation.navigate('Bioquimica')}
              >
                <View style={[styles.pedCardIconBg, { backgroundColor: '#E0F2FE' }]}>
                  <ScientificIcon name="dna" size={24} color="#0284C7" />
                </View>
                <Text style={styles.pedCardTitle}>Bioquímica & Escala pH</Text>
                <Text style={styles.pedCardSub}>3 etapas, micelas de caseína y escala interactiva de pH</Text>
              </Pressable>

              <Pressable
                style={styles.pedagogicalCard}
                onPress={() => navigation.navigate('DemostradorVivo')}
              >
                <View style={[styles.pedCardIconBg, { backgroundColor: '#FEF3C7' }]}>
                  <ScientificIcon name="clock" size={24} color="#D97706" />
                </View>
                <Text style={styles.pedCardTitle}>Demostrador en Vivo</Text>
                <Text style={styles.pedCardSub}>Exposiciones y simulación pedagógica para evaluación</Text>
              </Pressable>

              <Pressable
                style={styles.pedagogicalCard}
                onPress={() => navigation.navigate('FeedbackLoop')}
              >
                <View style={[styles.pedCardIconBg, { backgroundColor: '#EDE9FE' }]}>
                  <ScientificIcon name="brain" size={24} color="#7C3AED" />
                </View>
                <Text style={styles.pedCardTitle}>Feedback Loop</Text>
                <Text style={styles.pedCardSub}>Aprendizaje continuo con nuevos lotes concluidos</Text>
              </Pressable>

              <Pressable
                style={styles.pedagogicalCard}
                onPress={() => navigation.navigate('MetricasModelo')}
              >
                <View style={[styles.pedCardIconBg, { backgroundColor: '#DCFCE7' }]}>
                  <ScientificIcon name="metrics" size={24} color="#059669" />
                </View>
                <Text style={styles.pedCardTitle}>Métricas Científicas</Text>
                <Text style={styles.pedCardSub}>Validación R² = 0.9774 y matriz de los 6 lotes</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <FooterBar />
      </ScrollView>
    </View>
  );
}

function InfoPill({ label, value }) {
  return (
    <View style={styles.infoPill}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  desktopContainer: {
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 20,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 16,
    padding: 36,
    alignItems: 'center',
    marginBottom: 20,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  emptyHeroPanel: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 28,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  profileBanner: {
    backgroundColor: '#FFFFFF',
    borderColor: '#BAE6FD',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    shadowColor: '#0284C7',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  profileBannerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
    minWidth: 260,
  },
  profileAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInfoBlock: {
    flex: 1,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  profileName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  profileBadge: {
    backgroundColor: '#E0E7FF',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  profileBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#3730A3',
    textTransform: 'uppercase',
  },
  profileEmail: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  profileHint: {
    fontSize: 11,
    color: '#0284C7',
    fontWeight: '600',
    marginTop: 2,
  },
  profileActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileArchiveBtn: {
    backgroundColor: '#059669',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileArchiveBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  profileSwitchBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileSwitchBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  batchHeroPanel: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 24,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  batchHeroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 16,
  },
  batchEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  batchHeroEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    color: '#38BDF8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  batchHeroCode: {
    fontSize: 26,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  batchHeroSub: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    maxWidth: 660,
  },
  batchMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  infoPill: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#1E293B',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  infoLabel: {
    fontSize: 10,
    color: '#94A3B8',
    textTransform: 'uppercase',
    fontWeight: '700',
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 13,
    color: '#F8FAFC',
    fontWeight: '700',
  },
  dashboardSplitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
    marginBottom: 24,
  },
  splitLeftCol: {
    flex: 1,
    minWidth: 320,
  },
  splitRightCol: {
    flex: 1.4,
    minWidth: 420,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  inputPanel: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  openMonitorBtn: {
    marginTop: 12,
    backgroundColor: '#059669',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openMonitorBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 12,
  },
  inputGrid: {
    gap: 12,
  },
  quickActionsCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  qaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  quickActionsTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  quickActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickActionBtn: {
    flex: 1,
    minWidth: 150,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qaPrimary: {
    backgroundColor: '#0284C7',
  },
  qaSim: {
    backgroundColor: '#D97706',
  },
  qaLive: {
    backgroundColor: '#059669',
  },
  qaArch: {
    backgroundColor: '#475569',
  },
  qaBtnTextWhite: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  pedagogicalPanel: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 16,
    padding: 22,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  pedagogicalHeader: {
    marginBottom: 16,
  },
  pedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  pedagogicalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  pedagogicalCard: {
    flex: 1,
    minWidth: 240,
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1.2,
    borderRadius: 12,
    padding: 16,
  },
  pedCardIconBg: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  pedCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  pedCardSub: {
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
  },
});
