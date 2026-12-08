/**
 * Servicio de Gestión de Ensayos y Lotes Experimentales — PrediYogur
 * Cátedra de Química de Alimentos (ULEAM)
 * 
 * Implementa la lógica de negocio para:
 * - Creación, listado y consulta de lotes experimentales
 * - Registro continuo de lecturas periódicas de laboratorio (pH, temp, Brix)
 * - Recálculo dinámico en tiempo real ante nuevas mediciones
 * - Exportación de series temporales en formato CSV y JSON
 */

const {
  guardarEnsayoLaboratorio,
  listarEnsayosLaboratorio,
  obtenerEnsayoLaboratorio,
  registrarLecturaEnEnsayo,
  eliminarEnsayoLaboratorio,
  eliminarLecturaDeEnsayo,
  finalizarEnsayoLaboratorioSQLite,
  archivarEnsayoLaboratorioSQLite,
  guardarPrediccion,
  registrarAuditoriaSQLite,
  listarAuditoriaSQLite,
  obtenerUltimoUsuarioActivoSQLite,
} = require('../ai/sqliteStore');
const {
  predecirTiempoCorte,
  predecirViscosidad,
  generarTrayectoria,
  recalibrarTrayectoriaDinamica,
} = require('../ai/fermentationPredictor');
const {
  validarParametrosSimulacion,
  validarLecturaFisicoquimica,
} = require('../validators/fermentationValidator');
const { generarReportePDF } = require('./pdfReport.service');

/**
 * Obtiene el listado de ensayos con soporte para filtrado por correo de usuario
 * @param {string|null} filtroEmail
 */
function listarEnsayos(filtroEmail = null) {
  return listarEnsayosLaboratorio(100, filtroEmail);
}

/**
 * Obtiene el detalle de un ensayo junto a su proyección cinética recalculada
 * @param {string} loteId
 */
