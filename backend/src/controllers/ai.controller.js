/**
 * Controlador de Inteligencia Artificial y Cinética de Hill — PrediYogur
 * Cátedra de Química de Alimentos (ULEAM)
 * 
 * Controlador HTTP desacoplado: gestiona únicamente el ciclo de petición y respuesta (req, res, status codes)
 * y delega la lógica de cálculo biofísico y gestión de ensayos a kinetic.service.js y ensayos.service.js.
 */

const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { kineticService, ensayosService } = require('../services');
const { ensayoRepository } = require('../repositories');
const { recalibrarTrayectoriaDinamica } = require('../ai/fermentationPredictor');
const { esperarSincronizacionesNeon } = require('../ai/sqliteStore');

/**
 * Helper para extraer el usuario autenticado desde req.user o el token Bearer
 */
function extraerUsuarioDePeticion(req) {
  if (req.user && req.user.email) return req.user;
  const authHeader = req.headers['authorization'] || req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.substring(7).trim();
  if (!token) return null;
  try {
    const secret = process.env.JWT_SECRET || 'prediyogur_super_secret_key_2026';
    return jwt.verify(token, secret);
  } catch (_) {
    return null;
  }
}

/**
 * Verifica que solo el propietario del lote pueda modificarlo o eliminarlo.
 * Los lotes de otros investigadores o de referencia ULEAM quedan protegidos en modo solo lectura.
 */
function verificarPermisoEdicion(trial, req) {
  if (!trial) return;
  const usuarioAuth = extraerUsuarioDePeticion(req);
  const rawHint =
    req.body?.usuario_email ||
    req.query?.usuario_email ||
    req.headers['x-user-email'] ||
    null;
  const actorEmail = usuarioAuth?.email
    ? String(usuarioAuth.email).trim().toLowerCase()
    : (rawHint ? String(rawHint).trim().toLowerCase() : null);

  const ownerEmail = trial.usuario_email
    ? String(trial.usuario_email).trim().toLowerCase()
    : null;
  const esReferencia =
    Boolean(trial.es_referencia_cientifica) ||
    String(trial.lote_id || trial.codigo || '').startsWith('LOTE-CHV-00');

  if (esReferencia && (!actorEmail || actorEmail !== ownerEmail)) {
    const err = new Error(
      'Este lote de referencia científica de la ULEAM está protegido en modo solo lectura.'
    );
    err.statusCode = 403;
    err.errorCode = 'PRIVACY_FORBIDDEN';
    throw err;
  }

  if (usuarioAuth && ownerEmail && ownerEmail !== 'laboratorio@uleam.edu.ec') {
    if (actorEmail !== ownerEmail) {
      const err = new Error(
        `Acceso denegado (Privacidad): el lote '${trial.lote_id || trial.codigo}' pertenece a '${ownerEmail}' y solo su autor puede editarlo.`
      );
      err.statusCode = 403;
      err.errorCode = 'PRIVACY_FORBIDDEN';
      throw err;
    }
  } else if (
    actorEmail &&
    ownerEmail &&
    ownerEmail !== 'laboratorio@uleam.edu.ec' &&
    actorEmail !== ownerEmail
  ) {
    const err = new Error(
      `Acceso denegado (Privacidad): el lote '${trial.lote_id || trial.codigo}' pertenece a '${ownerEmail}'.`
    );
    err.statusCode = 403;
    err.errorCode = 'PRIVACY_FORBIDDEN';
    throw err;
  }
}

/**
 * Retorna las métricas científicas de validación del modelo (R², RMSE, MAE)
 */
