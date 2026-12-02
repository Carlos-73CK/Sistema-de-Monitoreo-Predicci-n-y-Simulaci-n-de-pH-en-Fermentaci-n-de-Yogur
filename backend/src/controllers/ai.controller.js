/**
 * Controlador de Inteligencia Artificial y Cinética de Hill — PrediYogur
 * Cátedra de Química de Alimentos (ULEAM)
 * 
 * Controlador HTTP desacoplado: gestiona únicamente el ciclo de petición y respuesta (req, res, status codes)
 * y delega la lógica de cálculo biofísico y gestión de ensayos a kinetic.service.js y ensayos.service.js.
 */

const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../middlewares/auth.middleware');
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
    return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
  } catch (_) {
    return null;
  }
}

/**
 * Delega la verificación de propiedad y protección de lotes de referencia al servicio centralizado
 * (fail-closed, basado únicamente en el JWT verificado).
 */
function verificarPermisoEdicion(trial, req, accion = 'modificar') {
  const usuarioAuth = extraerUsuarioDePeticion(req);
  return ensayosService.verificarPermisoMutacion(trial, usuarioAuth, accion);
}

/**
 * Retorna las métricas científicas de validación del modelo (R², RMSE, MAE)
 */
const getModelMetrics = async (_req, res, next) => {
  try {
    const metricas = await kineticService.obtenerMetricasModelo();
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
const getExperimentalDataset = async (_req, res, next) => {
  try {
    const data = await kineticService.obtenerDatasetExperimental();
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
    const parsedLimit = parseInt(req.query.limit, 10);
    const limite = Math.max(1, Math.min(200, Number.isFinite(parsedLimit) ? parsedLimit : 50));
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const rolAuth = String(usuarioAuth?.rol || '').toLowerCase();
    const esPrivilegiado = ['admin', 'administrador', 'investigador', 'docente'].includes(rolAuth);
    const filtroEmail = !esPrivilegiado && usuarioAuth?.email ? usuarioAuth.email.toLowerCase() : null;
    let historial = null;

    if (pool.isNeonConfigured()) {
      try {
        const pgRes = filtroEmail
          ? await pool.query(
              `SELECT p.id, p.sqlite_id, p.lote_codigo AS lote_id, p.investigador, p.tipo_sustrato, p.tipo_azucar,
                      p.temperatura_c, p.masa_inoculo_g, p.volumen_ml, p.porcentaje_inoculo,
                      p.tiempo_corte_horas, p.tiempo_corte_minutos, p.viscosidad_predicha_mpas,
                      p.calidad_gel, p.diagnostico, p.ejecutado_en AS creado_en
               FROM predicciones p
               LEFT JOIN usuarios u ON u.id = p.usuario_id
               WHERE LOWER(COALESCE(u.email, '')) = LOWER($1)
               ORDER BY p.ejecutado_en DESC
               LIMIT $2`,
              [filtroEmail, limite]
            )
          : await pool.query(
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
      if (filtroEmail) {
        historial = historial.filter(
          (item) => String(item.usuario_email || '').toLowerCase() === filtroEmail
        );
      }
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
    const resultado = await kineticService.registrarLoteFeedback(req.body, usuarioAuth);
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
    const rolAuth = String(usuarioAuth?.rol || '').toLowerCase();
    const esPrivilegiado = ['admin', 'administrador', 'investigador', 'docente'].includes(rolAuth);

    let filtroEmail = null;
    if (mis_ensayos === 'true' || mis_ensayos === '1') {
      if (usuarioAuth && usuarioAuth.email) {
        filtroEmail = usuarioAuth.email.toLowerCase();
      } else {
        return res.status(401).json({
          success: false,
          data: null,
          message: 'Debe iniciar sesión para consultar sus ensayos personales.',
          error: 'UNAUTHORIZED',
        });
      }
    } else if (usuario_email && String(usuario_email).trim()) {
      // Solo roles privilegiados pueden filtrar por el correo de otro investigador
      if (esPrivilegiado || (usuarioAuth?.email && usuarioAuth.email.toLowerCase() === String(usuario_email).trim().toLowerCase())) {
        filtroEmail = String(usuario_email).trim().toLowerCase();
      } else if (usuarioAuth?.email) {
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
        return res.status(409).json({
          success: false,
          data: null,
          message: `Ya existe un ensayo registrado con el código de lote '${String(candidateLote).trim()}'. Utilice un código diferente.`,
          error: 'TRIAL_ALREADY_EXISTS',
        });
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

    const usuarioAuth = extraerUsuarioDePeticion(req);
    const resultado = ensayosService.agregarLectura(loteId, req.body, usuarioAuth);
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
 * Elimina un ensayo experimental de SQLite y Neon (verificando propiedad)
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
    if (Number.isNaN(minNum) || minNum < 0) {
      return res.status(400).json({
        success: false,
        message: 'El minuto especificado para eliminar la lectura es inválido.',
        error: 'VALIDATION_ERROR',
      });
    }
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
    const usuarioAuth = extraerUsuarioDePeticion(req);
    const resultado = await ensayosService.exportarDatosEnsayo(loteId, formato, usuarioAuth);
    const safeFilename = String(resultado.filename || 'ensayo').replace(/[^a-zA-Z0-9._-]/g, '_');

    if (resultado.tipo === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      return res.status(200).json({
        success: true,
        data: resultado.data,
      });
    }

    if (resultado.tipo === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Content-Length', resultado.content.length);
      return res.status(200).send(resultado.content);
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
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

    const usuarioAuth = extraerUsuarioDePeticion(req);
    const estadoSolicitado = String(req.body?.estado || '').toLowerCase();
    let trial;
    if ((estadoSolicitado === 'finalizado' || estadoSolicitado === 'completado') && req.body?.viscosidad_final !== undefined && req.body?.viscosidad_final !== null) {
      const viscVal = Number(req.body.viscosidad_final);
      if (Number.isNaN(viscVal) || viscVal < 50 || viscVal > 5500) {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'La viscosidad final debe estar en el rango científico [50 - 5500 mPa·s].',
          error: 'VALIDATION_ERROR',
        });
      }
      trial = await ensayoRepository.finalizar(loteId, viscVal);
    } else {
      const updatedLocal = ensayosService.actualizarEnsayo(loteId, req.body || {}, usuarioAuth);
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
 * Finaliza un ensayo experimental registrando su viscosidad Brookfield final (verificando propiedad)
 */
const finalizeTrial = async (req, res, next) => {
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

    const rawVisco = req.body?.viscosidad_final !== undefined
      ? req.body.viscosidad_final
      : req.body?.viscosidad_final_mpas;
    const viscNum = rawVisco !== undefined && rawVisco !== null && rawVisco !== '' ? Number(rawVisco) : null;
    if (viscNum !== null && (Number.isNaN(viscNum) || viscNum < 50 || viscNum > 5500)) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'La viscosidad final debe estar en el rango científico [50 - 5500 mPa·s].',
        error: 'VALIDATION_ERROR',
      });
    }

    const trial = await ensayoRepository.finalizar(loteId, viscNum);
    return res.status(200).json({
      success: true,
      data: { trial },
      message: `Ensayo '${loteId}' finalizado y guardado exitosamente.`,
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
    const parsedLimit = parseInt(req.query?.limit, 10);
    const limite = Math.max(1, Math.min(200, Number.isFinite(parsedLimit) ? parsedLimit : 100));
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
  finalizeTrial,
  addTrialReading,
  deleteTrial,
  deleteTrialReading,
  exportTrialData,
  getAuditLogs,
};
