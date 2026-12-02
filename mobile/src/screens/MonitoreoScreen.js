import React, { useState, useEffect, useContext, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import KineticCurveChart from '../components/common/KineticCurveChart';
import RheologyMeter from '../components/common/RheologyMeter';
import ensayosService from '../services/ensayosService';
import ScientificIcon from '../components/common/ScientificIcons';
import theme from '../styles/theme';

export default function MonitoreoScreen({ route, navigation }) {
  const { user } = useContext(AuthContext);

  // Datos iniciales de ensayo por parámetros o predeterminado
  const paramEnsayo = route?.params?.ensayo || {};
  const loteIdInicial = paramEnsayo.codigo || paramEnsayo.loteId || paramEnsayo.lote_id || null;

  const [loteId, setLoteId] = useState(loteIdInicial || 'LOTE-CHV-001');
  const [lotesUsuario, setLotesUsuario] = useState([]);
  const [sinLotesPropios, setSinLotesPropios] = useState(false);
  const [ensayoInfo, setEnsayoInfo] = useState({
    lote_id: loteIdInicial || 'LOTE-CHV-001',
    investigador: paramEnsayo.investigador || user?.nombre || 'Investigador ULEAM',
    usuario_email: paramEnsayo.usuario_email || paramEnsayo.usuarioEmail || null,
    es_referencia_cientifica: Boolean(paramEnsayo.es_referencia_cientifica),
    tipo_sustrato: paramEnsayo.tipoSustrato || paramEnsayo.tipo_sustrato || 'vaca',
    tipo_azucar: paramEnsayo.tipoAzucar || paramEnsayo.tipo_azucar || 'lactosa',
    temperatura_c: paramEnsayo.temperaturaObjetivo || paramEnsayo.temperatura_c || 42.0,
    masa_inoculo_g: paramEnsayo.masaInoculoG || paramEnsayo.masa_inoculo_g || 18.75,
    volumen_ml: paramEnsayo.volumenMl || paramEnsayo.volumen_ml || 250,
    estado: paramEnsayo.estado || 'EN_CURSO',
    hora_inicio: '08:10',
  });

  const sanitizeDecimal = (txt) => {
    const cleaned = String(txt || '').replace(',', '.').replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  };
  const parseDecimal = (txt) => parseFloat(String(txt ?? '').replace(',', '.'));

  const [lecturas, setLecturas] = useState(
    Array.isArray(paramEnsayo.lecturas)
      ? paramEnsayo.lecturas
      : []
  );

  const [cargandoLote, setCargandoLote] = useState(false);
  const [guardandoLectura, setGuardandoLectura] = useState(false);

  // Inputs para nueva lectura periódica
  const [minutosInput, setMinutosInput] = useState('240');
  const [phInput, setPhInput] = useState('4.58');
  const [tempInput, setTempInput] = useState('42.0');
  const [brixInput, setBrixInput] = useState('6.0');

  // Asistente temporal por hora de reloj o minutos para bromatólogos
  const [horaMedicionInput, setHoraMedicionInput] = useState('');
  const [calcFeedback, setCalcFeedback] = useState(null);

  // Input para viscosidad final
  const [viscosidadFinalInput, setViscosidadFinalInput] = useState('2639');
  const [ensayoFinalizado, setEnsayoFinalizado] = useState(false);

  // Recalibración IA en vuelo
  const [estimacion, setEstimacion] = useState({
    tiempoCorteHoras: 4.25,
    tiempoCorteMinutos: 255,
    diferenciaMinutos: 0,
    ritmo: 1.0,
    confianza: 'Alta (± 10 min)',
    diagnostico: 'Acidificación a ritmo nominal estándar de laboratorio.',
  });

  // Carga reactiva de los lotes pertenecientes al usuario para el selector rápido
  const cargarLotesDeUsuario = useCallback(async () => {
    try {
      const trials = await ensayosService.getEnsayos({
        usuarioEmail: user?.email,
        misEnsayos: true,
      });
      const lista = Array.isArray(trials) ? trials : [];
      setLotesUsuario(lista);

      const incoming = route?.params?.ensayo?.codigo || route?.params?.ensayo?.loteId || route?.params?.ensayo?.lote_id || route?.params?.loteId;

      if (incoming) {
        setSinLotesPropios(false);
        handleCambiarLote(incoming);
      } else if (lista.length > 0) {
        setSinLotesPropios(false);
        // Si el lote actual es el de ejemplo por defecto o no está en los lotes del usuario, seleccionar el más reciente del usuario
        const existeActual = lista.some((l) => l.lote_id === loteId);
        if (!existeActual) {
          handleCambiarLote(lista[0].lote_id);
        }
      } else {
        // El usuario no tiene ningún lote propio creado
        setSinLotesPropios(true);
      }
    } catch (e) {
      console.warn('[Monitoreo] No se pudieron precargar lotes del usuario:', e.message);
    }
  }, [user, route?.params, loteId]);

  useEffect(() => {
    cargarLotesDeUsuario();
  }, [user]);

  // Refrescar al recibir foco de navegación
  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('focus', () => {
      cargarLotesDeUsuario();
      const incoming = route?.params?.ensayo?.codigo || route?.params?.ensayo?.loteId || route?.params?.ensayo?.lote_id || route?.params?.loteId;
      if (incoming && incoming !== loteId) {
        handleCambiarLote(incoming);
      }
    });
    return unsubscribe;
  }, [navigation, cargarLotesDeUsuario, route?.params, loteId]);

  // Escuchar navegación reactiva directa con parámetros
  useEffect(() => {
    const incoming = route?.params?.ensayo?.codigo || route?.params?.ensayo?.loteId || route?.params?.ensayo?.lote_id || route?.params?.loteId;
    if (incoming && incoming !== loteId) {
      handleCambiarLote(incoming);
    }
  }, [route?.params]);

  // Cambio interactivo de lote activo desde la interfaz
  const handleCambiarLote = async (nuevoLoteId) => {
    setLoteId(nuevoLoteId);
    setCargandoLote(true);
    setCalcFeedback(null);
    try {
      const data = await ensayosService.getEnsayoPorLoteId(nuevoLoteId);
      if (data) {
        setEnsayoInfo({
          lote_id: data.lote_id || nuevoLoteId,
          investigador: data.investigador || user?.nombre || 'Investigador ULEAM',
          usuario_email: data.usuario_email || data.usuarioEmail || null,
          es_referencia_cientifica: Boolean(data.es_referencia_cientifica),
          tipo_sustrato: data.tipo_sustrato || 'vaca',
          tipo_azucar: data.tipo_azucar || 'lactosa',
          temperatura_c: Number(data.temperatura_c || 42.0),
          masa_inoculo_g: Number(data.masa_inoculo_g || 18.75),
          volumen_ml: Number(data.volumen_ml || 250),
          estado: data.estado || 'EN_CURSO',
          creado_en: data.creado_en,
          hora_inicio: data.hora_inicio || (data.creado_en ? new Date(data.creado_en).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '08:10'),
        });
        const estNorm = String(data.estado || '').toLowerCase();
        setEnsayoFinalizado(estNorm === 'finalizado' || estNorm === 'completado');
        if (data.viscosidad_final !== null && data.viscosidad_final !== undefined) {
          setViscosidadFinalInput(String(data.viscosidad_final));
        }
        const lecs = Array.isArray(data.lecturas) ? data.lecturas : [];
        setLecturas(lecs);
        if (lecs.length > 0) {
          sugerirProximaLectura(lecs);
        } else {
          setMinutosInput('0');
          setPhInput(data.tipo_sustrato === 'avena' ? '7.40' : '6.68');
        }
      }
    } catch (err) {
      console.warn('[Monitoreo] Error al cambiar lote:', err.message);
    } finally {
      setCargandoLote(false);
    }
  };

  // Carga reactiva del lote desde la base de datos
  const cargarDatosLote = useCallback(async () => {
    try {
      setCargandoLote(true);
      const data = await ensayosService.getEnsayoPorLoteId(loteId);
      if (data) {
        setEnsayoInfo({
          lote_id: data.lote_id || loteId,
          investigador: data.investigador || ensayoInfo.investigador,
          usuario_email: data.usuario_email || data.usuarioEmail || ensayoInfo.usuario_email || null,
          es_referencia_cientifica: Boolean(data.es_referencia_cientifica),
          tipo_sustrato: data.tipo_sustrato || ensayoInfo.tipo_sustrato,
          tipo_azucar: data.tipo_azucar || ensayoInfo.tipo_azucar,
          temperatura_c: Number(data.temperatura_c || 42.0),
          masa_inoculo_g: Number(data.masa_inoculo_g || 18.75),
          volumen_ml: Number(data.volumen_ml || 250),
          estado: data.estado || ensayoInfo.estado || 'EN_CURSO',
          creado_en: data.creado_en || ensayoInfo.creado_en,
          hora_inicio: data.hora_inicio || ensayoInfo.hora_inicio || '08:10',
        });
        const estNorm = String(data.estado || '').toLowerCase();
        setEnsayoFinalizado(estNorm === 'finalizado' || estNorm === 'completado');
        if (data.viscosidad_final !== null && data.viscosidad_final !== undefined) {
          setViscosidadFinalInput(String(data.viscosidad_final));
        }

        const lecs = Array.isArray(data.lecturas) ? data.lecturas : [];
        setLecturas(lecs);
        if (lecs.length > 0) {
          sugerirProximaLectura(lecs);
        } else {
          setMinutosInput('0');
          setPhInput(data.tipo_sustrato === 'avena' ? '7.40' : '6.68');
        }
      }
    } catch (err) {
      console.warn('[Monitoreo] Usando datos locales de ensayo:', err.message);
    } finally {
      setCargandoLote(false);
    }
  }, [loteId]);

  useEffect(() => {
    cargarDatosLote();
  }, [cargarDatosLote]);

  // Recalibración dinámica en vuelo basada en las lecturas
  useEffect(() => {
    recalcularCineticas(lecturas);
  }, [lecturas]);

  // Helper para bromatólogos: usar hora actual o calcular minutos desde hora de inicio
  const aplicarHoraActual = () => {
    const ahora = new Date();
    const hh = String(ahora.getHours()).padStart(2, '0');
    const mm = String(ahora.getMinutes()).padStart(2, '0');
    const horaActualStr = `${hh}:${mm}`;
    setHoraMedicionInput(horaActualStr);

    let minutosCalc = 0;
    if (ensayoInfo.creado_en) {
      const diffMs = ahora.getTime() - new Date(ensayoInfo.creado_en).getTime();
      minutosCalc = Math.max(0, Math.round(diffMs / 60000));
    } else {
      const horaBaseStr = ensayoInfo.hora_inicio || '08:10';
      const [hB, mB] = horaBaseStr.split(':').map(Number);
      const minutosBase = (hB || 8) * 60 + (mB || 10);
      const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
      minutosCalc = Math.max(0, minutosAhora - minutosBase);
    }

    setMinutosInput(String(minutosCalc));
    setCalcFeedback(`🕒 Hora fijada a las ${horaActualStr} (${minutosCalc} min transcurridos desde inicio)`);
  };

  const calcularMinutosDesdeHora = (horaTexto) => {
    setHoraMedicionInput(horaTexto);
    const partes = horaTexto.split(':');
    if (partes.length === 2) {
      const h = parseInt(partes[0], 10);
      const m = parseInt(partes[1], 10);
      if (!isNaN(h) && !isNaN(m) && h >= 0 && h < 24 && m >= 0 && m < 60) {
        const horaBaseStr = ensayoInfo.hora_inicio || '08:10';
        const [hB, mB] = horaBaseStr.split(':').map(Number);
        const minutosBase = (hB || 8) * 60 + (mB || 10);
        const minutosIngresados = h * 60 + m;
        const diff = Math.max(0, minutosIngresados - minutosBase);
        setMinutosInput(String(diff));
        setCalcFeedback(`⏱️ ${diff} min calculados desde las ${horaBaseStr}`);
      }
    }
  };

  // Generador dinámico de la trayectoria cinética proyectada (Modelo Hill)
  // Garantiza que la curva pase exactamente por los puntos reales observados y no se desplome
  const calcularPuntosCurva = () => {
    const corteMin = estimacion.tiempoCorteMinutos || 255;
    const sustrato = ensayoInfo.tipo_sustrato || 'vaca';
    const tempRef = ensayoInfo.temperatura_c ?? 42.0;

    if (!lecturas || lecturas.length === 0) {
      const ph0 = sustrato === 'avena' ? 7.40 : 6.68;
      return [
        { minutos: 0, ph: ph0, temperatura: tempRef, brix: 10.5 },
        { minutos: Math.round(corteMin * 0.25), ph: Number((ph0 - (ph0 - 4.5) * 0.22).toFixed(2)), temperatura: tempRef, brix: 9.6 },
        { minutos: Math.round(corteMin * 0.50), ph: Number((ph0 - (ph0 - 4.5) * 0.55).toFixed(2)), temperatura: tempRef, brix: 8.3 },
        { minutos: Math.round(corteMin * 0.75), ph: Number((ph0 - (ph0 - 4.5) * 0.85).toFixed(2)), temperatura: tempRef, brix: 6.9 },
        { minutos: corteMin, ph: 4.50, temperatura: tempRef, brix: 5.7 },
      ];
    }

    if (lecturas.length === 1) {
      const p0 = Number(lecturas[0].ph);
      const m0 = Number(lecturas[0].tiempo_minutos ?? lecturas[0].minutos ?? 0);
      const t0 = lecturas[0].temperatura ?? tempRef;
      const b0 = lecturas[0].indice_refraccion ?? 10.5;
      return [
        { minutos: m0, ph: p0, temperatura: t0, brix: b0 },
        { minutos: Math.round(m0 + (corteMin - m0) * 0.3), ph: Number((p0 - (p0 - 4.5) * 0.25).toFixed(2)), temperatura: tempRef, brix: Number(Math.max(5.7, b0 - 1.1).toFixed(1)) },
        { minutos: Math.round(m0 + (corteMin - m0) * 0.6), ph: Number((p0 - (p0 - 4.5) * 0.65).toFixed(2)), temperatura: tempRef, brix: Number(Math.max(5.7, b0 - 2.6).toFixed(1)) },
        { minutos: corteMin, ph: 4.50, temperatura: tempRef, brix: 5.7 },
      ];
    }

    // Ordenar cronológicamente todas las lecturas de matraz
    const ordenadas = [...lecturas]
      .map((l) => ({
        minutos: Number(l.tiempo_minutos ?? l.minutos ?? 0),
        ph: Number(l.ph),
        temperatura: l.temperatura ?? tempRef,
        brix: l.indice_refraccion ?? null,
      }))
      .sort((a, b) => a.minutos - b.minutos);

    const ult = ordenadas[ordenadas.length - 1];

    // Si la fermentación ya llegó a corte pH 4.50
    if (ult.ph <= 4.50) {
      return ordenadas;
    }

    // Proyección armónica hacia corte pH 4.50 desde la última lectura real
    const puntos = [...ordenadas];
    const tiempoRestante = Math.max(10, corteMin - ult.minutos);
    const deltaPhRestante = ult.ph - 4.50;

    if (tiempoRestante > 30 && deltaPhRestante > 0.1) {
      const midMin = Math.round(ult.minutos + tiempoRestante * 0.5);
      const midPh = Number((ult.ph - deltaPhRestante * 0.52).toFixed(2));
      puntos.push({ minutos: midMin, ph: midPh, temperatura: tempRef, brix: 6.8 });
    }

    puntos.push({
      minutos: Math.max(ult.minutos + 15, corteMin),
      ph: 4.50,
      temperatura: tempRef,
      brix: 5.7,
    });

    return puntos;
  };

  const sugerirProximaLectura = (lista) => {
    if (!lista || lista.length === 0) return;
    const ult = lista[lista.length - 1];
    const ultMin = ult.tiempo_minutos ?? ult.minutos ?? 0;
    const proxMin = Math.min(600, ultMin + (ultMin < 180 ? 60 : 30));
    setMinutosInput(String(proxMin));
    const ultPh = ult.ph ?? 6.5;
    const phSugerido = Math.max(4.0, Number((ultPh - 0.28).toFixed(2)));
    setPhInput(String(phSugerido));
  };

  const recalcularCineticas = (lista) => {
    const nominales = {
      vaca: 255,
      avena: 360,
      almendra: 360,
      soya: 300,
      chocho: 300,
      coco: 330,
    };
    const nominal = nominales[ensayoInfo.tipo_sustrato] || 255;

    if (!lista || lista.length < 2) {
      setEstimacion({
        tiempoCorteHoras: parseFloat((nominal / 60).toFixed(2)),
        tiempoCorteMinutos: nominal,
        diferenciaMinutos: 0,
        ritmo: 1.0,
        confianza: 'Estimación Teórica (± 30 min)',
        diagnostico: 'A la espera de lecturas a 60 y 120 min para calibrar en vuelo.',
      });
      return;
    }

    const t0 = lista[0];
    const tk = lista[lista.length - 1];
    const t0Min = t0.tiempo_minutos ?? t0.minutos ?? 0;
    const tkMin = tk.tiempo_minutos ?? tk.minutos ?? 0;

    if (tk.ph <= 4.50) {
      setEstimacion({
        tiempoCorteHoras: parseFloat((tkMin / 60).toFixed(2)),
        tiempoCorteMinutos: tkMin,
        diferenciaMinutos: tkMin - nominal,
        ritmo: 1.0,
        confianza: 'Corte Alcanzado (100%)',
        diagnostico: '🛑 ¡Punto de corte crítico pH 4.50 alcanzado! Suspender incubación y medir viscosidad.',
      });
      return;
    }

    const deltaT = tkMin - t0Min;
    const deltaPh = t0.ph - tk.ph;
    const tasa = deltaT > 0 && deltaPh > 0 ? deltaPh / deltaT : 0.0068;
    const phRestante = Math.max(0, tk.ph - 4.50);
    const minRestantes = Math.max(1, Math.round(phRestante / (tasa || 0.0068)));
    const corteEstimado = tkMin + minRestantes;
    const dif = corteEstimado - nominal;
    const tasaNominal = (t0.ph - 4.50) / nominal;
    const ritmo = parseFloat(((deltaPh / (deltaT || 1)) / (tasaNominal || 0.0068)).toFixed(2));

    let confianza = 'Baja (± 25 min)';
    if (lista.length >= 4 || tkMin >= 180) confianza = 'Muy Alta (± 5 min)';
    else if (lista.length >= 3 || tkMin >= 120) confianza = 'Alta (± 10 min)';
    else if (lista.length >= 2) confianza = 'Media (± 18 min)';

    let diagnostico = 'Acidificación a ritmo estándar nominal de laboratorio.';
    if (dif < -5) diagnostico = `⚡ Acidificación acelerada (${Math.abs(dif)} min antes). Vigilar baño maría.`;
    else if (dif > 5) diagnostico = `❄️ Acidificación ralentizada (+${dif} min de retraso). Verificar temperatura.`;

    setEstimacion({
      tiempoCorteHoras: parseFloat((corteEstimado / 60).toFixed(2)),
      tiempoCorteMinutos: corteEstimado,
      diferenciaMinutos: dif,
      ritmo: ritmo > 0 ? ritmo : 1.0,
      confianza,
      diagnostico,
    });
  };

  const userEmailNorm = String(user?.email || '').trim().toLowerCase();
  const ownerEmailNorm = String(ensayoInfo.usuario_email || '').trim().toLowerCase();
  const esReferenciaUleam =
    sinLotesPropios ||
    Boolean(ensayoInfo.es_referencia_cientifica) ||
    String(loteId || '').startsWith('LOTE-CHV-00');
  const esOtroInvestigador =
    !!ownerEmailNorm &&
    ownerEmailNorm !== 'laboratorio@uleam.edu.ec' &&
    (!userEmailNorm || ownerEmailNorm !== userEmailNorm);
  const esSoloLectura = esReferenciaUleam || esOtroInvestigador;

  const mostrarAvisoSoloLectura = (msg) => {
    const texto = msg || 'Este lote pertenece a otro investigador y está protegido en modo solo lectura.';
    if (Platform.OS === 'web') {
      window.alert(texto);
    } else {
      Alert.alert('Solo Lectura', texto);
    }
  };

  const handleAgregarLectura = async () => {
    if (esSoloLectura) {
      mostrarAvisoSoloLectura('No puedes modificar o agregar lecturas en un lote que pertenece a otro usuario.');
      return;
    }

    const min = parseDecimal(minutosInput);
    const ph = parseDecimal(phInput);
    const tempParsed = parseDecimal(tempInput);
    const temp = Number.isFinite(tempParsed) ? tempParsed : ensayoInfo.temperatura_c;
    const brixParsed = brixInput ? parseDecimal(brixInput) : NaN;
    const brix = Number.isFinite(brixParsed) ? brixParsed : null;

    if (isNaN(min) || min < 0) {
      Alert.alert('Minutos inválidos', 'Por favor ingrese un tiempo en minutos válido (>= 0).');
      return;
    }
    if (isNaN(ph) || ph < 3.8 || ph > 7.8) {
      Alert.alert('pH fuera de rango', 'El pH medido debe encontrarse dentro del rango biológico [3.80 – 7.80].');
      return;
    }

    try {
      setGuardandoLectura(true);
      const nuevaLectura = {
        minutos: min,
        tiempo_minutos: min,
        ph,
        temperatura: temp,
        indice_refraccion: brix,
      };

      await ensayosService.agregarLectura(loteId, nuevaLectura);

      const copia = [...lecturas];
      const idxExist = copia.findIndex((l) => (l.tiempo_minutos ?? l.minutos) === min);
      if (idxExist >= 0) {
        copia[idxExist] = nuevaLectura;
      } else {
        copia.push(nuevaLectura);
      }
      copia.sort((a, b) => (a.tiempo_minutos ?? a.minutos) - (b.tiempo_minutos ?? b.minutos));
      setLecturas(copia);
      sugerirProximaLectura(copia);

      if (ph <= 4.50) {
        Alert.alert(
          '🛑 ¡pH DE CORTE 4.50 ALCANZADO!',
          'Se ha cumplido el punto crítico fijado por el Dr. Stalin Santacruz. Suspenda la incubación y registre la viscosidad final obligatoria.'
        );
      }
    } catch (err) {
      console.error('Error al agregar lectura:', err);
      const msg = err?.response?.data?.message || err.message || 'No fue posible guardar la lectura.';
      mostrarAvisoSoloLectura(msg);
    } finally {
      setGuardandoLectura(false);
    }
  };

  const handleEliminarLectura = async (minuto) => {
    if (esSoloLectura) {
      mostrarAvisoSoloLectura('No puedes eliminar lecturas de un lote de otro investigador.');
      return;
    }
    try {
      await ensayosService.eliminarLectura(loteId, minuto);
      const filtradas = lecturas.filter((l) => (l.tiempo_minutos ?? l.minutos) !== minuto);
      setLecturas(filtradas);
    } catch (err) {
      console.error('Error al eliminar lectura:', err);
      const msg = err?.response?.data?.message || err.message || 'No fue posible eliminar la lectura.';
      mostrarAvisoSoloLectura(msg);
    }
  };

  const handleFinalizarEnsayo = async () => {
    if (esSoloLectura) {
      mostrarAvisoSoloLectura('Solo el propietario del lote puede concluir este ensayo.');
      return;
    }
    const visc = parseDecimal(viscosidadFinalInput);
    try {
      await ensayosService.finalizarEnsayo(loteId, Number.isFinite(visc) && visc > 0 ? visc : null);
      setEnsayoFinalizado(true);
      Alert.alert(
        '✅ Ensayo Concluido',
        `Fermentación culminada exitosamente.${Number.isFinite(visc) && visc > 0 ? ` Viscosidad final registrada: ${visc} mPa·s (rotor 4, 60 rpm).` : ' La viscosidad queda pendiente de medición final.'}`,
        [
          {
            text: 'Ver en Ensayos Archivados',
            onPress: () => navigation.navigate('EnsayosArchivados'),
          },
        ]
      );
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'No fue posible finalizar el ensayo.';
      mostrarAvisoSoloLectura(msg);
    }
  };

  const handleExportar = async (formato) => {
    try {
      if (formato === 'pdf') {
        const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, 'pdf');
        if (Platform.OS === 'web') {
          window.open(urlDescarga, '_blank');
        } else {
          try {
            await Linking.openURL(urlDescarga);
          } catch (e) {
            Alert.alert('Descarga PDF', `Iniciando descarga de reporte para ${loteId}`);
          }
        }
        return;
      }

      const data = await ensayosService.exportarEnsayo(loteId, formato);
      if (Platform.OS === 'web') {
        const mime = formato === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json';
        const content = formato === 'csv' ? data : JSON.stringify(data, null, 2);
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${loteId}_${formato}.${formato}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, formato);
        try {
          await Linking.openURL(urlDescarga);
        } catch (e) {
          Alert.alert(`Exportación ${formato.toUpperCase()}`, `Datos de ${loteId} preparados exitosamente.`);
        }
      }
    } catch (err) {
      Alert.alert('Error de exportación', 'No se pudo exportar el ensayo: ' + (err.message || ''));
    }
  };

  // Última lectura
  const ult = lecturas.length > 0 ? lecturas[lecturas.length - 1] : null;
  const phActual = ult ? ult.ph : 6.5;
  const tempActual = ult ? ult.temperatura : ensayoInfo.temperatura_c;
  const phCorteAlcanzado = phActual <= 4.5;
  const fueraDeRangoTermico = tempActual < 41.0 || tempActual > 43.0;

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="Monitoreo" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          {/* Encabezado Institucional con Retorno */}
          <ScreenHeader
            title={`Monitoreo de pH y Temperatura: ${ensayoInfo.lote_id}`}
            subtitle="Registro periódico de lecturas con recálculo cinético dinámico en tiempo real (Hill)."
            icon="clock"
            navigation={navigation}
          />

      {/* Selector Rápido de Lotes del Investigador */}
      <View style={styles.lotSelectorBar}>
        <View style={styles.lotSelectorHeader}>
          <ScientificIcon name="flask" size={14} color="#0284C7" style={{ marginRight: 6 }} />
          <Text style={styles.lotSelectorLabel}>
            Lotes Activos ({lotesUsuario.length}):
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.lotPillsContainer}
        >
          {lotesUsuario.map((lote) => {
            const esActivo = lote.lote_id === loteId;
            return (
              <Pressable
                key={lote.lote_id || lote.id}
                style={[styles.lotPill, esActivo && styles.lotPillActive]}
                onPress={() => handleCambiarLote(lote.lote_id)}
                accessibilityLabel={`Cambiar al lote ${lote.lote_id}`}
              >
                <Text style={[styles.lotPillText, esActivo && styles.lotPillTextActive]}>
                  {lote.lote_id}
                </Text>
                {esActivo && <View style={styles.lotPillDot} />}
              </Pressable>
            );
          })}

          <Pressable
            style={styles.lotPillAdd}
            onPress={() => navigation.navigate('NuevoEnsayo')}
            accessibilityLabel="Iniciar nuevo lote"
          >
            <ScientificIcon name="plus" size={12} color="#0284C7" style={{ marginRight: 4 }} />
            <Text style={styles.lotPillAddText}>+ Nuevo Lote</Text>
          </Pressable>

          <Pressable
            style={styles.lotPillArchive}
            onPress={() => navigation.navigate('EnsayosArchivados')}
            accessibilityLabel="Ir a ensayos archivados"
          >
            <ScientificIcon name="archive" size={12} color="#64748B" style={{ marginRight: 4 }} />
            <Text style={styles.lotPillArchiveText}>📁 Ver Todos</Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Banner explicativo si el usuario no tiene lotes propios creados todavía */}
      {sinLotesPropios && (
        <View style={styles.emptyUserLotsCard}>
          <View style={styles.emptyUserLotsHeader}>
            <ScientificIcon name="info" size={16} color="#0284C7" style={{ marginRight: 8 }} />
            <Text style={styles.emptyUserLotsTitle}>
              Sin lotes propios registrados aún ({user?.nombre || user?.email || 'Investigador'})
            </Text>
          </View>
          <Text style={styles.emptyUserLotsText}>
            Actualmente estás visualizando el lote de referencia científica de la ULEAM ({loteId}). Inicia tu propio ensayo experimental para comenzar a registrar y monitorear tus lecturas.
          </Text>
          <View style={styles.emptyUserLotsActions}>
            <Pressable
              style={styles.btnCrearPrimerLote}
              onPress={() => navigation.navigate('NuevoEnsayo')}
            >
              <ScientificIcon name="plus" size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.btnCrearPrimerLoteText}>+ Iniciar Mi Primer Ensayo</Text>
            </Pressable>
            <Pressable
              style={styles.btnExplorarArchivados}
              onPress={() => navigation.navigate('EnsayosArchivados')}
            >
              <ScientificIcon name="archive" size={13} color="#0369A1" style={{ marginRight: 6 }} />
              <Text style={styles.btnExplorarArchivadosText}>📁 Ver Ensayos Archivados</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Encabezado del Ensayo Activo */}
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderTop}>
          <View>
            <View style={styles.eyebrowRow}>
              <ScientificIcon name="clock" size={13} color="#0284C7" style={{ marginRight: 5 }} />
              <Text style={styles.eyebrow}>Monitoreo Cinético en Vivo</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={styles.loteTitle}>{ensayoInfo.lote_id}</Text>
              {(sinLotesPropios || loteId.startsWith('LOTE-CHV-00')) && (
                <View style={styles.refBadge}>
                  <Text style={styles.refBadgeText}>REFERENCIA ULEAM</Text>
                </View>
              )}
            </View>
          </View>
          <View style={styles.exportBadges}>
            <Pressable style={[styles.exportPill, { backgroundColor: '#DC2626' }]} onPress={() => handleExportar('pdf')}>
              <ScientificIcon name="document" size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={[styles.exportPillText, { color: '#FFFFFF', fontWeight: 'bold' }]}>PDF</Text>
            </Pressable>
            <Pressable style={styles.exportPill} onPress={() => handleExportar('csv')}>
              <ScientificIcon name="download" size={12} color="#0369A1" style={{ marginRight: 4 }} />
              <Text style={styles.exportPillText}>CSV</Text>
            </Pressable>
            <Pressable style={styles.exportPill} onPress={() => handleExportar('json')}>
              <ScientificIcon name="archive" size={12} color="#0369A1" style={{ marginRight: 4 }} />
              <Text style={styles.exportPillText}>JSON</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.subMeta}>
          Responsable: {ensayoInfo.investigador} {ensayoInfo.usuario_email ? `(${ensayoInfo.usuario_email})` : ''} • Matriz: {String(ensayoInfo.tipo_sustrato).toUpperCase()} ({String(ensayoInfo.tipo_azucar).toUpperCase()})
          • Temp: {ensayoInfo.temperatura_c} °C • Inóculo: {ensayoInfo.masa_inoculo_g} g
        </Text>
      </View>

      {esSoloLectura && !sinLotesPropios && (
        <View style={styles.soloLecturaBanner}>
          <Text style={styles.soloLecturaTitle}>🔒 Modo Solo Lectura (Privacidad de Cuenta)</Text>
          <Text style={styles.soloLecturaText}>
            Este lote pertenece a {ensayoInfo.investigador} ({ownerEmailNorm || 'Referencia ULEAM'}). Puedes inspeccionar la curva y exportar reportes PDF/CSV/JSON, pero solo su creador puede agregar lecturas o editarlo.
          </Text>
        </View>
      )}

      {/* Alertas Biológicas */}
      {fueraDeRangoTermico && (
        <View style={styles.alertaTermica}>
          <Text style={styles.alertaTermicaTitulo}>⚠️ ALERTA DE CONTROL TÉRMICO</Text>
          <Text style={styles.alertaTermicaTexto}>
            La temperatura medida ({tempActual} °C) está fuera del rango óptimo de fermentación (41.0 °C – 43.0 °C). Ajuste el baño termostático.
          </Text>
        </View>
      )}

      {phCorteAlcanzado && (
        <View style={styles.alertaCorte}>
          <Text style={styles.alertaCorteTitulo}>🛑 ¡pH DE CORTE (4.50) ALCANZADO!</Text>
          <Text style={styles.alertaCorteTexto}>
            La acidificación láctea ha concluido. Suspenda la incubación en caliente y registre la viscosidad final obligatoria.
          </Text>
        </View>
      )}

      {/* KPIs Actuales */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiBox}>
          <Text style={styles.kpiLabel}>pH Actual</Text>
          <Text style={[styles.kpiVal, phCorteAlcanzado && { color: '#DC2626' }]}>
            {phActual.toFixed(2)}
          </Text>
          <Text style={styles.kpiSub}>Corte crítico: pH 4.50</Text>
        </View>

        <View style={styles.kpiBox}>
          <Text style={styles.kpiLabel}>Temperatura</Text>
          <Text
            style={[
              styles.kpiVal,
              fueraDeRangoTermico ? { color: '#D97706' } : { color: '#16A34A' },
            ]}
          >
            {tempActual.toFixed(1)} °C
          </Text>
          <Text style={styles.kpiSub}>Óptimo ULEAM: 42.0 °C</Text>
        </View>
      </View>

      {/* Tarjeta de Recalibración IA en Vuelo */}
      <View style={styles.recalibCard}>
        <View style={styles.recalibHeader}>
          <View style={styles.recalibTitleRow}>
            <ScientificIcon name="brain" size={17} color="#0284C7" style={{ marginRight: 6 }} />
            <Text style={styles.recalibTitle}>Recalibración IA en Vuelo (Hill)</Text>
          </View>
          <View style={styles.recalibBadge}>
            <Text style={styles.recalibBadgeText}>{estimacion.confianza}</Text>
          </View>
        </View>

        <View style={styles.recalibGrid}>
          <View style={styles.recalibItem}>
            <Text style={styles.recalibItemLabel}>Corte pH 4.50 Proyectado</Text>
            <Text style={styles.recalibItemVal}>{estimacion.tiempoCorteHoras} h</Text>
            <Text style={styles.recalibItemSub}>~{estimacion.tiempoCorteMinutos} minutos</Text>
          </View>

          <View style={styles.recalibItem}>
            <Text style={styles.recalibItemLabel}>Desviación vs Nominal</Text>
            <Text
              style={[
                styles.recalibItemVal,
                estimacion.diferenciaMinutos < -3
                  ? { color: '#059669' }
                  : estimacion.diferenciaMinutos > 3
                  ? { color: '#D97706' }
                  : { color: '#0284C7' },
              ]}
            >
              {estimacion.diferenciaMinutos > 0 ? `+${estimacion.diferenciaMinutos}` : estimacion.diferenciaMinutos} min
            </Text>
            <Text style={styles.recalibItemSub}>Ritmo: {estimacion.ritmo}x</Text>
          </View>
        </View>

        <Text style={styles.recalibDiagText}>{estimacion.diagnostico}</Text>
      </View>

      {/* Gráfico Cinético en Tiempo Real con Lecturas Reales Superpuestas */}
      <KineticCurveChart
        titulo={`Curva Cinética Recalibrada por IA: ${ensayoInfo.lote_id}`}
        subtitulo={`Puntos reales de matraz contrastados con la asíntota proyectada hacia corte 4.50 (~${estimacion.tiempoCorteHoras} h)`}
        tiempoCorteMinutos={estimacion.tiempoCorteMinutos}
        lecturasReales={lecturas}
        puntos={calcularPuntosCurva()}
      />

      {/* Escala Reológica de Firmeza del Gel */}
      <RheologyMeter
        viscosidadMpaS={ensayoFinalizado ? Number(viscosidadFinalInput) || 2639 : 2639}
      />

      {/* Formulario de Nueva Lectura Periódica */}
      {!ensayoFinalizado && !esSoloLectura && (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Registrar Nueva Lectura</Text>

          {/* Asistente Temporal y Hora de Reloj para Bromatología */}
          <View style={styles.timeAssistantCard}>
            <View style={styles.timeAssistantHeader}>
              <View style={styles.timeAssistantTitleRow}>
                <ScientificIcon name="clock" size={13} color="#0284C7" style={{ marginRight: 5 }} />
                <Text style={styles.timeAssistantTitle}>Tiempo Transcurrido (Minutos u Hora de Reloj)</Text>
              </View>
              <Pressable
                style={styles.btnHoraActual}
                onPress={aplicarHoraActual}
                accessibilityLabel="Usar hora actual del sistema"
              >
                <Text style={styles.btnHoraActualText}>🕒 Usar Hora Actual</Text>
              </Pressable>
            </View>

            <View style={styles.timeInputsRow}>
              <View style={styles.timeInputSubCol}>
                <Text style={styles.timeInputSubLabel}>Hora de medición (ej. 10:30):</Text>
                <TextInput
                  style={styles.textInputSm}
                  value={horaMedicionInput}
                  onChangeText={calcularMinutosDesdeHora}
                  placeholder="HH:MM"
                  placeholderTextColor="#94A3B8"
                />
              </View>
              <View style={styles.timeInputSubCol}>
                <Text style={styles.timeInputSubLabel}>Minutos calculados / manual:</Text>
                <TextInput
                  style={styles.textInputSmBold}
                  value={minutosInput}
                  onChangeText={(val) => {
                    setMinutosInput(val);
                    setCalcFeedback(null);
                  }}
                  keyboardType="numeric"
                  placeholder="Minutos"
                />
              </View>
            </View>

            {calcFeedback ? (
              <Text style={styles.timeFeedbackText}>{calcFeedback}</Text>
            ) : null}
          </View>

          <View style={styles.inputRow}>
            <View style={styles.inputCol}>
              <Text style={styles.inputLabel}>Minutos</Text>
              <TextInput
                style={styles.textInput}
                value={minutosInput}
                onChangeText={setMinutosInput}
                keyboardType="numeric"
                placeholder="240"
              />
            </View>

            <View style={styles.inputCol}>
              <Text style={styles.inputLabel}>pH medido</Text>
              <TextInput
                style={styles.textInput}
                value={phInput}
                onChangeText={(val) => setPhInput(sanitizeDecimal(val))}
                keyboardType="decimal-pad"
                placeholder="4.60"
              />
            </View>

            <View style={styles.inputCol}>
              <Text style={styles.inputLabel}>Temp (°C)</Text>
              <TextInput
                style={styles.textInput}
                value={tempInput}
                onChangeText={(val) => setTempInput(sanitizeDecimal(val))}
                keyboardType="decimal-pad"
                placeholder="42.0"
              />
            </View>

            <View style={styles.inputCol}>
              <Text style={styles.inputLabel}>°Brix</Text>
              <TextInput
                style={styles.textInput}
                value={brixInput}
                onChangeText={(val) => setBrixInput(sanitizeDecimal(val))}
                keyboardType="decimal-pad"
                placeholder="6.0"
              />
            </View>
          </View>

          <Pressable
            style={[styles.btnGuardarLectura, guardandoLectura && styles.btnDisabled]}
            onPress={handleAgregarLectura}
            disabled={guardandoLectura}
          >
            {guardandoLectura ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.btnRowFlex}>
                <ScientificIcon name="plus" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.btnGuardarLecturaText}>Guardar Lectura</Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      {/* Cierre y Viscosidad Final Opcional */}
      {!ensayoFinalizado && !esSoloLectura && (
        <View style={styles.cierreCard}>
          <Text style={styles.sectionTitle}>Corte & Viscosidad Final (opcional / al finalizar)</Text>
          <Text style={styles.cierreDesc}>
            Al alcanzar el corte en pH 4.50, puede registrar la viscosidad Brookfield (rotor 4, 60 rpm):
          </Text>
          <Text style={styles.cienciaNota}>
            Fluido tixotrópico: trasvasar la muestra desestabiliza temporalmente el coágulo; medir viscosidad preferentemente al final o tras reposo.
          </Text>

          <View style={styles.cierreRow}>
            <TextInput
              style={[styles.textInput, { flex: 1, marginRight: 8 }]}
              value={viscosidadFinalInput}
              onChangeText={(val) => setViscosidadFinalInput(sanitizeDecimal(val))}
              keyboardType="decimal-pad"
              placeholder="Viscosidad (mPa·s / cP)"
            />
            <Pressable style={styles.btnFinalizar} onPress={handleFinalizarEnsayo}>
              <ScientificIcon name="check" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.btnFinalizarText}>Concluir Ensayo</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Historial de Lecturas Cinéticas */}
      <View style={styles.historialCard}>
        <Text style={styles.sectionTitle}>
          Historial de Lecturas Registradas ({lecturas.length})
        </Text>

        <View style={styles.tablaHeader}>
          <Text style={styles.th}>Tiempo</Text>
          <Text style={styles.th}>pH</Text>
          <Text style={styles.th}>Temp</Text>
          <Text style={styles.th}>°Brix</Text>
          <Text style={[styles.th, { flex: 0.6 }]}>Acción</Text>
        </View>

        {lecturas.map((item, idx) => {
          const m = item.tiempo_minutos ?? item.minutos;
          const ph = item.ph;
          const t = item.temperatura ?? 42.0;
          const bx = item.indice_refraccion;

          return (
            <View key={idx} style={styles.tablaFila}>
              <Text style={styles.td}>{m} min ({(m / 60).toFixed(1)} h)</Text>
              <Text
                style={[
                  styles.td,
                  { fontWeight: '700', color: ph <= 4.50 ? '#DC2626' : '#0284C7' },
                ]}
              >
                {ph.toFixed(2)}
              </Text>
              <Text style={styles.td}>{t.toFixed(1)} °C</Text>
              <Text style={styles.td}>{bx !== null && bx !== undefined ? `${bx}°Bx` : '--'}</Text>
              <View style={[styles.td, { flex: 0.6, alignItems: 'center' }]}>
                {idx > 0 && !esSoloLectura ? (
                  <Pressable
                    style={styles.delBtn}
                    onPress={() => handleEliminarLectura(m)}
                  >
                    <Text style={styles.delBtnText}>✕</Text>
                  </Pressable>
                ) : (
                  <Text style={{ fontSize: 10, color: '#94A3B8' }}>{idx === 0 ? 'T0' : '🔒'}</Text>
                )}
              </View>
            </View>
          );
        })}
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
  cardHeader: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  cardHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    textTransform: 'uppercase',
  },
  loteTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  exportBadges: {
    flexDirection: 'row',
    gap: 6,
  },
  exportPill: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  exportPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  subMeta: {
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
    marginTop: 2,
  },
  alertaTermica: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1.5,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  alertaTermicaTitulo: {
    color: '#B45309',
    fontWeight: '800',
    fontSize: 12.5,
    marginBottom: 2,
  },
  alertaTermicaTexto: {
    color: '#92400E',
    fontSize: 12,
    lineHeight: 16,
  },
  alertaCorte: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
    borderWidth: 1.5,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  alertaCorteTitulo: {
    color: '#B91C1C',
    fontWeight: '800',
    fontSize: 13,
    marginBottom: 2,
  },
  alertaCorteTexto: {
    color: '#7F1D1D',
    fontSize: 12,
    lineHeight: 16,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: theme.spacing.md,
  },
  kpiBox: {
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
    color: '#64748B',
    fontWeight: '700',
  },
  kpiVal: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0284C7',
    marginVertical: 4,
  },
  kpiSub: {
    fontSize: 10.5,
    color: '#94A3B8',
  },
  recalibCard: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1.5,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  recalibHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  recalibTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recalibTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0369A1',
  },
  recalibBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#7DD3FC',
  },
  recalibBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0369A1',
  },
  recalibGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  recalibItem: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: theme.radii.sm,
    padding: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recalibItemLabel: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '700',
    textAlign: 'center',
  },
  recalibItemVal: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0284C7',
    marginVertical: 2,
  },
  recalibItemSub: {
    fontSize: 10,
    color: '#64748B',
  },
  recalibDiagText: {
    fontSize: 11.5,
    color: '#0C4A6E',
    backgroundColor: '#E0F2FE',
    padding: 8,
    borderRadius: 6,
    lineHeight: 16,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inputCol: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 3,
  },
  textInput: {
    height: 40,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 10,
    fontSize: 13,
    color: theme.colors.text,
    backgroundColor: '#FAFAFA',
  },
  btnGuardarLectura: {
    backgroundColor: '#0284C7',
    borderRadius: theme.radii.md,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 12,
  },
  btnGuardarLecturaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  cierreCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  cierreDesc: {
    fontSize: 11.5,
    color: '#92400E',
    marginBottom: 8,
    lineHeight: 16,
  },
  cienciaNota: {
    fontSize: 11.5,
    color: '#78350F',
    fontStyle: 'italic',
    marginBottom: 10,
    lineHeight: 16,
  },
  cierreRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnRowFlex: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFinalizar: {
    backgroundColor: '#D97706',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: theme.radii.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnFinalizarText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  historialCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.md,
    ...theme.shadows.card,
  },
  tablaHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1.5,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
    marginBottom: 4,
  },
  tablaFila: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
    paddingVertical: 6,
    alignItems: 'center',
  },
  th: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center',
  },
  td: {
    flex: 1,
    fontSize: 12,
    color: '#334155',
    textAlign: 'center',
  },
  delBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  delBtnText: {
    color: '#B91C1C',
    fontSize: 11,
    fontWeight: '700',
  },
  lotSelectorBar: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: theme.radii.lg,
    padding: 12,
    marginBottom: 12,
    ...theme.shadows.card,
  },
  lotSelectorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  lotSelectorLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  lotPillsContainer: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  lotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  lotPillActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  lotPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  lotPillTextActive: {
    color: '#0369A1',
    fontWeight: '800',
  },
  lotPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0284C7',
    marginLeft: 6,
  },
  lotPillAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F0F9FF',
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    borderStyle: 'dashed',
  },
  lotPillAddText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  lotPillArchive: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  lotPillArchiveText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  timeAssistantCard: {
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  timeAssistantHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  timeAssistantTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeAssistantTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0369A1',
  },
  btnHoraActual: {
    backgroundColor: '#0284C7',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  btnHoraActualText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  timeInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeInputSubCol: {
    flex: 1,
  },
  timeInputSubLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#0C4A6E',
    marginBottom: 3,
  },
  textInputSm: {
    height: 34,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 12,
    color: '#0F172A',
  },
  textInputSmBold: {
    height: 34,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#0284C7',
    borderRadius: 6,
    paddingHorizontal: 8,
    fontSize: 12,
    fontWeight: '700',
    color: '#0369A1',
  },
  timeFeedbackText: {
    fontSize: 11,
    color: '#0369A1',
    fontWeight: '600',
    marginTop: 6,
  },
  refBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  refBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  emptyUserLotsCard: {
    backgroundColor: '#F0F9FF',
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  emptyUserLotsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  emptyUserLotsTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0369A1',
  },
  emptyUserLotsText: {
    fontSize: 12,
    color: '#0C4A6E',
    lineHeight: 17,
    marginBottom: 10,
  },
  emptyUserLotsActions: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  btnCrearPrimerLote: {
    backgroundColor: '#0284C7',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  btnCrearPrimerLoteText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  btnExplorarArchivados: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  btnExplorarArchivadosText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 12,
  },
  soloLecturaBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  soloLecturaTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  soloLecturaText: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 17,
  },
});
