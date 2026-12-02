const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./docs/swagger');
const pool = require('./config/db');
const { db } = require('./ai/sqliteStore');
const { errorHandler, logger } = require('./middlewares');
const { registerRoutes } = require('./routes');

const app = express();

// Confiar en el primer proxy inverso (Vercel Edge / Nginx / Render) para express-rate-limit y req.ip
app.set('trust proxy', 1);

// Ocultar cabecera tecnológica X-Powered-By
app.disable('x-powered-by');

// Cabeceras defensivas de seguridad HTTP (OWASP)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (
    req.path.startsWith('/api/auth') ||
    req.path.startsWith('/api/v1/auth') ||
    req.path.startsWith('/api/ai/audit')
  ) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

// CORS restringido a orígenes configurados (y localhost/red local en desarrollo)
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const vercelExactOrigins = new Set(
  [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]
    .filter(Boolean)
    .map((h) => (h.startsWith('http') ? h : `https://${h}`))
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // Apps móviles nativas / curl / same-origin
      if (process.env.VERCEL && vercelExactOrigins.has(origin)) {
        return callback(null, true);
      }
      if (allowedOrigins.length > 0) {
        return callback(null, allowedOrigins.includes(origin));
      }
      if (
        process.env.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: true, limit: '200kb' }));
app.use(logger);

// Directorio de la aplicación Web Universal (React Native Web)
const publicDir = fs.existsSync(path.resolve(__dirname, 'public', 'index.html'))
  ? path.resolve(__dirname, 'public')
  : path.resolve(__dirname, '../../mobile/dist');

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

/**
 * Controlador de verificación de salud del sistema.
 */
const healthCheckHandler = async (req, res) => {
  const isProd = process.env.NODE_ENV === 'production';
  let sqliteStatus = 'connected';
  try {
    const row = db.prepare('SELECT 1 as test').get();
    if (!row || row.test !== 1) sqliteStatus = 'warning';
  } catch (err) {
    sqliteStatus = isProd ? 'error' : 'error: ' + err.message;
  }

  let pgStatus = 'standby (DATABASE_URL no configurada — SQLite autónomo activo)';
  if (pool.isNeonConfigured()) {
    try {
      await pool.query('SELECT 1');
      pgStatus = 'connected (Neon PostgreSQL SSL)';
    } catch (error) {
      pgStatus = isProd ? 'standby_fallback (SQLite activo)' : 'standby_fallback (SQLite activo): ' + error.message;
    }
  }

  return res.status(200).json({
    status: 'ok',
    service: 'PrediYogur Platform',
    environment: process.env.NODE_ENV || 'development',
    platform: process.env.VERCEL ? 'vercel_serverless' : 'node_server',
    frontend: 'React Native Universal Web (modular)',
    documentation: isProd && process.env.ENABLE_SWAGGER !== 'true' ? 'disabled_in_production' : 'GET /api/docs (Swagger UI)',
    databases: {
      sqlite_local: sqliteStatus,
      postgresql: pgStatus,
    },
    ai_engine: 'calibrado_r2_0.9782',
    timestamp: new Date().toISOString(),
  });
};

// Rutas de verificación de salud
app.get('/api/health', healthCheckHandler);
app.get('/health', healthCheckHandler);

// Documentación interactiva de la API con Swagger UI (deshabilitada por defecto en producción)
if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  app.get('/api/docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerDocument);
  });
}

// Registro de rutas API de la aplicación (/api/auth, /api/ensayos, /api/ai)
registerRoutes(app);

// Enrutamiento SPA para React Native Web (cualquier ruta que no empiece con /api o /health)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
    return next();
  }
  const indexPath = path.join(publicDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return next();
});

// Manejo de rutas inexistentes de API (404)
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
  });
});

// Middleware centralizado de manejo de errores
app.use(errorHandler);

module.exports = app;
