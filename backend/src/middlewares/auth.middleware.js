const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const INSECURE_DEFAULT_SECRETS = new Set([
  'prediyogur_super_secret_key_2026',
  'supersecreto_jwt_prediyogur',
  'REEMPLAZAR_CON_SECRETO_ALEATORIO_64_CHARS',
  'REEMPLAZAR_CON_SECRETO_ALEATORIO_DE_AL_MENOS_32_CARACTERES',
  '',
]);

let ephemeralDevSecret = null;

/**
 * Obtiene y valida el secreto JWT del entorno.
 * En producción aborta si falta o usa un valor inseguro por defecto.
 */
const getJwtSecret = () => {
  const secret = (process.env.JWT_SECRET || '').trim();
  const isProduction = process.env.NODE_ENV === 'production';
  const looksPlaceholder = /^(REEMPLAZAR|CHANGEME|REPLACE_ME|YOUR_SECRET)/i.test(secret);

  if (isProduction && (!secret || INSECURE_DEFAULT_SECRETS.has(secret) || looksPlaceholder || secret.length < 32)) {
    const err = new Error(
      'CONFIG_ERROR: JWT_SECRET obligatorio (mín. 32 caracteres aleatorios) no configurado en producción.'
    );
    err.statusCode = 500;
    err.errorCode = 'CONFIG_ERROR';
    throw err;
  }

  if (!secret) {
    if (!ephemeralDevSecret) {
      ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
      console.warn('⚠️ [SEGURIDAD] JWT_SECRET no definido en .env; usando clave efímera aleatoria solo para desarrollo local.');
    }
    return ephemeralDevSecret;
  }

  return secret;
};

/**
 * Middleware de autenticación mediante JWT (JSON Web Token) para PrediYogur.
 * Extrae y valida la cabecera 'Authorization: Bearer <token>', verifica la firma
 * con la clave secreta del entorno y adjunta el payload en `req.user`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'] || req.headers.authorization;

  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Acceso no autorizado: Token no proporcionado.',
    });
  }

  const token = authHeader.substring(7).trim();

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Acceso no autorizado: Token no proporcionado.',
    });
  }

  try {
    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });

    // Inyectar el payload decodificado en req.user garantizando { id, rol, email }
    req.user = {
      ...decoded,
      id: decoded.id !== undefined ? decoded.id : (decoded.userId || decoded.sub),
      rol: decoded.rol || decoded.role || null,
      email: decoded.email || decoded.correo || null,
    };

    return next();
  } catch (error) {
    if (error.errorCode === 'CONFIG_ERROR') {
      return next(error);
    }
    return res.status(401).json({
      success: false,
      message: 'Sesión inválida o expirada.',
    });
  }
};

/**
 * Middleware de autorización basada en roles (RBAC).
 * Valida que el usuario autenticado posea al menos uno de los roles autorizados.
 *
 * @param {...(string|string[])} rolesPermitidos - Lista o arrays de roles autorizados (ej: 'docente', 'investigador', 'estudiante')
 * @returns {import('express').RequestHandler}
 */
const requireRole = (...rolesPermitidos) => {
  const roles = rolesPermitidos.flat();

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Acceso no autorizado: Token no proporcionado.',
      });
    }

    const userRole = (req.user.rol || req.user.role || '').toString().toLowerCase();
    const normalizedRoles = roles.map((role) => role.toString().toLowerCase());

    if (!userRole || (normalizedRoles.length > 0 && !normalizedRoles.includes(userRole))) {
      return res.status(403).json({
        success: false,
        message: 'Acceso denegado: Permisos insuficientes.',
      });
    }

    return next();
  };
};

module.exports = {
  authenticateToken,
  requireRole,
  getJwtSecret,
};