const getModelMetrics = (_req, res, next) => {
  try {
    const metricas = kineticService.obtenerMetricasModelo();
    return res.status(200).json({
      success: true,
      data: metricas,
      message: 'Métricas de validación del modelo predictivo calculadas con éxito.',
      error: null,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Retorna el dataset experimental del Dr. Stalin Santacruz
 */
const getExperimentalDataset = (_req, res, next) => {
  try {
    const data = kineticService.obtenerDatasetExperimental();
    return res.status(200).json({
      success: true,
      data,
      message: 'Dataset experimental de laboratorio recuperado con éxito.',
      error: null,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Predice un punto cinético específico (pH y Brix a tiempo t) y tiempo de corte
 */
const predictPoint = (req, res, next) => {
  try {
    const resultado = kineticService.predecirPuntoCinético(req.body);
    return res.status(200).json({
      success: true,
      data: resultado,
      message: 'Predicción puntual calculada correctamente.',
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        errores: error.errores || undefined,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Simula la fermentación completa y calcula la trayectoria del modelo Hill
 */
const simulateTrajectory = async (req, res, next) => {
  try {
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const resultado = kineticService.simularTrayectoriaCompleta(req.body, usuarioAuth);
    try {
      await esperarSincronizacionesNeon();
    } catch (syncErr) {
      console.warn('[Serverless] Aviso al esperar sincronización de predicción en Neon:', syncErr.message);
    }
    return res.status(200).json({
      success: true,
      data: resultado,
      message: 'Simulación de fermentación generada exitosamente con el modelo de Hill.',
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        errores: error.errores || undefined,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Consulta el historial de simulaciones realizadas (Neon PostgreSQL + fallback SQLite)
 */
const getSavedSimulations = async (req, res, next) => {
  try {
    const limite = Number(req.query.limit || 50);
    let historial = null;

    if (pool.isNeonConfigured()) {
      try {
        const pgRes = await pool.query(
          `SELECT id, sqlite_id, lote_codigo AS lote_id, investigador, tipo_sustrato, tipo_azucar,
                  temperatura_c, masa_inoculo_g, volumen_ml, porcentaje_inoculo,
                  tiempo_corte_horas, tiempo_corte_minutos, viscosidad_predicha_mpas,
                  calidad_gel, diagnostico, ejecutado_en AS creado_en
           FROM predicciones
           ORDER BY ejecutado_en DESC
           LIMIT $1`,
          [limite]
        );
        if (pgRes && pgRes.rowCount > 0) {
          historial = pgRes.rows;
        }
      } catch (err) {
        console.warn('[AIController] Fallback a SQLite en getSavedSimulations:', err.message);
      }
    }

    if (!historial) {
      historial = kineticService.listarHistorialPredicciones(limite);
    }

    return res.status(200).json({
      success: true,
      data: {
        total: historial.length,
        historial,
      },
      message: 'Historial de simulaciones recuperado con éxito.',
      error: null,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Feedback Loop: Recibe un nuevo lote real finalizado para incorporarlo al dataset
 */
const submitFeedbackBatch = async (req, res, next) => {
  try {
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const resultado = kineticService.registrarLoteFeedback(req.body, usuarioAuth);
    try {
      await esperarSincronizacionesNeon();
    } catch (syncErr) {
      console.warn('[Serverless] Aviso al esperar sincronización de feedback en Neon:', syncErr.message);
    }
    return res.status(201).json({
      success: true,
      data: resultado,
      message: resultado.mensaje,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        errores: error.errores || undefined,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Recalibra dinámicamente la trayectoria de fermentación a partir de lecturas observadas
 */
const recalibrateDynamicTrajectory = (req, res, next) => {
  try {
    const rec = kineticService.recalibrarDinamica(req.body);
    const adelantoORetraso = rec.deltaMinutos < -3 ? 'adelanto' : (rec.deltaMinutos > 3 ? 'retraso' : 'nominal');
    let confianza = 'Baja (± 30 min)';
    if (rec.margenIncertidumbreMinutos <= 5) confianza = 'Muy Alta (± 4 min)';
    else if (rec.margenIncertidumbreMinutos <= 10) confianza = 'Alta (± 8 min)';
    else if (rec.margenIncertidumbreMinutos <= 20) confianza = 'Media (± 15 min)';

    return res.status(200).json({
      success: true,
      data: {
        ...rec,
        prediccionCorte: {
          tiempoCorteInicialMinutos: rec.tiempoCorteInicialMinutos,
          tiempoCorteInicialHoras: rec.tiempoCorteInicialHoras,
          tiempoCorteRecalibradoMinutos: rec.tiempoCorteRecalibradoMinutos,
          tiempoCorteRecalibradoHoras: rec.tiempoCorteRecalibradoHoras,
          diferenciaMinutos: rec.deltaMinutos,
          adelantoORetraso,
          razonVelocidad: rec.factorVelocidadKinetic,
          margenIncertidumbreMinutos: rec.margenIncertidumbreMinutos,
          confianzaEstimacion: confianza,
          diagnostico: rec.diagnostico,
        },
        curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
        curvaProyeccion: rec.curvaProyeccion,
        curvaTeoricaInicial: rec.curvaTeoricaOriginal,
      },
      message: 'Recalibración dinámica en tiempo real completada con éxito.',
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        errores: error.errores || undefined,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Lista todos los ensayos experimentales ordenados cronológicamente (Neon PostgreSQL + SQLite)
 */
const listTrials = async (req, res, next) => {
  try {
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const { usuario_email, mis_ensayos } = req.query || {};

    let filtroEmail = null;
    if (usuario_email && String(usuario_email).trim()) {
      filtroEmail = String(usuario_email).trim().toLowerCase();
    } else if (mis_ensayos === 'true' || mis_ensayos === '1') {
      if (usuarioAuth && usuarioAuth.email) {
        filtroEmail = usuarioAuth.email.toLowerCase();
      }
    }

    const trials = await ensayoRepository.listar(filtroEmail);
    return res.status(200).json({
      success: true,
      data: {
        total: trials.length,
        filtro_usuario: filtroEmail || 'todos',
        trials,
      },
      message: filtroEmail
        ? `Listado de ensayos propios filtrados para '${filtroEmail}'.`
        : 'Listado de ensayos de laboratorio sincronizado.',
      error: null,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Obtiene un ensayo específico con su proyección cinética recalculada (Neon + SQLite)
 */
const getTrial = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    const trial = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!trial) {
      return res.status(404).json({
        success: false,
        data: null,
        message: `El ensayo con lote '${loteId}' no existe.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }

    const rec = recalibrarTrayectoriaDinamica({
      configuracion: {
        temperaturaC: trial.temperatura_c,
        masaInoculoG: trial.masa_inoculo_g,
        volumenMl: trial.volumen_ml,
        tipoSustrato: trial.tipo_sustrato,
        tipoAzucar: trial.tipo_azucar,
      },
      lecturas: trial.lecturas || [],
      intervaloMinutos: 15,
    });

    return res.status(200).json({
      success: true,
      data: {
        trial,
        recalibracion: rec,
        curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
        curvaProyeccion: rec.curvaProyeccion,
      },
      message: `Ensayo '${loteId}' recuperado con proyección cinética actualizada.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Crea un nuevo ensayo experimental y lo persiste en SQLite + Neon PostgreSQL
 */
const createTrial = async (req, res, next) => {
  try {
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const candidateLote = req.body?.lote_id || req.body?.loteId || req.body?.codigo;
    if (candidateLote) {
      const existente = await ensayoRepository.buscarPorIdOCodigo(candidateLote);
      if (existente) {
        verificarPermisoEdicion(existente, req);
      }
    }

    const resultado = ensayosService.crearNuevoEnsayo(req.body, usuarioAuth);
    const trialSync = await ensayoRepository.guardar(resultado.trial);
    const loteId = trialSync.lote_id;
    return res.status(201).json({
      success: true,
      data: {
        ...resultado,
        trial: trialSync,
      },
      message: `¡Ensayo '${loteId}' creado y sincronizado con éxito!`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        errores: error.errores || undefined,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Agrega una lectura periódica a un ensayo existente y recalibra dinámicamente
 */
const addTrialReading = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    const existente = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!existente) {
      return res.status(404).json({
        success: false,
        data: null,
        message: `El ensayo con lote '${loteId}' no existe.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }
    verificarPermisoEdicion(existente, req);
    await ensayoRepository.asegurarEnSQLite(loteId);

    const resultado = ensayosService.agregarLectura(loteId, req.body);
    const min = Number(req.body.tiempo_minutos !== undefined ? req.body.tiempo_minutos : req.body.minutos);
    const trialSync = await ensayoRepository.registrarLectura(
      loteId,
      {
        tiempo_minutos: min,
        ph: Number(req.body.ph),
        temperatura: Number(req.body.temperatura !== undefined ? req.body.temperatura : existente.temperatura_c),
        indice_refraccion: req.body.indice_refraccion !== undefined ? req.body.indice_refraccion : req.body.brix,
      },
      resultado.recalibracion
    );

    return res.status(200).json({
      success: true,
      data: {
        ...resultado,
        trial: trialSync,
      },
      message: `Lectura en minuto ${min} guardada con éxito y proyección recalibrada.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Elimina un ensayo experimental (verificando propiedad)
 */
const deleteTrial = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    const existente = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!existente) {
      return res.status(404).json({
        success: false,
        message: `El ensayo con lote '${loteId}' no existe o ya fue eliminado.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }
    verificarPermisoEdicion(existente, req);

    await ensayoRepository.eliminar(loteId);
    return res.status(200).json({
      success: true,
      message: `Ensayo '${loteId}' eliminado exitosamente.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Elimina una lectura específica de un ensayo y recalcula la trayectoria
 */
const deleteTrialReading = async (req, res, next) => {
  try {
    const { loteId, min } = req.params;
    const minNum = Number(min);
    const existente = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!existente) {
      return res.status(404).json({
        success: false,
        message: `El ensayo '${loteId}' no existe.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }
    verificarPermisoEdicion(existente, req);

    if (minNum === 0) {
      return res.status(400).json({
        success: false,
        message: 'No se puede eliminar la lectura de inicio (T0).',
        error: 'VALIDATION_ERROR',
      });
    }

    const updatedTrial = await ensayoRepository.eliminarLectura(loteId, minNum);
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

    return res.status(200).json({
      success: true,
      data: {
        trial: updatedTrial,
        recalibracion: rec,
        curvaRecalibrada: rec.curvaCompleta || rec.curvaProyeccion,
      },
      message: `Lectura en minuto ${min} eliminada con éxito.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Exporta las lecturas y datos de un ensayo en formato CSV, JSON o PDF (reporte académico)
 */
const exportTrialData = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    await ensayoRepository.asegurarEnSQLite(loteId);
    const formato = String(req.query.formato || 'csv').trim().toLowerCase();
    const resultado = await ensayosService.exportarDatosEnsayo(loteId, formato);

    if (resultado.tipo === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${resultado.filename}"`);
      return res.status(200).json({
        success: true,
        data: resultado.data,
      });
    }

    if (resultado.tipo === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${resultado.filename}"`);
      res.setHeader('Content-Length', resultado.content.length);
      return res.status(200).send(resultado.content);
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${resultado.filename}"`);
    return res.status(200).send(resultado.content);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Actualiza un ensayo experimental existente (verificando propiedad)
 */
const updateTrial = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    const existente = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!existente) {
      return res.status(404).json({
        success: false,
        data: null,
        message: `El ensayo '${loteId}' no existe.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }
    verificarPermisoEdicion(existente, req);
    await ensayoRepository.asegurarEnSQLite(loteId);

    const estadoSolicitado = String(req.body?.estado || '').toLowerCase();
    let trial;
    if ((estadoSolicitado === 'finalizado' || estadoSolicitado === 'completado') && req.body?.viscosidad_final !== undefined && req.body?.viscosidad_final !== null) {
      trial = await ensayoRepository.finalizar(loteId, Number(req.body.viscosidad_final));
    } else {
      const updatedLocal = ensayosService.actualizarEnsayo(loteId, req.body || {});
      trial = await ensayoRepository.guardar(updatedLocal);
    }

    return res.status(200).json({
      success: true,
      data: { trial },
      message: `Ensayo '${loteId}' actualizado exitosamente.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Archiva un ensayo experimental cambiando su estado a 'archivado' (verificando propiedad)
 */
const archiveTrial = async (req, res, next) => {
  try {
    const { loteId } = req.params;
    const existente = await ensayoRepository.buscarPorIdOCodigo(loteId);
    if (!existente) {
      return res.status(404).json({
        success: false,
        data: null,
        message: `El ensayo '${loteId}' no existe.`,
        error: 'TRIAL_NOT_FOUND',
      });
    }
    verificarPermisoEdicion(existente, req);

    const trial = await ensayoRepository.archivar(loteId);
    return res.status(200).json({
      success: true,
      data: { trial },
      message: `Ensayo '${loteId}' archivado exitosamente.`,
      error: null,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        data: null,
        message: error.message,
        error: error.errorCode || 'ERROR',
      });
    }
    return next(error);
  }
};

/**
 * Consulta la bitácora de auditoría de operaciones del sistema (Neon + fallback SQLite)
 */
const getAuditLogs = async (req, res, next) => {
  try {
    const limite = Number(req.query?.limit || 100);
    const logs = await ensayoRepository.listarAuditoria(limite);
    return res.status(200).json({
      success: true,
      data: {
        total: logs.length,
        logs,
      },
      message: 'Registros de auditoría recuperados con éxito.',
      error: null,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getModelMetrics,
  getExperimentalDataset,
  predictPoint,
  simulateTrajectory,
  getSavedSimulations,
  submitFeedbackBatch,
  recalibrateDynamicTrajectory,
  listTrials,
  getTrial,
  createTrial,
  updateTrial,
  archiveTrial,
  addTrialReading,
  deleteTrial,
  deleteTrialReading,
  exportTrialData,
  getAuditLogs,
};
