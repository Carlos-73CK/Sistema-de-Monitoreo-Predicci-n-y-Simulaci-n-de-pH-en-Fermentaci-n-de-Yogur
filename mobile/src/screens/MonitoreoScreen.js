import React, { useState, useEffect, useContext, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { AuthContext } from '../context/AuthContext';
import { scrollToTop } from '../utils/scrollHelper';
import HeaderBar from '../components/common/HeaderBar';
import FooterBar from '../components/common/FooterBar';
import ScreenHeader from '../components/common/ScreenHeader';
import KineticCurveChart from '../components/common/KineticCurveChart';
import RheologyMeter from '../components/common/RheologyMeter';
import ensayosService from '../services/ensayosService';
import simulationService from '../services/simulationService';
import ScientificIcon from '../components/common/ScientificIcons';
import theme from '../styles/theme';

const sanitizeDecimal = (txt) => {
  const cleaned = String(txt || '').replace(',', '.').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

const parseDecimal = (txt) => parseFloat(String(txt ?? '').replace(',', '.'));

export default function MonitoreoScreen({ route, navigation }) {
  const { user } = useContext(AuthContext);
  const scrollViewRef = useRef(null);
  const prevUserEmailRef = useRef(user?.email || null);

  const paramEnsayo = route?.params?.ensayo || null;
  const paramLoteId =
    paramEnsayo?.codigo ||
    paramEnsayo?.loteId ||
    paramEnsayo?.lote_id ||
    route?.params?.loteId ||
    null;

  const [loteId, setLoteId] = useState(paramLoteId);
  const [misLotes, setMisLotes] = useState([]);
  const [ensayoInfo, setEnsayoInfo] = useState(
    paramLoteId
      ? {
          lote_id: paramLoteId,
          investigador: paramEnsayo?.investigador || user?.nombre || 'Investigador ULEAM',
          usuario_email: paramEnsayo?.usuario_email || paramEnsayo?.usuarioEmail || null,
          usuario_id: paramEnsayo?.usuario_id || paramEnsayo?.usuarioId || null,
          tipo_sustrato: paramEnsayo?.tipoSustrato || paramEnsayo?.tipo_sustrato || 'vaca',
          tipo_azucar: paramEnsayo?.tipoAzucar || paramEnsayo?.tipo_azucar || 'lactosa',
          temperatura_c: Number(paramEnsayo?.temperaturaObjetivo || paramEnsayo?.temperatura_c || 42.0),
          masa_inoculo_g: Number(paramEnsayo?.masaInoculoG || paramEnsayo?.masa_inoculo_g || 18.75),
          volumen_ml: Number(paramEnsayo?.volumenMl || paramEnsayo?.volumen_ml || 250),
          estado: paramEnsayo?.estado || 'EN_CURSO',
          es_referencia_cientifica: Boolean(paramEnsayo?.es_referencia_cientifica),
          viscosidad_final: paramEnsayo?.viscosidad_final ?? null,
          hora_inicio: '08:10',
        }
      : null
  );

  const [lecturas, setLecturas] = useState(
    Array.isArray(paramEnsayo?.lecturas) ? paramEnsayo.lecturas : []
  );
  const [curvaBackend, setCurvaBackend] = useState(null);
  const [recalibracionBackend, setRecalibracionBackend] = useState(null);

  const [cargandoLote, setCargandoLote] = useState(true);
  const [guardandoLectura, setGuardandoLectura] = useState(false);
  const [finalizando, setFinalizando] = useState(false);

  // Banner inline (funciona en Web y Android sin depender de Alert.alert)
  const [banner, setBanner] = useState(
    route?.params?.recienCreado && paramLoteId
      ? {
          type: 'success',
          text: `Lote "${paramLoteId}" creado exitosamente. Ya puedes registrar tus lecturas periódicas de pH.`,
        }
      : null
  );

  // Inputs para nueva lectura periódica
  const [minutosInput, setMinutosInput] = useState('60');
  const [phInput, setPhInput] = useState('6.00');
  const [tempInput, setTempInput] = useState('42.0');
  const [brixInput, setBrixInput] = useState('');

  // Asistente temporal por hora de reloj o minutos para bromatólogos
  const [horaMedicionInput, setHoraMedicionInput] = useState('');
  const [calcFeedback, setCalcFeedback] = useState(null);

  // Input para viscosidad final
  const [viscosidadFinalInput, setViscosidadFinalInput] = useState('');
  const [ensayoFinalizado, setEnsayoFinalizado] = useState(false);

  // Sincronizar cuando cambian los parámetros de navegación (abrir otro lote)
  useEffect(() => {
    const incoming = route?.params?.ensayo;
    const incomingId = incoming?.codigo || incoming?.loteId || incoming?.lote_id || route?.params?.loteId;
    if (incomingId && incomingId !== loteId) {
      setLoteId(incomingId);
      if (incoming) {
        setEnsayoInfo({
          lote_id: incomingId,
          investigador: incoming.investigador || user?.nombre || 'Investigador ULEAM',
          usuario_email: incoming.usuario_email || incoming.usuarioEmail || null,
          usuario_id: incoming.usuario_id || incoming.usuarioId || null,
          tipo_sustrato: incoming.tipoSustrato || incoming.tipo_sustrato || 'vaca',
          tipo_azucar: incoming.tipoAzucar || incoming.tipo_azucar || 'lactosa',
          temperatura_c: Number(incoming.temperaturaObjetivo || incoming.temperatura_c || 42.0),
          masa_inoculo_g: Number(incoming.masaInoculoG || incoming.masa_inoculo_g || 18.75),
          volumen_ml: Number(incoming.volumenMl || incoming.volumen_ml || 250),
          estado: incoming.estado || 'EN_CURSO',
          es_referencia_cientifica: Boolean(incoming.es_referencia_cientifica),
          viscosidad_final: incoming.viscosidad_final ?? null,
          hora_inicio: '08:10',
        });
      }
      setCurvaBackend(null);
      setRecalibracionBackend(null);
      setEnsayoFinalizado(false);
      setCalcFeedback(null);
      if (route?.params?.recienCreado) {
        setBanner({
          type: 'success',
          text: `Lote "${incomingId}" creado exitosamente. Ya puedes registrar tus lecturas periódicas de pH.`,
        });
      } else {
        setBanner(null);
      }
    }
  }, [route?.params?.ensayo, route?.params?.loteId, route?.params?.recienCreado]);

  // Si el usuario cambia de cuenta desde AuthModal, limpiar lote seleccionado para cargar los propios
  useEffect(() => {
    const emailActual = user?.email || null;
    if (prevUserEmailRef.current !== emailActual) {
      prevUserEmailRef.current = emailActual;
      setLoteId(null);
      setEnsayoInfo(null);
      setLecturas([]);
      setCurvaBackend(null);
      setRecalibracionBackend(null);
    }
  }, [user?.email]);

  // Cargar lista de lotes del usuario para selector rápido y auto-selección si no vino paramLoteId
  const cargarMisLotes = useCallback(async () => {
    try {
      const lista = await ensayosService.getEnsayos({
        usuarioEmail: user?.email,
        misEnsayos: Boolean(user?.email),
      });
      const arr = Array.isArray(lista) ? lista : [];
      setMisLotes(arr);

      if (!loteId && arr.length > 0) {
        const activo = arr.find(
          (e) => !['completado', 'finalizado', 'archivado'].includes(String(e.estado || '').toLowerCase())
        );
        const elegido = activo || arr[0];
        setLoteId(elegido.lote_id);
      } else if (!loteId && arr.length === 0) {
        setCargandoLote(false);
      }
    } catch (err) {
      console.warn('[Monitoreo] Error al listar lotes:', err.message);
      if (!loteId) setCargandoLote(false);
    }
  }, [user, loteId]);

  useEffect(() => {
    cargarMisLotes();
  }, [cargarMisLotes]);

  // Refrescar lista al recibir foco de navegación
  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') return;
    const unsubscribe = navigation.addListener('focus', () => {
      cargarMisLotes();
    });
    return unsubscribe;
  }, [navigation, cargarMisLotes]);

  const sugerirProximaLectura = (lista, tempBase = 42.0, sustrato = 'vaca') => {
    if (!lista || lista.length === 0) {
      setMinutosInput('0');
      setPhInput(sustrato === 'avena' ? '7.40' : '6.68');
      setTempInput(String(Number(tempBase || 42.0).toFixed(1)));
      return;
    }
    const ult = lista[lista.length - 1];
    const ultMin = Number(ult.tiempo_minutos ?? ult.minutos ?? 0);
    const proxMin = Math.min(600, ultMin + (ultMin < 180 ? 60 : 30));
    setMinutosInput(String(proxMin));
    const ultPh = Number(ult.ph ?? 6.25);
    const phSugerido = Math.max(4.0, Number((ultPh - 0.28).toFixed(2)));
    setPhInput(String(phSugerido));
    setTempInput(String(Number(ult.temperatura ?? tempBase ?? 42.0).toFixed(1)));
  };

  // Carga reactiva del lote seleccionado desde el backend
  const cargarDatosLote = useCallback(async () => {
    if (!loteId) return;
    try {
      setCargandoLote(true);
      const data = await ensayosService.getEnsayoPorLoteId(loteId);
      if (data) {
        const estadoNorm = String(data.estado || 'EN_CURSO').toLowerCase();
        const yaFinalizado = estadoNorm === 'completado' || estadoNorm === 'finalizado';

        setEnsayoInfo({
          lote_id: data.lote_id || loteId,
          investigador: data.investigador || user?.nombre || 'Investigador ULEAM',
          usuario_email: data.usuario_email || data.usuarioEmail || null,
          usuario_id: data.usuario_id || data.usuarioId || null,
          tipo_sustrato: data.tipo_sustrato || 'vaca',
          tipo_azucar: data.tipo_azucar || 'lactosa',
          temperatura_c: Number(data.temperatura_c || 42.0),
          masa_inoculo_g: Number(data.masa_inoculo_g || 18.75),
          volumen_ml: Number(data.volumen_ml || 250),
          estado: data.estado || 'EN_CURSO',
          es_referencia_cientifica: Boolean(data.es_referencia_cientifica),
          viscosidad_final: data.viscosidad_final ?? null,
          creado_en: data.creado_en || null,
          hora_inicio:
            data.hora_inicio ||
            (data.creado_en
              ? new Date(data.creado_en).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
              : '08:10'),
        });

        setEnsayoFinalizado(yaFinalizado);
        if (data.viscosidad_final !== null && data.viscosidad_final !== undefined) {
          setViscosidadFinalInput(String(data.viscosidad_final));
        } else {
          setViscosidadFinalInput('');
        }

        const listaLecturas = Array.isArray(data.lecturas) ? data.lecturas : [];
        setLecturas(listaLecturas);
        sugerirProximaLectura(listaLecturas, data.temperatura_c, data.tipo_sustrato);

        setCurvaBackend(Array.isArray(data.curvaRecalibrada) ? data.curvaRecalibrada : null);
        setRecalibracionBackend(data.recalibracion || null);
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'No se pudo cargar el lote.';
      setBanner({ type: 'error', text: msg });
    } finally {
      setCargandoLote(false);
    }
  }, [loteId, user]);

  useEffect(() => {
    cargarDatosLote();
  }, [cargarDatosLote]);

  // Simulación base Hill para el lote actual (respaldo y referencia reológica)
  const simBase = useMemo(() => {
    if (!ensayoInfo) return null;
    return simulationService.simularAcidificacion({
      tipoSustrato: ensayoInfo.tipo_sustrato,
      tipoAzucar: ensayoInfo.tipo_azucar,
      masaInoculoG: ensayoInfo.masa_inoculo_g,
      temperaturaC: ensayoInfo.temperatura_c,
      volumenMl: ensayoInfo.volumen_ml,
    });
  }, [ensayoInfo]);

  // Helper para bromatólogos: usar hora actual o calcular minutos desde hora de inicio
  const aplicarHoraActual = () => {
    if (!ensayoInfo) return;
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
    if (!ensayoInfo) return;
    const partes = horaTexto.split(':');
    if (partes.length === 2) {
      const h = parseInt(partes[0], 10);
      const m = parseInt(partes[1], 10);
      if (!Number.isNaN(h) && !Number.isNaN(m) && h >= 0 && h < 24 && m >= 0 && m < 60) {
        const horaBaseStr = ensayoInfo.hora_inicio || '08:10';
        const [hB, mB] = horaBaseStr.split(':').map(Number);
        const minutosBase = (hB || 8) * 60 + (mB || 10);
        const minutosIngresados = h * 60 + m;
        let diff = minutosIngresados - minutosBase;
        if (diff < 0) diff += 1440; // Cruce de medianoche
        setMinutosInput(String(diff));
        setCalcFeedback(`⏱️ ${diff} min calculados desde las ${horaBaseStr}`);
      }
    }
  };

  // Recalibración (usa respuesta real del backend Hill si existe; respaldo local si offline)
  const estimacion = useMemo(() => {
    if (recalibracionBackend) {
      const corteMin = recalibracionBackend.tiempoCorteRecalibradoMinutos;
      const corteHoras = recalibracionBackend.tiempoCorteRecalibradoHoras;
      const dif = Number(recalibracionBackend.desviacionMinutos ?? recalibracionBackend.deltaMinutos ?? 0);
      const ritmo = Number(recalibracionBackend.factorVelocidad ?? recalibracionBackend.factorVelocidadKinetic ?? 1.0);
      const esBuffer = Boolean(recalibracionBackend.efectoBuffer || simBase?.efectoBuffer);

      return {
        efectoBuffer: esBuffer,
        tiempoCorteHoras: esBuffer ? null : (corteHoras ?? simBase?.tiempoEstimadoHoras ?? 4.25),
        tiempoCorteMinutos: esBuffer ? null : (corteMin ?? simBase?.tiempoEstimadoCorteMinutos ?? 255),
        diferenciaMinutos: dif,
        ritmo: ritmo > 0 ? ritmo : 1.0,
        confianza:
          recalibracionBackend.confianzaEstimacion ||
          recalibracionBackend.prediccionCorte?.confianzaEstimacion ||
          recalibracionBackend.nivelConfianza ||
          'Alta',
        diagnostico:
          recalibracionBackend.diagnostico ||
          recalibracionBackend.mensaje ||
          'Recalibración dinámica Hill activa.',
      };
    }

    if (simBase?.efectoBuffer) {
      return {
        efectoBuffer: true,
        tiempoCorteHoras: null,
        tiempoCorteMinutos: null,
        diferenciaMinutos: 0,
        ritmo: 1.0,
        confianza: 'Efecto Buffer',
        diagnostico: simBase.alertaBuffer,
      };
    }

    const baseMin = simBase?.tiempoEstimadoCorteMinutos || 255;
    if (!lecturas || lecturas.length < 2) {
      return {
        efectoBuffer: false,
        tiempoCorteHoras: Number((baseMin / 60).toFixed(2)),
        tiempoCorteMinutos: baseMin,
        diferenciaMinutos: 0,
        ritmo: 1.0,
        confianza: 'Estimación Teórica (± 30 min)',
        diagnostico: 'A la espera de al menos 2 lecturas para calibrar en vuelo.',
      };
    }

    const t0 = lecturas[0];
    const tk = lecturas[lecturas.length - 1];
    const t0Min = Number(t0.tiempo_minutos ?? t0.minutos ?? 0);
    const tkMin = Number(tk.tiempo_minutos ?? tk.minutos ?? 0);

    if (Number(tk.ph) <= 4.5) {
      return {
        efectoBuffer: false,
        tiempoCorteHoras: Number((tkMin / 60).toFixed(2)),
        tiempoCorteMinutos: tkMin,
        diferenciaMinutos: tkMin - baseMin,
        ritmo: 1.0,
        confianza: 'Corte Alcanzado (100%)',
        diagnostico: '🛑 ¡Punto de corte crítico pH 4.50 alcanzado! Suspender incubación y medir viscosidad.',
      };
    }

    const deltaT = tkMin - t0Min;
    const deltaPh = Number(t0.ph) - Number(tk.ph);
    const tasa = deltaT > 0 && deltaPh > 0 ? deltaPh / deltaT : 0.0068;
    const phRestante = Math.max(0, Number(tk.ph) - 4.5);
    const minRestantes = Math.max(1, Math.round(phRestante / tasa));
    const corteEstimado = tkMin + minRestantes;
    const dif = corteEstimado - baseMin;
    const ritmo = Number((tasa / 0.0068).toFixed(2));

    let confianza = 'Baja (± 25 min)';
    if (lecturas.length >= 4 || tkMin >= 180) confianza = 'Muy Alta (± 5 min)';
    else if (lecturas.length >= 3 || tkMin >= 120) confianza = 'Alta (± 10 min)';
    else if (lecturas.length >= 2) confianza = 'Media (± 18 min)';

    let diagnostico = 'Acidificación a ritmo estándar nominal de laboratorio.';
    if (dif < -5) diagnostico = `⚡ Acidificación acelerada (${Math.abs(dif)} min antes). Vigilar baño maría.`;
    else if (dif > 5) diagnostico = `❄️ Acidificación ralentizada (+${dif} min de retraso). Verificar temperatura.`;

    return {
      efectoBuffer: false,
      tiempoCorteHoras: Number((corteEstimado / 60).toFixed(2)),
      tiempoCorteMinutos: corteEstimado,
      diferenciaMinutos: dif,
      ritmo: ritmo > 0 ? ritmo : 1.0,
      confianza,
      diagnostico,
    };
  }, [recalibracionBackend, simBase, lecturas]);

  const curvaGrafico = useMemo(() => {
    if (Array.isArray(curvaBackend) && curvaBackend.length > 0) {
      return curvaBackend;
    }
    return simBase?.puntos || [];
  }, [curvaBackend, simBase]);

  const viscosidadMostrar = useMemo(() => {
    if (ensayoInfo?.viscosidad_final) return Number(ensayoInfo.viscosidad_final);
    if (ensayoFinalizado && Number(viscosidadFinalInput) > 0) return Number(viscosidadFinalInput);
    return Number(simBase?.viscosidadEstimadaMpaS || 2639);
  }, [ensayoInfo, ensayoFinalizado, viscosidadFinalInput, simBase]);

  const OFFICIAL_REF_CODES = new Set([
    'LOTE-CHV-40-2.5',
    'LOTE-CHV-40-7.5',
    'LOTE-CHV-42-2.5',
    'LOTE-CHV-42-7.5',
    'LOTE-CHV-44-2.5',
    'LOTE-CHV-44-7.5',
  ]);
  const userEmailNorm = String(user?.email || '').trim().toLowerCase();
  const ownerEmailNorm = String(ensayoInfo?.usuario_email || '').trim().toLowerCase();
  const esReferencia =
    Boolean(ensayoInfo?.es_referencia_cientifica) ||
    OFFICIAL_REF_CODES.has(String(loteId || '').trim());
  const esUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(v || ''));
  const coincideUuid =
    esUuid(user?.id) &&
    esUuid(ensayoInfo?.usuario_id) &&
    String(user.id).toLowerCase() === String(ensayoInfo.usuario_id).toLowerCase();
  const esPropio =
    !esReferencia &&
    (coincideUuid || (!!userEmailNorm && !!ownerEmailNorm && userEmailNorm === ownerEmailNorm));
  const esOtroInvestigador =
    !esPropio &&
    !!ownerEmailNorm &&
    ownerEmailNorm !== 'laboratorio@uleam.edu.ec';
  const esSoloLectura = esReferencia || esOtroInvestigador;

  const handleAgregarLectura = async () => {
    if (esSoloLectura) {
      setBanner({
        type: 'warning',
        text: '🔒 Este lote pertenece a otro investigador o es referencia ULEAM y está protegido en modo solo lectura.',
      });
      return;
    }

    const min = parseDecimal(minutosInput);
    const ph = parseDecimal(phInput);
    const tempParsed = parseDecimal(tempInput);
    const temp = Number.isFinite(tempParsed) ? tempParsed : Number(ensayoInfo?.temperatura_c || 42.0);
    const brixParsed = brixInput.trim() !== '' ? parseDecimal(brixInput) : NaN;
    const brix = brixInput.trim() !== '' && Number.isFinite(brixParsed) ? brixParsed : null;

    if (Number.isNaN(min) || min < 0 || min > 720) {
      setBanner({ type: 'error', text: 'Ingrese un tiempo en minutos válido (0 – 720 min).' });
      scrollToTop(scrollViewRef);
      return;
    }
    if (Number.isNaN(ph) || ph < 3.8 || ph > 7.8) {
      setBanner({ type: 'error', text: 'El pH medido debe encontrarse dentro del rango biológico [3.80 – 7.80].' });
      scrollToTop(scrollViewRef);
      return;
    }
    if (Number.isNaN(temp) || temp < 20 || temp > 52) {
      setBanner({ type: 'error', text: 'La temperatura debe encontrarse dentro del rango biológico [20 – 52 °C].' });
      scrollToTop(scrollViewRef);
      return;
    }
    if (brix !== null && (Number.isNaN(brix) || brix < 3.0 || brix > 22.0)) {
      setBanner({ type: 'error', text: 'El valor °Brix debe estar entre 3.0 y 22.0 (o dejar vacío).' });
      scrollToTop(scrollViewRef);
      return;
    }

    try {
      setGuardandoLectura(true);
      setBanner(null);

      const nuevaLectura = {
        minutos: min,
        tiempo_minutos: min,
        ph,
        temperatura: temp,
        indice_refraccion: brix,
      };

      const res = await ensayosService.agregarLectura(loteId, nuevaLectura);

      if (res?.trial && Array.isArray(res.trial.lecturas)) {
        setLecturas(res.trial.lecturas);
        sugerirProximaLectura(res.trial.lecturas, ensayoInfo?.temperatura_c, ensayoInfo?.tipo_sustrato);
      } else {
        const copia = [...lecturas];
        const idxExist = copia.findIndex((l) => (l.tiempo_minutos ?? l.minutos) === min);
        if (idxExist >= 0) copia[idxExist] = nuevaLectura;
        else copia.push(nuevaLectura);
        copia.sort((a, b) => (a.tiempo_minutos ?? a.minutos) - (b.tiempo_minutos ?? b.minutos));
        setLecturas(copia);
        sugerirProximaLectura(copia, ensayoInfo?.temperatura_c, ensayoInfo?.tipo_sustrato);
      }

      if (res?.recalibracion) setRecalibracionBackend(res.recalibracion);
      if (Array.isArray(res?.curvaRecalibrada)) setCurvaBackend(res.curvaRecalibrada);

      if (ph <= 4.5) {
        setBanner({
          type: 'warning',
          text: '🛑 ¡pH DE CORTE 4.50 ALCANZADO! Suspenda la incubación, enfríe la muestra y registre la viscosidad final abajo.',
        });
      } else {
        setBanner({
          type: 'success',
          text: `Lectura registrada (min ${min}, pH ${ph.toFixed(2)}). Curva Hill recalibrada.`,
        });
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'No se pudo guardar la lectura.';
      setBanner({ type: 'error', text: msg });
      scrollToTop(scrollViewRef);
    } finally {
      setGuardandoLectura(false);
    }
  };

  const handleEliminarLectura = async (minuto) => {
    if (esSoloLectura) {
      setBanner({ type: 'warning', text: '🔒 No puedes eliminar lecturas de un lote protegido en modo solo lectura.' });
      return;
    }
    try {
      setBanner(null);
      const res = await ensayosService.eliminarLectura(loteId, minuto);
      if (res?.trial && Array.isArray(res.trial.lecturas)) {
        setLecturas(res.trial.lecturas);
      } else {
        setLecturas((prev) => prev.filter((l) => (l.tiempo_minutos ?? l.minutos) !== minuto));
      }
      if (res?.recalibracion) setRecalibracionBackend(res.recalibracion);
      if (Array.isArray(res?.curvaRecalibrada)) setCurvaBackend(res.curvaRecalibrada);
      setBanner({ type: 'success', text: `Lectura del minuto ${minuto} eliminada.` });
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'No se pudo eliminar la lectura.';
      setBanner({ type: 'error', text: msg });
    }
  };

  const handleFinalizarEnsayo = async () => {
    if (esSoloLectura) {
      setBanner({ type: 'warning', text: '🔒 Solo el propietario del lote puede concluir este ensayo.' });
      return;
    }

    const raw = viscosidadFinalInput.trim();
    const visc = raw !== '' ? parseDecimal(raw) : null;

    if (visc !== null && (Number.isNaN(visc) || visc < 50 || visc > 5500)) {
      setBanner({
        type: 'error',
        text: 'La viscosidad Brookfield debe estar entre 50 y 5500 mPa·s (o dejar vacío si queda pendiente).',
      });
      scrollToTop(scrollViewRef);
      return;
    }

    try {
      setFinalizando(true);
      setBanner(null);

      const res = await ensayosService.finalizarEnsayo(loteId, visc);
      setEnsayoFinalizado(true);
      if (res?.trial) {
        setEnsayoInfo((prev) => ({
          ...prev,
          estado: res.trial.estado || 'completado',
          viscosidad_final: res.trial.viscosidad_final ?? visc,
        }));
      } else {
        setEnsayoInfo((prev) => ({
          ...prev,
          estado: 'completado',
          viscosidad_final: visc,
        }));
      }

      setBanner({
        type: 'success',
        text: `✅ Ensayo "${loteId}" concluido y guardado en SQLite + Neon.${
          visc !== null ? ` Viscosidad final registrada: ${visc} mPa·s.` : ''
        }`,
      });
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'No se pudo finalizar el ensayo.';
      setBanner({ type: 'error', text: msg });
      scrollToTop(scrollViewRef);
    } finally {
      setFinalizando(false);
    }
  };

  const handleExportar = async (formato) => {
    try {
      setBanner(null);
      if (formato === 'pdf') {
        if (Platform.OS === 'web') {
          const pdfBlob = await ensayosService.exportarEnsayo(loteId, 'pdf');
          const blob = pdfBlob instanceof Blob ? pdfBlob : new Blob([pdfBlob], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Reporte_PrediYogur_${loteId}.pdf`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setBanner({ type: 'success', text: `Reporte PDF del lote ${loteId} descargado correctamente.` });
        } else {
          const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, 'pdf');
          await Linking.openURL(urlDescarga);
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
        URL.revokeObjectURL(url);
      } else {
        const urlDescarga = ensayosService.obtenerUrlDescarga(loteId, formato);
        await Linking.openURL(urlDescarga);
      }
    } catch (err) {
      setBanner({ type: 'error', text: 'No se pudo exportar el ensayo: ' + (err.message || '') });
    }
  };

  const ult = lecturas.length > 0 ? lecturas[lecturas.length - 1] : null;
  const phActual = ult ? Number(ult.ph) : 6.25;
  const tempActual =
    ult && ult.temperatura !== undefined
      ? Number(ult.temperatura)
      : Number(ensayoInfo?.temperatura_c || 42.0);
  const phCorteAlcanzado = lecturas.length > 0 && phActual <= 4.5;
  const fueraDeRangoTermico = tempActual < 41.0 || tempActual > 43.0;

  return (
    <View style={styles.screen}>
      <HeaderBar navigation={navigation} activeTab="Monitoreo" />

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.desktopContainer}>
          <ScreenHeader
            title={ensayoInfo ? `Monitoreo de pH y Temperatura: ${ensayoInfo.lote_id}` : 'Monitoreo Cinético en Vivo'}
            subtitle="Registro periódico de lecturas con recálculo cinético dinámico en tiempo real (Hill)."
            icon="clock"
            navigation={navigation}
          />

          {/* Selector rápido de lotes del usuario */}
          <View style={styles.loteSelectorCard}>
            <Text style={styles.loteSelectorTitle}>
              Lotes Activos ({misLotes.length}):
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.loteSelectorRow}>
              {misLotes.slice(0, 12).map((item) => {
                const activo = item.lote_id === loteId;
                return (
                  <Pressable
                    key={item.lote_id}
                    style={[styles.loteChip, activo && styles.loteChipActive]}
                    onPress={() => {
                      setLoteId(item.lote_id);
                      setBanner(null);
                      setCalcFeedback(null);
                    }}
                  >
                    <Text style={[styles.loteChipText, activo && styles.loteChipTextActive]}>
                      {item.lote_id}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                style={[styles.loteChip, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                onPress={() => navigation.navigate('NuevoEnsayo')}
              >
                <Text style={[styles.loteChipText, { color: '#0284C7' }]}>+ Nuevo Lote</Text>
              </Pressable>

              <Pressable
                style={styles.loteChip}
                onPress={() => navigation.navigate('EnsayosArchivados')}
              >
                <Text style={styles.loteChipText}>📁 Ver Todos</Text>
              </Pressable>
            </ScrollView>
          </View>

          {/* Banner Inline (Web + Android) */}
          {banner ? (
            <View
              style={[
                styles.inlineBanner,
                banner.type === 'error'
                  ? styles.bannerError
                  : banner.type === 'warning'
                  ? styles.bannerWarning
                  : styles.bannerSuccess,
              ]}
            >
              <Text
                style={[
                  styles.inlineBannerText,
                  banner.type === 'error'
                    ? { color: '#991B1B' }
                    : banner.type === 'warning'
                    ? { color: '#92400E' }
                    : { color: '#166534' },
                ]}
              >
                {banner.text}
              </Text>
              {ensayoFinalizado && banner.type === 'success' ? (
                <Pressable
                  style={styles.bannerActionBtn}
                  onPress={() => navigation.navigate('EnsayosArchivados')}
                >
                  <Text style={styles.bannerActionBtnText}>Ver en Ensayos Archivados →</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {cargandoLote ? (
            <View style={styles.emptyCard}>
              <ActivityIndicator size="large" color="#0284C7" />
              <Text style={styles.emptySub}>Cargando datos del ensayo...</Text>
            </View>
          ) : !ensayoInfo ? (
            <View style={styles.emptyCard}>
              <ScientificIcon name="flask" size={44} color="#94A3B8" style={{ marginBottom: 10 }} />
              <Text style={styles.emptyTitle}>No hay ningún ensayo activo seleccionado</Text>
              <Text style={styles.emptySub}>
                Crea un nuevo ensayo de fermentación o inicia uno desde el Simulador What-If para comenzar a registrar lecturas de pH.
              </Text>
              <View style={styles.emptyActions}>
                <Pressable style={styles.btnPrimary} onPress={() => navigation.navigate('NuevoEnsayo')}>
                  <Text style={styles.btnPrimaryText}>+ Nuevo Ensayo</Text>
                </Pressable>
                <Pressable style={styles.btnSecondary} onPress={() => navigation.navigate('Simulacion')}>
                  <Text style={styles.btnSecondaryText}>Simulador What-If</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              {/* Encabezado del Ensayo Activo */}
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderTop}>
                  <View>
                    <View style={styles.eyebrowRow}>
                      <ScientificIcon name="clock" size={13} color="#0284C7" style={{ marginRight: 5 }} />
                      <Text style={styles.eyebrow}>
                        {esReferencia
                          ? 'Lote Científico de Referencia (Solo Lectura)'
                          : esOtroInvestigador
                          ? 'Ensayo de Otro Investigador (Solo Lectura)'
                          : ensayoFinalizado
                          ? 'Ensayo Finalizado'
                          : 'Monitoreo Cinético en Vivo'}
                      </Text>
                    </View>
                    <Text style={styles.loteTitle}>{ensayoInfo.lote_id}</Text>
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
                  Responsable: {ensayoInfo.investigador}
                  {ensayoInfo.usuario_email ? ` (${ensayoInfo.usuario_email})` : ''} • Matriz:{' '}
                  {String(ensayoInfo.tipo_sustrato).toUpperCase()} ({String(ensayoInfo.tipo_azucar).toUpperCase()}) • Temp:{' '}
                  {ensayoInfo.temperatura_c} °C • Inóculo: {ensayoInfo.masa_inoculo_g} g en {ensayoInfo.volumen_ml} mL
                </Text>
              </View>

              {esSoloLectura && (
                <View style={styles.soloLecturaBanner}>
                  <Text style={styles.soloLecturaTitle}>
                    {esReferencia
                      ? '🔬 Lote Científico de Referencia ULEAM (Solo Lectura)'
                      : '🔒 Modo Solo Lectura (Privacidad de Cuenta)'}
                  </Text>
                  <Text style={styles.soloLecturaText}>
                    {esReferencia
                      ? 'Este lote pertenece a la matriz experimental certificada del Dr. Stalin Santacruz y está protegido en modo solo lectura.'
                      : `Este lote pertenece a ${ensayoInfo.investigador} (${ownerEmailNorm}). Puedes inspeccionar la curva y exportar reportes PDF/CSV/JSON, pero solo su creador puede agregar lecturas o editarlo.`}
                  </Text>
                </View>
              )}

              {/* Alertas Biológicas */}
              {fueraDeRangoTermico && (
                <View style={styles.alertaTermica}>
                  <Text style={styles.alertaTermicaTitulo}>⚠️ ALERTA DE CONTROL TÉRMICO</Text>
                  <Text style={styles.alertaTermicaTexto}>
                    La temperatura medida ({tempActual.toFixed(1)} °C) está fuera del rango óptimo de fermentación (41.0 °C – 43.0 °C). Ajuste el baño termostático.
                  </Text>
                </View>
              )}

              {phCorteAlcanzado && (
                <View style={styles.alertaCorte}>
                  <Text style={styles.alertaCorteTitulo}>🛑 ¡pH DE CORTE (4.50) ALCANZADO!</Text>
                  <Text style={styles.alertaCorteTexto}>
                    La acidificación láctea ha concluido. Suspenda la incubación en caliente y registre la viscosidad final.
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
                    <Text style={styles.recalibItemVal}>
                      {estimacion.efectoBuffer ? 'Meseta 5.0–5.3' : `${estimacion.tiempoCorteHoras} h`}
                    </Text>
                    <Text style={styles.recalibItemSub}>
                      {estimacion.efectoBuffer ? 'Efecto buffer activo' : `~${estimacion.tiempoCorteMinutos} minutos`}
                    </Text>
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

              {/* Gráfico Cinético en Tiempo Real */}
              <KineticCurveChart
                titulo={`Curva Cinética Recalibrada por IA: ${ensayoInfo.lote_id}`}
                subtitulo={
                  estimacion.efectoBuffer
                    ? 'Puntos reales de matraz frente a meseta amortiguada (almendra)'
                    : `Puntos reales de matraz contrastados con proyección Hill hacia corte 4.50 (~${estimacion.tiempoCorteHoras} h)`
                }
                tiempoCorteMinutos={estimacion.tiempoCorteMinutos}
                lecturasReales={lecturas}
                puntos={curvaGrafico}
              />

              {/* Escala Reológica de Firmeza del Gel */}
              <RheologyMeter viscosidadMpaS={viscosidadMostrar} />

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
                            setMinutosInput(sanitizeDecimal(val));
                            setCalcFeedback(null);
                          }}
                          keyboardType="numeric"
                          placeholder="Minutos"
                        />
                      </View>
                    </View>

                    {calcFeedback ? <Text style={styles.timeFeedbackText}>{calcFeedback}</Text> : null}
                  </View>

                  <View style={styles.inputRow}>
                    <View style={styles.inputCol}>
                      <Text style={styles.inputLabel}>pH medido</Text>
                      <TextInput
                        style={styles.textInput}
                        value={phInput}
                        onChangeText={(val) => setPhInput(sanitizeDecimal(val))}
                        keyboardType="decimal-pad"
                        placeholder="5.80"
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
                        placeholder="Opcional"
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
                        <Text style={styles.btnGuardarLecturaText}>Guardar Lectura y Recalibrar</Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              )}

              {/* Cierre y Viscosidad Final */}
              {!ensayoFinalizado && !esSoloLectura && (
                <View style={styles.cierreCard}>
                  <Text style={styles.sectionTitle}>Corte & Viscosidad Final (opcional / al finalizar)</Text>
                  <Text style={styles.cierreDesc}>
                    Al alcanzar el corte en pH 4.50, registre la viscosidad Brookfield (rotor 4, 60 rpm) y concluya el ensayo:
                  </Text>
                  <Text style={styles.cienciaNota}>
                    Fluido tixotrópico: trasvasar la muestra desestabiliza temporalmente el coágulo; medir viscosidad al final tras reposo refrigerado.
                  </Text>

                  <View style={styles.cierreRow}>
                    <TextInput
                      style={[styles.textInput, { flex: 1, marginRight: 8 }]}
                      value={viscosidadFinalInput}
                      onChangeText={(val) => setViscosidadFinalInput(sanitizeDecimal(val))}
                      keyboardType="decimal-pad"
                      placeholder={`Ej. ${viscosidadMostrar} mPa·s`}
                    />
                    <Pressable
                      style={[styles.btnFinalizar, finalizando && styles.btnDisabled]}
                      onPress={handleFinalizarEnsayo}
                      disabled={finalizando}
                    >
                      {finalizando ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <>
                          <ScientificIcon name="check" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                          <Text style={styles.btnFinalizarText}>Concluir Ensayo</Text>
                        </>
                      )}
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

                {lecturas.length === 0 ? (
                  <Text style={[styles.emptySub, { textAlign: 'center', paddingVertical: 14 }]}>
                    Aún no hay lecturas registradas para este lote.
                  </Text>
                ) : (
                  lecturas.map((item, idx) => {
                    const m = Number(item.tiempo_minutos ?? item.minutos ?? 0);
                    const ph = Number(item.ph ?? 6.25);
                    const t = Number(item.temperatura ?? ensayoInfo.temperatura_c ?? 42.0);
                    const bx = item.indice_refraccion;

                    return (
                      <View key={`${m}-${idx}`} style={styles.tablaFila}>
                        <Text style={styles.td}>
                          {m} min ({(m / 60).toFixed(1)} h)
                        </Text>
                        <Text
                          style={[
                            styles.td,
                            { fontWeight: '700', color: ph <= 4.5 ? '#DC2626' : '#0284C7' },
                          ]}
                        >
                          {ph.toFixed(2)}
                        </Text>
                        <Text style={styles.td}>{t.toFixed(1)} °C</Text>
                        <Text style={styles.td}>{bx !== null && bx !== undefined ? `${bx}°Bx` : '--'}</Text>
                        <View style={[styles.td, { flex: 0.6, alignItems: 'center' }]}>
                          {idx > 0 && !esSoloLectura && !ensayoFinalizado ? (
                            <Pressable style={styles.delBtn} onPress={() => handleEliminarLectura(m)}>
                              <Text style={styles.delBtnText}>✕</Text>
                            </Pressable>
                          ) : (
                            <Text style={{ fontSize: 10, color: '#94A3B8' }}>
                              {idx === 0 ? 'T0' : esSoloLectura ? '🔒' : '—'}
                            </Text>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </>
          )}
        </View>

        <FooterBar />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' },
  desktopContainer: { maxWidth: 1360, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 20 },
  loteSelectorCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 12, marginBottom: 14 },
  loteSelectorTitle: { fontSize: 11.5, fontWeight: '800', color: '#475569', marginBottom: 8 },
  loteSelectorRow: { flexDirection: 'row', gap: 8 },
  loteChip: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  loteChipActive: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  loteChipText: { fontSize: 11.5, fontWeight: '700', color: '#334155' },
  loteChipTextActive: { color: '#FFFFFF' },
  inlineBanner: { borderRadius: 10, borderWidth: 1, padding: 12, marginBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  bannerSuccess: { backgroundColor: '#DCFCE7', borderColor: '#4ADE80' },
  bannerError: { backgroundColor: '#FEE2E2', borderColor: '#F87171' },
  bannerWarning: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
  inlineBannerText: { fontSize: 12.5, fontWeight: '700', flex: 1 },
  bannerActionBtn: { backgroundColor: '#059669', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6 },
  bannerActionBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  soloLecturaBanner: { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, padding: 12, marginBottom: 14 },
  soloLecturaTitle: { fontSize: 13, fontWeight: '800', color: '#92400E', marginBottom: 4 },
  soloLecturaText: { fontSize: 12, color: '#78350F', lineHeight: 17 },
  emptyCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, padding: 32, alignItems: 'center', marginBottom: 20 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 6, textAlign: 'center' },
  emptySub: { fontSize: 12.5, color: '#64748B', textAlign: 'center', maxWidth: 460, lineHeight: 18 },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 16, flexWrap: 'wrap', justifyContent: 'center' },
  btnPrimary: { backgroundColor: '#0284C7', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  btnSecondary: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  btnSecondaryText: { color: '#B45309', fontSize: 13, fontWeight: '800' },
  cardHeader: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md, ...theme.shadows.card },
  cardHeaderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  eyebrow: { fontSize: 11, fontWeight: '800', color: '#0284C7', textTransform: 'uppercase' },
  loteTitle: { fontSize: 22, fontWeight: '800', color: '#0F172A' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  exportBadges: { flexDirection: 'row', gap: 6 },
  exportPill: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1', borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center' },
  exportPillText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  subMeta: { fontSize: 11.5, color: '#64748B', lineHeight: 16, marginTop: 2 },
  alertaTermica: { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1.5, borderRadius: theme.radii.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  alertaTermicaTitulo: { color: '#B45309', fontWeight: '800', fontSize: 12.5, marginBottom: 2 },
  alertaTermicaTexto: { color: '#92400E', fontSize: 12, lineHeight: 16 },
  alertaCorte: { backgroundColor: '#FEE2E2', borderColor: '#EF4444', borderWidth: 1.5, borderRadius: theme.radii.md, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  alertaCorteTitulo: { color: '#B91C1C', fontWeight: '800', fontSize: 13, marginBottom: 2 },
  alertaCorteTexto: { color: '#7F1D1D', fontSize: 12, lineHeight: 16 },
  kpiRow: { flexDirection: 'row', gap: 10, marginBottom: theme.spacing.md },
  kpiBox: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.md, padding: theme.spacing.md, alignItems: 'center', ...theme.shadows.card },
  kpiLabel: { fontSize: 11, color: '#64748B', fontWeight: '700' },
  kpiVal: { fontSize: 28, fontWeight: '800', color: '#0284C7', marginVertical: 4 },
  kpiSub: { fontSize: 10.5, color: '#94A3B8' },
  recalibCard: { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD', borderWidth: 1.5, borderRadius: theme.radii.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  recalibHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 },
  recalibTitleRow: { flexDirection: 'row', alignItems: 'center' },
  recalibTitle: { fontSize: 13, fontWeight: '800', color: '#0369A1' },
  recalibBadge: { backgroundColor: '#E0F2FE', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, borderWidth: 1, borderColor: '#7DD3FC' },
  recalibBadgeText: { fontSize: 10, fontWeight: '800', color: '#0369A1' },
  recalibGrid: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  recalibItem: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: theme.radii.sm, padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  recalibItemLabel: { fontSize: 10.5, color: '#64748B', fontWeight: '700', textAlign: 'center' },
  recalibItemVal: { fontSize: 20, fontWeight: '800', color: '#0284C7', marginVertical: 2 },
  recalibItemSub: { fontSize: 10, color: '#64748B' },
  recalibDiagText: { fontSize: 11.5, color: '#0C4A6E', backgroundColor: '#E0F2FE', padding: 8, borderRadius: 6, lineHeight: 16 },
  formCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md, ...theme.shadows.card },
  sectionTitle: { fontSize: 13.5, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  timeAssistantCard: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, marginBottom: 12 },
  timeAssistantHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  timeAssistantTitleRow: { flexDirection: 'row', alignItems: 'center' },
  timeAssistantTitle: { fontSize: 11.5, fontWeight: '700', color: '#0369A1' },
  btnHoraActual: { backgroundColor: '#E0F2FE', borderWidth: 1, borderColor: '#7DD3FC', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  btnHoraActualText: { fontSize: 11, fontWeight: '700', color: '#0369A1' },
  timeInputsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  timeInputSubCol: { flex: 1, minWidth: 140 },
  timeInputSubLabel: { fontSize: 10.5, color: '#64748B', fontWeight: '600', marginBottom: 4 },
  textInputSm: { height: 36, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, paddingHorizontal: 10, fontSize: 12.5, color: '#0F172A', backgroundColor: '#FFFFFF' },
  textInputSmBold: { height: 36, borderWidth: 1, borderColor: '#0284C7', borderRadius: 6, paddingHorizontal: 10, fontSize: 13, fontWeight: '700', color: '#0369A1', backgroundColor: '#F0F9FF' },
  timeFeedbackText: { fontSize: 11, color: '#0369A1', fontWeight: '600', marginTop: 6 },
  inputRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inputCol: { flex: 1, minWidth: 100 },
  inputLabel: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 },
  textInput: { height: 40, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.md, paddingHorizontal: 10, fontSize: 13, color: theme.colors.text, backgroundColor: '#FAFAFA' },
  btnGuardarLectura: { backgroundColor: '#0284C7', borderRadius: theme.radii.md, paddingVertical: 10, alignItems: 'center', marginTop: 12 },
  btnGuardarLecturaText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  btnDisabled: { opacity: 0.6 },
  cierreCard: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: theme.radii.lg, padding: theme.spacing.md, marginBottom: theme.spacing.md },
  cierreDesc: { fontSize: 11.5, color: '#92400E', marginBottom: 8, lineHeight: 16 },
  cienciaNota: { fontSize: 11.5, color: '#78350F', fontStyle: 'italic', marginBottom: 10, lineHeight: 16 },
  cierreRow: { flexDirection: 'row', alignItems: 'center' },
  btnRowFlex: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  btnFinalizar: { backgroundColor: '#D97706', paddingVertical: 10, paddingHorizontal: 14, borderRadius: theme.radii.md, flexDirection: 'row', alignItems: 'center' },
  btnFinalizarText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  historialCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.lg, padding: theme.spacing.md, ...theme.shadows.card },
  tablaHeader: { flexDirection: 'row', borderBottomWidth: 1.5, borderBottomColor: '#E2E8F0', paddingBottom: 6, marginBottom: 4 },
  tablaFila: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F8FAFC', paddingVertical: 6, alignItems: 'center' },
  th: { flex: 1, fontSize: 11, fontWeight: '700', color: '#64748B', textAlign: 'center' },
  td: { flex: 1, fontSize: 12, color: '#334155', textAlign: 'center' },
  delBtn: { backgroundColor: '#FEE2E2', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  delBtnText: { color: '#B91C1C', fontSize: 11, fontWeight: '700' },
});
