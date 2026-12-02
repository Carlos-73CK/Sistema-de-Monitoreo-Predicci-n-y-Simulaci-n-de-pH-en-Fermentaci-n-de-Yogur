import React, { useState, useContext, useRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import ScientificIcon from '../components/common/ScientificIcons';
import ensayosService from '../services/ensayosService';
import { scrollToTop } from '../utils/scrollHelper';

const SUSTRATOS = [
  { id: 'vaca', label: 'VACA' },
  { id: 'chocho', label: 'CHOCHO' },
  { id: 'coco', label: 'COCO' },
  { id: 'avena', label: 'AVENA' },
  { id: 'almendra', label: 'ALMENDRA' },
  { id: 'soya', label: 'SOYA' },
  { id: 'otra', label: '+ OTRO' },
];

const AZUCARES = [
  { id: 'lactosa', label: 'LACTOSA' },
  { id: 'sacarosa', label: 'SACAROSA' },
  { id: 'glucosa', label: 'GLUCOSA' },
  { id: 'fructosa', label: 'FRUCTOSA' },
  { id: 'mezcla_sacarosa_glucosa', label: 'MEZCLA DUAL' },
  { id: 'otro', label: '+ OTRO' },
];

export default function NuevoEnsayoScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const scrollViewRef = useRef(null);

  const [nombreLote, setNombreLote] = useState('LOTE-CHV-' + Math.floor(100 + Math.random() * 900));
  const [sustrato, setSustrato] = useState('vaca');
  const [sustratoPersonalizado, setSustratoPersonalizado] = useState('');
  const [tipoAzucar, setTipoAzucar] = useState('lactosa');
  const [azucarPersonalizado, setAzucarPersonalizado] = useState('');
  const [cantidadAzucarG, setCantidadAzucarG] = useState('15.0');
  const [masaInoculo, setMasaInoculo] = useState('18.75');
  const [temperaturaObjetivo, setTemperaturaObjetivo] = useState('42.0');
  const [volumenLeche, setVolumenLeche] = useState('250');

  const [cargando, setCargando] = useState(false);
  const [errorValidacion, setErrorValidacion] = useState(null);
  const [creadoExitoso, setCreadoExitoso] = useState(null);

  const sanitizeDecimalTyping = (txt) => {
    const cleaned = String(txt || '').replace(',', '.').replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  };

  const parseDecimalInput = (txt) => {
    const num = parseFloat(String(txt ?? '').replace(',', '.'));
    return Number.isFinite(num) ? num : NaN;
  };

  const aplicarPreset = (masa, temp) => {
    setMasaInoculo(String(masa));
    setTemperaturaObjetivo(Number(temp).toFixed(1));
    setErrorValidacion(null);
  };

  const ajustarMasa = (delta) => {
    const actual = parseDecimalInput(masaInoculo);
    const base = Number.isFinite(actual) ? actual : 18.75;
    const nuevo = Math.max(0.25, Math.min(500, Math.round((base + delta) * 100) / 100));
    setMasaInoculo(String(nuevo));
    setErrorValidacion(null);
  };

  const ajustarTemp = (delta) => {
    const actual = parseDecimalInput(temperaturaObjetivo);
    const base = Number.isFinite(actual) ? actual : 42.0;
    const nuevo = Math.max(20, Math.min(52, Math.round((base + delta) * 10) / 10));
    setTemperaturaObjetivo(String(nuevo));
    setErrorValidacion(null);
  };

  const ajustarVol = (delta) => {
    const actual = parseDecimalInput(volumenLeche);
    const base = Number.isFinite(actual) ? actual : 250;
    const nuevo = Math.max(50, Math.min(5000, Math.round((base + delta) * 10) / 10));
    setVolumenLeche(String(nuevo));
    setErrorValidacion(null);
  };

  const ajustarAzucar = (delta) => {
    const actual = parseDecimalInput(cantidadAzucarG);
    const base = Number.isFinite(actual) ? actual : 15.0;
    const nuevo = Math.max(0, Math.min(250, Math.round((base + delta) * 100) / 100));
    setCantidadAzucarG(String(nuevo));
  };

  const handleCrearEnsayo = async () => {
    const masaNum = parseDecimalInput(masaInoculo);
    const tempNum = parseDecimalInput(temperaturaObjetivo);
    const volNum = parseDecimalInput(volumenLeche);
    const azucarNum = cantidadAzucarG.trim() === '' ? 0 : parseDecimalInput(cantidadAzucarG);
    const sustratoEfectivo = sustrato === 'otra'
      ? (sustratoPersonalizado.trim() || 'otra')
      : sustrato;
    const azucarEfectivo = tipoAzucar === 'otro'
      ? (azucarPersonalizado.trim() || 'sacarosa')
      : tipoAzucar;

    if (!nombreLote.trim()) {
      setErrorValidacion('Por favor ingrese un nombre o código de lote.');
      return;
    }
    if (sustrato === 'otra' && !sustratoPersonalizado.trim()) {
      setErrorValidacion('Por favor escriba el nombre del sustrato o tipo de leche personalizado.');
      return;
    }
    if (tipoAzucar === 'otro' && !azucarPersonalizado.trim()) {
      setErrorValidacion('Por favor escriba el nombre del azúcar personalizado.');
      return;
    }
    if (Number.isNaN(masaNum) || masaNum < 0.25 || masaNum > 500) {
      setErrorValidacion('La masa de inóculo debe estar entre 0.25 g y 500 g.');
      return;
    }
    if (Number.isNaN(azucarNum) || azucarNum < 0 || azucarNum > 250) {
      setErrorValidacion('La cantidad de azúcar debe estar entre 0 g y 250 g.');
      return;
    }
    if (Number.isNaN(tempNum) || tempNum < 20 || tempNum > 52) {
      setErrorValidacion('La temperatura objetivo debe estar entre 20 °C y 52 °C.');
      return;
    }
    if (Number.isNaN(volNum) || volNum < 50 || volNum > 5000) {
      setErrorValidacion('El volumen debe estar entre 50 mL y 5000 mL.');
      return;
    }

    const pctCalculado = (masaNum / volNum) * 100;
    if (pctCalculado < 0.5 || pctCalculado > 15.0) {
      setErrorValidacion(
        `El porcentaje de inóculo resultante (${pctCalculado.toFixed(1)}%) debe estar entre 0.5% y 15.0%. Ajuste la masa de inóculo o el volumen.`
      );
      return;
    }

    setErrorValidacion(null);
    setCreadoExitoso(null);

    try {
      setCargando(true);

      const nuevoEnsayo = await ensayosService.crearEnsayo({
        lote_id: nombreLote.trim(),
        investigador: user?.nombre || 'Investigador ULEAM',
        usuario_email: user?.email,
        usuario_id: user?.id,
        tipo_sustrato: sustratoEfectivo,
        sustrato_personalizado: sustrato === 'otra' ? sustratoEfectivo : null,
        tipo_azucar: azucarEfectivo,
        azucar_personalizado: tipoAzucar === 'otro' ? azucarEfectivo : null,
        cantidad_azucar_g: azucarNum,
        temperatura_c: tempNum,
        masa_inoculo_g: masaNum,
        volumen_ml: volNum,
      });

      const trial = nuevoEnsayo?.trial || nuevoEnsayo?.data?.trial || nuevoEnsayo;
      const trialId = trial.id || Date.now();
      const loteCod = trial.lote_id || nombreLote.trim();

      const nuevoLoteObj = {
        id: trialId,
        codigo: loteCod,
        loteId: loteCod,
        lote_id: loteCod,
        usuario_email: user?.email,
        usuarioEmail: user?.email,
        tipoSustrato: sustratoEfectivo,
        tipoAzucar: azucarEfectivo,
        cantidadAzucarG: azucarNum,
        masaInoculoG: masaNum,
        temperaturaObjetivo: tempNum,
        volumenMl: volNum,
        investigador: user?.nombre || 'Investigador ULEAM',
      };

      setCreadoExitoso(nuevoLoteObj);
      setErrorValidacion(null);
      setNombreLote('LOTE-CHV-' + Math.floor(100 + Math.random() * 900));
      scrollToTop(scrollViewRef);
    } catch (err) {
      console.error('Error al crear ensayo:', err);
      const erroresArr = err.response?.data?.errores;
      const detalle = Array.isArray(erroresArr) && erroresArr.length > 0 ? ` (${erroresArr.join(' · ')})` : '';
      const serverMsg = (err.response?.data?.message || err.message || 'No fue posible registrar el lote.') + detalle;
      setErrorValidacion(`No fue posible registrar el lote: ${serverMsg}`);
      scrollToTop(scrollViewRef);
    } finally {
      setCargando(false);
    }
  };

  const masaParsed = parseDecimalInput(masaInoculo);
  const volParsed = parseDecimalInput(volumenLeche);
  const pct = (
    ((Number.isFinite(masaParsed) ? masaParsed : 0) /
      (Number.isFinite(volParsed) && volParsed > 0 ? volParsed : 250)) *
    100
  ).toFixed(2);

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="NuevoEnsayo" />

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          <ScreenHeader
            title="Nuevo Ensayo de Fermentación"
            subtitle="Configuración inicial de lote experimental según las normas de la cátedra del Dr. Stalin Santacruz."
            icon="plus"
            navigation={navigation}
          />

          {/* Banner de Confirmación In-Page cuando el lote se crea exitosamente */}
          {creadoExitoso && (
            <View style={styles.successBanner}>
              <View style={styles.successHeader}>
                <View style={styles.successBadge}>
                  <Text style={styles.successBadgeText}>✓ LOTE REGISTRADO</Text>
                </View>
                <Text style={styles.successTitle}>¡Lote Registrado Correctamente!</Text>
                <Text style={styles.successText}>
                  El ensayo <Text style={styles.successBold}>{creadoExitoso.loteId}</Text> ha sido guardado exitosamente bajo el perfil de{' '}
                  <Text style={styles.successBold}>{creadoExitoso.investigador}</Text>.
                </Text>
              </View>
              <View style={styles.successActionsRow}>
                <Pressable
                  style={styles.btnSuccessPrimary}
                  onPress={() => navigation.navigate('Monitoreo', { ensayo: creadoExitoso, recienCreado: true })}
                >
                  <ScientificIcon name="pulse" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.btnSuccessPrimaryText}>🎯 Ir a Monitoreo en Vivo</Text>
                </Pressable>
                <Pressable
                  style={styles.btnSuccessSecondary}
                  onPress={() => navigation.navigate('EnsayosArchivados', { loteCreado: creadoExitoso.loteId })}
                >
                  <ScientificIcon name="archive" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                  <Text style={styles.btnSuccessSecondaryText}>📁 Ver Ensayos Archivados</Text>
                </Pressable>
                <Pressable
                  style={styles.btnSuccessTertiary}
                  onPress={() => {
                    setCreadoExitoso(null);
                    setNombreLote('LOTE-CHV-' + Math.floor(100 + Math.random() * 900));
                  }}
                >
                  <Text style={styles.btnSuccessTertiaryText}>+ Registrar Otro</Text>
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>1. Identificación del Lote & Perfil</Text>
            <View style={styles.formGroup}>
              <Text style={styles.label}>Código / Nombre de Lote</Text>
              <TextInput
                style={styles.input}
                value={nombreLote}
                onChangeText={(t) => {
                  setNombreLote(t);
                  setErrorValidacion(null);
                }}
                placeholder="Ej: LOTE-CHV-101"
              />
              <Text style={styles.hint}>
                Asignado a: {user?.nombre || 'Investigador ULEAM'} ({user?.email || 'Inicia sesión para sincronizar en la nube'})
              </Text>
            </View>

            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>2. Matriz / Tipo de Leche</Text>
            <View style={styles.pillsRowWrap}>
              {SUSTRATOS.map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.pill, sustrato === item.id && styles.pillActive]}
                  onPress={() => {
                    setSustrato(item.id);
                    if (item.id !== 'vaca' && tipoAzucar === 'lactosa') {
                      setTipoAzucar('sacarosa');
                    }
                  }}
                >
                  <Text style={[styles.pillText, sustrato === item.id && styles.pillTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {sustrato === 'otra' && (
              <View style={styles.customFieldBox}>
                <Text style={styles.customFieldLabel}>Especifique el sustrato o leche personalizada</Text>
                <TextInput
                  style={styles.input}
                  value={sustratoPersonalizado}
                  onChangeText={setSustratoPersonalizado}
                  placeholder="Ej: Quinua, Lupino, Mezcla Vaca-Avena 50/50..."
                  placeholderTextColor="#94A3B8"
                />
              </View>
            )}

            <Text style={[styles.sectionTitle, { marginTop: 18 }]}>3. Escenarios Preconfigurados</Text>
            <View style={styles.presetsGrid}>
              <Pressable
                style={[styles.presetBtn, masaInoculo === '18.75' && temperaturaObjetivo === '42.0' && styles.presetBtnActive]}
                onPress={() => aplicarPreset(18.75, 42.0)}
              >
                <Text style={styles.presetTitle}>⭐ 42 °C / 7.5% Inóculo</Text>
                <Text style={styles.presetSub}>Óptimo laboratorio (2639 mPa·s)</Text>
              </Pressable>
              <Pressable
                style={[styles.presetBtn, masaInoculo === '6.25' && temperaturaObjetivo === '42.0' && styles.presetBtnActive]}
                onPress={() => aplicarPreset(6.25, 42.0)}
              >
                <Text style={styles.presetTitle}>🧪 42 °C / 2.5% Inóculo</Text>
                <Text style={styles.presetSub}>Cinética lenta</Text>
              </Pressable>
            </View>

            <Text style={[styles.sectionTitle, { marginTop: 16 }]}>4. Parámetros Fisicoquímicos</Text>
            <View style={styles.row}>
              <View style={styles.col}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>Inóculo Chivería (g)</Text>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#0284C7' }}>
                    {pct}%
                  </Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasa(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={masaInoculo}
                    onChangeText={(txt) => setMasaInoculo(sanitizeDecimalTyping(txt))}
                    keyboardType="decimal-pad"
                    placeholder="18.75"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasa(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.hint}>Decimal libre: 0.1g – 500g (0.5% – 15%)</Text>
              </View>

              <View style={styles.col}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>Temperatura (°C)</Text>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>
                    41-43°C
                  </Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarTemp(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={temperaturaObjetivo}
                    onChangeText={(txt) => setTemperaturaObjetivo(sanitizeDecimalTyping(txt))}
                    keyboardType="decimal-pad"
                    placeholder="42.0"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarTemp(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.hint}>Rango: 20°C – 52°C (±0.5°C)</Text>
              </View>
            </View>

            <View style={[styles.row, { marginTop: 12 }]}>
              <View style={styles.col}>
                <Text style={styles.label}>Volumen Muestra (mL)</Text>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarVol(-10)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={volumenLeche}
                    onChangeText={(txt) => setVolumenLeche(sanitizeDecimalTyping(txt))}
                    keyboardType="decimal-pad"
                    placeholder="250"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarVol(10)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.hint}>Rango: 50 – 5000 mL (Estándar: 250 mL)</Text>
              </View>

              <View style={styles.col}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.label}>Cantidad de Azúcar (g)</Text>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#0369A1' }}>
                    Manual
                  </Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarAzucar(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={cantidadAzucarG}
                    onChangeText={(txt) => setCantidadAzucarG(sanitizeDecimalTyping(txt))}
                    keyboardType="decimal-pad"
                    placeholder="2.1"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarAzucar(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.hint}>Ej: 2.1 g, 15.0 g o 0 g (sin adición)</Text>
              </View>
            </View>

            <View style={{ marginTop: 14 }}>
              <Text style={styles.label}>Tipo / Fuente de Azúcar</Text>
              <View style={styles.pillsRowWrap}>
                {AZUCARES.map((az) => {
                  const deshabilitado = sustrato !== 'vaca' && az.id === 'lactosa';
                  const activo = tipoAzucar === az.id;
                  return (
                    <Pressable
                      key={az.id}
                      disabled={deshabilitado}
                      style={[
                        styles.pill,
                        { minWidth: '30%', paddingVertical: 8, paddingHorizontal: 8 },
                        activo && styles.pillActive,
                        deshabilitado && { opacity: 0.35, backgroundColor: '#E2E8F0' },
                      ]}
                      onPress={() => setTipoAzucar(az.id)}
                    >
                      <Text style={[styles.pillText, { fontSize: 10.5 }, activo && styles.pillTextActive]}>
                        {az.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {tipoAzucar === 'otro' && (
                <View style={styles.customFieldBox}>
                  <Text style={styles.customFieldLabel}>Especifique el tipo de azúcar o endulzante</Text>
                  <TextInput
                    style={styles.input}
                    value={azucarPersonalizado}
                    onChangeText={setAzucarPersonalizado}
                    placeholder="Ej: Miel de abeja, Panela orgánica, Maltosa..."
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              )}
              <Text style={styles.hint}>
                {sustrato === 'vaca'
                  ? 'Lactosa nativa o adición manual (sacarosa, glucosa, fructosa u otro).'
                  : 'Para matriz vegetal: elija sacarosa, glucosa, fructosa, mezcla dual u otro.'}
              </Text>
            </View>

            {errorValidacion ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>⚠️ {errorValidacion}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.btnCrear, cargando && styles.btnDisabled]}
              onPress={handleCrearEnsayo}
              disabled={cargando}
            >
              {cargando ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <ScientificIcon name="flask" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.btnCrearText}>Iniciar Ensayo y Registrar Lote</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        <FooterBar />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  scrollView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  desktopContainer: { padding: 18, paddingBottom: 24, maxWidth: 960, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: '#ffffff', borderRadius: 14, padding: 20, borderWidth: 1, borderColor: '#e2e8f0', elevation: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#1e293b', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  formGroup: { marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '600', color: '#334155', marginBottom: 6 },
  input: { backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: '#0f172a' },
  hint: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
  successBanner: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderRadius: 14,
    padding: 18,
    marginBottom: 20,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  successHeader: {
    marginBottom: 12,
  },
  successBadge: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  successBadgeText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#065F46',
    marginBottom: 4,
  },
  successText: {
    fontSize: 13,
    color: '#1E293B',
    lineHeight: 19,
  },
  successBold: {
    fontWeight: '800',
    color: '#065F46',
  },
  successActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  btnSuccessPrimary: {
    backgroundColor: '#0284C7',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnSuccessPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  btnSuccessSecondary: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnSuccessSecondaryText: {
    color: '#0369A1',
    fontWeight: '700',
    fontSize: 12,
  },
  btnSuccessTertiary: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSuccessTertiaryText: {
    color: '#475569',
    fontWeight: '600',
    fontSize: 12,
  },
  pillsRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  pill: { minWidth: '30%', flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: '#cbd5e1', alignItems: 'center', backgroundColor: '#f8fafc' },
  pillActive: { borderColor: '#0284c7', backgroundColor: '#e0f2fe' },
  pillText: { fontSize: 11.5, fontWeight: '700', color: '#64748b' },
  pillTextActive: { color: '#0369a1' },
  presetsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  presetBtn: { flex: 1, minWidth: 220, padding: 10, borderRadius: 8, borderWidth: 1.5, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  presetBtnActive: { borderColor: '#0284c7', backgroundColor: '#e0f2fe' },
  presetTitle: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  presetSub: { fontSize: 11, color: '#64748b', marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  col: { flex: 1, minWidth: 240 },
  errorBox: { backgroundColor: '#fee2e2', borderWidth: 1, borderColor: '#ef4444', borderRadius: 8, padding: 10, marginTop: 14 },
  errorText: { color: '#991b1b', fontSize: 12, fontWeight: '600' },
  btnCrear: { backgroundColor: '#0284c7', borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  btnCrearText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    overflow: 'hidden',
    marginTop: 4,
    height: 42,
  },
  stepperBtn: {
    width: 38,
    height: 42,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#334155',
  },
  stepperInput: {
    flex: 1,
    height: 42,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    paddingHorizontal: 4,
  },
  customFieldBox: {
    marginTop: 8,
    marginBottom: 4,
    padding: 10,
    backgroundColor: '#F0F9FF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  customFieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0369A1',
    marginBottom: 6,
  },
});