function obtenerEnsayoDetalle(loteId) {
  const trial = obtenerEnsayoLaboratorio(loteId);
  if (!trial) {
    const error = new Error(`El ensayo con lote '${loteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }

  const rec = recalibrarTrayectoriaDinamica({
    configuracion: {
      temperaturaC: trial.temperatura_c,
      masaInoculoG: trial.masa_inoculo_g,
      volumenMl: trial.volumen_ml,
      tipoSustrato: trial.tipo_sustrato,
      tipoAzucar: trial.tipo_azucar,
    },
    lecturas: trial.lecturas,
    intervaloMinutos: 15,
  });

  return {
    trial,
    recalibracion: rec,
    curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
    curvaProyeccion: rec.curvaProyeccion,
  };
}

const OFFICIAL_REFERENCE_LOTS = new Set([
  'LOTE-CHV-40-2.5',
  'LOTE-CHV-40-7.5',
  'LOTE-CHV-42-2.5',
  'LOTE-CHV-42-7.5',
  'LOTE-CHV-44-2.5',
  'LOTE-CHV-44-7.5',
]);

/**
 * Verifica de forma centralizada y fail-closed que el usuario autenticado tenga permisos para mutar un ensayo.
 * Los lotes científicos de referencia son estrictamente de solo lectura para todos los usuarios.
 */
function verificarPermisoMutacion(trial, usuarioAuth, accion = 'modificar') {
  if (!trial) return;
  const loteCodigo = String(trial.lote_id || trial.codigo || '').trim();
  const esReferencia =
    Boolean(trial.es_referencia_cientifica) ||
    OFFICIAL_REFERENCE_LOTS.has(loteCodigo);

  if (esReferencia) {
    const error = new Error(
      `Operación denegada: el lote '${loteCodigo}' es un ensayo científico de referencia oficial ULEAM y es de solo lectura.`
    );
    error.statusCode = 403;
    error.errorCode = 'REFERENCE_TRIAL_PROTECTED';
    throw error;
  }

  const emailAuth = String(usuarioAuth?.email || '').trim().toLowerCase();
  const idAuth = usuarioAuth?.id !== undefined && usuarioAuth?.id !== null ? String(usuarioAuth.id).trim() : '';
  if (!emailAuth && !idAuth) {
    const error = new Error(`Acceso denegado: se requiere autenticación válida para ${accion} este ensayo.`);
    error.statusCode = 401;
    error.errorCode = 'UNAUTHORIZED';
    throw error;
  }

  const rol = String(usuarioAuth?.rol || '').toLowerCase();
  const esAdmin = ['admin', 'administrador'].includes(rol);
  const emailOwner = String(trial.usuario_email || '').trim().toLowerCase();
  const idOwner = trial.usuario_id !== undefined && trial.usuario_id !== null ? String(trial.usuario_id).trim() : '';

  if ((!emailOwner || emailOwner === 'laboratorio@uleam.edu.ec') && !idOwner) {
    if (!esAdmin) {
      const error = new Error(`Acceso denegado: solo un administrador puede ${accion} un ensayo institucional sin propietario.`);
      error.statusCode = 403;
      error.errorCode = 'PRIVACY_FORBIDDEN';
      throw error;
    }
    return;
  }

  const esUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v);
  const coincideEmail = Boolean(emailAuth && emailOwner && emailAuth === emailOwner);
  const coincideUuid = Boolean(esUuid(idAuth) && esUuid(idOwner) && idAuth.toLowerCase() === idOwner.toLowerCase());

  if (!coincideEmail && !coincideUuid) {
    const error = new Error(
      `Acceso denegado: solo el autor propietario del ensayo '${loteCodigo}' puede ${accion} este registro.`
    );
    error.statusCode = 403;
    error.errorCode = 'PRIVACY_FORBIDDEN';
    throw error;
  }
}

/**
 * Escapa un valor de celda CSV según RFC 4180 y previene Formula Injection (=, +, -, @)
 */
function escaparCeldaCsv(valor) {
  if (valor === undefined || valor === null) return '';
  let str = String(valor);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Registra un nuevo ensayo experimental en el sistema
 * @param {Object} body
 * @param {Object|null} usuarioAuth
 */
function crearNuevoEnsayo(body, usuarioAuth = null) {
  const validacion = validarParametrosSimulacion(body);
  if (!validacion.esValido) {
    const error = new Error('Parámetros fisicoquímicos fuera de rango biológico.');
    error.statusCode = 400;
    error.errorCode = 'VALIDATION_ERROR';
    error.errores = validacion.errores;
    throw error;
  }

  const params = validacion.parametrosSaneados;
  const loteId = String(body.lote_id || body.loteId || 'LOTE-EXP-' + Date.now()).trim();
  // Prevenir sobrescritura silenciosa de lotes existentes (409 Conflict)
  const existente = obtenerEnsayoLaboratorio(loteId);
  if (existente) {
    const error = new Error(`Ya existe un ensayo registrado con el código '${loteId}'. Use otro código o actualice el existente.`);
    error.statusCode = 409;
    error.errorCode = 'TRIAL_ALREADY_EXISTS';
    throw error;
  }

  // Derivar identidad prioritariamente desde el JWT autenticado (prevención de impersonación)
  const investigador = String(
    body.investigador ||
    (usuarioAuth && `${usuarioAuth.nombre || ''} ${usuarioAuth.apellidos || ''}`.trim()) ||
    'Lab. Química de Alimentos — ULEAM'
  ).trim();

  let usuarioEmail = ((usuarioAuth && usuarioAuth.email) || body.usuario_email || '').trim().toLowerCase();
  let usuarioId = (usuarioAuth && usuarioAuth.id) || body.usuario_id || null;

  if (!usuarioEmail) {
    if (investigador.toLowerCase().includes('santacruz')) {
      usuarioEmail = 'dr.santacruz@uleam.edu.ec';
      usuarioId = 1;
    } else {
      usuarioEmail = 'laboratorio@uleam.edu.ec';
      usuarioId = null;
    }
  }

  const corte = predecirTiempoCorte({
    temperaturaC: params.temperaturaC,
    masaInoculoG: params.masaInoculoG,
    volumenMl: params.volumenMl,
    tipoSustrato: params.tipoSustrato,
    tipoAzucar: params.tipoAzucar,
    ratioGlucosa: params.ratioGlucosa,
  });

  const visco = predecirViscosidad({
    temperaturaC: params.temperaturaC,
    masaInoculoG: params.masaInoculoG,
    volumenMl: params.volumenMl,
    tipoSustrato: params.tipoSustrato,
  });

  const trayectoria = generarTrayectoria({
    temperaturaC: params.temperaturaC,
    masaInoculoG: params.masaInoculoG,
    volumenMl: params.volumenMl,
    tipoSustrato: params.tipoSustrato,
    tipoAzucar: params.tipoAzucar,
    ratioGlucosa: params.ratioGlucosa,
    intervaloMinutos: 15,
  });

  const phInicialMatriz = trayectoria.curva?.[0]?.phPredicho || 6.25;
  const initialLecturas = [
    {
      tiempo_minutos: 0,
      ph: phInicialMatriz,
      temperatura: params.temperaturaC,
      indice_refraccion: null,
      registrado_en: new Date().toISOString(),
    },
  ];

  const azucarDetalle = params.cantidadAzucarG !== null && params.cantidadAzucarG !== undefined
    ? ` | Azúcar: ${params.tipoAzucar} (${params.cantidadAzucarG} g)`
    : (params.tipoAzucar ? ` | Azúcar: ${params.tipoAzucar}` : '');

  const trial = guardarEnsayoLaboratorio({
    lote_id: loteId,
    investigador,
    usuario_email: usuarioEmail,
    usuario_id: usuarioId,
    tipo_sustrato: params.tipoSustrato,
    tipo_azucar: params.tipoAzucar,
    cantidad_azucar_g: params.cantidadAzucarG,
    temperatura_c: params.temperaturaC,
    masa_inoculo_g: params.masaInoculoG,
    volumen_ml: params.volumenMl,
    porcentaje_inoculo: params.porcentajeInoculo,
    tiempo_corte_inicial_horas: corte.tiempoCorteHoras,
    tiempo_corte_inicial_minutos: corte.tiempoCorteMinutos,
    tiempo_corte_estimado_horas: corte.tiempoCorteHoras,
    tiempo_corte_estimado_minutos: corte.tiempoCorteMinutos,
    diferencia_minutos: 0,
    estado: 'EN_CURSO',
    lecturas: initialLecturas,
    diagnostico: `${corte.efectoBuffer ? corte.diagnostico_cinetico : visco.diagnostico}${azucarDetalle}`,
  });

  guardarPrediccion({
    lote_id: loteId,
    investigador,
    usuario_email: usuarioEmail,
    usuario_id: usuarioId,
    tipo_sustrato: params.tipoSustrato,
    tipo_azucar: params.tipoAzucar,
    temperatura_c: params.temperaturaC,
    masa_inoculo_g: params.masaInoculoG,
    volumen_ml: params.volumenMl,
    porcentaje_inoculo: params.porcentajeInoculo,
    tiempo_corte_horas: corte.tiempoCorteHoras,
    tiempo_corte_minutos: corte.tiempoCorteMinutos,
    viscosidad_predicha_mpas: visco.viscosidadPredichaMpaS,
    calidad_gel: visco.calidadGel,
    diagnostico: corte.efectoBuffer ? corte.diagnostico_cinetico : visco.diagnostico,
  });

  return {
    trial,
    corte,
    viscosidad: visco,
    curva: trayectoria.curva,
    advertencias: validacion.advertencias,
  };
}

/**
 * Agrega una lectura periódica a un ensayo existente y recalibra dinámicamente
 * @param {string} loteId
 * @param {Object} lecturaData
 * @param {Object|null} usuarioAuth
 */
function agregarLectura(loteId, lecturaData, usuarioAuth = null) {
  const trial = obtenerEnsayoLaboratorio(loteId);
  if (!trial) {
    const error = new Error(`El ensayo con lote '${loteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(trial, usuarioAuth, 'registrar lecturas en');

  const validacionLectura = validarLecturaFisicoquimica({
    minutos: lecturaData.tiempo_minutos !== undefined ? lecturaData.tiempo_minutos : lecturaData.minutos,
    ph: lecturaData.ph,
    temperatura: lecturaData.temperatura !== undefined ? lecturaData.temperatura : (lecturaData.temperatura_c ?? trial.temperatura_c),
    indice_refraccion: lecturaData.indice_refraccion !== undefined ? lecturaData.indice_refraccion : lecturaData.brix,
  });

  if (!validacionLectura.esValido) {
    const error = new Error(validacionLectura.errores.join(' ') || 'Lectura fisicoquímica inválida.');
    error.statusCode = 400;
    error.errorCode = 'VALIDATION_ERROR';
    error.errores = validacionLectura.errores;
    throw error;
  }

  const {
    minutos: min,
    ph,
    temperatura: temp,
    indice_refraccion: brix,
  } = validacionLectura.datosSaneados;

  const updatedLecturas = [...trial.lecturas];
  const idx = updatedLecturas.findIndex((l) => Number(l.tiempo_minutos !== undefined ? l.tiempo_minutos : l.minutos) === min);
  const readingEntry = {
    tiempo_minutos: min,
    ph,
    temperatura: temp,
    indice_refraccion: brix,
    registrado_en: new Date().toISOString(),
  };

  if (idx >= 0) {
    updatedLecturas[idx] = readingEntry;
  } else {
    updatedLecturas.push(readingEntry);
  }
  updatedLecturas.sort((a, b) => Number(a.tiempo_minutos) - Number(b.tiempo_minutos));

  const rec = recalibrarTrayectoriaDinamica({
    configuracion: {
      temperaturaC: trial.temperatura_c,
      masaInoculoG: trial.masa_inoculo_g,
      volumenMl: trial.volumen_ml,
      tipoSustrato: trial.tipo_sustrato,
      tipoAzucar: trial.tipo_azucar,
    },
    lecturas: updatedLecturas,
    intervaloMinutos: 15,
  });

  const updatedTrial = registrarLecturaEnEnsayo(loteId, readingEntry, rec);

  return {
    trial: updatedTrial,
    recalibracion: rec,
    curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
    curvaProyeccion: rec.curvaProyeccion,
  };
}

/**
 * Elimina una lectura específica y recalibra la proyección
 * @param {string} loteId
 * @param {number} min
 */
function eliminarLectura(loteId, min, usuarioAuth = null) {
  const minNum = Number(min);
  if (minNum === 0) {
    const error = new Error('No se puede eliminar la lectura de inicio (T0).');
    error.statusCode = 400;
    error.errorCode = 'VALIDATION_ERROR';
    throw error;
  }

  const trialPrevio = obtenerEnsayoLaboratorio(loteId);
  if (!trialPrevio) {
    const error = new Error(`El ensayo '${loteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(trialPrevio, usuarioAuth, 'eliminar lecturas de');

  const updatedTrial = eliminarLecturaDeEnsayo(loteId, minNum);
  if (!updatedTrial) {
    const error = new Error(`El ensayo '${loteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }

  const rec = recalibrarTrayectoriaDinamica({
    configuracion: {
      temperaturaC: updatedTrial.temperatura_c,
      masaInoculoG: updatedTrial.masa_inoculo_g,
      volumenMl: updatedTrial.volumen_ml,
      tipoSustrato: updatedTrial.tipo_sustrato,
      tipoAzucar: updatedTrial.tipo_azucar,
    },
    lecturas: updatedTrial.lecturas,
    intervaloMinutos: 15,
  });

  return {
    trial: updatedTrial,
    recalibracion: rec,
    curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
  };
}

/**
 * Elimina un ensayo experimental
 * @param {string} loteId
 * @param {Object|null} usuarioAuth
 */
function eliminarEnsayo(loteId, usuarioAuth = null) {
  const trial = obtenerEnsayoLaboratorio(loteId);
  if (!trial) {
    const error = new Error(`El ensayo con lote '${loteId}' no existe o ya fue eliminado.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(trial, usuarioAuth, 'eliminar');

  const ok = eliminarEnsayoLaboratorio(loteId);
  if (!ok) {
    const error = new Error(`El ensayo con lote '${loteId}' no existe o ya fue eliminado.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  return true;
}

/**
 * Genera el contenido para exportación en CSV, JSON o PDF (reporte científico oficial ULEAM)
 * @param {string} loteId
 * @param {string} formato
 */
async function exportarDatosEnsayo(loteId, formato = 'csv', usuarioAuth = null) {
  const trial = obtenerEnsayoLaboratorio(loteId);
  if (!trial) {
    const error = new Error(`El ensayo con lote '${loteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }

  const safeLote = String(loteId).replace(/[^a-zA-Z0-9._-]/g, '_');
  const formatoNorm = String(formato || 'csv').trim().toLowerCase();
  registrarAuditoriaSQLite({
    usuarioId: usuarioAuth?.id || null,
    usuarioEmail: usuarioAuth?.email || 'anonimo',
    accion: 'EXPORTAR_DATOS',
    entidadAfectada: 'ensayos',
    registroAfectadoId: trial.lote_id,
    datosPosteriores: { formato: formatoNorm, total_lecturas: (trial.lecturas || []).length },
  });

  if (formatoNorm === 'json') {
    return {
      tipo: 'json',
      filename: `${safeLote}_ensayo.json`,
      data: trial,
    };
  }

  if (formatoNorm === 'pdf') {
    const pdfBuffer = await generarReportePDF(trial);
    return {
      tipo: 'pdf',
      filename: `informe_cinetico_${safeLote}.pdf`,
      content: pdfBuffer,
    };
  }

  if (formatoNorm !== 'csv') {
    const error = new Error("Formato no soportado. Los formatos permitidos son 'csv', 'json' y 'pdf'.");
    error.statusCode = 400;
    error.errorCode = 'INVALID_FORMAT';
    throw error;
  }

  const headers = 'tiempo_minutos,ph,temperatura,indice_refraccion,fecha_registro';
  const rows = (trial.lecturas || []).map((l) => {
    const tiempoMinutos = l.tiempo_minutos !== undefined ? l.tiempo_minutos : (l.minutos !== undefined ? l.minutos : '');
    const ph = l.ph !== undefined && l.ph !== null ? l.ph : '';
    const temperatura = l.temperatura !== undefined && l.temperatura !== null
      ? l.temperatura
      : (l.temperatura_c !== undefined && l.temperatura_c !== null ? l.temperatura_c : '');
    const indiceRefraccion = l.indice_refraccion !== undefined && l.indice_refraccion !== null
      ? l.indice_refraccion
      : (l.brix !== undefined && l.brix !== null ? l.brix : '');
    const fechaRegistro = l.fecha_registro || l.registrado_en || l.created_at || '';

    return [tiempoMinutos, ph, temperatura, indiceRefraccion, fechaRegistro].map(escaparCeldaCsv).join(',');
  });

  return {
    tipo: 'csv',
    filename: `${safeLote}_cinetica.csv`,
    content: [headers, ...rows].join('\n'),
  };
}

/**
 * Finaliza un ensayo experimental en SQLite y Neon asignando estado completado y viscosidad
 * @param {string|number} idOLoteId
 * @param {number} viscosidadFinal
 * @param {Object|null} usuarioAuth
 */
function finalizarEnsayo(idOLoteId, viscosidadFinal, usuarioAuth = null) {
  const trial = obtenerEnsayoLaboratorio(idOLoteId);
  if (!trial) {
    const error = new Error(`El ensayo '${idOLoteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(trial, usuarioAuth, 'finalizar');

  const viscNum = viscosidadFinal !== undefined && viscosidadFinal !== null && viscosidadFinal !== ''
    ? Number(viscosidadFinal)
    : null;
  if (viscNum !== null && (Number.isNaN(viscNum) || viscNum < 50 || viscNum > 5500)) {
    const error = new Error('La viscosidad final debe estar en el rango científico [50 - 5500 mPa·s].');
    error.statusCode = 400;
    error.errorCode = 'VALIDATION_ERROR';
    throw error;
  }

  return finalizarEnsayoLaboratorioSQLite(idOLoteId, viscNum);
}

/**
 * Archiva un ensayo experimental cambiando su estado a 'archivado'
 * @param {string|number} idOLoteId
 * @param {Object|null} usuarioAuth
 */
function archivarEnsayo(idOLoteId, usuarioAuth = null) {
  const trial = obtenerEnsayoLaboratorio(idOLoteId);
  if (!trial) {
    const error = new Error(`El ensayo '${idOLoteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(trial, usuarioAuth, 'archivar');
  return archivarEnsayoLaboratorioSQLite(idOLoteId);
}

/**
 * Actualiza los metadatos o parámetros de un ensayo existente
 * @param {string|number} idOLoteId
 * @param {Object} cambios
 * @param {Object|null} usuarioAuth
 */
function actualizarEnsayo(idOLoteId, cambios = {}, usuarioAuth = null) {
  const actual = obtenerEnsayoLaboratorio(idOLoteId);
  if (!actual) {
    const error = new Error(`El ensayo '${idOLoteId}' no existe.`);
    error.statusCode = 404;
    error.errorCode = 'TRIAL_NOT_FOUND';
    throw error;
  }
  verificarPermisoMutacion(actual, usuarioAuth, 'actualizar');

  const estadoActualNorm = String(actual.estado || '').toLowerCase();
  if (['archivado', 'cancelado'].includes(estadoActualNorm)) {
    const error = new Error(`El ensayo '${actual.lote_id}' se encuentra en estado '${actual.estado}' y no puede editarse.`);
    error.statusCode = 400;
    error.errorCode = 'TRIAL_IMMUTABLE';
    throw error;
  }

  // Lista blanca de campos editables (prevención de Mass Assignment)
  const permitidos = {};
  if (cambios.investigador !== undefined) permitidos.investigador = String(cambios.investigador).trim().slice(0, 120);
  if (cambios.diagnostico !== undefined) permitidos.diagnostico = String(cambios.diagnostico).trim().slice(0, 1000);
  if (cambios.tipo_sustrato !== undefined) permitidos.tipo_sustrato = String(cambios.tipo_sustrato).trim().slice(0, 60);
  if (cambios.tipo_azucar !== undefined) permitidos.tipo_azucar = String(cambios.tipo_azucar).trim().slice(0, 60);
  if (cambios.cantidad_azucar_g !== undefined && cambios.cantidad_azucar_g !== null) {
    const azG = Number(cambios.cantidad_azucar_g);
    if (Number.isNaN(azG) || azG < 0 || azG > 500) {
      const error = new Error('cantidad_azucar_g debe estar entre 0 y 500 g.');
      error.statusCode = 400;
      error.errorCode = 'VALIDATION_ERROR';
      throw error;
    }
    permitidos.cantidad_azucar_g = azG;
  }

  const hayCambioFisico =
    cambios.temperatura_c !== undefined ||
    cambios.masa_inoculo_g !== undefined ||
    cambios.volumen_ml !== undefined;

  if (hayCambioFisico) {
    const validacion = validarParametrosSimulacion({
      temperatura_c: cambios.temperatura_c ?? actual.temperatura_c,
      masa_inoculo_g: cambios.masa_inoculo_g ?? actual.masa_inoculo_g,
      volumen_ml: cambios.volumen_ml ?? actual.volumen_ml,
      tipo_sustrato: permitidos.tipo_sustrato ?? actual.tipo_sustrato,
      tipo_azucar: permitidos.tipo_azucar ?? actual.tipo_azucar,
    });
    if (!validacion.esValido) {
      const error = new Error('Parámetros fisicoquímicos actualizados fuera de rango biológico.');
      error.statusCode = 400;
      error.errorCode = 'VALIDATION_ERROR';
      error.errores = validacion.errores;
      throw error;
    }
    permitidos.temperatura_c = validacion.parametrosSaneados.temperaturaC;
    permitidos.masa_inoculo_g = validacion.parametrosSaneados.masaInoculoG;
    permitidos.volumen_ml = validacion.parametrosSaneados.volumenMl;
    permitidos.porcentaje_inoculo = validacion.parametrosSaneados.porcentajeInoculo;
  }

  return guardarEnsayoLaboratorio({
    ...actual,
    ...permitidos,
    lote_id: actual.lote_id,
    usuario_email: actual.usuario_email,
    usuario_id: actual.usuario_id,
    es_referencia_cientifica: actual.es_referencia_cientifica,
    lecturas: actual.lecturas,
  });
}

/**
 * Consulta la bitácora de auditoría de operaciones
 */
function listarAuditoria(limite = 100) {
  return listarAuditoriaSQLite(limite);
}

module.exports = {
  verificarPermisoMutacion,
  listarEnsayos,
  obtenerEnsayoDetalle,
  crearNuevoEnsayo,
  actualizarEnsayo,
  agregarLectura,
  eliminarLectura,
  eliminarEnsayo,
  finalizarEnsayo,
  archivarEnsayo,
  exportarDatosEnsayo,
  listarAuditoria,
};
