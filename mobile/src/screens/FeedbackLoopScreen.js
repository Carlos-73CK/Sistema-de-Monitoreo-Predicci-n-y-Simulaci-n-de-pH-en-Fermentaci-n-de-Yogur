import React, { useState, useEffect, useContext, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import ensayosService from '../services/ensayosService';
import { scrollToTop } from '../utils/scrollHelper';
import theme from '../styles/theme';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import ScientificIcon from '../components/common/ScientificIcons';

const parseDecimal = (val) => parseFloat(String(val ?? '').replace(',', '.'));

export default function FeedbackLoopScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const scrollViewRef = useRef(null);
  const rolUsuario = String(user?.rol || '').toLowerCase();
  const esAutorizadoFeedback = ['admin', 'administrador', 'investigador', 'docente'].includes(rolUsuario);

  const [datasetResumen, setDatasetResumen] = useState(null);
  const [loteId, setLoteId] = useState('LOTE-EXP-2026-001');
  const [sustrato, setSustrato] = useState('vaca');
  const [viscosidadFinal, setViscosidadFinal] = useState('2615');
  const [tempReal, setTempReal] = useState('42.0');
  const [masaInoculo, setMasaInoculo] = useState('18.75');
  const [volumenMl, setVolumenMl] = useState('250');

  const [mostrarPegado, setMostrarPegado] = useState(false);
  const [textoPegado, setTextoPegado] = useState('');

  const [filas, setFilas] = useState([
    { min: '0', ph: '6.25', temp: '42.0', brix: '10.5' },
    { min: '60', ph: '6.02', temp: '42.1', brix: '8.6' },
    { min: '180', ph: '4.82', temp: '42.0', brix: '6.6' },
    { min: '255', ph: '4.50', temp: '42.0', brix: '5.7' },
  ]);

  const [enviando, setEnviando] = useState(false);
  const [resultadoEntrenamiento, setResultadoEntrenamiento] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let mounted = true;
    api.get('/ai/dataset')
      .then((res) => {
        if (mounted && res?.data?.success) {
          setDatasetResumen(res.data.data?.resumenAprendizaje || null);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const mostrarError = (msg) => {
    setErrorMsg(msg);
    scrollToTop(scrollViewRef);
  };

  const cargarLoteEjemplo = () => {
    setLoteId('LOTE-EXP-CHV-' + Math.floor(100 + Math.random() * 900));
    setSustrato('vaca');
    setViscosidadFinal('2630');
    setTempReal('42.0');
    setMasaInoculo('18.75');
    setVolumenMl('250');
    setFilas([
      { min: '0', ph: '6.30', temp: '42.0', brix: '10.5' },
      { min: '60', ph: '6.05', temp: '42.0', brix: '8.8' },
      { min: '120', ph: '5.50', temp: '42.1', brix: '7.8' },
      { min: '180', ph: '4.85', temp: '42.0', brix: '6.7' },
      { min: '255', ph: '4.50', temp: '42.0', brix: '5.7' },
    ]);
    setErrorMsg('');
    setResultadoEntrenamiento(null);
  };

  const procesarTextoPegado = () => {
    const raw = textoPegado.trim();
    if (!raw) {
      setErrorMsg('⚠️ Pegue los datos separados por coma o tabulación.');
      return;
    }

    const lineas = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    const nuevasFilas = [];

    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      if (l.toLowerCase().includes('minuto') || l.toLowerCase().includes('ph')) continue;
      const partes = l.split(/[,;\t]+/).map((p) => p.trim());
      if (partes.length >= 2) {
        const m = partes[0];
        const p = partes[1];
        const t = partes.length >= 3 ? partes[2] : '42.0';
        const bx = partes.length >= 4 ? partes[3] : '';
        nuevasFilas.push({ min: m, ph: p, temp: t, brix: bx });
      }
    }

    if (nuevasFilas.length < 2) {
      setErrorMsg('⚠️ Se requieren al menos 2 lecturas numéricas válidas.');
      return;
    }

    setErrorMsg('');
    setFilas(nuevasFilas);
    setMostrarPegado(false);
    setTextoPegado('');
  };

  const agregarFila = () => {
    const ult = filas.length > 0 ? parseFloat(filas[filas.length - 1].min) || 0 : 0;
    setFilas([...filas, { min: String(ult + 30), ph: '4.55', temp: tempReal, brix: '' }]);
  };

  const eliminarFila = (idx) => {
    if (filas.length <= 2) {
      setErrorMsg('⚠️ Se necesitan al menos 2 lecturas cronológicas para entrenar el modelo.');
      return;
    }
    setErrorMsg('');
    setFilas(filas.filter((_, i) => i !== idx));
  };

  const actualizarFila = (idx, campo, valor) => {
    const copia = [...filas];
    copia[idx][campo] = valor;
    setFilas(copia);
  };

  const handleEnviarFeedback = async () => {
    setErrorMsg('');
    setResultadoEntrenamiento(null);

    if (!esAutorizadoFeedback) {
      mostrarError('🔒 Tu cuenta tiene rol "Estudiante". Solo cuentas de Docente, Investigador o Administrador pueden incorporar lotes al Feedback Loop del modelo.');
      return;
    }

    const loteClean = loteId.trim();
    const visc = parseDecimal(viscosidadFinal);
    const temp = parseDecimal(tempReal);
    const masa = parseDecimal(masaInoculo);
    const vol = parseDecimal(volumenMl);

    if (!loteClean) {
      mostrarError('⚠️ Ingrese un código o identificador para el lote.');
      return;
    }
    if (Number.isNaN(visc) || visc < 50 || visc > 5500) {
      mostrarError('⚠️ Ingrese una viscosidad final válida (rango científico aceptado: [50 – 5500 mPa·s]).');
      return;
    }
    if (Number.isNaN(temp) || temp < 20 || temp > 52) {
      mostrarError('⚠️ Temperatura fuera de rango biológico [20 – 52 °C].');
      return;
    }
    if (Number.isNaN(vol) || vol < 50 || vol > 5000) {
      mostrarError('⚠️ Volumen fuera de rango [50 – 5000 mL].');
      return;
    }
    if (Number.isNaN(masa) || masa < 0.25 || masa > 500) {
      mostrarError('⚠️ Masa de inóculo fuera de rango [0.25 – 500 g].');
      return;
    }

    const lecturasMapeadas = [];
    const minutosVistos = new Set();
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      const m = parseDecimal(f.min);
      const p = parseDecimal(f.ph);
      const tParsed = parseDecimal(f.temp);
      const t = Number.isFinite(tParsed) ? tParsed : temp;
      const bx = f.brix && String(f.brix).trim() !== '' ? parseDecimal(f.brix) : null;

      if (Number.isNaN(m) || m < 0 || m > 720) {
        mostrarError(`⚠️ Lectura en fila ${i + 1} inválida: los minutos deben estar entre 0 y 720.`);
        return;
      }
      if (minutosVistos.has(m)) {
        mostrarError(`⚠️ Minuto duplicado (${m} min) en la fila ${i + 1}. Cada lectura debe tener un minuto único.`);
        return;
      }
      minutosVistos.add(m);

      if (Number.isNaN(p) || p < 3.8 || p > 7.8) {
        mostrarError(`⚠️ Lectura en fila ${i + 1} inválida: el pH debe estar entre 3.80 y 7.80.`);
        return;
      }
      if (bx !== null && (Number.isNaN(bx) || bx < 3.0 || bx > 22.0)) {
        mostrarError(`⚠️ Lectura en fila ${i + 1} inválida: °Brix debe estar entre 3.0 y 22.0 (o dejar vacío).`);
        return;
      }

      lecturasMapeadas.push({
        tiempo_minutos: m,
        minutos: m,
        ph: p,
        temperatura: t,
        indice_refraccion: bx,
      });
    }

    try {
      setEnviando(true);
      const payload = {
        lote_id: loteClean,
        tipo_sustrato: sustrato,
        temperatura_c: temp,
        masa_inoculo_g: masa,
        volumen_ml: vol,
        viscosidad_final: visc,
        lecturas: lecturasMapeadas,
      };

      const res = await ensayosService.enviarFeedbackBatch(payload);
      if (res && res.success) {
        const d = res.data || {};
        const met = d.metricas_modelo_actualizadas || d.metricas_modelo || null;
        setResultadoEntrenamiento({
          lote: d.lote_id || loteClean,
          muestras: d.muestras_incorporadas || d.muestras_agregadas || lecturasMapeadas.length,
          r2: met?.metricasValidacion?.rCuadrado ?? met?.r2 ?? null,
          rmse: met?.metricasValidacion?.rmse ?? met?.rmse ?? null,
          mae: met?.metricasValidacion?.mae ?? met?.mae ?? null,
          totalMuestras: met?.datasetInfo?.totalMuestras ?? null,
        });
        if (d.total_lotes_aprendidos !== undefined) {
          setDatasetResumen({
            muestrasNuevas: d.total_muestras_dataset,
            lotesNuevos: d.total_lotes_aprendidos,
          });
        }
        scrollToTop(scrollViewRef);
      } else {
        mostrarError('⚠️ ' + (res?.message || 'Error al incorporar lote en la IA.'));
      }
    } catch (err) {
      console.warn('[FeedbackLoop] Error:', err);
      if (err.response?.status === 403) {
        mostrarError('🔒 Acceso restringido: solo cuentas con rol Docente, Investigador o Administrador pueden enviar lotes al Feedback Loop.');
      } else {
        const erroresArr = err.response?.data?.errores;
        const detalle = Array.isArray(erroresArr) && erroresArr.length > 0 ? ` (${erroresArr.join(' · ')})` : '';
        const msg = (err.response?.data?.message || 'No fue posible registrar el lote en el Feedback Loop.') + detalle;
        mostrarError('⚠️ ' + msg);
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="FeedbackLoop" />
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          {/* Encabezado Institucional con Retorno */}
          <ScreenHeader
            title="Feedback Loop (Aprendizaje Continuo)"
            subtitle="Incorpora datos de nuevos lotes concluidos en el laboratorio para que la IA refine continuamente su modelo cinético y su precisión R²."
            icon="brain"
            navigation={navigation}
          />

          {datasetResumen ? (
            <View style={{ backgroundColor: '#F0F9FF', borderWidth: 1, borderColor: '#BAE6FD', borderRadius: 10, padding: 12, marginBottom: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#0369A1' }}>
                📊 Dataset sincronizado en la nube: {datasetResumen.muestrasNuevas || 0} lecturas de retroalimentación ({datasetResumen.lotesNuevos || 0} lotes adicionales) + base experimental ULEAM.
              </Text>
            </View>
          ) : null}

          {!esAutorizadoFeedback ? (
            <View style={{ backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 10, padding: 12, marginBottom: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#92400E' }}>
                🔒 Modo consulta (rol Estudiante): puedes explorar el formulario, pero el envío de nuevos lotes al entrenamiento del modelo está restringido a cuentas de Docente, Investigador o Administrador.
              </Text>
            </View>
          ) : null}

      {/* Botones de Acción Rápida */}
      <View style={styles.topActionsRow}>
        <Pressable
          style={styles.actionBtnGreen}
          onPress={() => setMostrarPegado(!mostrarPegado)}
        >
          <ScientificIcon name="archive" size={13} color="#15803D" style={{ marginRight: 6 }} />
          <Text style={styles.actionBtnGreenText}>
            {mostrarPegado ? 'Ocultar Pegado CSV' : 'Pegar Tabla CSV / Excel'}
          </Text>
        </Pressable>

        <Pressable style={styles.actionBtnBlue} onPress={cargarLoteEjemplo}>
          <ScientificIcon name="flask" size={13} color="#0369A1" style={{ marginRight: 6 }} />
          <Text style={styles.actionBtnBlueText}>Cargar Lote de Prueba</Text>
        </Pressable>
      </View>

      {/* Panel Desplegable de Pegado CSV */}
      {mostrarPegado && (
        <View style={styles.pegadoCard}>
          <Text style={styles.pegadoTitle}>📥 Pegar Valores de Excel o CSV:</Text>
          <Text style={styles.pegadoHint}>
            Columnas:{' '}
            <Text style={{ fontFamily: 'monospace', fontWeight: '700' }}>
              minutos, pH, temperatura, °Brix (opcional)
            </Text>{' '}
            separados por coma o tabulación.
          </Text>
          <TextInput
            style={styles.pegadoTextArea}
            multiline
            numberOfLines={4}
            placeholder="0, 6.25, 42.0, 10.5&#10;60, 6.00, 42.0, 8.5&#10;180, 4.85, 42.0, 6.5&#10;255, 4.50, 42.0, 5.7"
            value={textoPegado}
            onChangeText={setTextoPegado}
          />
          <Pressable style={styles.btnParsear} onPress={procesarTextoPegado}>
            <Text style={styles.btnParsearText}>✅ Rellenar Tabla Automáticamente</Text>
          </Pressable>
        </View>
      )}

      {/* Banners de Error o Éxito */}
      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {resultadoEntrenamiento ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>🎉 ¡Lote Incorporado al Modelo Exitosamente!</Text>
          <Text style={styles.successDesc}>
            Se agregaron {resultadoEntrenamiento.muestras} muestras experimentales del lote "{resultadoEntrenamiento.lote}".
            {resultadoEntrenamiento.r2 !== null
              ? ` Métricas actualizadas: R² = ${Number(resultadoEntrenamiento.r2).toFixed(4)} • RMSE = ${Number(resultadoEntrenamiento.rmse).toFixed(4)} • MAE = ${Number(resultadoEntrenamiento.mae).toFixed(4)}${resultadoEntrenamiento.totalMuestras ? ` (${resultadoEntrenamiento.totalMuestras} muestras totales)` : ''}.`
              : ' El modelo biofísico Hill ha sido recalibrado en vivo.'}
          </Text>
        </View>
      ) : null}

      {/* Parámetros del Lote */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Parámetros del Lote Concluido</Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {['vaca', 'avena', 'almendra', 'soya', 'chocho', 'coco'].map((s) => (
            <Pressable
              key={s}
              style={{
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: sustrato === s ? '#0284C7' : '#CBD5E1',
                backgroundColor: sustrato === s ? '#E0F2FE' : '#F8FAFC',
              }}
              onPress={() => setSustrato(s)}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: sustrato === s ? '#0369A1' : '#64748B' }}>
                {s.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.label}>Código de Lote</Text>
            <TextInput
              style={styles.input}
              value={loteId}
              onChangeText={setLoteId}
              placeholder="Ej. LOTE-EXP-2026-001"
            />
          </View>

          <View style={styles.col}>
            <Text style={styles.label}>Viscosidad Final (mPa·s) *</Text>
            <TextInput
              style={styles.input}
              value={viscosidadFinal}
              onChangeText={setViscosidadFinal}
              keyboardType="numeric"
              placeholder="Ej. 2615"
            />
          </View>
        </View>

        <View style={[styles.row, { marginTop: 10 }]}>
          <View style={styles.col}>
            <Text style={styles.label}>Temperatura Real (°C)</Text>
            <TextInput
              style={styles.input}
              value={tempReal}
              onChangeText={setTempReal}
              keyboardType="numeric"
              placeholder="42.0"
            />
          </View>

          <View style={styles.col}>
            <Text style={styles.label}>Inóculo Chivería (g)</Text>
            <TextInput
              style={styles.input}
              value={masaInoculo}
              onChangeText={setMasaInoculo}
              keyboardType="numeric"
              placeholder="18.75"
            />
          </View>

          <View style={styles.col}>
            <Text style={styles.label}>Volumen (mL)</Text>
            <TextInput
              style={styles.input}
              value={volumenMl}
              onChangeText={setVolumenMl}
              keyboardType="numeric"
              placeholder="250"
            />
          </View>
        </View>
      </View>

      {/* Tabla de Lecturas Periódicas */}
      <View style={styles.card}>
        <View style={styles.tableHeaderRow}>
          <Text style={styles.sectionTitle}>2. Lecturas Cronológicas del Ensayo</Text>
          <Pressable style={styles.btnAddRow} onPress={agregarFila}>
            <Text style={styles.btnAddRowText}>+ Agregar Fila</Text>
          </Pressable>
        </View>

        <View style={styles.thRow}>
          <Text style={styles.th}>Minuto</Text>
          <Text style={styles.th}>pH Medido</Text>
          <Text style={styles.th}>Temp (°C)</Text>
          <Text style={styles.th}>°Brix</Text>
          <Text style={[styles.th, { flex: 0.5 }]}>✕</Text>
        </View>

        {filas.map((f, idx) => (
          <View key={idx} style={styles.trRow}>
            <TextInput
              style={[styles.tableInput, { flex: 1 }]}
              value={f.min}
              onChangeText={(v) => actualizarFila(idx, 'min', v)}
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.tableInput, { flex: 1, color: '#0284C7', fontWeight: '800' }]}
              value={f.ph}
              onChangeText={(v) => actualizarFila(idx, 'ph', v)}
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.tableInput, { flex: 1 }]}
              value={f.temp}
              onChangeText={(v) => actualizarFila(idx, 'temp', v)}
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.tableInput, { flex: 1 }]}
              value={f.brix}
              onChangeText={(v) => actualizarFila(idx, 'brix', v)}
              keyboardType="numeric"
              placeholder="--"
            />
            <Pressable style={styles.delRowBtn} onPress={() => eliminarFila(idx)}>
              <Text style={styles.delRowBtnText}>✕</Text>
            </Pressable>
          </View>
        ))}

        <Pressable
          style={[styles.btnEnviarFeedback, enviando && styles.btnDisabled]}
          onPress={handleEnviarFeedback}
          disabled={enviando}
        >
          {enviando ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.btnEnviarFeedbackText}>
              🧠 Incorporar al Feedback Loop y Reentrenar IA
            </Text>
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
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  header: {
    marginBottom: theme.spacing.lg,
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
  topActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: theme.spacing.md,
  },
  actionBtnGreen: {
    flex: 1,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: theme.radii.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  actionBtnGreenText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnBlue: {
    flex: 1,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#7DD3FC',
    borderRadius: theme.radii.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  actionBtnBlueText: {
    color: '#0369A1',
    fontSize: 12,
    fontWeight: '700',
  },
  pegadoCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  pegadoTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  pegadoHint: {
    fontSize: 11,
    color: '#64748B',
    marginVertical: 4,
  },
  pegadoTextArea: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 6,
    padding: 8,
    backgroundColor: '#FFFFFF',
    fontFamily: 'monospace',
    fontSize: 12,
    color: theme.colors.text,
  },
  btnParsear: {
    backgroundColor: '#059669',
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  btnParsearText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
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
  successBox: {
    backgroundColor: '#DCFCE7',
    borderColor: '#4ADE80',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  successTitle: {
    color: '#166534',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  successDesc: {
    color: '#15803D',
    fontSize: 12,
    lineHeight: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  input: {
    height: 42,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: theme.colors.text,
    backgroundColor: '#FAFAFA',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  btnAddRow: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnAddRowText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  thRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
    marginBottom: 6,
    gap: 6,
  },
  th: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center',
  },
  trRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
    alignItems: 'center',
  },
  tableInput: {
    height: 38,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 13,
    textAlign: 'center',
    backgroundColor: '#FAFAFA',
  },
  delRowBtn: {
    flex: 0.5,
    height: 38,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 6,
  },
  delRowBtnText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '800',
  },
  btnEnviarFeedback: {
    backgroundColor: '#0284C7',
    borderRadius: theme.radii.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 14,
    ...theme.shadows.card,
  },
  btnEnviarFeedbackText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
