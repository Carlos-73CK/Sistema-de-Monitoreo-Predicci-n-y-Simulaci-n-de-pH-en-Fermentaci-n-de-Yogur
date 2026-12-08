import React, { useState, useEffect, useContext, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  TextInput,
  Alert,
  Modal,
  Platform,
  Linking,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import api from '../services/api';
import ensayosService from '../services/ensayosService';
import ScientificIcon from '../components/common/ScientificIcons';
import theme from '../styles/theme';

export default function EnsayosArchivadosScreen({ route, navigation }) {
  const { user } = useContext(AuthContext);

  const [filtroModo, setFiltroModo] = useState('mis_muestras'); // 'mis_muestras' | 'todos'
  const [busqueda, setBusqueda] = useState('');
  const [ensayos, setEnsayos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [exportandoId, setExportandoId] = useState(null);
  const [textoExportadoModal, setTextoExportadoModal] = useState(null);
  const [banner, setBanner] = useState(null);
  const [bannerLoteOculto, setBannerLoteOculto] = useState(false);

  const cargarEnsayos = useCallback(async () => {
    try {
      setCargando(true);
      const soloMios = filtroModo === 'mis_muestras';
      const usuarioEmail = soloMios && user ? user.email : null;

      const datos = await ensayosService.getEnsayos({
        usuarioEmail,
        misEnsayos: soloMios,
      });

      setEnsayos(Array.isArray(datos) ? datos : []);
    } catch (err) {
      console.warn('[EnsayosArchivados] Error al cargar lista:', err.message);
      setEnsayos([]);
    } finally {
      setCargando(false);
    }
  }, [filtroModo, user]);

  useEffect(() => {
    cargarEnsayos();
  }, [cargarEnsayos]);

  // Refrescar lista de ensayos al recibir foco (por ejemplo tras crear un lote nuevo)
  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') return;
    const unsub = navigation.addListener('focus', () => {
      cargarEnsayos();
    });
    return unsub;
  }, [navigation, cargarEnsayos]);

  // Filtrado reactivo por término de búsqueda
  const ensayosFiltrados = ensayos.filter((e) => {
    const term = busqueda.trim().toLowerCase();
    if (!term) return true;
    const lote = String(e.lote_id || '').toLowerCase();
    const inv = String(e.investigador || '').toLowerCase();
    const sustrato = String(e.tipo_sustrato || '').toLowerCase();
    return lote.includes(term) || inv.includes(term) || sustrato.includes(term);
  });

  const handleEliminarEnsayo = (loteId) => {
    const confirmMessage = `¿Estás seguro de eliminar el lote ${loteId}? Esta acción no se puede deshacer.`;

    if (Platform.OS === 'web') {
      if (window.confirm(confirmMessage)) {
        ejecutarEliminacion(loteId);
      }
    } else {
      Alert.alert('Confirmar Eliminación', confirmMessage, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => ejecutarEliminacion(loteId),
        },
      ]);
    }
  };

  const ejecutarEliminacion = async (loteId) => {
    try {
      setBanner(null);
      await ensayosService.eliminarEnsayo(loteId);
      setBanner({ type: 'success', text: `Lote "${loteId}" eliminado correctamente.` });
      cargarEnsayos();
    } catch (err) {
      console.error('Error al eliminar lote:', err);
      const msg = err?.response?.data?.message || 'No fue posible eliminar el lote seleccionado.';
      setBanner({ type: 'error', text: msg });
    }
  };

  const handleArchivarEnsayo = async (loteId) => {
    try {
      setBanner(null);
      await ensayosService.archivarEnsayo(loteId);
      setBanner({ type: 'success', text: `Lote "${loteId}" archivado exitosamente.` });
      cargarEnsayos();
    } catch (err) {
      const msg = err?.response?.data?.message || 'No fue posible archivar el lote.';
      setBanner({ type: 'error', text: msg });
    }
  };

  const handleExportar = async (loteId, formato) => {
    try {
      setExportandoId(loteId);
      setBanner(null);
      const itemSeleccionado = ensayos.find((e) => e.lote_id === loteId);

      if (formato === 'pdf') {
        if (Platform.OS === 'web') {
          const pdfBlob = await ensayosService.exportarEnsayo(loteId, 'pdf');
          const blob = pdfBlob instanceof Blob ? pdfBlob : new Blob([pdfBlob], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.setAttribute('download', `Reporte_PrediYogur_${loteId}.pdf`);
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setBanner({ type: 'success', text: `Reporte PDF del lote ${loteId} descargado correctamente.` });
        } else {
          const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, 'pdf');
          try {
            await Linking.openURL(urlDescarga);
          } catch (linkErr) {
            setBanner({ type: 'success', text: `Iniciando descarga de reporte PDF para el lote ${loteId}...` });
          }
        }
        return;
      }

      let data = null;
      try {
        data = await ensayosService.exportarEnsayo(loteId, formato);
      } catch (exportErr) {
        // Fallback autónomo offline: generar contenido a partir del ensayo local
        if (itemSeleccionado) {
          if (formato === 'csv') {
            const lecturas = itemSeleccionado.lecturas || [];
            const rows = ['minutos,tiempo_minutos,ph,temperatura,indice_refraccion'];
            lecturas.forEach((l) => {
              rows.push(`${l.minutos ?? l.tiempo_minutos ?? 0},${l.tiempo_minutos ?? l.minutos ?? 0},${l.ph},${l.temperatura},${l.indice_refraccion ?? ''}`);
            });
            data = rows.join('\n');
          } else {
            data = itemSeleccionado;
          }
        } else {
          throw exportErr;
        }
      }

      if (formato === 'csv') {
        const csvContent = typeof data === 'string' ? data : JSON.stringify(data);
        if (Platform.OS === 'web') {
          // Descarga directa en navegador
          const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.setAttribute('download', `${loteId}_lecturas.csv`);
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        } else {
          const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, 'csv');
          try {
            await Linking.openURL(urlDescarga);
          } catch (e) {
            setTextoExportadoModal({ titulo: `Exportación CSV (${loteId})`, contenido: csvContent });
          }
        }
      } else {
        const jsonContent = JSON.stringify(data, null, 2);
        if (Platform.OS === 'web') {
          const blob = new Blob([jsonContent], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.setAttribute('download', `${loteId}_ensayo.json`);
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        } else {
          const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, 'json');
          try {
            await Linking.openURL(urlDescarga);
          } catch (e) {
            setTextoExportadoModal({ titulo: `Exportación JSON (${loteId})`, contenido: jsonContent });
          }
        }
      }
    } catch (err) {
      console.error('Error al exportar lote:', err);
      setBanner({ type: 'error', text: 'No se pudieron descargar los datos del ensayo: ' + (err.message || '') });
    } finally {
      setExportandoId(null);
    }
  };

  // Estadísticas rápidas mutuamente excluyentes (archivado > completado > en curso)
  const totalEnsayos = ensayosFiltrados.length;
  const archivados = ensayosFiltrados.filter((e) => String(e.estado || '').toLowerCase() === 'archivado').length;
  const completados = ensayosFiltrados.filter((e) => {
    const est = String(e.estado || '').toLowerCase();
    if (est === 'archivado') return false;
    const lecturas = e.lecturas || [];
    const ultimoPh = lecturas.length > 0 ? Number(lecturas[lecturas.length - 1].ph) : 7.0;
    return est === 'completado' || est === 'finalizado' || ultimoPh <= 4.5;
  }).length;
  const enCurso = Math.max(0, totalEnsayos - completados - archivados);

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="EnsayosArchivados" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          {/* Encabezado Institucional con Retorno */}
          <ScreenHeader
            title="Ensayos & Lotes Archivados"
            subtitle="Persistencia garantizada con trazabilidad y aislamiento de muestras por investigador."
            icon="archive"
            navigation={navigation}
          />

          {/* Banner de Lote Recién Creado */}
          {route?.params?.loteCreado && !bannerLoteOculto && (
            <View style={styles.bannerLoteCreado}>
              <View style={[styles.bannerLoteHeader, { justifyContent: 'space-between' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={styles.bannerBadge}>
                    <Text style={styles.bannerBadgeText}>✓ LOTE REGISTRADO</Text>
                  </View>
                  <Text style={styles.bannerTitle}>¡Lote Creado Correctamente!</Text>
                </View>
                <Pressable onPress={() => setBannerLoteOculto(true)} hitSlop={8}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: '#065F46' }}>✕</Text>
                </Pressable>
              </View>
              <Text style={styles.bannerText}>
                El lote <Text style={styles.bannerBold}>{route.params.loteCreado}</Text> se ha guardado exitosamente y ya está disponible en tu perfil.
              </Text>
              <View style={styles.bannerActions}>
                <Pressable
                  style={styles.btnBannerMonitor}
                  onPress={() => navigation.navigate('Monitoreo', { loteId: route.params.loteCreado })}
                >
                  <ScientificIcon name="pulse" size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.btnBannerMonitorText}>⏱️ Abrir en Monitoreo en Vivo</Text>
                </Pressable>
                <Pressable
                  style={styles.btnBannerNuevo}
                  onPress={() => navigation.navigate('NuevoEnsayo')}
                >
                  <ScientificIcon name="plus" size={13} color="#0284C7" style={{ marginRight: 6 }} />
                  <Text style={styles.btnBannerNuevoText}>+ Registrar Otro Lote</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Barra Superior Destacada: Registrar Nuevo Lote */}
          <View style={styles.topActionBar}>
            <View style={styles.topActionBarInfo}>
              <Text style={styles.topActionBarTitle}>Muestras & Lotes de Fermentación</Text>
              <Text style={styles.topActionBarSub}>Historial analítico, cinéticas registradas y reportes de laboratorio.</Text>
            </View>
            <Pressable
              style={styles.btnCrearLoteBanner}
              onPress={() => navigation.navigate('NuevoEnsayo')}
              accessibilityLabel="Registrar nuevo lote experimental"
            >
              <ScientificIcon name="plus" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.btnCrearLoteBannerText}>+ Registrar Nuevo Lote</Text>
            </Pressable>
          </View>

      {/* Selector de Modo: Mis Muestras vs Todos los Lotes */}
      <View style={styles.tabSwitcher}>
        <Pressable
          style={[
            styles.switchBtn,
            filtroModo === 'mis_muestras' && styles.switchBtnActive,
          ]}
          onPress={() => setFiltroModo('mis_muestras')}
        >
          <ScientificIcon
            name="user"
            size={14}
            color={filtroModo === 'mis_muestras' ? '#FFFFFF' : '#64748B'}
            style={{ marginRight: 6 }}
          />
          <Text
            style={[
              styles.switchBtnText,
              filtroModo === 'mis_muestras' && styles.switchBtnTextActive,
            ]}
          >
            Mis Muestras ({user?.nombre ? user.nombre.split(' ')[0] : 'Mi Perfil'})
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.switchBtn,
            filtroModo === 'todos' && styles.switchBtnActive,
          ]}
          onPress={() => setFiltroModo('todos')}
        >
          <ScientificIcon
            name="archive"
            size={14}
            color={filtroModo === 'todos' ? '#FFFFFF' : '#64748B'}
            style={{ marginRight: 6 }}
          />
          <Text
            style={[
              styles.switchBtnText,
              filtroModo === 'todos' && styles.switchBtnTextActive,
            ]}
          >
            Todos los Lotes del Laboratorio
          </Text>
        </Pressable>
      </View>

      {/* Barra de Búsqueda, Botón Refrescar y Botón Nuevo Ensayo */}
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar por código de lote, sustrato o responsable..."
          placeholderTextColor="#94A3B8"
          value={busqueda}
          onChangeText={setBusqueda}
        />
        <Pressable style={styles.refreshBtn} onPress={cargarEnsayos} accessibilityLabel="Actualizar lista">
          <ScientificIcon name="spark" size={14} color="#0284C7" />
        </Pressable>
        <Pressable
          style={styles.btnCrearHeader}
          onPress={() => navigation.navigate('NuevoEnsayo')}
          accessibilityLabel="Iniciar nuevo ensayo"
        >
          <ScientificIcon name="plus" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.btnCrearHeaderText}>+ Nuevo Ensayo</Text>
        </Pressable>
      </View>

      {/* Banner de retroalimentación inline */}
      {banner ? (
        <View
          style={{
            backgroundColor: banner.type === 'error' ? '#FEE2E2' : '#DCFCE7',
            borderColor: banner.type === 'error' ? '#F87171' : '#4ADE80',
            borderWidth: 1,
            borderRadius: 10,
            padding: 12,
            marginBottom: 14,
          }}
        >
          <Text
            style={{
              color: banner.type === 'error' ? '#991B1B' : '#166534',
              fontSize: 12.5,
              fontWeight: '700',
            }}
          >
            {banner.text}
          </Text>
        </View>
      ) : null}

      {/* Resumen de Métricas */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statVal}>{totalEnsayos}</Text>
          <Text style={styles.statLabel}>Total Lotes</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statVal, { color: '#059669' }]}>{completados}</Text>
          <Text style={styles.statLabel}>Finalizados / Corte</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statVal, { color: '#0284C7' }]}>{enCurso}</Text>
          <Text style={styles.statLabel}>En Incubación</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statVal, { color: '#64748B' }]}>{archivados}</Text>
          <Text style={styles.statLabel}>Archivados</Text>
        </View>
      </View>

      {/* Lista de Ensayos */}
      {cargando ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#0284C7" />
          <Text style={styles.loadingText}>Cargando ensayos registrados...</Text>
        </View>
      ) : ensayosFiltrados.length === 0 ? (
        <View style={styles.emptyBox}>
          <ScientificIcon name="flask" size={44} color="#94A3B8" style={{ marginBottom: 8 }} />
          <Text style={styles.emptyTitle}>
            {filtroModo === 'mis_muestras'
              ? 'No tienes muestras archivadas aún'
              : 'No se encontraron lotes con ese criterio'}
          </Text>
          <Text style={styles.emptySub}>
            Inicia un nuevo ensayo de fermentación o ejecuta el simulador cinético para registrar datos.
          </Text>
          <Pressable
            style={styles.btnCrearEmpty}
            onPress={() => navigation.navigate('NuevoEnsayo')}
          >
            <ScientificIcon name="plus" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.btnCrearEmptyText}>Iniciar Nuevo Ensayo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.cardsList}>
          {ensayosFiltrados.map((item) => {
            const lecturas = item.lecturas || [];
            const cantLecturas = lecturas.length;
            const ultimaLectura = cantLecturas > 0 ? lecturas[cantLecturas - 1] : null;
            const phFin = ultimaLectura ? Number(ultimaLectura.ph) : null;
            const temp = Number(item.temperatura_c || 42.0);
            const estadoNorm = String(item.estado || 'EN_CURSO').toLowerCase();
            const esArchivado = estadoNorm === 'archivado';
            const esFinalizado = estadoNorm === 'completado' || estadoNorm === 'finalizado';
            const esOptimoPh = phFin !== null && phFin <= 4.5;
            const fueraRangoTermico = temp < 41.0 || temp > 43.0;

            let badgeStyle = styles.statusProceso;
            let badgeTextStyle = styles.statusProcesoText;
            let badgeLabel = '⏱️ En Incubación';

            if (esArchivado) {
              badgeStyle = { backgroundColor: '#E2E8F0' };
              badgeTextStyle = { color: '#475569', fontSize: 10, fontWeight: '800' };
              badgeLabel = '📦 Archivado';
            } else if (esOptimoPh) {
              badgeStyle = styles.statusOptimo;
              badgeTextStyle = styles.statusOptimoText;
              badgeLabel = '✅ pH 4.50 Corte';
            } else if (esFinalizado) {
              badgeStyle = styles.statusOptimo;
              badgeTextStyle = styles.statusOptimoText;
              badgeLabel = '✅ Finalizado';
            } else if (fueraRangoTermico) {
              badgeStyle = styles.statusTermico;
              badgeTextStyle = styles.statusTermicoText;
              badgeLabel = '⚠️ Alerta Térmica';
            }

            const OFFICIAL_REF_CODES = new Set([
              'LOTE-CHV-40-2.5',
              'LOTE-CHV-40-7.5',
              'LOTE-CHV-42-2.5',
              'LOTE-CHV-42-7.5',
              'LOTE-CHV-44-2.5',
              'LOTE-CHV-44-7.5',
            ]);
            const userEmailNorm = String(user?.email || '').trim().toLowerCase();
            const itemOwnerNorm = String(item.usuario_email || '').trim().toLowerCase();
            const esReferencia =
              Boolean(item.es_referencia_cientifica) ||
              OFFICIAL_REF_CODES.has(String(item.lote_id || '').trim());
            const esUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(v || ''));
            const coincideUuid =
              esUuid(user?.id) && esUuid(item.usuario_id) && String(user.id).toLowerCase() === String(item.usuario_id).toLowerCase();
            const esPropio =
              !esReferencia &&
              (coincideUuid || (!!userEmailNorm && !!itemOwnerNorm && userEmailNorm === itemOwnerNorm));

            return (
              <View key={item.lote_id || item.id} style={styles.ensayoCard}>
                <View style={styles.cardTop}>
                  <View style={styles.cardTitleBlock}>
                    <View style={styles.cardTitleBadgesRow}>
                      <Text style={styles.loteBadgeText}>{item.lote_id}</Text>
                      <View
                        style={[
                          styles.privacyPill,
                          esPropio
                            ? styles.privacyPillMine
                            : esReferencia
                            ? styles.privacyPillRef
                            : styles.privacyPillReadOnly,
                        ]}
                      >
                        <Text
                          style={[
                            styles.privacyPillText,
                            esPropio
                              ? styles.privacyPillTextMine
                              : esReferencia
                              ? styles.privacyPillTextRef
                              : styles.privacyPillTextReadOnly,
                          ]}
                        >
                          {esPropio
                            ? '✏️ Mi Lote'
                            : esReferencia
                            ? '🔬 Referencia ULEAM'
                            : '🔒 Solo Lectura'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.investigadorText}>
                      👤 {item.investigador || 'Investigador ULEAM'}
                      {item.usuario_email ? ` • ${item.usuario_email}` : ''}
                    </Text>
                  </View>

                  {/* Estado Badge */}
                  <View style={[styles.statusBadge, badgeStyle]}>
                    <Text style={badgeTextStyle}>{badgeLabel}</Text>
                  </View>
                </View>

                {/* Parámetros Fisicoquímicos */}
                <View style={styles.metaRow}>
                  <Text style={styles.metaPill}>
                    🥛 {String(item.tipo_sustrato || 'vaca').toUpperCase()}
                  </Text>
                  <Text style={styles.metaPill}>
                    🍬 {String(item.tipo_azucar || 'lactosa').toUpperCase()}
                  </Text>
                  <Text style={styles.metaPill}>
                    🌡️ {temp.toFixed(1)} °C
                  </Text>
                  <Text style={styles.metaPill}>
                    ⚖️ {item.masa_inoculo_g || 18.75} g ({((Number(item.masa_inoculo_g || 18.75) / Number(item.volumen_ml || 250)) * 100).toFixed(1)}%)
                  </Text>
                  {item.viscosidad_final ? (
                    <Text style={styles.metaPill}>
                      🌀 {item.viscosidad_final} mPa·s
                    </Text>
                  ) : null}
                </View>

                {/* Resumen de Lecturas */}
                <View style={styles.lecturasSummaryRow}>
                  <Text style={styles.lecturasCountText}>
                    📊 {cantLecturas} {cantLecturas === 1 ? 'lectura registrada' : 'lecturas registradas'}
                    {phFin !== null && ` • Último pH: ${phFin.toFixed(2)}`}
                  </Text>
                </View>

                {/* Botones de Acción */}
                <View style={styles.cardActionsRow}>
                  <Pressable
                    style={[
                      styles.actionBtnMonitor,
                      !esPropio && styles.actionBtnMonitorReadOnly,
                    ]}
                    onPress={() =>
                      navigation.navigate('Monitoreo', {
                        ensayo: {
                          id: item.id,
                          codigo: item.lote_id,
                          loteId: item.lote_id,
                          lote_id: item.lote_id,
                          usuario_email: item.usuario_email,
                          usuarioEmail: item.usuario_email,
                          usuario_id: item.usuario_id,
                          es_referencia_cientifica: item.es_referencia_cientifica,
                          investigador: item.investigador,
                          tipoSustrato: item.tipo_sustrato,
                          tipoAzucar: item.tipo_azucar,
                          masaInoculoG: item.masa_inoculo_g,
                          temperaturaObjetivo: item.temperatura_c,
                          volumenMl: item.volumen_ml,
                          estado: item.estado,
                        },
                      })
                    }
                  >
                    <Text style={styles.actionBtnMonitorText}>
                      {esPropio ? '⏱️ Abrir Monitoreo' : '👁️ Ver Solo Lectura'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.actionBtnExport}
                    onPress={() => handleExportar(item.lote_id, 'csv')}
                    disabled={exportandoId === item.lote_id}
                  >
                    <Text style={styles.actionBtnExportText}>
                      {exportandoId === item.lote_id ? '⏳' : '📥 CSV'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.actionBtnExport}
                    onPress={() => handleExportar(item.lote_id, 'json')}
                    disabled={exportandoId === item.lote_id}
                  >
                    <Text style={styles.actionBtnExportText}>
                      {exportandoId === item.lote_id ? '⏳' : '📄 JSON'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[styles.actionBtnExport, { backgroundColor: '#DC2626' }]}
                    onPress={() => handleExportar(item.lote_id, 'pdf')}
                    disabled={exportandoId === item.lote_id}
                  >
                    <Text style={[styles.actionBtnExportText, { color: '#FFFFFF', fontWeight: 'bold' }]}>
                      {exportandoId === item.lote_id ? '⏳' : '📑 PDF'}
                    </Text>
                  </Pressable>

                  {esPropio && !esArchivado ? (
                    <Pressable
                      style={styles.actionBtnExport}
                      onPress={() => handleArchivarEnsayo(item.lote_id)}
                      accessibilityLabel="Archivar lote"
                    >
                      <Text style={styles.actionBtnExportText}>📦</Text>
                    </Pressable>
                  ) : null}

                  {esPropio ? (
                    <Pressable
                      style={styles.actionBtnDelete}
                      onPress={() => handleEliminarEnsayo(item.lote_id)}
                      accessibilityLabel="Eliminar lote"
                    >
                      <Text style={styles.actionBtnDeleteText}>🗑️</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Modal de Texto Exportado (en Móvil) */}
      <Modal
        visible={Boolean(textoExportadoModal)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setTextoExportadoModal(null)}
      >
        <View style={styles.exportModalBackdrop}>
          <View style={styles.exportModalBox}>
            <Text style={styles.exportModalTitle}>{textoExportadoModal?.titulo}</Text>
            <ScrollView style={styles.exportModalScroll}>
              <Text style={styles.exportModalCode}>{textoExportadoModal?.contenido}</Text>
            </ScrollView>
            <Pressable
              style={styles.exportModalCloseBtn}
              onPress={() => setTextoExportadoModal(null)}
            >
              <Text style={styles.exportModalCloseBtnText}>Cerrar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>

    {/* Footer a ancho completo de izquierda a derecha */}
    <FooterBar />
  </ScrollView>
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
    paddingTop: 16,
    paddingBottom: 20,
  },
  header: {
    marginBottom: theme.spacing.md,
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
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textMuted,
    marginTop: 2,
    lineHeight: 18,
  },
  topActionBar: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  topActionBarInfo: {
    flex: 1,
    minWidth: 200,
  },
  topActionBarTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  topActionBarSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  btnCrearLoteBanner: {
    backgroundColor: '#0284C7',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  btnCrearLoteBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  bannerLoteCreado: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 3,
  },
  bannerLoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  bannerBadge: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  bannerBadgeText: {
    color: '#15803D',
    fontSize: 10,
    fontWeight: '800',
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#166534',
  },
  bannerText: {
    fontSize: 12.5,
    color: '#14532D',
    marginBottom: 10,
    lineHeight: 18,
  },
  bannerBold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  bannerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  btnBannerMonitor: {
    backgroundColor: '#059669',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  btnBannerMonitorText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  btnBannerNuevo: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  btnBannerNuevoText: {
    color: '#0369A1',
    fontSize: 12,
    fontWeight: '700',
  },
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: theme.radii.md,
    padding: 4,
    marginBottom: theme.spacing.md,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: theme.radii.sm,
  },
  switchBtnActive: {
    backgroundColor: '#FFFFFF',
    ...theme.shadows.card,
  },
  switchBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textMuted,
  },
  switchBtnTextActive: {
    color: theme.colors.primary,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: theme.spacing.md,
  },
  searchInput: {
    flex: 1,
    height: 42,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    fontSize: 13,
    color: theme.colors.text,
  },
  refreshBtn: {
    width: 42,
    height: 42,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnCrearHeader: {
    height: 42,
    backgroundColor: '#0284C7',
    borderRadius: theme.radii.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  btnCrearHeaderText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  refreshBtnText: {
    fontSize: 16,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: theme.spacing.lg,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingVertical: 10,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  statVal: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.text,
  },
  statLabel: {
    fontSize: 11,
    color: theme.colors.textMuted,
    fontWeight: '600',
    marginTop: 2,
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: theme.colors.textMuted,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.xl,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12,
    color: theme.colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 400,
    lineHeight: 18,
  },
  btnCrearEmpty: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: theme.radii.md,
    marginTop: 16,
  },
  btnCrearEmptyText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  cardsList: {
    gap: 12,
  },
  ensayoCard: {
    backgroundColor: '#FFFFFF',
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    ...theme.shadows.card,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  cardTitleBlock: {
    flex: 1,
  },
  loteBadgeText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  investigadorText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusOptimo: {
    backgroundColor: '#DCFCE7',
  },
  statusOptimoText: {
    color: '#15803D',
    fontSize: 10,
    fontWeight: '800',
  },
  statusTermico: {
    backgroundColor: '#FEF3C7',
  },
  statusTermicoText: {
    color: '#B45309',
    fontSize: 10,
    fontWeight: '800',
  },
  statusProceso: {
    backgroundColor: '#E0F2FE',
  },
  statusProcesoText: {
    color: '#0369A1',
    fontSize: 10,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  metaPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    fontSize: 11,
    color: '#334155',
    fontWeight: '600',
  },
  lecturasSummaryRow: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    marginBottom: 10,
  },
  lecturasCountText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  actionBtnMonitor: {
    flex: 2,
    minWidth: 140,
    backgroundColor: theme.colors.primary,
    paddingVertical: 8,
    borderRadius: theme.radii.sm,
    alignItems: 'center',
  },
  actionBtnMonitorText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnExport: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: theme.radii.sm,
  },
  actionBtnExportText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  actionBtnDelete: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: theme.radii.sm,
  },
  actionBtnDeleteText: {
    fontSize: 12,
  },
  exportModalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  exportModalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    width: '100%',
    maxHeight: '80%',
  },
  exportModalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  exportModalScroll: {
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  exportModalCode: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11,
    color: '#334155',
  },
  exportModalCloseBtn: {
    backgroundColor: '#0F172A',
    paddingVertical: 10,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 12,
  },
  exportModalCloseBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cardTitleBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  privacyPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  privacyPillMine: {
    backgroundColor: '#E0F2FE',
    borderColor: '#7DD3FC',
  },
  privacyPillRef: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  privacyPillReadOnly: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  privacyPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  privacyPillTextMine: {
    color: '#0369A1',
  },
  privacyPillTextRef: {
    color: '#B45309',
  },
  privacyPillTextReadOnly: {
    color: '#475569',
  },
  actionBtnMonitorReadOnly: {
    backgroundColor: '#334155',
  },
});
