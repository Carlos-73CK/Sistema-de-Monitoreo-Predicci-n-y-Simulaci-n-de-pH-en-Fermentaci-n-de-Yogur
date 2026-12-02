import React, { useState, useContext, useRef, useEffect } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import RheologyMeter from '../components/common/RheologyMeter';
import KineticCurveChart from '../components/common/KineticCurveChart';
import ScientificIcon from '../components/common/ScientificIcons';
import simulationService from '../services/simulationService';
import ensayosService from '../services/ensayosService';
import { scrollToTop } from '../utils/scrollHelper';
import theme from '../styles/theme';

const parseDecimalInput = (raw) => {
  if (raw === undefined || raw === null) return NaN;
  const cleaned = String(raw).trim().replace(',', '.');
  if (cleaned === '' || cleaned === '.' || cleaned === '-') return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
};

const sanitizeDecimalTyping = (raw) => {
  return String(raw || '').replace(',', '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
};

export default function SimulacionScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const scrollViewRef = useRef(null);
  const remoteSimTimerRef = useRef(null);
  const remoteSimSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (remoteSimTimerRef.current) clearTimeout(remoteSimTimerRef.current);
    };
  }, []);

  // Parámetros de Simulación What-If
  const [loteNombre, setLoteNombre] = useState('LOTE-SIM-' + Math.floor(100 + Math.random() * 900));
  const [sustrato, setSustrato] = useState('vaca');
  const [sustratoPersonalizado, setSustratoPersonalizado] = useState('');
  const [tipoAzucar, setTipoAzucar] = useState('lactosa');
  const [azucarPersonalizado, setAzucarPersonalizado] = useState('');
  const [cantidadAzucarG, setCantidadAzucarG] = useState('0');
  const [azucar1, setAzucar1] = useState('sacarosa');
  const [azucar2, setAzucar2] = useState('glucosa');
  const [porcentajeAzucar1, setPorcentajeAzucar1] = useState(50);
  const [porcentajeAzucar1Texto, setPorcentajeAzucar1Texto] = useState('50');
  const [masaInoculo, setMasaInoculo] = useState('18.75');
  const [porcentajeInoculo, setPorcentajeInoculo] = useState('7.5');
  const [unidadInoculo, setUnidadInoculo] = useState('g');
  const [temperatura, setTemperatura] = useState('42');
  const [volumen, setVolumen] = useState('250');
  const [superponerOptimo] = useState(true);

  const [guardandoLote, setGuardandoLote] = useState(false);
  const [loteCreadoExitoso, setLoteCreadoExitoso] = useState(null);
  const [errorValidacion, setErrorValidacion] = useState(null);

  const [resultado, setResultado] = useState(() =>
    simulationService.simularAcidificacion({
      tipoSustrato: 'vaca',
      tipoAzucar: 'lactosa',
      ratioGlucosa: 0.5,
      masaInoculoG: 18.75,
      temperaturaC: 42,
      volumenMl: 250,
      cantidadAzucarG: 0,
    })
  );

  const handleSimular = ({
    nuevaMasa = masaInoculo,
    nuevaTemp = temperatura,
    nuevoSustrato = sustrato,
    nuevoSustratoPers = sustratoPersonalizado,
    nuevoAzucar = tipoAzucar,
    nuevoAzucarPers = azucarPersonalizado,
    nuevaCantAzucar = cantidadAzucarG,
    nuevoVol = volumen,
    pAz1 = porcentajeAzucar1,
    az1Param = azucar1,
    az2Param = azucar2,
  } = {}) => {
    const masa = parseDecimalInput(nuevaMasa);
    const temp = parseDecimalInput(nuevaTemp);
    const vol = parseDecimalInput(nuevoVol);
    const azG = parseDecimalInput(nuevaCantAzucar);
    const ratioGlu = Math.max(0, Math.min(1, (100 - Number(pAz1)) / 100));

    if (Number.isNaN(masa) || masa < 0.5 || masa > 500) {
      setErrorValidacion('Masa de inóculo inválida. Debe estar entre 0.5 g y 500 g.');
      return;
    }
    if (Number.isNaN(vol) || vol < 50 || vol > 5000) {
      setErrorValidacion('El volumen debe estar entre 50 mL y 5000 mL.');
      return;
    }
    const pctResultante = (masa / vol) * 100;
    if (pctResultante < 0.5 || pctResultante > 15.0) {
      setErrorValidacion(`La proporción de inóculo resultante (${pctResultante.toFixed(2)}%) debe estar entre 0.5% y 15.0% del volumen (${vol} mL).`);
      return;
    }
    if (Number.isNaN(temp) || temp < 20 || temp > 52) {
      setErrorValidacion('Temperatura fuera de rango biológico (20 °C – 52 °C).');
      return;
    }

    setErrorValidacion(null);

    const sustratoFinal = (nuevoSustrato === 'otro' && String(nuevoSustratoPers || '').trim())
      ? String(nuevoSustratoPers).trim()
      : nuevoSustrato;

    const azucarFinal = (nuevoAzucar === 'otro' && String(nuevoAzucarPers || '').trim())
      ? String(nuevoAzucarPers).trim()
      : nuevoAzucar;

    const res = simulationService.simularAcidificacion({
      tipoSustrato: sustratoFinal,
      tipoAzucar: azucarFinal,
      azucarPersonalizado: nuevoAzucar === 'otro' ? nuevoAzucarPers : '',
      cantidadAzucarG: Number.isNaN(azG) ? 0 : azG,
      azucar1: az1Param,
      azucar2: az2Param,
      proporcion1: pAz1,
      proporcionMezcla: pAz1,
      ratioGlucosa: ratioGlu,
      masaInoculoG: masa,
      temperaturaC: temp,
      volumenMl: vol,
    });
    setResultado(res);

    // Sincronización con debounce (300ms) con el motor Hill del backend (contratos snake_case reales)
    if (remoteSimTimerRef.current) clearTimeout(remoteSimTimerRef.current);
    const reqSeq = ++remoteSimSeqRef.current;
    remoteSimTimerRef.current = setTimeout(() => {
      ensayosService
        .simularRemoto({
          tipo_sustrato: sustratoFinal,
          tipo_azucar: azucarFinal,
          ratio_glucosa: ratioGlu,
          cantidad_azucar_g: Number.isNaN(azG) ? 0 : azG,
          masa_inoculo_g: masa,
          temperatura_c: temp,
          volumen_ml: vol,
          intervalo_minutos: 15,
        })
        .then((remoto) => {
          if (reqSeq !== remoteSimSeqRef.current || !remoto) return;
          const curvaRemota = Array.isArray(remoto.curva) ? remoto.curva : remoto.curvaProyeccion;
          const corteRemoto = remoto.prediccionCorte || {};
          const reologiaRemota = remoto.reologia || remoto.prediccionViscosidad || {};
          const esBufferRemoto = Boolean(corteRemoto.efectoBuffer ?? remoto.efectoBuffer);
          if (Array.isArray(curvaRemota) && curvaRemota.length > 0) {
            setResultado((prev) => ({
              ...prev,
              efectoBuffer: esBufferRemoto,
              tiempoEstimadoHoras: esBufferRemoto
                ? null
                : (corteRemoto.tiempoCorteHoras ?? prev.tiempoEstimadoHoras),
              tiempoEstimadoCorteMinutos: esBufferRemoto
                ? null
                : (corteRemoto.tiempoCorteMinutos ?? prev.tiempoEstimadoCorteMinutos),
              viscosidadEstimadaMpaS:
                reologiaRemota.viscosidadPredichaMpaS ?? prev.viscosidadEstimadaMpaS,
              diagnosticoReologico:
                reologiaRemota.diagnostico || corteRemoto.diagnostico_cinetico || prev.diagnosticoReologico,
              puntos: curvaRemota.map((p) => {
                const phVal = Number(p.ph ?? p.phPredicho);
                return {
                  minutos: p.minutos,
                  horas: (p.minutos / 60).toFixed(1),
                  ph: phVal,
                  temperatura: temp,
                  brix: p.brix ?? p.indiceRefraccionPredicho ?? prev.brixFinalEsperado,
                  estado: esBufferRemoto
                    ? p.minutos >= 360
                      ? 'Meseta Buffer Estabilizada'
                      : 'En Fermentación Amortiguada'
                    : phVal <= 4.52
                    ? 'Corte Alcanzado'
                    : 'En Fermentación',
                };
              }),
            }));
          }
        })
        .catch(() => {});
    }, 300);
  };

  const cambiarSustrato = (tipo) => {
    setSustrato(tipo);
    const azucarSugerido = tipo === 'vaca' ? 'lactosa' : (tipoAzucar === 'lactosa' ? 'sacarosa' : tipoAzucar);
    setTipoAzucar(azucarSugerido);
    handleSimular({ nuevoSustrato: tipo, nuevoAzucar: azucarSugerido });
  };

  const cambiarAzucar = (azucar) => {
    setTipoAzucar(azucar);
    handleSimular({ nuevoAzucar: azucar });
  };

  const cambiarAzucar1 = (nuevoAz1) => {
    setAzucar1(nuevoAz1);
    handleSimular({ az1Param: nuevoAz1 });
  };

  const cambiarAzucar2 = (nuevoAz2) => {
    setAzucar2(nuevoAz2);
    handleSimular({ az2Param: nuevoAz2 });
  };

  const ajustarPorcentajeAzucar1 = (delta) => {
    const nuevo = Math.max(1, Math.min(99, Math.round((porcentajeAzucar1 + delta) * 10) / 10));
    setPorcentajeAzucar1(nuevo);
    setPorcentajeAzucar1Texto(String(nuevo));
    handleSimular({ pAz1: nuevo });
  };

  const onChangePorcentajeAzucar1Texto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setPorcentajeAzucar1Texto(clean);
    const num = parseDecimalInput(clean);
    if (!Number.isNaN(num) && num >= 1 && num <= 99) {
      setPorcentajeAzucar1(num);
      handleSimular({ pAz1: num });
    }
  };

  const setearPorcentajeAzucar1Directo = (val) => {
    const num = Math.max(1, Math.min(99, Number(val) || 50));
    setPorcentajeAzucar1(num);
    setPorcentajeAzucar1Texto(String(num));
    handleSimular({ pAz1: num });
  };

  const onChangePorcentajeInoculoTexto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setPorcentajeInoculo(clean);
    const pct = parseDecimalInput(clean);
    const vol = parseDecimalInput(volumen) || 250;
    if (!Number.isNaN(pct) && pct > 0) {
      const nuevaMasaStr = String(Number(((pct / 100) * vol).toFixed(2)));
      setMasaInoculo(nuevaMasaStr);
      handleSimular({ nuevaMasa: nuevaMasaStr });
    }
  };

  const onChangeMasaInoculoTexto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setMasaInoculo(clean);
    const masa = parseDecimalInput(clean);
    const vol = parseDecimalInput(volumen) || 250;
    if (!Number.isNaN(masa) && masa > 0) {
      const nuevoPctStr = String(Number(((masa / vol) * 100).toFixed(2)));
      setPorcentajeInoculo(nuevoPctStr);
      handleSimular({ nuevaMasa: clean });
    }
  };

  const onChangeCantidadAzucarTexto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setCantidadAzucarG(clean);
    const azG = parseDecimalInput(clean);
    if (!Number.isNaN(azG) && azG >= 0) {
      handleSimular({ nuevaCantAzucar: clean });
    } else if (clean === '') {
      handleSimular({ nuevaCantAzucar: '0' });
    }
  };

  const ajustarCantidadAzucarG = (delta) => {
    const actual = parseDecimalInput(cantidadAzucarG);
    const base = Number.isNaN(actual) ? 0 : actual;
    const nuevo = Math.max(0, Math.min(250, Math.round((base + delta) * 10) / 10));
    const nuevoStr = String(nuevo);
    setCantidadAzucarG(nuevoStr);
    handleSimular({ nuevaCantAzucar: nuevoStr });
  };

  const actualizarPorcentaje = (valor) => {
    const pct = Math.max(0.5, Math.min(15, Math.round(Number(valor) * 10) / 10));
    const vol = parseDecimalInput(volumen) || 250;
    const masa = Math.round(((pct / 100) * vol) * 100) / 100;
    setPorcentajeInoculo(String(pct));
    setMasaInoculo(String(masa));
    handleSimular({ nuevaMasa: String(masa) });
  };

  const aplicarPresets = (masaPreset, tempPreset) => {
    setErrorValidacion(null);
    const vol = parseDecimalInput(volumen) || 250;
    const pctPreset = (masaPreset / 250) * 100;
    const masaEscalada = Math.round(((pctPreset / 100) * vol) * 100) / 100;
    setMasaInoculo(String(masaEscalada));
    setPorcentajeInoculo(String(pctPreset.toFixed(1)));
    setTemperatura(String(tempPreset));
    handleSimular({ nuevaMasa: String(masaEscalada), nuevaTemp: String(tempPreset) });
  };

  const ajustarMasaG = (deltaG) => {
    const actualG = parseDecimalInput(masaInoculo);
    const base = Number.isNaN(actualG) ? 18.75 : actualG;
    const nuevaMasa = Math.max(0.5, Math.min(375, Math.round((base + deltaG) * 100) / 100));
    const vol = parseDecimalInput(volumen) || 250;
    const nuevoPct = Math.round(((nuevaMasa / vol) * 100) * 100) / 100;
    setMasaInoculo(String(nuevaMasa));
    setPorcentajeInoculo(String(nuevoPct));
    handleSimular({ nuevaMasa: String(nuevaMasa) });
  };

  const ajustarMasaPct = (deltaPct) => {
    const actualPct = parseDecimalInput(porcentajeInoculo);
    actualizarPorcentaje((Number.isNaN(actualPct) ? 7.5 : actualPct) + deltaPct);
  };

  const onChangeTemperaturaTexto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setTemperatura(clean);
    const t = parseDecimalInput(clean);
    if (!Number.isNaN(t)) {
      handleSimular({ nuevaTemp: clean });
    }
  };

  const onChangeVolumenTexto = (raw) => {
    const clean = sanitizeDecimalTyping(raw);
    setVolumen(clean);
    const vol = parseDecimalInput(clean);
    const pct = parseDecimalInput(porcentajeInoculo);
    if (!Number.isNaN(vol) && vol >= 50) {
      if (!Number.isNaN(pct) && pct > 0) {
        const nuevaMasa = String(Number(((pct / 100) * vol).toFixed(2)));
        setMasaInoculo(nuevaMasa);
        handleSimular({ nuevoVol: clean, nuevaMasa });
      } else {
        handleSimular({ nuevoVol: clean });
      }
    }
  };

  const ajustarTemp = (delta) => {
    const actual = parseDecimalInput(temperatura);
    const nuevo = Math.max(20, Math.min(52, Math.round(((Number.isNaN(actual) ? 42 : actual) + delta) * 10) / 10));
    setTemperatura(String(nuevo));
    handleSimular({ nuevaTemp: String(nuevo) });
  };

  const ajustarVolumen = (delta) => {
    const actual = parseDecimalInput(volumen);
    const nuevo = Math.max(50, Math.min(5000, Math.round((Number.isNaN(actual) ? 250 : actual) + delta)));
    onChangeVolumenTexto(String(nuevo));
  };

  const handleCrearEnsayoDesdeSimulacion = async () => {
    if (!loteNombre.trim()) {
      setErrorValidacion('Por favor ingrese un código o nombre para el ensayo.');
      if (Platform.OS !== 'web') {
        Alert.alert('Código requerido', 'Por favor ingrese un código o nombre para el ensayo.');
      }
      return;
    }

    const masaNum = parseDecimalInput(masaInoculo);
    const tempNum = parseDecimalInput(temperatura);
    const volNum = parseDecimalInput(volumen);
    const azucarGNum = parseDecimalInput(cantidadAzucarG);

    if (Number.isNaN(masaNum) || Number.isNaN(tempNum) || Number.isNaN(volNum)) {
      setErrorValidacion('Verifique los valores numéricos de inóculo, temperatura y volumen antes de guardar.');
      scrollToTop(scrollViewRef);
      return;
    }
    if (sustrato === 'otro' && !sustratoPersonalizado.trim()) {
      setErrorValidacion('Escriba el nombre del sustrato personalizado antes de guardar.');
      scrollToTop(scrollViewRef);
      return;
    }
    if (tipoAzucar === 'otro' && !azucarPersonalizado.trim()) {
      setErrorValidacion('Escriba el nombre del azúcar personalizado antes de guardar.');
      scrollToTop(scrollViewRef);
      return;
    }
    if (tempNum < 20 || tempNum > 52) {
      setErrorValidacion('La temperatura debe estar en el rango [20 – 52 °C].');
      scrollToTop(scrollViewRef);
      return;
    }
    if (volNum < 50 || volNum > 5000) {
      setErrorValidacion('El volumen debe estar en el rango [50 – 5000 mL].');
      scrollToTop(scrollViewRef);
      return;
    }
    const pctVal = (masaNum / volNum) * 100;
    if (masaNum < 0.25 || masaNum > 500 || pctVal < 0.5 || pctVal > 15.0) {
      setErrorValidacion(`El inóculo (${masaNum} g / ${pctVal.toFixed(1)}%) debe estar entre 0.5% y 15.0% del volumen.`);
      scrollToTop(scrollViewRef);
      return;
    }

    try {
      setGuardandoLote(true);
      setErrorValidacion(null);

      const sustratoFinal = (sustrato === 'otro' && sustratoPersonalizado.trim())
        ? sustratoPersonalizado.trim()
        : sustrato;

      let azucarFinal = tipoAzucar;
      if (tipoAzucar === 'mezcla_sacarosa_glucosa' || tipoAzucar === 'mezcla') {
        azucarFinal = `mezcla_${azucar1}_${azucar2}`;
      } else if (tipoAzucar === 'otro' && azucarPersonalizado.trim()) {
        azucarFinal = azucarPersonalizado.trim();
      }

      const nuevoEnsayo = await ensayosService.crearEnsayo({
        lote_id: loteNombre.trim(),
        investigador: user?.nombre || 'Investigador ULEAM',
        usuario_email: user?.email,
        usuario_id: user?.id,
        tipo_sustrato: sustratoFinal,
        tipo_azucar: azucarFinal,
        cantidad_azucar_g: Number.isNaN(azucarGNum) ? 0 : azucarGNum,
        temperatura_c: tempNum,
        masa_inoculo_g: masaNum,
        volumen_ml: volNum,
      });

      const trial = nuevoEnsayo?.trial || nuevoEnsayo?.data?.trial || nuevoEnsayo;
      const loteCod = trial?.lote_id || loteNombre.trim();

      const nuevoLoteObj = {
        id: trial?.id || nuevoEnsayo?.id,
        codigo: loteCod,
        loteId: loteCod,
        lote_id: loteCod,
        usuario_email: user?.email,
        tipoSustrato: sustratoFinal,
        tipo_sustrato: sustratoFinal,
        tipoAzucar: azucarFinal,
        tipo_azucar: azucarFinal,
        cantidad_azucar_g: Number.isNaN(azucarGNum) ? 0 : azucarGNum,
        masaInoculoG: masaNum,
        masa_inoculo_g: masaNum,
        temperaturaObjetivo: tempNum,
        temperatura_c: tempNum,
        volumenMl: volNum,
        volumen_ml: volNum,
        investigador: user?.nombre || 'Investigador ULEAM',
      };

      setErrorValidacion(null);
      setLoteCreadoExitoso(nuevoLoteObj);
      setLoteNombre('LOTE-SIM-' + Math.floor(100 + Math.random() * 900));
      scrollToTop(scrollViewRef);

      if (Platform.OS !== 'web') {
        Alert.alert(
          '¡Lote Creado Correctamente!',
          `El lote "${loteCod}" se guardó exitosamente bajo tu perfil.`,
          [
            {
              text: 'Ir a Monitoreo',
              onPress: () =>
                navigation.navigate('Monitoreo', {
                  ensayo: nuevoLoteObj,
                  loteId: nuevoLoteObj.loteId,
                  recienCreado: true,
                }),
            },
            {
              text: 'Ver en Archivados',
              onPress: () =>
                navigation.navigate('EnsayosArchivados', {
                  loteCreado: nuevoLoteObj.loteId,
                }),
            },
          ]
        );
      }
    } catch (err) {
      console.error('Error al guardar ensayo:', err);
      const erroresArr = err.response?.data?.errores;
      const detalle = Array.isArray(erroresArr) && erroresArr.length > 0 ? ` (${erroresArr.join(' · ')})` : '';
      const serverMsg = (err.response?.data?.message || err.message || 'No fue posible guardar el ensayo.') + detalle;
      setErrorValidacion(serverMsg);
      scrollToTop(scrollViewRef);
      if (Platform.OS !== 'web') {
        Alert.alert('Error al guardar lote', serverMsg);
      }
    } finally {
      setGuardandoLote(false);
    }
  };

  const pctNumDisplay = parseDecimalInput(porcentajeInoculo);
  const pctInoculo = Number.isNaN(pctNumDisplay) ? '0.0' : pctNumDisplay.toFixed(1);
  const masaNumDisplay = parseDecimalInput(masaInoculo);
  const masaCalculada = Number.isNaN(masaNumDisplay) ? '0.00' : masaNumDisplay.toFixed(2);
  const tempNumDisplay = parseDecimalInput(temperatura);
  const tempEsOptima = !Number.isNaN(tempNumDisplay) && tempNumDisplay >= 41 && tempNumDisplay <= 43;

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="Simulacion" />

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          {/* Encabezado Institucional con Navegación y Retorno */}
          <ScreenHeader
            title="Simulador Cinético Hill ('What-If')"
            subtitle="Ajusta variables en tiempo real y calcula la acidificación y viscosidad calibradas con datos del Dr. Stalin Santacruz."
            icon="⚡"
            navigation={navigation}
          />

          {/* Banner de Confirmación In-Page cuando el lote se crea exitosamente */}
          {loteCreadoExitoso && (
            <View style={styles.successBanner}>
              <View style={styles.successHeader}>
                <View style={styles.successBadge}>
                  <Text style={styles.successBadgeText}>✓ LOTE REGISTRADO</Text>
                </View>
                <Text style={styles.successTitle}>¡Lote Creado Correctamente!</Text>
                <Text style={styles.successText}>
                  El ensayo <Text style={styles.successBold}>{loteCreadoExitoso.loteId}</Text> ha sido guardado exitosamente bajo el perfil de <Text style={styles.successBold}>{loteCreadoExitoso.investigador}</Text>.
                </Text>
              </View>
              <View style={styles.successActionsRow}>
                <Pressable
                  style={styles.btnSuccessPrimary}
                  onPress={() =>
                    navigation.navigate('Monitoreo', {
                      ensayo: loteCreadoExitoso,
                      loteId: loteCreadoExitoso.loteId,
                    })
                  }
                >
                  <ScientificIcon name="pulse" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.btnSuccessPrimaryText}>🎯 Ir a Monitoreo en Vivo</Text>
                </Pressable>
                <Pressable
                  style={styles.btnSuccessSecondary}
                  onPress={() =>
                    navigation.navigate('EnsayosArchivados', {
                      loteCreado: loteCreadoExitoso.loteId,
                    })
                  }
                >
                  <ScientificIcon name="archive" size={14} color="#0369A1" style={{ marginRight: 6 }} />
                  <Text style={styles.btnSuccessSecondaryText}>📁 Ver Ensayos Archivados</Text>
                </Pressable>
                <Pressable
                  style={styles.btnSuccessTertiary}
                  onPress={() => {
                    setLoteCreadoExitoso(null);
                    setLoteNombre('LOTE-CHV-2026-' + Math.floor(100 + Math.random() * 900));
                  }}
                >
                  <ScientificIcon name="spark" size={14} color="#64748B" style={{ marginRight: 4 }} />
                  <Text style={styles.btnSuccessTertiaryText}>+ Crear Otro Lote</Text>
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.mainLayout}>
        {/* COLUMNA 1: FORMULARIO Y CONTROLES */}
        <View style={styles.controlsCol}>
          {/* Tarjeta de Código de Lote para Persistencia */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>1. Código del Lote Experimental</Text>
            <View style={styles.inputGroup}>
              <TextInput
                style={styles.textInput}
                value={loteNombre}
                onChangeText={setLoteNombre}
                placeholder="Ej. LOTE-CHV-2026-001"
              />
              <Text style={styles.inputHelper}>
                Guarda este escenario para monitoreo periódico y exportación.
              </Text>
            </View>
          </View>

          {/* Tarjeta de Sustrato y Carbohidrato */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>2. Matriz Láctea & Carbohidrato</Text>
            <Text style={styles.paramSubLabel}>Tipo de leche:</Text>
            <View style={styles.pillsRow}>
              {[
                ['vaca', 'Leche de vaca'],
                ['avena', 'Bebida de avena'],
                ['almendra', "Bebida de almendra (Nature's Heart)"],
                ['chocho', 'Bebida de chocho'],
                ['soya', 'Bebida de soya'],
                ['coco', 'Leche de coco'],
                ['otro', '+ Otro sustrato'],
              ].map(([tipo, label]) => (
                <Pressable
                  key={tipo}
                  style={[styles.pill, sustrato === tipo && styles.pillActive]}
                  onPress={() => cambiarSustrato(tipo)}
                >
                  <Text style={[styles.pillText, sustrato === tipo && styles.pillTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Campo para escribir el tipo de sustrato personalizado si eligió '+ Otro sustrato' */}
            {sustrato === 'otro' && (
              <View style={styles.customSubstrateBox}>
                <Text style={styles.customSubstrateLabel}>Escribe el tipo de sustrato personalizado:</Text>
                <TextInput
                  style={styles.customSubstrateInput}
                  value={sustratoPersonalizado}
                  onChangeText={(val) => {
                    setSustratoPersonalizado(val);
                    handleSimular({ nuevoSustrato: 'otro', nuevoSustratoPers: val });
                  }}
                  placeholder="Ej. Chocho, Quinua, Arroz, Amaranto, Alpiste..."
                  placeholderTextColor="#94A3B8"
                />
              </View>
            )}

            <Text style={[styles.paramSubLabel, { marginTop: 12 }]}>Fuente de azúcar añadida (libre selección):</Text>
            <View style={styles.pillsRow}>
              {[
                ['lactosa', 'LACTOSA'],
                ['sacarosa', 'SACAROSA'],
                ['glucosa', 'GLUCOSA'],
                ['fructosa', 'FRUCTOSA'],
                ['mezcla', 'MEZCLA DUAL'],
                ['otro', '+ OTRO (MANUAL)'],
              ].map(([az, label]) => {
                const esActivo = tipoAzucar === az || (az === 'mezcla' && tipoAzucar === 'mezcla_sacarosa_glucosa');
                return (
                  <Pressable
                    key={az}
                    style={[
                      styles.pill,
                      esActivo && styles.pillActive,
                    ]}
                    onPress={() => cambiarAzucar(az)}
                  >
                    <Text style={[styles.pillText, esActivo && styles.pillTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {sustrato !== 'vaca' && tipoAzucar === 'lactosa' && (
              <Text style={styles.bioNoteHint}>
                ℹ️ Nota: La matriz vegetal no contiene lactosa nativa; se modela como lactosa añadida manualmente.
              </Text>
            )}

            {/* Campo manual si eligió '+ Otro (Manual)' en azúcar */}
            {tipoAzucar === 'otro' && (
              <View style={styles.customSubstrateBox}>
                <Text style={styles.customSubstrateLabel}>Escribe el tipo de azúcar o carbohidrato manual:</Text>
                <TextInput
                  style={styles.customSubstrateInput}
                  value={azucarPersonalizado}
                  onChangeText={(val) => {
                    setAzucarPersonalizado(val);
                    handleSimular({ nuevoAzucar: 'otro', nuevoAzucarPers: val });
                  }}
                  placeholder="Ej. Panela, Miel de abeja, Maltodextrina, Dextrosa..."
                  placeholderTextColor="#94A3B8"
                />
              </View>
            )}

            {/* Cantidad Manual de Azúcar Añadida en Gramos (admite decimales como 2.1 g) */}
            <View style={styles.mixControlCard}>
              <View style={styles.stepperHeader}>
                <View style={styles.labelWithIcon}>
                  <ScientificIcon name="spark" size={13} color="#D97706" style={{ marginRight: 4 }} />
                  <Text style={styles.stepperLabel}>Cantidad de azúcar añadida (g) — Libre</Text>
                </View>
                <Text style={[styles.stepperBadge, { backgroundColor: '#FEF3C7', color: '#B45309' }]}>
                  {cantidadAzucarG || '0'} g
                </Text>
              </View>
              <View style={styles.stepperBox}>
                <Pressable style={styles.stepperBtn} onPress={() => ajustarCantidadAzucarG(-0.5)}>
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <TextInput
                  style={styles.stepperInput}
                  value={cantidadAzucarG}
                  onChangeText={onChangeCantidadAzucarTexto}
                  keyboardType="decimal-pad"
                  placeholder="Ej. 2.1"
                  placeholderTextColor="#94A3B8"
                />
                <Pressable style={styles.stepperBtn} onPress={() => ajustarCantidadAzucarG(0.5)}>
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>
              <View style={styles.ratiosRow}>
                {[0, 2.5, 5, 6, 10, 15].map((gVal) => (
                  <Pressable
                    key={`azg-${gVal}`}
                    style={[styles.ratioPill, parseDecimalInput(cantidadAzucarG) === gVal && styles.ratioPillActive]}
                    onPress={() => {
                      const s = String(gVal);
                      setCantidadAzucarG(s);
                      handleSimular({ nuevaCantAzucar: s });
                    }}
                  >
                    <Text style={[styles.ratioPillText, parseDecimalInput(cantidadAzucarG) === gVal && styles.ratioPillTextActive]}>
                      {gVal} g
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.stepperHint}>
                Puedes escribir cualquier valor en gramos (ej. 2.1, 4.5, 6) o dejar 0 g para azúcar basal.
              </Text>
            </View>

            {/* Controles para Mezcla Dual Manual de Azúcares */}
            {(tipoAzucar === 'mezcla' || tipoAzucar === 'mezcla_sacarosa_glucosa') && (
              <View style={styles.mixControlCard}>
                <Text style={styles.mixControlTitle}>⚙️ Configuración Manual de Mezcla Dual</Text>

                {/* Selección de Azúcar 1 */}
                <Text style={styles.mixParamLabel}>Primer tipo de azúcar ({azucar1.toUpperCase()}):</Text>
                <View style={styles.pillsRowWrap}>
                  {['sacarosa', 'glucosa', 'fructosa', 'lactosa'].map((az) => (
                    <Pressable
                      key={`az1-${az}`}
                      style={[styles.pillMini, azucar1 === az && styles.pillMiniActive]}
                      onPress={() => cambiarAzucar1(az)}
                    >
                      <Text style={[styles.pillMiniText, azucar1 === az && styles.pillMiniTextActive]}>
                        {az.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* Selección de Azúcar 2 */}
                <Text style={[styles.mixParamLabel, { marginTop: 8 }]}>Segundo tipo de azúcar ({azucar2.toUpperCase()}):</Text>
                <View style={styles.pillsRowWrap}>
                  {['glucosa', 'sacarosa', 'fructosa', 'lactosa'].map((az) => (
                    <Pressable
                      key={`az2-${az}`}
                      style={[styles.pillMini, azucar2 === az && styles.pillMiniActive]}
                      onPress={() => cambiarAzucar2(az)}
                    >
                      <Text style={[styles.pillMiniText, azucar2 === az && styles.pillMiniTextActive]}>
                        {az.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* Ajuste Manual de Porcentajes (con escritura directa decimal) */}
                <View style={styles.mixPercentageRow}>
                  <Text style={styles.mixParamLabel}>
                    Proporción: {porcentajeAzucar1}% {azucar1.toUpperCase()} / {Number((100 - porcentajeAzucar1).toFixed(1))}% {azucar2.toUpperCase()}
                  </Text>
                  
                  <View style={styles.mixStepperRow}>
                    <Pressable style={styles.mixStepperBtn} onPress={() => ajustarPorcentajeAzucar1(-5)}>
                      <Text style={styles.mixStepperBtnText}>- 5%</Text>
                    </Pressable>
                    <View style={styles.mixPercentBadge}>
                      <TextInput
                        style={styles.mixPercentInput}
                        value={porcentajeAzucar1Texto}
                        onChangeText={onChangePorcentajeAzucar1Texto}
                        keyboardType="decimal-pad"
                        placeholder="50"
                      />
                      <Text style={styles.mixPercentBadgeSub}>% {azucar1}</Text>
                    </View>
                    <Pressable style={styles.mixStepperBtn} onPress={() => ajustarPorcentajeAzucar1(5)}>
                      <Text style={styles.mixStepperBtnText}>+ 5%</Text>
                    </Pressable>
                  </View>
                </View>

                {/* Pastillas de Proporciones Rápidas */}
                <View style={styles.ratiosRow}>
                  {[25, 40, 50, 60, 75, 80].map((ratio) => (
                    <Pressable
                      key={ratio}
                      style={[styles.ratioPill, porcentajeAzucar1 === ratio && styles.ratioPillActive]}
                      onPress={() => setearPorcentajeAzucar1Directo(ratio)}
                    >
                      <Text style={[styles.ratioPillText, porcentajeAzucar1 === ratio && styles.ratioPillTextActive]}>
                        {ratio}% / {100 - ratio}%
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>

          {/* Escenarios Experimentales Preconfigurados */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>3. Escenarios del Laboratorio ULEAM</Text>
            <View style={styles.presetsCol}>
              <Pressable
                style={[
                  styles.presetBtn,
                  masaInoculo === '18.75' && temperatura === '42' && styles.presetBtnActive,
                ]}
                onPress={() => aplicarPresets(18.75, 42)}
              >
                <View style={styles.presetTitleRow}>
                  <ScientificIcon name="check" size={14} color="#059669" style={{ marginRight: 6 }} />
                  <Text style={styles.presetTitle}>42 °C / 7.5% Inóculo (Óptimo ULEAM)</Text>
                </View>
                <Text style={styles.presetSub}>Corte 4.25 h • Viscosidad alta 2639 mPa·s</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.presetBtn,
                  masaInoculo === '6.25' && temperatura === '42' && styles.presetBtnActive,
                ]}
                onPress={() => aplicarPresets(6.25, 42)}
              >
                <View style={styles.presetTitleRow}>
                  <ScientificIcon name="flask" size={14} color="#0284C7" style={{ marginRight: 6 }} />
                  <Text style={styles.presetTitle}>42 °C / 2.5% Inóculo (Acidificación Lenta)</Text>
                </View>
                <Text style={styles.presetSub}>Corte 6.75 h • Viscosidad 1454 mPa·s</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.presetBtn,
                  masaInoculo === '18.75' && temperatura === '40' && styles.presetBtnActive,
                ]}
                onPress={() => aplicarPresets(18.75, 40)}
              >
                <View style={styles.presetTitleRow}>
                  <ScientificIcon name="alert" size={14} color="#D97706" style={{ marginRight: 6 }} />
                  <Text style={styles.presetTitle}>40 °C / 7.5% Inóculo (Subóptimo)</Text>
                </View>
                <Text style={styles.presetSub}>Baja temperatura • Viscosidad 786.6 mPa·s</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.presetBtn,
                  masaInoculo === '18.75' && temperatura === '44' && styles.presetBtnActive,
                ]}
                onPress={() => aplicarPresets(18.75, 44)}
              >
                <View style={styles.presetTitleRow}>
                  <ScientificIcon name="thermometer" size={14} color="#DC2626" style={{ marginRight: 6 }} />
                  <Text style={styles.presetTitle}>44 °C / 7.5% Inóculo (Estrés Térmico)</Text>
                </View>
                <Text style={styles.presetSub}>Corte tardío 6.50 h • Desnaturalización</Text>
              </Pressable>
            </View>
          </View>

          {/* Steppers Interactivos (+/-) con Escritura Manual Decimal Libre */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>4. Ajuste Milimétrico y Manual de Parámetros</Text>

            <View style={styles.inputsGrid}>
              {/* Masa de Inóculo en Gramos (escritura libre 2.1, 6.25, 18.75...) */}
              <View style={styles.inputCol}>
                <View style={styles.stepperHeader}>
                  <View style={styles.labelWithIcon}>
                    <ScientificIcon name="flask" size={13} color="#0284C7" style={{ marginRight: 4 }} />
                    <Text style={styles.stepperLabel}>Inóculo ({unidadInoculo})</Text>
                  </View>
                  <Text style={styles.stepperBadge}>{pctInoculo}%</Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasaG(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={masaInoculo}
                    onChangeText={onChangeMasaInoculoTexto}
                    keyboardType="decimal-pad"
                    placeholder="Ej. 2.1"
                    placeholderTextColor="#94A3B8"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasaG(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.stepperHint}>
                  Equivale a {pctInoculo}% en {volumen || '250'} {unidadInoculo === 'g' ? 'g' : 'mL'}
                </Text>
              </View>

              {/* Inóculo Porcentual (%) también editable libremente */}
              <View style={styles.inputCol}>
                <View style={styles.stepperHeader}>
                  <View style={styles.labelWithIcon}>
                    <ScientificIcon name="spark" size={13} color="#0284C7" style={{ marginRight: 4 }} />
                    <Text style={styles.stepperLabel}>Inóculo (%)</Text>
                  </View>
                  <Text style={styles.stepperBadge}>{masaCalculada} {unidadInoculo}</Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasaPct(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={porcentajeInoculo}
                    onChangeText={onChangePorcentajeInoculoTexto}
                    keyboardType="decimal-pad"
                    placeholder="Ej. 2.1"
                    placeholderTextColor="#94A3B8"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarMasaPct(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <View style={styles.pillsRow}>
                  {[2.5, 5, 7.5].map((pct) => (
                    <Pressable key={pct} style={[styles.pill, parseDecimalInput(porcentajeInoculo) === pct && styles.pillActive]} onPress={() => actualizarPorcentaje(pct)}>
                      <Text style={[styles.pillText, parseDecimalInput(porcentajeInoculo) === pct && styles.pillTextActive]}>{pct}%</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <View style={[styles.inputsGrid, { marginTop: 12 }]}>
              {/* Temperatura */}
              <View style={styles.inputCol}>
                <View style={styles.stepperHeader}>
                  <View style={styles.labelWithIcon}>
                    <ScientificIcon name="thermometer" size={13} color="#D97706" style={{ marginRight: 4 }} />
                    <Text style={styles.stepperLabel}>Temperatura (°C)</Text>
                  </View>
                  <Text
                    style={[
                      styles.stepperBadge,
                      tempEsOptima
                        ? { backgroundColor: '#DCFCE7', color: '#15803D' }
                        : { backgroundColor: '#FEE2E2', color: '#991B1B' },
                    ]}
                  >
                    {tempEsOptima ? 'Óptima' : 'Alerta'}
                  </Text>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarTemp(-0.5)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={temperatura}
                    onChangeText={onChangeTemperaturaTexto}
                    keyboardType="decimal-pad"
                    placeholder="42.0"
                    placeholderTextColor="#94A3B8"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarTemp(0.5)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.stepperHint}>Óptimo: 41.0 °C – 43.0 °C</Text>
              </View>

              {/* Volumen / Masa de muestra */}
              <View style={styles.inputCol}>
                <View style={styles.stepperHeader}>
                  <View style={styles.labelWithIcon}>
                    <ScientificIcon name="archive" size={13} color="#0284C7" style={{ marginRight: 4 }} />
                    <Text style={styles.stepperLabel}>Volumen ({unidadInoculo === 'g' ? 'g' : 'mL'})</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {['g', 'mL'].map((unidad) => (
                      <Pressable key={unidad} style={[styles.unitChip, unidadInoculo === unidad && styles.unitChipActive]} onPress={() => setUnidadInoculo(unidad)}>
                        <Text style={[styles.unitChipText, unidadInoculo === unidad && styles.unitChipTextActive]}>{unidad}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View style={styles.stepperBox}>
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarVolumen(-50)}>
                    <Text style={styles.stepperBtnText}>−</Text>
                  </Pressable>
                  <TextInput
                    style={styles.stepperInput}
                    value={volumen}
                    onChangeText={onChangeVolumenTexto}
                    keyboardType="decimal-pad"
                    placeholder="250"
                    placeholderTextColor="#94A3B8"
                  />
                  <Pressable style={styles.stepperBtn} onPress={() => ajustarVolumen(50)}>
                    <Text style={styles.stepperBtnText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.stepperHint}>Estándar laboratorio: 250 {unidadInoculo === 'g' ? 'g' : 'mL'}</Text>
              </View>
            </View>

            {errorValidacion && (
              <View style={styles.errorBanner}>
                <ScientificIcon name="alert" size={14} color="#991B1B" style={{ marginRight: 6 }} />
                <Text style={styles.errorBannerText}>{errorValidacion}</Text>
              </View>
            )}

            {/* Botón Guardar Ensayo */}
            <Pressable
              style={[styles.btnGuardarEnsayo, guardandoLote && styles.btnDisabled]}
              onPress={handleCrearEnsayoDesdeSimulacion}
              disabled={guardandoLote}
            >
              {guardandoLote ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.btnRowFlex}>
                  <ScientificIcon name="flask" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.btnGuardarEnsayoText}>
                    Iniciar Lote y Guardar Ensayo
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* COLUMNA 2: RESULTADOS DE PREDICCIÓN CINÉTICA Y GRÁFICO */}
        <View style={styles.resultsCol}>
          {/* Alerta de Efecto Buffer en Almendra */}
          {resultado.efectoBuffer && (
            <View style={[styles.alertaCard, { backgroundColor: '#EFF6FF', borderColor: '#3B82F6', marginBottom: 12 }]}>
              <Text style={[styles.alertaTitulo, { color: '#1D4ED8' }]}>🛡️ EFECTO BUFFER QUÍMICO ACTIVO</Text>
              <Text style={[styles.alertaTexto, { color: '#1E40AF' }]}>
                {resultado.alertaBuffer || "Amortiguación química por sales de calcio en Nature's Heart: el pH se estabiliza en meseta entre 5.0 y 5.3 tras 6-7 horas."}
              </Text>
            </View>
          )}

          {/* Alerta de Desviación Térmica */}
          {resultado.fueraDeRangoTermico && (
            <View style={styles.alertaCard}>
              <Text style={styles.alertaTitulo}>⚠️ ALERTA: DESVIACIÓN TÉRMICA DETECTADA</Text>
              <Text style={styles.alertaTexto}>{resultado.alertaTermica}</Text>
            </View>
          )}

          {/* Tarjetas KPI de Resultados */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Tiempo hasta pH 4.50</Text>
              <Text style={styles.kpiVal}>{resultado.efectoBuffer ? 'Meseta pH 5.0-5.3' : `${resultado.tiempoEstimadoHoras} h`}</Text>
              <Text style={styles.kpiSub}>{resultado.efectoBuffer ? 'Amortiguado (CaCO3/Fosfato)' : `~${resultado.tiempoEstimadoCorteMinutos} minutos`}</Text>
            </View>

            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Viscosidad Final Estimada</Text>
              <Text
                style={[
                  styles.kpiVal,
                  resultado.viscosidadEstimadaMpaS >= 2000
                    ? { color: '#16A34A' }
                    : resultado.viscosidadEstimadaMpaS < 1000
                    ? { color: '#DC2626' }
                    : { color: '#0284C7' },
                ]}
              >
                {resultado.viscosidadEstimadaMpaS}
              </Text>
              <Text style={styles.kpiSub}>mPa·s (Rotor 4, 60 rpm)</Text>
            </View>
          </View>

          {/* Escala Reológica Estimada Visual (Firmeza del Gel) */}
          <RheologyMeter
            viscosidadMpaS={resultado.viscosidadEstimadaMpaS}
            targetMpaS={2639}
          />

          {/* Gráfico Cinético Continuo de Acidificación (Modelo Hill) */}
          <KineticCurveChart
            puntos={resultado.puntos}
            tiempoCorteMinutos={resultado.tiempoEstimadoCorteMinutos}
            titulo="Curva Cinética de Acidificación (Hill ULEAM)"
            subtitulo={
              resultado.efectoBuffer
                ? 'Efecto buffer activo: meseta estabilizada entre pH 5.0 y 5.3 tras 6-7 h'
                : `Caída continua de pH vs tiempo hasta corte en pH 4.50 (~${resultado.tiempoEstimadoHoras} h)`
            }
            defaultSuperponer={superponerOptimo}
          />

          {/* Tabla de Hitos Cinéticos Paso a Paso */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Hitos Cinéticos Paso a Paso</Text>
            <View style={styles.thRow}>
              <Text style={styles.th}>Tiempo</Text>
              <Text style={styles.th}>pH Est.</Text>
              <Text style={styles.th}>°Brix</Text>
              <Text style={styles.th}>Estado</Text>
            </View>
            {resultado.puntos.map((pt, idx) => (
              <View key={idx} style={styles.trRow}>
                <Text style={styles.td}>{pt.horas} h ({pt.minutos} min)</Text>
                <Text
                  style={[
                    styles.td,
                    styles.tdPh,
                    pt.ph <= 4.52 && { color: '#DC2626', fontWeight: '800' },
                  ]}
                >
                  {pt.ph.toFixed(2)}
                </Text>
                <Text style={styles.td}>{pt.brix}°Bx</Text>
                <Text
                  style={[
                    styles.td,
                    { fontSize: 11 },
                    pt.ph <= 4.52 ? { color: '#16A34A', fontWeight: '700' } : { color: '#64748B' },
                  ]}
                >
                  {pt.estado}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>

    {/* Footer estirado de izquierda a derecha al 100% */}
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
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textMuted,
    marginTop: 2,
    lineHeight: 18,
  },
  mainLayout: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
    alignItems: 'flex-start',
  },
  controlsCol: {
    flex: 1,
    minWidth: 340,
    gap: theme.spacing.md,
  },
  resultsCol: {
    flex: 1.3,
    minWidth: 420,
    gap: theme.spacing.md,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    ...theme.shadows.card,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  paramSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 4,
  },
  inputGroup: {
    marginTop: 2,
  },
  textInput: {
    height: 42,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    fontSize: 13,
    color: theme.colors.text,
    backgroundColor: '#FAFAFA',
  },
  inputHelper: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 4,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  pillActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  customSubstrateBox: {
    marginTop: 8,
    backgroundColor: '#F0F9FF',
    borderWidth: 1.2,
    borderColor: '#BAE6FD',
    borderRadius: theme.radii.md,
    padding: 10,
  },
  customSubstrateLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0369A1',
    marginBottom: 4,
  },
  customSubstrateInput: {
    height: 38,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#7DD3FC',
    borderRadius: theme.radii.sm,
    paddingHorizontal: 10,
    fontSize: 13,
    color: '#0F172A',
  },
  mixControlCard: {
    marginTop: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: theme.radii.md,
    padding: 12,
  },
  mixControlTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  mixParamLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  pillsRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  pillMini: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  pillMiniActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  pillMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  pillMiniTextActive: {
    color: '#FFFFFF',
  },
  mixPercentageRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  mixStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  mixStepperBtn: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: theme.radii.sm,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  mixStepperBtnText: {
    color: '#0369A1',
    fontWeight: '800',
    fontSize: 12,
  },
  mixPercentBadge: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#0284C7',
    borderRadius: theme.radii.sm,
    paddingVertical: 4,
    alignItems: 'center',
  },
  mixPercentBadgeText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0284C7',
  },
  mixPercentBadgeSub: {
    fontSize: 9.5,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  ratiosRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  ratioPill: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  ratioPillActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  ratioPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  ratioPillTextActive: {
    color: '#FFFFFF',
  },
  presetsCol: {
    gap: 6,
  },
  presetBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: theme.radii.sm,
    padding: 8,
  },
  presetBtnActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  presetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  presetTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  presetSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
    paddingLeft: 20,
  },
  labelWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnRowFlex: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  inputCol: {
    flex: 1,
  },
  stepperHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  stepperLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  stepperBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284C7',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    overflow: 'hidden',
    height: 40,
  },
  stepperBtn: {
    width: 36,
    height: 40,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#334155',
  },
  stepperInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  stepperHint: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: 8,
    marginTop: 10,
  },
  errorBannerText: {
    color: '#991B1B',
    fontSize: 11.5,
    fontWeight: '600',
  },
  btnGuardarEnsayo: {
    backgroundColor: '#0284C7',
    borderRadius: theme.radii.md,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 14,
    ...theme.shadows.card,
  },
  btnGuardarEnsayoText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  alertaCard: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  alertaTitulo: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B45309',
    marginBottom: 2,
  },
  alertaTexto: {
    fontSize: 11.5,
    color: '#92400E',
    lineHeight: 16,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  kpiLabel: {
    fontSize: 11,
    color: theme.colors.textMuted,
    fontWeight: '700',
    textAlign: 'center',
  },
  kpiVal: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0284C7',
    marginVertical: 4,
  },
  kpiSub: {
    fontSize: 10.5,
    color: '#64748B',
  },
  diagnosticoCard: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  diagnosticoTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E40AF',
    marginBottom: 2,
  },
  diagnosticoText: {
    fontSize: 12,
    color: '#1E3A8A',
    lineHeight: 17,
  },
  reglaText: {
    fontSize: 10.5,
    color: '#3B82F6',
    marginTop: 6,
    fontStyle: 'italic',
  },
  chartVisualizerCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    ...theme.shadows.card,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 8,
  },
  chartSubtitle: {
    fontSize: 11,
    color: theme.colors.textMuted,
  },
  superponerToggle: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  superponerToggleActive: {
    backgroundColor: '#E0F2FE',
  },
  superponerToggleText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  superponerToggleTextActive: {
    color: '#0284C7',
  },
  kineticBarsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 150,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  kineticBarCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barPhText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  barTrack: {
    width: 14,
    height: 100,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  barNormal: {
    backgroundColor: '#0284C7',
  },
  barCorte: {
    backgroundColor: '#DC2626',
  },
  barTimeText: {
    fontSize: 9.5,
    color: '#64748B',
    marginTop: 4,
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10.5,
    color: '#64748B',
  },
  thRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
    marginBottom: 6,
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
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
    paddingVertical: 6,
  },
  td: {
    flex: 1,
    fontSize: 11.5,
    color: '#334155',
    textAlign: 'center',
  },
  tdPh: {
    fontWeight: '700',
    color: '#0284C7',
  },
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
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 6,
  },
  successBadgeText: {
    color: '#15803D',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#166534',
    marginBottom: 4,
  },
  successText: {
    fontSize: 12.5,
    color: '#14532D',
    lineHeight: 18,
  },
  successBold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  successActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  btnSuccessPrimary: {
    backgroundColor: '#059669',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  btnSuccessPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  btnSuccessSecondary: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  btnSuccessSecondaryText: {
    color: '#0369A1',
    fontWeight: '700',
    fontSize: 12,
  },
  btnSuccessTertiary: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  btnSuccessTertiaryText: {
    color: '#64748B',
    fontWeight: '700',
    fontSize: 11.5,
  },
  bioNoteHint: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
    marginTop: 6,
    lineHeight: 15,
  },
  mixPercentInput: {
    width: 62,
    borderWidth: 1,
    borderColor: '#7DD3FC',
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 13,
    fontWeight: '800',
    color: '#0369A1',
    textAlign: 'center',
  },
  unitChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  unitChipActive: {
    borderColor: '#0284C7',
    backgroundColor: '#E0F2FE',
  },
  unitChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  unitChipTextActive: {
    color: '#0369A1',
  },
});
